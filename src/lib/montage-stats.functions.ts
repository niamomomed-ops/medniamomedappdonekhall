import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const InputSchema = z.object({
  from: z.string(),
  to: z.string(),
  agentId: z.string().uuid().nullable().optional(),
});

async function getRole(supabase: any, userId: string): Promise<string | null> {
  const { data } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  return (data?.role as string | undefined) ?? null;
}

export const getMontageStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const role = await getRole(supabase, userId);
    const isAdmin = role === "admin";

    // Determine which changed_by filter to apply
    // - agent_montage: always own userId
    // - admin: agentId (specific) or null = all montage agents
    let changedByFilter: string | null = userId;
    let montageAgentIds: string[] = [];

    if (isAdmin) {
      // Load montage agent ids for "all" aggregation
      const { data: roleRows, error: rErr } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "agent_montage");
      if (rErr) throw new Error(rErr.message);
      montageAgentIds = (roleRows ?? []).map((r: any) => r.user_id);

      if (data.agentId) {
        changedByFilter = data.agentId;
      } else {
        changedByFilter = null; // means: filter by montageAgentIds list
      }
    }

    const readPages = async (build: () => any): Promise<any[]> => {
      const out: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data: page, error: pErr } = await build().range(from, from + 999);
        if (pErr) throw new Error(pErr.message);
        out.push(...(page ?? []));
        if ((page ?? []).length < 1000) break;
      }
      return out;
    };

    if (!changedByFilter && isAdmin && montageAgentIds.length === 0) {
      return { myHistory: [], commandes: [], allHistory: [], userId };
    }

    const myHistory = await readPages(() => {
      let q = supabase
        .from("order_history")
        .select("id, commande_id, new_status, old_status, changed_at, changed_by")
        .gte("changed_at", data.from)
        .lte("changed_at", data.to)
        .order("changed_at", { ascending: true })
        .order("id", { ascending: true });
      if (changedByFilter) q = q.eq("changed_by", changedByFilter);
      else q = q.in("changed_by", montageAgentIds);
      return q;
    });
	
	    const ids = Array.from(
      new Set((myHistory ?? []).map((h: any) => h.commande_id).filter(Boolean)),
    ) as string[];

    const commandes: any[] = [];
    const allHistory: any[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const slice = ids.slice(i, i + 200);
      commandes.push(
        ...(await readPages(() =>
          supabase
            .from("commandes")
            .select("id, numero_commande, monthly_position, created_at, type, casse_eye, clients(nom_complet, telephone, whatsapp)")
            .in("id", slice)
            .order("id", { ascending: true }),
        )),
      );
      allHistory.push(
        ...(await readPages(() =>
          supabase
            .from("order_history")
            .select("id, commande_id, new_status, changed_at, changed_by")
            .in("commande_id", slice)
            .order("changed_at", { ascending: true })
            .order("id", { ascending: true }),
        )),
      );
    }
	
    return {
      myHistory: myHistory ?? [],
      commandes,
      allHistory,
      userId,
    };
  });

export const listMontageAgents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const role = await getRole(supabase, userId);
    if (role !== "admin") throw new Error("Forbidden");

    const { data: roleRows, error: rErr } = await supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "agent_montage");
    if (rErr) throw new Error(rErr.message);

    const ids = (roleRows ?? []).map((r: any) => r.user_id);
    if (ids.length === 0) return [] as { id: string; name: string }[];

    const { data: persons, error: pErr } = await supabase
      .from("personnel")
      .select("id, name")
      .in("id", ids)
      .order("name", { ascending: true });
    if (pErr) throw new Error(pErr.message);

    return (persons ?? []).map((p: any) => ({ id: p.id as string, name: p.name as string }));
  });
