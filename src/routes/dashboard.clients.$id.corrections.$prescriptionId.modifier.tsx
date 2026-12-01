import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import {
  getClient,
  listPrescriptions,
  updatePrescription,
} from "@/lib/prescriptions.functions";
import { uploadCorrectionAnnexes } from "@/lib/correction-annexes.functions";
import {
  PrescriptionFormBody,
  type PrescriptionFormValues,
} from "@/components/PrescriptionFormBody";

export const Route = createFileRoute(
  "/dashboard/clients/$id/corrections/$prescriptionId/modifier",
)({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <EditPrescriptionPage />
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

type Prescription = {
  id: string;
  client_id: string;
  type: "interne" | "externe";
  date_prescription: string;
  od_sphere: number;
  od_cylinder: number;
  od_axe: number;
  od_addition: number;
  og_sphere: number;
  og_cylinder: number;
  og_axe: number;
  og_addition: number;
  correction_par?: string | null;
  note?: string | null;
};

function EditPrescriptionPage() {
  const { id, prescriptionId } = Route.useParams();
  const { role } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const fetchClient = useServerFn(getClient);
  const fetchPrescriptions = useServerFn(listPrescriptions);
  const doUpdate = useServerFn(updatePrescription);

  const { data: client } = useQuery({
    queryKey: ["client", id],
    queryFn: () => fetchClient({ data: { id } }),
  });
  const { data: prescriptions, isLoading } = useQuery({
    queryKey: ["prescriptions", id],
    queryFn: () => fetchPrescriptions({ data: { client_id: id } }),
  });

  const initial = ((prescriptions as Prescription[] | undefined) ?? []).find(
    (p) => p.id === prescriptionId,
  );

  const mut = useMutation({
    mutationFn: async (v: PrescriptionFormValues) => {
      const { annexes, ...prescData } = v;
      const updated = await doUpdate({
        data: { ...prescData, id: prescriptionId, client_id: id },
      });
      if (annexes.length > 0) {
        const files = await Promise.all(
          annexes.map(async (f) => ({
            name: f.name,
            type: f.type,
            size: f.size,
            base64: await fileToBase64(f),
          })),
        );
        const res = await uploadCorrectionAnnexes({
          data: { prescriptionId, files },
        });
        if (res.successCount > 0)
          toast.success(`${res.successCount} image(s) uploadée(s)`);
        if (res.failedCount > 0)
          toast.error(`${res.failedCount} image(s) n'ont pas pu être uploadée(s)`);
      }
      return updated;
    },
    onSuccess: () => {
      toast.success("Correction mise à jour");
      qc.invalidateQueries({ queryKey: ["prescriptions", id] });
      qc.invalidateQueries({ queryKey: ["correction-annexes"] });
      navigate({
        to: "/dashboard/clients/$id",
        params: { id },
        hash: `prescription-${prescriptionId}`,
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";
  const nom = (client as { nom_complet?: string } | undefined)?.nom_complet ?? "";

  return (
    <DashboardShell
      role={guardRole}
      title="Modifier la correction"
      subtitle={nom}
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4">
        <BackButton fallback={`/dashboard/clients/${id}`} />
      </div>
      {isLoading ? (
        <div className="text-muted-foreground">Chargement…</div>
      ) : !initial ? (
        <div className="text-muted-foreground">Correction introuvable.</div>
      ) : (
        <Card className="max-w-3xl">
          <CardContent className="p-4 sm:p-6">
            <PrescriptionFormBody
              submitLabel="Enregistrer"
              submitting={mut.isPending}
              initial={initial}
              prescriptionId={prescriptionId}
              canDeleteAnnexes
              onCancel={() =>
                navigate({ to: "/dashboard/clients/$id", params: { id } })
              }
              onSubmit={(v) => mut.mutateAsync(v)}
            />
          </CardContent>
        </Card>
      )}
    </DashboardShell>
  );
}
