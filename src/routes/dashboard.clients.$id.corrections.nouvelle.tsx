import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import { getClient, createPrescription } from "@/lib/prescriptions.functions";
import { uploadCorrectionAnnexes } from "@/lib/correction-annexes.functions";
import {
  PrescriptionFormBody,
  type PrescriptionFormValues,
} from "@/components/PrescriptionFormBody";

export const Route = createFileRoute(
  "/dashboard/clients/$id/corrections/nouvelle",
)({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <NewPrescriptionPage />
    </RoleGuard>
  ),
});

const fileToBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

function NewPrescriptionPage() {
  const { id } = Route.useParams();
  const { role } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const fetchClient = useServerFn(getClient);
  const doCreate = useServerFn(createPrescription);

  const { data: client } = useQuery({
    queryKey: ["client", id],
    queryFn: () => fetchClient({ data: { id } }),
  });

  const mut = useMutation({
    mutationFn: async (v: PrescriptionFormValues) => {
      const { annexes, ...prescData } = v;
      const created = await doCreate({ data: { ...prescData, client_id: id } });
      if (annexes.length > 0 && created?.id) {
        const files = await Promise.all(
          annexes.map(async (f) => ({
            name: f.name,
            type: f.type,
            size: f.size,
            base64: await fileToBase64(f),
          })),
        );
        const res = await uploadCorrectionAnnexes({
          data: { prescriptionId: created.id, files },
        });
        if (res.successCount > 0)
          toast.success(`${res.successCount} image(s) uploadée(s)`);
        if (res.failedCount > 0)
          toast.error(`${res.failedCount} image(s) n'ont pas pu être uploadée(s)`);
      }
      return created;
    },
    onSuccess: (created: any) => {
      toast.success("Correction ajoutée");
      qc.invalidateQueries({ queryKey: ["prescriptions", id] });
      if (created?.id) {
        navigate({
          to: "/dashboard/commandes/new",
          search: { client_id: id, prescription_id: created.id },
        });
      } else {
        navigate({ to: "/dashboard/clients/$id", params: { id } });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";
  const nom = (client as { nom_complet?: string } | undefined)?.nom_complet ?? "";

  return (
    <DashboardShell
      role={guardRole}
      title="Nouvelle correction"
      subtitle={nom}
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4">
        <BackButton fallback={`/dashboard/clients/${id}`} />
      </div>
      <Card className="max-w-3xl">
        <CardContent className="p-4 sm:p-6">
          <PrescriptionFormBody
            submitLabel="Créer"
            submitting={mut.isPending}
            onCancel={() =>
              navigate({ to: "/dashboard/clients/$id", params: { id } })
            }
            onSubmit={(v) => mut.mutateAsync(v)}
          />
        </CardContent>
      </Card>
    </DashboardShell>
  );
}
