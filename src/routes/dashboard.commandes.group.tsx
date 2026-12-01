import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";

import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { GroupLivraisonDialog } from "@/components/GroupLivraisonDialog";
import { AddonGuard } from "@/components/AddonGuard";
import { useAuth } from "@/lib/auth";
import { listCommandesGroup } from "@/lib/commandes-group.functions";

export const Route = createFileRoute("/dashboard/commandes/group")({
  validateSearch: (s: Record<string, unknown>) => ({
    ids: typeof s.ids === "string" ? (s.ids as string) : "",
  }),
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <AddonGuard addon="recu_groupe" fallback="/dashboard">
        <GroupedReceiptPage />
      </AddonGuard>
    </RoleGuard>
  ),
});

function GroupedReceiptPage() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const { ids } = useSearch({ from: "/dashboard/commandes/group" });
  const idList = useMemo(
    () =>
      ids
        .split(",")
        .map((s: string) => s.trim())
        .filter((s: string) => /^[0-9a-f-]{36}$/i.test(s)),
    [ids],
  );
  const fetchGroup = useServerFn(listCommandesGroup);
  const { data, isLoading, error } = useQuery({
    queryKey: ["commandes-group", idList],
    queryFn: () => fetchGroup({ data: { ids: idList } }),
    enabled: idList.length > 0,
  });
  const [open, setOpen] = useState(true);

  return (
    <DashboardShell
      role={role ?? "admin"}
      title="Récupération groupée"
      subtitle={`${idList.length} commande(s)`}
      accent="agent_vente"
    >
      <div className="mb-4">
        <BackButton fallback="/dashboard/commandes" />
      </div>
      {idList.length === 0 && (
        <p className="text-sm text-destructive">Aucune commande sélectionnée.</p>
      )}
      {error && (
        <p className="text-sm text-destructive">{(error as Error).message}</p>
      )}
      <GroupLivraisonDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) {
            // Retour à la fiche client si possible
            if (data?.client.id) {
              navigate({
                to: "/dashboard/clients/$id",
                params: { id: data.client.id },
              });
            } else {
              navigate({ to: "/dashboard/commandes" });
            }
          }
        }}
        data={data ?? null}
        isLoading={isLoading}
      />
    </DashboardShell>
  );
}
