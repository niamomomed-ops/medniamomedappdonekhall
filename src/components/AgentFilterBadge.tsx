import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n";

export function AgentFilterBadge({
  agentName,
  onClear,
}: {
  agentName: string | null | undefined;
  onClear: () => void;
}) {
  const t = useT();
  if (!agentName) return null;
  return (
    <Badge className="bg-indigo-600 text-white hover:bg-indigo-600 gap-1">
      {t("chip.agent")} : {agentName}
      <button
        type="button"
        onClick={onClear}
        className="ml-1 rounded-full hover:bg-white/20 p-0.5"
        aria-label={t("chip.clear")}
      >
        <X className="h-3 w-3" />
      </button>
    </Badge>
  );
}
