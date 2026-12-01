import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAddon } from "@/hooks/useAddon";
import { getActiveCampagne } from "@/lib/campagnes.functions";

/** Campagne actuellement active, uniquement si l'addon campagnes est activé. */
export function useActiveCampagne() {
  const { enabled } = useAddon("campagnes_ophtalmo");
  const fetchActive = useServerFn(getActiveCampagne);
  const q = useQuery({
    queryKey: ["campagne-active"],
    queryFn: () => fetchActive(),
    enabled,
    staleTime: 30_000,
  });
  return { campagne: enabled ? (q.data ?? null) : null, isLoading: q.isLoading };
}
