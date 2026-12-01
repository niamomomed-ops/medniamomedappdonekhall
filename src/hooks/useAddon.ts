import { useQuery } from "@tanstack/react-query";
import { getAddon, type AddonKey } from "@/lib/addons.functions";

export function useAddon(key: AddonKey) {
  const q = useQuery({
    queryKey: ["addon", key],
    queryFn: () => getAddon(key),
    staleTime: 30_000,
  });
  return { enabled: q.data?.enabled ?? false, isLoading: q.isLoading };
}
