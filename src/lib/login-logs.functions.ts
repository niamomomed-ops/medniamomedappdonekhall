import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAnyRole } from "@/lib/server-roles";

const clip = (s: unknown, n = 300): string | null =>
  typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null;

function safeDecode(s: string | null): string | null {
  if (!s) return null;
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

// Enregistre la connexion de l'utilisateur courant. Ne doit jamais bloquer la connexion.
export const recordLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const sb = supabaseAdmin as any;
      const req = getRequest();
      const h = (name: string) => clip(req.headers.get(name));
      const cf = ((req as any).cf ?? {}) as Record<string, unknown>;

      const ip =
        h("cf-connecting-ip") ??
        clip((h("x-forwarded-for") ?? "").split(",")[0]) ??
        h("x-real-ip");
      const country = clip(cf.country) ?? h("cf-ipcountry");
      const region = clip(cf.region) ?? safeDecode(h("cf-region"));
      const city = clip(cf.city) ?? safeDecode(h("cf-ipcity"));

      const { data: u } = await sb.auth.admin.getUserById(context.userId);
      const { data: p } = await sb
        .from("personnel")
        .select("name")
        .eq("id", context.userId)
        .maybeSingle();

      await sb.from("login_logs").insert({
        user_id: context.userId,
        email: u?.user?.email ?? null,
        name: p?.name ?? null,
        ip,
        country,
        region,
        city,
        user_agent: h("user-agent"),
      });
    } catch (e) {
      console.error("[login-log] failed:", (e as Error).message);
    }
    return { ok: true };
  });

const FiltersSchema = z.object({
  email: z.string().trim().max(200).optional(),
  name: z.string().trim().max(200).optional(),
  ip: z.string().trim().max(100).optional(),
  place: z.string().trim().max(200).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(10).max(200).default(50),
  password: z.string().min(1).max(200),
});

// Retire les caractères qui casseraient les filtres ilike / or de PostgREST.
const clean = (s: string) => s.replace(/[%_,()\\]/g, " ").trim();

export const listLoginLogs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => FiltersSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAnyRole(context.supabase, context.userId, ["admin"], "Forbidden: admin only");
	const expected = process.env.SECTION_PASSWORD;
if (!expected || data.password !== expected) throw new Error("Mot de passe requis");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sb = supabaseAdmin as any;

    let q = sb
      .from("login_logs")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false });

    if (data.email && clean(data.email)) q = q.ilike("email", `%${clean(data.email)}%`);
    if (data.name && clean(data.name)) q = q.ilike("name", `%${clean(data.name)}%`);
    if (data.ip && clean(data.ip)) q = q.ilike("ip", `%${clean(data.ip)}%`);
    if (data.place && clean(data.place)) {
      const p = clean(data.place);
      q = q.or(`country.ilike.%${p}%,region.ilike.%${p}%,city.ilike.%${p}%`);
    }
    if (data.from) q = q.gte("created_at", `${data.from}T00:00:00Z`);
    if (data.to) q = q.lte("created_at", `${data.to}T23:59:59.999Z`);

    const start = (data.page - 1) * data.pageSize;
    q = q.range(start, start + data.pageSize - 1);

    const { data: rows, error, count } = await q;
    if (error) throw new Error(error.message);
    return { rows: rows ?? [], total: count ?? 0 };
  });