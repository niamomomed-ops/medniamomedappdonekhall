import { CalendarClock } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useAddon } from "@/hooks/useAddon";
import { useAuth } from "@/lib/auth";
import { countRdvToday } from "@/lib/rendez-vous.functions";
import { Button } from "@/components/ui/button";

export function RdvIndicator() {
  const { enabled } = useAddon("rendez_vous" as any);
  const { role } = useAuth();
  const navigate = useNavigate();
  const fetchCount = useServerFn(countRdvToday);
  const canSee = role === "admin" || role === "agent_vente";
  const { data } = useQuery({
    queryKey: ["rdv-today-count", role],
    queryFn: () => fetchCount(),
    enabled: enabled && canSee,
    refetchInterval: 60_000,
  });
  const count = (data as { count: number } | undefined)?.count ?? 0;
  if (!enabled || !canSee || count === 0) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      className="relative animate-pulse"
      onClick={() => navigate({ to: "/dashboard/rendez-vous" as never })}
      aria-label={`${count} rendez-vous à rappeler aujourd'hui`}
      title={`${count} rendez-vous à rappeler`}
    >
      <CalendarClock className="h-5 w-5 text-primary" />
      <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
        {count > 99 ? "99+" : count}
      </span>
    </Button>
  );
}
