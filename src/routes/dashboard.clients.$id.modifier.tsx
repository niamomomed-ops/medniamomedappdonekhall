import { useT } from "@/lib/i18n";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import { updateClient, listClients } from "@/lib/clients.functions";
import { getClient } from "@/lib/prescriptions.functions";
import {
  ClientEditFormBody,
  type ClientLike,
} from "@/components/ClientEditFormBody";

export const Route = createFileRoute("/dashboard/clients/$id/modifier")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <ClientEditPage />
    </RoleGuard>
  ),
});

function ClientEditPage() {
  const t = useT();
  const { id } = Route.useParams();
  const { role } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const fetchClient = useServerFn(getClient);
  const fetchAll = useServerFn(listClients);
  const doUpdate = useServerFn(updateClient);

  const { data: client, isLoading } = useQuery({
    queryKey: ["client", id],
    queryFn: () => fetchClient({ data: { id } }),
  });
  const { data: all } = useQuery({
    queryKey: ["clients"],
    queryFn: () => fetchAll(),
  });

  const mut = useMutation({
    mutationFn: (v: any) => doUpdate({ data: { id, ...v } }),
    onSuccess: () => {
      toast.success(t("toast.client_updated"));
      qc.invalidateQueries({ queryKey: ["client", id] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      navigate({ to: "/dashboard/clients/$id", params: { id } });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";
  const c = client as ClientLike | undefined;
  const existing = ((all as ClientLike[] | undefined) ?? []).filter((x) => x.id !== id);

  return (
    <DashboardShell
      role={guardRole}
      title="Modifier le client"
      subtitle={c?.nom_complet ?? ""}
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4">
        <BackButton fallback={`/dashboard/clients/${id}`} />
      </div>
      {isLoading || !c ? (
        <div className="text-muted-foreground">Chargement…</div>
      ) : (
        <Card className="max-w-3xl">
          <CardContent className="p-4 sm:p-6">
            <ClientEditFormBody
              initial={c}
              existing={existing}
              currentId={id}
              submitting={mut.isPending}
              submitLabel="Enregistrer"
              onCancel={() =>
                navigate({ to: "/dashboard/clients/$id", params: { id } })
              }
              onSubmit={(v) => mut.mutateAsync(v as any)}
            />
          </CardContent>
        </Card>
      )}
    </DashboardShell>
  );
}
