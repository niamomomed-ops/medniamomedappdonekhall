import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { AddonGuard } from "@/components/AddonGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import {
  AddCampagnePatientForm,
  type AddPatientValues,
} from "@/components/campagnes/AddCampagnePatientForm";
import { useAuth } from "@/lib/auth";
import {
  addCampagnePatient,
  getCampagne,
  getCampagneClientBasic,
} from "@/lib/campagnes.functions";
import { uploadCorrectionAnnexes } from "@/lib/correction-annexes.functions";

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

export const Route = createFileRoute("/dashboard/campagnes/nouveau-patient/$id")({
  validateSearch: (search: Record<string, unknown>): { client?: string } =>
    typeof search.client === "string" ? { client: search.client } : {},
  head: () => ({
    meta: [
      { title: "Ajouter un patient à la campagne — OptiGestion" },
      {
        name: "description",
        content:
          "Formulaire d'inscription d'un patient à une campagne ophtalmologique, avec correction optionnelle.",
      },
      {
        property: "og:title",
        content: "Ajouter un patient à la campagne — OptiGestion",
      },
      {
        property: "og:description",
        content: "Inscrivez un patient nouveau ou existant à une campagne.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <AddonGuard addon="campagnes_ophtalmo">
        <NewCampagnePatientPage />
      </AddonGuard>
    </RoleGuard>
  ),
});

function NewCampagnePatientPage() {
  const { id } = useParams({ from: "/dashboard/campagnes/nouveau-patient/$id" });
  const { client: clientParam } = Route.useSearch();
  const navigate = useNavigate();
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const qc = useQueryClient();

  const fetchCampagne = useServerFn(getCampagne);
  const doAdd = useServerFn(addCampagnePatient);
  const fetchClientBasic = useServerFn(getCampagneClientBasic);

  const { data: preselected } = useQuery({
    queryKey: ["campagne-preselect-client", clientParam],
    queryFn: () => fetchClientBasic({ data: { id: clientParam as string } }),
    enabled: !!clientParam,
  });

  const { data: campagne } = useQuery({
    queryKey: ["campagne", id],
    queryFn: () => fetchCampagne({ data: { id } }),
  });

  const addMut = useMutation({
    mutationFn: async (v: AddPatientValues) => {
      const c = v.client;
      const res: any = await doAdd({
        data: {
          campagne_id: id,
          client_id: v.client_id,
          prenom: c?.prenom ?? "",
          nom: c?.nom ?? "",
          nom_complet: c?.nom_complet ?? "",
          civilite: c?.civilite ?? "",
          telephone: c?.telephone ?? "",
          whatsapp: c?.whatsapp ?? "",
          email: c?.email ?? "",
          adresse: c?.adresse ?? "",
          cin: c?.cin ?? "",
          mutuelle: c?.mutuelle ?? "",
          mutuelle_autre: c?.mutuelle_autre ?? "",
          ep_od: c?.ep_od ?? null,
          ep_og: c?.ep_og ?? null,
          date_naissance: c?.date_naissance ?? "",
          montant: v.montant,
          paye: v.paye,
          confirme_appele: v.confirme_appele,
          examine: v.examine,
          prescription: v.prescription
            ? {
                type: v.prescription.type,
                date_prescription: v.prescription.date_prescription,
                correction_par: v.prescription.correction_par,
                od_sphere: v.prescription.od_sphere,
                od_cylinder: v.prescription.od_cylinder,
                od_axe: v.prescription.od_axe,
                od_addition: v.prescription.od_addition,
                og_sphere: v.prescription.og_sphere,
                og_cylinder: v.prescription.og_cylinder,
                og_axe: v.prescription.og_axe,
                og_addition: v.prescription.og_addition,
                note: v.prescription.note,
              }
            : null,
        },
      });
      const annexes = v.prescription?.annexes ?? [];
      if (annexes.length > 0 && res?.prescription_id) {
        const files = await Promise.all(
          annexes.map(async (f) => ({
            name: f.name,
            type: f.type,
            size: f.size,
            base64: await fileToBase64(f),
          })),
        );
        const up = await uploadCorrectionAnnexes({
          data: { prescriptionId: res.prescription_id, files },
        });
        if (up.failedCount > 0)
          toast.error(`${up.failedCount} image(s) n'ont pas pu être uploadée(s)`);
      }
      return res;
    },
    onSuccess: () => {
      toast.success("Patient ajouté");
      qc.invalidateQueries({ queryKey: ["campagne-patients", id] });
      qc.invalidateQueries({ queryKey: ["campagnes"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      navigate({ to: "/dashboard/campagnes/$id", params: { id } });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <DashboardShell
      role={isAdmin ? "admin" : "agent_vente"}
      title="Ajouter un patient"
      subtitle={campagne?.nom ?? "Campagne"}
      accent={isAdmin ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4">
        <BackButton fallback="/dashboard/campagnes" />
      </div>
      <AddCampagnePatientForm
        prixConsultation={campagne?.prix_consultation ?? 0}
        campagneDate={campagne?.date_campagne ?? null}
        medecin={campagne?.medecin ?? null}
        preselected={preselected ?? null}
        submitting={addMut.isPending}
        onCancel={() => navigate({ to: "/dashboard/campagnes/$id", params: { id } })}
        onSubmit={(v) => addMut.mutate(v)}
      />
    </DashboardShell>
  );
}
