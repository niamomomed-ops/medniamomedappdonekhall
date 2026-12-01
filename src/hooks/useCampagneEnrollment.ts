import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAddon } from "@/hooks/useAddon";
import { listActiveCampagneClientIds } from "@/lib/campagnes.functions";

/** Clients déjà inscrits à la campagne active. */
export function useCampagneEnrollment() {
  const { enabled } = useAddon("campagnes_ophtalmo");
  const fetchIds = useServerFn(listActiveCampagneClientIds);
  const q = useQuery({
    queryKey: ["campagne-active-client-ids"],
    queryFn: () => fetchIds(),
    enabled,
    staleTime: 30_000,
  });
  const ids = enabled ? (q.data ?? []) : [];
  const set = new Set(ids);
  return {
    isEnrolled: (clientId: string) => set.has(clientId),
    isLoading: q.isLoading,
  };
}
