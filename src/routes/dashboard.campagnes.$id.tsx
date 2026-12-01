import { telHref } from "@/lib/phone";
import { useMemo, useState } from "react";
import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  BellRing,
  Check,
  FileDown,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { AddonGuard } from "@/components/AddonGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { useAuth } from "@/lib/auth";
import { useFrozen } from "@/hooks/useFrozen";
import { usePagination } from "@/hooks/usePagination";
import { Pagination } from "@/components/ui/AppPagination";
import { formatPhoneDisplay } from "@/lib/phone";
import {
  getCampagne,
  listCampagnePatients,
  removeCampagnePatient,
  updateCampagnePatient,
} from "@/lib/campagnes.functions";
import type { CampagnePatientRow } from "@/lib/campagnes.schemas";
import { createPrescription } from "@/lib/prescriptions.functions";
import { uploadCorrectionAnnexes } from "@/lib/correction-annexes.functions";
import {
  PrescriptionFormBody,
  type PrescriptionFormValues,
} from "@/components/PrescriptionFormBody";
import {
  CampagneWhatsappDialog,
  type WaTarget,
} from "@/components/campagnes/CampagneWhatsappDialog";
import { exportCampagnePatientsPdf } from "@/lib/campagne-export";
import { printCampagneReceipt } from "@/lib/campagne-receipt";
import type { CampagneRow } from "@/lib/campagnes.schemas";
import { ClientSearchAutocomplete } from "@/components/ClientSearchAutocomplete";
import { useEntreprise, type Entreprise } from "@/hooks/useEntreprise";
import { buildSignature } from "@/lib/whatsapp-messages";
import {
  buildCampagneRappelPaiementMessage,
  campagneWaHref,
} from "@/lib/campagne-whatsapp";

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

/** Lien WhatsApp « rappel paiement » pour un patient de campagne. */
function rappelPaiementHref(
  p: CampagnePatientRow,
  campagne: CampagneRow | null | undefined,
  entreprise: Entreprise | null | undefined,
): string | null {
  const message =
    buildCampagneRappelPaiementMessage({
      patientNom: p.client_nom,
      // Montant prédéfini : le prix de consultation de la campagne.
      montant: campagne?.prix_consultation ?? p.montant,
      magasinNom: entreprise?.nom ?? null,
    }) + buildSignature(entreprise ?? null);
  return campagneWaHref(p.client_telephone, message);
}

