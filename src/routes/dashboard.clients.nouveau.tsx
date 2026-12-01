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
import { createClient, listClients } from "@/lib/clients.functions";
import {
  ClientEditFormBody,
  type ClientLike,
} from "@/components/ClientEditFormBody";

export const Route = createFileRoute("/dashboard/clients/nouveau")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <NewClientPage />
    </RoleGuard>
  ),
});

function NewClientPage() {
  const t = useT();
  const { role } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const fetchAll = useServerFn(listClients);
  const doCreate = useServerFn(createClient);

  const { data: all } = useQuery({
    queryKey: ["clients"],
    queryFn: () => fetchAll(),
  });

  const mut = useMutation({
    mutationFn: (v: any) => doCreate({ data: v }),
    onSuccess: (created: any) => {
      toast.success(t("toast.client_created"));
      qc.invalidateQueries({ queryKey: ["clients"] });
      const newId = created?.id as string | undefined;
      if (newId) {
        navigate({
          to: "/dashboard/clients/$id/corrections/nouvelle",
          params: { id: newId },
        });
      } else {
        navigate({ to: "/dashboard/clients" });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";
  const existing = ((all as ClientLike[] | undefined) ?? []);

  return (
    <DashboardShell
      role={guardRole}
      title="Nouveau client"
      subtitle="Créez un nouveau client pour démarrer une commande."
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4">
        <BackButton fallback="/dashboard/clients" />
      </div>
      <Card className="max-w-3xl lg:max-w-6xl">
        <CardContent className="p-4 sm:p-6">
          <ClientEditFormBody
            initial={{}}
            existing={existing}
            submitting={mut.isPending}
            submitLabel="Créer le client"
            onCancel={() => navigate({ to: "/dashboard/clients" })}
            onSubmit={(v) => mut.mutateAsync(v as any)}
          />
        </CardContent>
      </Card>
    </DashboardShell>
  );
}
