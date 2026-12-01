import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SwitchConfirmDialog } from "@/components/SwitchAccountDialog";
import { useAddon } from "@/hooks/useAddon";
import { ROLE_LABELS, type AppRole } from "@/lib/auth";
import { listPersonnel } from "@/lib/personnel.functions";
import type { SwitchInfo } from "@/lib/switch-session";

type Personnel = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  status: "active" | "suspended";
};

/** Dropdown des personnels actifs + bouton switch (même comportement que
 *  le bouton « Switcher » de la liste du personnel). */
export function PersonnelSwitchCombo() {
  const { enabled: switchAccountOn } = useAddon("switch_account");
  const fetchList = useServerFn(listPersonnel);
  const { data, isLoading } = useQuery({
    queryKey: ["personnel"],
    queryFn: () => fetchList(),
    enabled: switchAccountOn,
  });

  const [selectedId, setSelectedId] = useState<string>("");
  const [switchTarget, setSwitchTarget] = useState<SwitchInfo | null>(null);

  if (!switchAccountOn) return null;

  const members = ((data as Personnel[] | undefined) ?? []).filter(
    (p) => p.status === "active" && p.role !== "admin",
  );

  const selected = members.find((m) => m.id === selectedId);

  const handleSwitch = () => {
    if (!selected) return;
    setSwitchTarget({
      id: selected.id,
      name: selected.name,
      email: selected.email,
      role: selected.role,
    });
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <Select
          value={selectedId}
          onValueChange={setSelectedId}
          disabled={isLoading}
        >
          <SelectTrigger className="min-w-[220px]">
            <SelectValue placeholder="Choisir un membre…" />
          </SelectTrigger>
          <SelectContent>
            {members.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name} ({ROLE_LABELS[m.role]})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          variant="outline"
          disabled={!selectedId}
          onClick={handleSwitch}
        >
          <Repeat className="mr-1 h-3.5 w-3.5" /> Switcher
        </Button>
      </div>
      <SwitchConfirmDialog
        target={switchTarget}
        open={Boolean(switchTarget)}
        onOpenChange={(v) => !v && setSwitchTarget(null)}
      />
    </>
  );
}