export const Route = createFileRoute("/dashboard/campagnes/$id")({
  head: () => ({
    meta: [
      { title: "Patients de la campagne — OptiGestion" },
      {
        name: "description",
        content:
          "Liste des patients inscrits à une campagne ophtalmologique : montants, paiements, confirmations et examens.",
      },
      { property: "og:title", content: "Patients de la campagne — OptiGestion" },
      {
        property: "og:description",
        content: "Suivi des patients inscrits à une campagne ophtalmologique.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <AddonGuard addon="campagnes_ophtalmo">
        <CampagnePatientsPage />
      </AddonGuard>
    </RoleGuard>
  ),
});

function Flag({
  on,
  onToggle,
  disabled,
}: {
  on: boolean;
  onToggle: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-opacity disabled:opacity-60 ${
        on ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"
      }`}
    >
      {on ? "Oui" : "Non"}
    </button>
  );
}

function CampagnePatientsPage() {
  const { id } = useParams({ from: "/dashboard/campagnes/$id" });
  const navigate = useNavigate();
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const frozen = useFrozen();
  const qc = useQueryClient();

  const fetchCampagne = useServerFn(getCampagne);
  const { entreprise } = useEntreprise();
  const fetchPatients = useServerFn(listCampagnePatients);
  const doUpdate = useServerFn(updateCampagnePatient);
  const doRemove = useServerFn(removeCampagnePatient);
  const doCreatePrescription = useServerFn(createPrescription);

  const { data: campagne } = useQuery({
    queryKey: ["campagne", id],
    queryFn: () => fetchCampagne({ data: { id } }),
  });
  const { data: patients = [], isLoading } = useQuery({
    queryKey: ["campagne-patients", id],
    queryFn: () => fetchPatients({ data: { campagne_id: id } }),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["campagne-patients", id] });
    qc.invalidateQueries({ queryKey: ["campagnes"] });
    qc.invalidateQueries({ queryKey: ["clients"] });
  };

  const toggleMut = useMutation({
    mutationFn: (p: { id: string; patch: Record<string, unknown> }) =>
      doUpdate({ data: { id: p.id, ...p.patch } as any }),
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message),
  });

  const [deleting, setDeleting] = useState<CampagnePatientRow | null>(null);
  const [correctionTarget, setCorrectionTarget] = useState<CampagnePatientRow | null>(null);

  const removeMut = useMutation({
    mutationFn: (pid: string) => doRemove({ data: { id: pid } }),
    onSuccess: () => {
      toast.success("Inscription supprimée");
      setDeleting(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const correctionMut = useMutation({
    mutationFn: async ({
      patient,
      values,
    }: {
      patient: CampagnePatientRow;
      values: PrescriptionFormValues;
    }) => {
      const { annexes, ...prescription } = values;
      const created = await doCreatePrescription({
        data: { ...prescription, client_id: patient.client_id },
      });

      if (annexes.length > 0 && created?.id) {
        const files = await Promise.all(
          annexes.map(async (file) => ({
            name: file.name,
            type: file.type,
            size: file.size,
            base64: await fileToBase64(file),
          })),
        );
        const uploaded = await uploadCorrectionAnnexes({
          data: { prescriptionId: created.id, files },
        });
        if (uploaded.successCount > 0) {
          toast.success(`${uploaded.successCount} image(s) uploadée(s)`);
        }
        if (uploaded.failedCount > 0) {
          toast.error(`${uploaded.failedCount} image(s) n'ont pas pu être uploadée(s)`);
        }
      }

      await doUpdate({ data: { id: patient.id, examine: true } });
      return patient;
    },
    onSuccess: (patient) => {
      toast.success("Correction ajoutée et patient marqué comme examiné");
      setCorrectionTarget(null);
      invalidate();
      qc.invalidateQueries({ queryKey: ["prescriptions", patient.client_id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const allRows = patients as CampagnePatientRow[];
  const correctionInitial = {
    type: "interne" as const,
    date_prescription:
      (campagne?.date_campagne ?? "") || new Date().toISOString().slice(0, 10),
    correction_par: campagne?.medecin ?? "",
  };

  const [payeFilter, setPayeFilter] = useState<"tous" | "paye" | "non_paye">("tous");
  const [periode, setPeriode] = useState<
    "tous" | "ce_jour" | "cette_semaine" | "ce_mois" | "personnalisee"
  >("tous");
  const [dateDebut, setDateDebut] = useState("");
  const [dateFin, setDateFin] = useState("");
  const [tab, setTab] = useState<"tous" | "a_appeler" | "confirmes">("tous");
  const [search, setSearch] = useState("");
  const [examenFilter, setExamenFilter] = useState<"tous" | "examine" | "non_examine">(
    "tous",
  );
  const [shiftFilter, setShiftFilter] = useState<"tous" | "matin" | "apm" | "aucun">(
    "tous",
  );
  const [waTarget, setWaTarget] = useState<WaTarget | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<CampagnePatientRow | null>(null);
  const [confirmShift, setConfirmShift] = useState<"matin" | "apm">("matin");

  const temporalRange = useMemo<[Date, Date] | null>(() => {
    const today = new Date();
    const end = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      23,
      59,
      59,
      999,
    );
    if (periode === "ce_jour") {
      const start = new Date(today);
      start.setHours(0, 0, 0, 0);
      return [start, end];
    }
    if (periode === "cette_semaine") {
      const start = new Date(today);
      const day = start.getDay();
      start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
      start.setHours(0, 0, 0, 0);
      return [start, end];
    }
    if (periode === "ce_mois") {
      return [new Date(today.getFullYear(), today.getMonth(), 1, 0, 0, 0, 0), end];
    }
    if (periode === "personnalisee") {
      if (!dateDebut || !dateFin) return null;
      const s = new Date(dateDebut + "T00:00:00");
      const e = new Date(dateFin + "T23:59:59.999");
      if (s > e) return null;
      return [s, e];
    }
    return null;
  }, [periode, dateDebut, dateFin]);

  const rows = useMemo(() => {
    let out = allRows;
    if (payeFilter !== "tous") {
      out = out.filter((r) => (payeFilter === "paye" ? r.paye : !r.paye));
    }
    if (examenFilter !== "tous") {
      out = out.filter((r) => (examenFilter === "examine" ? r.examine : !r.examine));
    }
    if (shiftFilter !== "tous") {
      out = out.filter((r) =>
        shiftFilter === "aucun" ? !r.shift : r.shift === shiftFilter,
      );
    }
    if (tab === "a_appeler") out = out.filter((r) => !r.confirme_appele);
    if (tab === "confirmes") out = out.filter((r) => r.confirme_appele);
    const q = search.trim().toLowerCase();
    if (q) {
      out = out.filter(
        (r) =>
          (r.client_nom ?? "").toLowerCase().includes(q) ||
          (r.client_telephone ?? "").replace(/\s/g, "").includes(q.replace(/\s/g, "")),
      );
    }
    if (temporalRange) {
      const [s, e] = temporalRange;
      out = out.filter((r) => {
        const d = new Date(r.created_at);
        return d >= s && d <= e;
      });
    }
    return out;
  }, [allRows, payeFilter, examenFilter, shiftFilter, tab, search, temporalRange]);

  const { page, setPage, pageSize, visible, total, pagerProps } = usePagination(
    rows,
    [payeFilter, examenFilter, shiftFilter, tab, search, temporalRange],
    { pageSize: 10, pageSizeKey: "campagne-patients" },
  );

  const [editing, setEditing] = useState<CampagnePatientRow | null>(null);
  const [editMontant, setEditMontant] = useState("");
  const [editPaye, setEditPaye] = useState(false);

  const editMut = useMutation({
    mutationFn: (p: { id: string; montant: number; paye: boolean }) =>
      doUpdate({ data: { id: p.id, montant: p.montant, paye: p.paye } as any }),
    onSuccess: () => {
      toast.success("Inscription modifiée");
      setEditing(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const stats = {
    inscrits: rows.length,
    examines: rows.filter((r) => r.examine).length,
    payes: rows.filter((r) => r.paye).length,
    attente: rows.filter((r) => !r.examine).length,
    encaisse: rows
      .filter((r) => r.paye)
      .reduce((s, r) => s + Number(r.montant ?? 0), 0),
  };

  const filtersLabel = useMemo(() => {
    const out: string[] = [];
    out.push(
      `Onglet : ${
        tab === "tous" ? "Tous les inscrits" : tab === "a_appeler" ? "À appeler" : "Confirmés"
      }`,
    );
    if (payeFilter !== "tous")
      out.push(`Paiement : ${payeFilter === "paye" ? "Payé" : "Non payé"}`);
    if (examenFilter !== "tous")
      out.push(`Examen : ${examenFilter === "examine" ? "Examiné" : "Non examiné"}`);
    if (shiftFilter !== "tous")
      out.push(
        `Créneau : ${
          shiftFilter === "matin"
            ? "Matin"
            : shiftFilter === "apm"
              ? "Après-midi"
              : "Non défini"
        }`,
      );
    if (periode !== "tous") {
      const lbl: Record<string, string> = {
        ce_jour: "Ce jour",
        cette_semaine: "Cette semaine",
        ce_mois: "Ce mois",
        personnalisee: "Personnalisée",
      };
      const range = temporalRange
        ? ` (du ${temporalRange[0].toLocaleDateString("fr-FR")} au ${temporalRange[1].toLocaleDateString("fr-FR")})`
        : "";
      out.push(`Période : ${lbl[periode] ?? periode.replace(/_/g, " ")}${range}`);
    }
    if (search.trim()) out.push(`Recherche : ${search.trim()}`);
    return out;
  }, [tab, payeFilter, examenFilter, shiftFilter, periode, search, temporalRange]);



  return (
    <DashboardShell
      role={isAdmin ? "admin" : "agent_vente"}
      title={campagne?.nom ?? "Campagne"}
      subtitle="Patients de la campagne"
      accent={isAdmin ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="space-y-6">
      <section className="rounded-lg border border-border bg-card px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
          <BackButton fallback="/dashboard/campagnes" />
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold">
              {campagne?.nom ?? "Campagne"}
            </h2>
            <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              <span>{campagne?.medecin || "Médecin non précisé"}</span>
              <span>·</span>
              <span>{campagne?.date_campagne ? new Date(campagne.date_campagne).toLocaleDateString("fr-FR") : "Date à définir"}</span>
              {campagne?.lieu && <><span>·</span><span>{campagne.lieu}</span></>}
            </p>
          </div>
        </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!campagne || rows.length === 0}
              onClick={() => campagne && void exportCampagnePatientsPdf(campagne, rows, filtersLabel)}
            >
              <FileDown className="mr-2 h-4 w-4" /> Exporter PDF
            </Button>
            {!frozen && campagne && (
              <Button size="sm" onClick={() => navigate({ to: "/dashboard/campagnes/nouveau-patient/$id", params: { id } })}>
                <Plus className="mr-2 h-4 w-4" /> Ajouter patient
              </Button>
            )}
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${allRows.length ? Math.round((allRows.filter((r) => r.examine).length / allRows.length) * 100) : 0}%` }} />
        </div>
        {campagne?.notes && <p className="mt-2 text-xs text-muted-foreground">{campagne.notes}</p>}
      </section>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {[
          {
            lbl: "Total inscrits",
            val: stats.inscrits,
            cls: "text-primary",
          },
          {
            lbl: "Examinés",
            val: stats.examines,
            cls: "text-emerald-600",
          },
          {
            lbl: "Payés",
            val: stats.payes,
            cls: "text-sky-600",
          },
          {
            lbl: "En attente",
            val: stats.attente,
            cls: "text-amber-600",
          },
        ].map((s) => (
          <div key={s.lbl} className="rounded-lg border border-border bg-card px-2 py-2.5 shadow-sm sm:px-4 sm:py-3">
            <p className="text-[10px] font-medium uppercase leading-tight text-muted-foreground sm:text-[11px]">{s.lbl}</p>
            <p className={`mt-1 text-lg font-semibold tabular-nums sm:text-2xl ${s.cls}`}>{s.val}</p>
          </div>
        ))}
      </div>

      <section className="border-b border-border">
        <div className="flex flex-wrap gap-1">
          {([
            { k: "tous", lbl: `Tous les inscrits (${allRows.length})` },
            { k: "a_appeler", lbl: `À appeler (${allRows.filter((r) => !r.confirme_appele).length})` },
            { k: "confirmes", lbl: `Confirmés (${allRows.filter((r) => r.confirme_appele).length})` },
          ] as const).map((t) => (
            <Button key={t.k} type="button" variant="ghost" onClick={() => setTab(t.k)} className={`rounded-none border-b-2 px-3.5 ${tab === t.k ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>
              {t.lbl}
            </Button>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-3 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Paiement</span>
              <div className="flex w-fit items-center gap-1 rounded-md border border-border p-0.5">
                {(["tous", "paye", "non_paye"] as const).map((s) => (
                  <Button
                    key={s}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setPayeFilter(s)}
                    className={`h-7 rounded px-2.5 text-xs ${
                      payeFilter === s
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s === "tous" ? "Tous" : s === "paye" ? "Payé" : "Non payé"}
                  </Button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Examen</span>
              <div className="flex w-fit items-center gap-1 rounded-md border border-border p-0.5">
                {(["tous", "examine", "non_examine"] as const).map((s) => (
                  <Button
                    key={s}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setExamenFilter(s)}
                    className={`h-7 rounded px-2.5 text-xs ${
                      examenFilter === s
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s === "tous" ? "Tous" : s === "examine" ? "Examiné" : "Non examiné"}
                  </Button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Créneau</span>
              <div className="flex w-fit items-center gap-1 rounded-md border border-border p-0.5">
                {(["tous", "matin", "apm", "aucun"] as const).map((s) => (
                  <Button
                    key={s}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShiftFilter(s)}
                    className={`h-7 rounded px-2.5 text-xs ${
                      shiftFilter === s
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s === "tous"
                      ? "Tous"
                      : s === "matin"
                        ? "Matin"
                        : s === "apm"
                          ? "Après-midi"
                          : "Non défini"}
                  </Button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Date d'inscription
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex w-full flex-wrap items-center gap-1 rounded-md border border-border p-0.5 sm:w-fit">
                  {(
                    ["tous", "ce_jour", "cette_semaine", "ce_mois", "personnalisee"] as const
                  ).map((s) => (
                    <Button
                      key={s}
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setPeriode(s)}
                      className={`h-7 rounded px-2.5 text-xs ${
                        periode === s
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {s === "tous"
                        ? "Toutes"
                        : s === "ce_jour"
                          ? "Ce jour"
                          : s === "cette_semaine"
                            ? "Cette semaine"
                            : s === "ce_mois"
                              ? "Ce mois"
                              : "Plage personnalisée"}
                    </Button>
                  ))}
                </div>
                {periode === "personnalisee" && (
                  <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
                    <div className="space-y-1">
                      <span className="text-xs text-muted-foreground">Du</span>
                      <DateField value={dateDebut} onChange={setDateDebut} className="w-full sm:w-44" />
                    </div>
                    <div className="space-y-1">
                      <span className="text-xs text-muted-foreground">Au</span>
                      <DateField value={dateFin} onChange={setDateFin} className="w-full sm:w-44" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
      </section>

      <ClientSearchAutocomplete
        value={search}
        onChange={setSearch}
        suggestions={allRows.map((r) => ({
          label: r.client_nom,
          sub: r.client_telephone ?? null,
        }))}
        placeholder="Rechercher un inscrit par nom ou téléphone…"
        className="max-w-xl"
      />

      {rows.length > 0 && <Pagination {...pagerProps} className="mt-0" />}

      {/* Version mobile : cartes */}
      <div className="space-y-3 lg:hidden">
        {isLoading && (
          <p className="text-center text-sm text-muted-foreground">Chargement…</p>
        )}
        {!isLoading && rows.length === 0 && (
          <Card>
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              Aucun patient inscrit.
            </CardContent>
          </Card>
        )}
        {visible.map((p, i) => (
          <Card key={p.id} className="border-border shadow-sm">
            <CardContent className="space-y-3 p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    className="block w-full truncate text-left text-sm font-semibold text-primary"
                    onClick={() =>
                      navigate({
                        to: "/dashboard/clients/$id",
                        params: { id: p.client_id },
                      })
                    }
                  >
                    {(page - 1) * pageSize + i + 1}. {p.client_nom}
                  </button>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {p.client_telephone ? formatPhoneDisplay(p.client_telephone) : "—"} ·{" "}
                    {new Date(p.created_at).toLocaleDateString("fr-FR")}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {p.montant.toFixed(2)} DH
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    p.confirme_appele
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {p.confirme_appele ? "✓ Confirmé" : "✗ Non confirmé"}
                </span>
                {p.confirme_appele && p.shift && (
                  <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                    {p.shift === "matin" ? "Matin" : "Après-midi"}
                  </span>
                )}
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    p.paye ? "bg-emerald-100 text-emerald-700" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {p.paye ? "Payé" : "Non payé"}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    p.examine ? "bg-sky-100 text-sky-700" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {p.examine ? "Examiné" : "Non examiné"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
                <span className="text-xs text-muted-foreground">Payé</span>
                <Flag
                  on={p.paye}
                  disabled={frozen || toggleMut.isPending}
                  onToggle={() => toggleMut.mutate({ id: p.id, patch: { paye: !p.paye } })}
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
                <span className="text-xs text-muted-foreground">Examiné</span>
                <Switch
                  checked={p.examine}
                  disabled={frozen || toggleMut.isPending}
                  onCheckedChange={(checked) => {
                    if (checked) {
                      setCorrectionTarget(p);
                      return;
                    }
                    toggleMut.mutate({ id: p.id, patch: { examine: false } });
                  }}
                  aria-label={`${p.examine ? "Marquer non examiné" : "Marquer examiné"} — ${p.client_nom}`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                {p.paye && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    title="Imprimer le reçu"
                    onClick={() =>
                      printCampagneReceipt({
                        campagneNom: campagne?.nom ?? "Campagne",
                        clientId: p.client_id,
                        clientNom: p.client_nom,
                        montant: p.montant,
                        datePaiement: new Date(),
                        storeName: entreprise?.nom ?? null,
                      })
                    }
                  >
                    <Receipt className="mr-1.5 h-3.5 w-3.5" /> Reçu
                  </Button>
                )}
                {!frozen && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={toggleMut.isPending}
                    onClick={() => {
                      if (p.confirme_appele) {
                        toggleMut.mutate({
                          id: p.id,
                          patch: { confirme_appele: false, shift: null },
                        });
                        return;
                      }
                      setConfirmShift(p.shift ?? "matin");
                      setConfirmTarget(p);
                    }}
                  >
                    {p.confirme_appele ? (
                      <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                    ) : (
                      <Check className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    {p.confirme_appele ? "Annuler" : "Confirmer"}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-emerald-600"
                  disabled={!p.client_telephone}
                  onClick={() =>
                    setWaTarget({
                      id: p.id,
                      nom: p.client_nom,
                      telephone: p.client_telephone,
                      shift: p.shift,
                    })
                  }
                >
                  <MessageCircle className="mr-1.5 h-3.5 w-3.5" /> WhatsApp
                </Button>
                {rappelPaiementHref(p, campagne, entreprise) && (
                  <Button size="sm" variant="outline" className="h-8 text-amber-600" asChild>
                    <a
                      href={rappelPaiementHref(p, campagne, entreprise)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Rappel : payer le rendez-vous pour le sécuriser"
                    >
                      <BellRing className="mr-1.5 h-3.5 w-3.5" /> Rappel
                    </a>
                  </Button>
                )}
                {p.client_telephone && (
                  <a
                    href={telHref(p.client_telephone)}
                    className="inline-flex h-8 items-center rounded-md border border-border px-2.5 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <Phone className="mr-1.5 h-3.5 w-3.5" /> Appeler
                  </a>
                )}
                {!frozen && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="ml-auto h-8"
                    title="Modifier"
                    onClick={() => {
                      setEditing(p);
                      setEditMontant(String(p.montant));
                      setEditPaye(p.paye);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {!frozen && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-destructive"
                    title="Supprimer"
                    onClick={() => setDeleting(p)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
        {rows.length > 0 && <Pagination {...pagerProps} className="mt-0" />}
      </div>

      <Card className="hidden lg:block">
        <CardContent className="overflow-x-auto p-0">
          <Table className="min-w-[880px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">N°</TableHead>
                <TableHead>Nom client</TableHead>
                <TableHead>Téléphone</TableHead>
                <TableHead>Date inscription</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead>Payé</TableHead>
                <TableHead className="min-w-[230px]">Confirmation &amp; Actions</TableHead>
                <TableHead>Examiné</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-muted-foreground">
                    Chargement…
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-muted-foreground">
                    Aucun patient inscrit.
                  </TableCell>
                </TableRow>
              )}

              {visible.map((p, i) => (
                <TableRow key={p.id}>
                  <TableCell className="text-muted-foreground">
                    {(page - 1) * pageSize + i + 1}
                  </TableCell>
                  <TableCell className="font-medium">
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0 font-medium"
                      onClick={() =>
                        navigate({
                          to: "/dashboard/clients/$id",
                          params: { id: p.client_id },
                        })
                      }
                    >
                      {p.client_nom}
                    </Button>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {p.client_telephone ? formatPhoneDisplay(p.client_telephone) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {new Date(p.created_at).toLocaleDateString("fr-FR")}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {p.montant.toFixed(2)}
                  </TableCell>

                  <TableCell>
                    <Flag
                      on={p.paye}
                      disabled={frozen || toggleMut.isPending}
                      onToggle={() =>
                        toggleMut.mutate({ id: p.id, patch: { paye: !p.paye } })
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          p.confirme_appele
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {p.confirme_appele ? "✓ Confirmé" : "✗ Non confirmé"}
                      </span>
                      {p.confirme_appele && p.shift && (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                          {p.shift === "matin" ? "Matin" : "Après-midi"}
                        </span>
                      )}
                      {!frozen && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2"
                          title={
                            p.confirme_appele
                              ? "Annuler la confirmation"
                              : "Marquer comme confirmé"
                          }
                          disabled={toggleMut.isPending}
                          onClick={() => {
                            if (p.confirme_appele) {
                              toggleMut.mutate({
                                id: p.id,
                                patch: { confirme_appele: false, shift: null },
                              });
                              return;
                            }
                            setConfirmShift(p.shift ?? "matin");
                            setConfirmTarget(p);
                          }}
                        >
                          {p.confirme_appele ? (
                            <RotateCcw className="h-3.5 w-3.5" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-emerald-600"
                        title="Message WhatsApp"
                        disabled={!p.client_telephone}
                        onClick={() =>
                          setWaTarget({
                            id: p.id,
                            nom: p.client_nom,
                            telephone: p.client_telephone,
                            shift: p.shift,
                          })
                        }
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                      </Button>
                      {rappelPaiementHref(p, campagne, entreprise) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-amber-600"
                          title="Rappel : payer le rendez-vous pour le sécuriser"
                          asChild
                        >
                          <a
                            href={rappelPaiementHref(p, campagne, entreprise)!}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <BellRing className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      )}
                      {p.client_telephone && (
                        <a
                          href={telHref(p.client_telephone)}
                          className="inline-flex h-7 items-center rounded-md border border-border px-2 text-muted-foreground hover:text-foreground"
                          title="Appeler"
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </TableCell>

                  <TableCell>
                    <Switch
                      checked={p.examine}
                      disabled={frozen || toggleMut.isPending}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setCorrectionTarget(p);
                          return;
                        }
                        toggleMut.mutate({ id: p.id, patch: { examine: false } });
                      }}
                      aria-label={`${p.examine ? "Marquer non examiné" : "Marquer examiné"} — ${p.client_nom}`}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {p.paye && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          title="Imprimer le reçu"
                          onClick={() =>
                            printCampagneReceipt({
                              campagneNom: campagne?.nom ?? "Campagne",
                              clientId: p.client_id,
                              clientNom: p.client_nom,
                              montant: p.montant,
                              datePaiement: new Date(),
                              storeName: entreprise?.nom ?? null,
                            })
                          }
                        >
                          <Receipt className="mr-1.5 h-3.5 w-3.5" /> Reçu
                        </Button>
                      )}
                      {!frozen && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditing(p);
                            setEditMontant(String(p.montant));
                            setEditPaye(p.paye);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {!frozen && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setDeleting(p)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>

                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {rows.length > 0 && <Pagination {...pagerProps} className="mt-0" />}
      <DeleteConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Supprimer cette inscription ?"
        description={
          deleting
            ? `L'inscription de « ${deleting.client_nom} » à cette campagne sera supprimée. Le client reste dans la base.`
            : undefined
        }
        onConfirm={() => {
          if (deleting) removeMut.mutate(deleting.id);
        }}
      />
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifier l'inscription</DialogTitle>
            <DialogDescription>
              {editing ? `Patient : ${editing.client_nom}` : null}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
              <span className="text-sm font-medium">
                {editPaye ? "Payé" : "Non payé"}
              </span>
              <Switch
                checked={editPaye}
                onCheckedChange={(v) => {
                  setEditPaye(v);
                  if (v) {
                    const def = Number(campagne?.prix_consultation ?? 0);
                    const cur = Number(editMontant);
                    setEditMontant(
                      Number.isFinite(cur) && cur > 0 ? String(cur) : String(def),
                    );
                  } else {
                    setEditMontant("0");
                  }
                }}
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                Montant
              </label>
              <Input
                type="number"
                min={0}
                step="0.01"
                disabled={!editPaye}
                className={!editPaye ? "bg-muted text-muted-foreground" : undefined}
                value={editPaye ? editMontant : "0"}
                onChange={(e) => setEditMontant(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Annuler
            </Button>
            <Button
              disabled={editMut.isPending}
              onClick={() => {
                if (!editing) return;
                const m = editPaye ? Number(editMontant) : 0;
                if (!Number.isFinite(m) || m < 0) {
                  toast.error("Montant invalide");
                  return;
                }
                editMut.mutate({ id: editing.id, montant: m, paye: editPaye });
              }}
            >
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!correctionTarget}
        onOpenChange={(open) => {
          if (!open && !correctionMut.isPending) setCorrectionTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-3xl sm:justify-center">
          <DialogHeader>
            <DialogTitle>Ajouter une correction</DialogTitle>
            <DialogDescription>
              {correctionTarget ? `Patient : ${correctionTarget.client_nom}` : null}
            </DialogDescription>
          </DialogHeader>
          {correctionTarget && (
            <PrescriptionFormBody
              key={correctionTarget.id}
              submitLabel="Créer"
              submitting={correctionMut.isPending}
              initial={correctionInitial}
              stickyFooter
              onCancel={() => setCorrectionTarget(null)}
              onSubmit={(values) =>
                correctionMut.mutateAsync({ patient: correctionTarget, values })
              }
            />
          )}
        </DialogContent>
      </Dialog>
      <CampagneWhatsappDialog
        target={waTarget}
        campagne={campagne ?? null}
        onOpenChange={(o) => !o && setWaTarget(null)}
        onSent={(t, periode) => {
          if (t.id) toggleMut.mutate({ id: t.id, patch: { shift: periode } });
        }}
      />

      <AlertDialog open={!!confirmTarget} onOpenChange={(o) => !o && setConfirmTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmer le rendez-vous</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmTarget
                ? `Choisissez le créneau confirmé pour « ${confirmTarget.client_nom} ».`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex gap-1 rounded-md border border-border p-1">
            {(["matin", "apm"] as const).map((s) => (
              <Button
                key={s}
                type="button"
                variant="ghost"
                onClick={() => setConfirmShift(s)}
                className={`flex-1 rounded px-3 py-2 text-sm font-medium transition-colors ${
                  confirmShift === s
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {s === "matin" ? "Matin" : "Après-midi"}
              </Button>
            ))}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={toggleMut.isPending}
              onClick={() => {
                if (!confirmTarget) return;
                toggleMut.mutate({
                  id: confirmTarget.id,
                  patch: { confirme_appele: true, shift: confirmShift },
                });
                setConfirmTarget(null);
              }}
            >
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </div>
    </DashboardShell>


  );
}
