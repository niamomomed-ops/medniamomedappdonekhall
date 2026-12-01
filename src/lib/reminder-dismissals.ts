import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readReminderMap, writeReminderMap } from "@/components/ReminderShell";

/**
 * Rappels fermés partagés entre tous les utilisateurs / appareils
 * (table public.reminder_dismissals). Repli sur localStorage si la table
 * n'existe pas encore.
 */
export type ReminderKind = "gratuite" | "deleted";

export function useSharedDismissals(kind: ReminderKind, localKey: string, enabled: boolean) {
  const qc = useQueryClient();
  const queryKey = ["reminder-dismissals", kind];
  const { data } = useQuery<string[]>({
    queryKey,
    enabled,
    refetchInterval: enabled ? 60_000 : false,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("reminder_dismissals")
        .select("commande_id")
        .eq("kind", kind);
      if (error) return [];
      return (data ?? []).map((r: { commande_id: string }) => r.commande_id);
    },
  });

  const isDismissed = (id: string) =>
    Boolean(readReminderMap(localKey)[id]) || (data ?? []).includes(id);

  const dismiss = async (id: string) => {
    const m = readReminderMap(localKey);
    m[id] = Date.now();
    writeReminderMap(localKey, m);
    qc.setQueryData<string[]>(queryKey, (prev) => [...(prev ?? []), id]);
    try {
      const { data: u } = await supabase.auth.getUser();
      await (supabase as any)
        .from("reminder_dismissals")
        .upsert(
          { kind, commande_id: id, dismissed_by: u.user?.id ?? null },
          { onConflict: "kind,commande_id" },
        );
    } catch {
      /* table absente : le repli local suffit */
    }
  };

  return { isDismissed, dismiss, ready: !enabled || data !== undefined };
}
