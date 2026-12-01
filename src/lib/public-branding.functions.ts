import { createServerFn } from "@tanstack/react-start";

const BUCKET = "entreprise-assets";
const TEN_YEARS = 315360000;

function extractPath(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  if (!v) return null;
  const marker = `/${BUCKET}/`;
  const idx = v.indexOf(marker);
  if (idx >= 0) return v.slice(idx + marker.length).split("?")[0];
  return v;
}

// Cache mémoire par instance (5 min) pour éviter un appel base + signature à chaque page
let brandingCache: { at: number; value: { nom: string | null; logoUrl: string | null } } | null = null;
const BRANDING_TTL = 5 * 60 * 1000;

export const getPublicBranding = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ nom: string | null; logoUrl: string | null }> => {
    const hasBackend = Boolean(
      process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
    );
    if (!hasBackend) {
      return { nom: null, logoUrl: null };
    }
    if (brandingCache && Date.now() - brandingCache.at < BRANDING_TTL) {
      return brandingCache.value;
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("entreprise")
      .select("nom, logo_url")
      .maybeSingle();
    const nom = (data?.nom as string | null) ?? null;
    const path = extractPath(data?.logo_url as string | null | undefined);
    let logoUrl: string | null = null;
    if (path) {
      const { data: signed } = await supabaseAdmin.storage
        .from(BUCKET)
        .createSignedUrl(path, TEN_YEARS);
      logoUrl = signed?.signedUrl ?? null;
    }
    const value = { nom, logoUrl };
    brandingCache = { at: Date.now(), value };
    return value;
  },
);
