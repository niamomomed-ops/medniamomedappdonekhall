import { createServerFn } from "@tanstack/react-start";

export type PublicAddonsState = {
  maintenance: boolean;
  recherche_correction: boolean;
};

export const getPublicAddons = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicAddonsState> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data } = await (supabaseAdmin as any)
        .from("addons_settings")
        .select("addon_key, enabled")
        .in("addon_key", ["maintenance", "recherche_correction"]);
      const rows = (data as { addon_key: string; enabled: boolean }[] | null) ?? [];
      const find = (k: string) => rows.find((r) => r.addon_key === k)?.enabled ?? false;
      return {
        maintenance: find("maintenance"),
        recherche_correction: find("recherche_correction"),
      };
    } catch {
      return { maintenance: false, recherche_correction: false };
    }
  },
);
