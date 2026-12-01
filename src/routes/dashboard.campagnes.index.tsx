import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Banknote,
  CalendarDays,
  Eye,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { AddonGuard } from "@/components/AddonGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { CampagneFormDialog, type CampagneFormValues } from "@/components/campagnes/CampagneFormDialog";
import { useAuth } from "@/lib/auth";
import { useFrozen } from "@/hooks/useFrozen";
import {
  createCampagne,
  deleteCampagne,
  listCampagnes,
  updateCampagne,
} from "@/lib/campagnes.functions";
import type { CampagneRow, CampagneStatut } from "@/lib/campagnes.schemas";

export const Route = createFileRoute("/dashboard/campagnes/")({
  head: () => ({
    meta: [
      { title: "Campagnes Ophtalmo — OptiGestion" },
      {
        name: "description",
        content:
          "Gestion des campagnes de dépistage et de consultation ophtalmologique : patients, montants et suivi des examens.",
      },
      { property: "og:title", content: "Campagnes Ophtalmo — OptiGestion" },
      {
        property: "og:description",
        content: "Suivi des campagnes de consultation ophtalmologique et de leurs patients.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <AddonGuard addon="campagnes_ophtalmo">
        <CampagnesPage />
      </AddonGuard>
    </RoleGuard>
  ),
});

const STATUT_BADGE: Record<CampagneStatut, string> = {
  active: "bg-emerald-600 text-white",
  planifiee: "bg-sky-600 text-white",
  cloturee: "bg-slate-500 text-white",
};
const STATUT_LABEL: Record<CampagneStatut, string> = {
  active: "Active",
  planifiee: "Planifiée",
  cloturee: "Clôturée",
};

function CampagnesPage() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const frozen = useFrozen();
  const qc = useQueryClient();

  const fetchAll = useServerFn(listCampagnes);
  const doCreate = useServerFn(createCampagne);
  const doUpdate = useServerFn(updateCampagne);
  const doDelete = useServerFn(deleteCampagne);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CampagneRow | null>(null);
  const [deleting, setDeleting] = useState<CampagneRow | null>(null);

  const { data: campagnes = [], isLoading } = useQuery({
    queryKey: ["campagnes"],
    queryFn: () => fetchAll(),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["campagnes"] });
    qc.invalidateQueries({ queryKey: ["campagne-active"] });
  };

  const saveMut = useMutation({
    mutationFn: async (v: CampagneFormValues) => {
      const payload = {
        nom: v.nom,
        date_campagne: v.date_campagne || null,
        medecin: v.medecin || null,
        lieu: v.lieu || null,
        prix_consultation: v.prix_consultation,
        statut: v.statut,
        notes: v.notes || null,
      };
      if (editing) return doUpdate({ data: { ...payload, id: editing.id } });
      return doCreate({ data: payload });
    },
    onSuccess: () => {
      toast.success(editing ? "Campagne modifiée" : "Campagne créée");
      setFormOpen(false);
      setEditing(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const closeMut = useMutation({
    mutationFn: (c: CampagneRow) =>
      doUpdate({
        data: {
          id: c.id,
          nom: c.nom,
          date_campagne: c.date_campagne,
          medecin: c.medecin,
          lieu: c.lieu,
          prix_consultation: c.prix_consultation,
          statut: "cloturee" as const,
          notes: c.notes,
        },
      }),
    onSuccess: () => {
      toast.success("Campagne clôturée");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reopenMut = useMutation({
    mutationFn: (c: CampagneRow) =>
      doUpdate({
        data: {
          id: c.id,
          nom: c.nom,
          date_campagne: c.date_campagne,
          medecin: c.medecin,
          lieu: c.lieu,
          prix_consultation: c.prix_consultation,
          statut: "active" as const,
          notes: c.notes,
        },
      }),
    onSuccess: () => {
      toast.success("Campagne réactivée");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => doDelete({ data: { id } }),
    onSuccess: () => {
      toast.success("Campagne supprimée");
      setDeleting(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const list = campagnes as CampagneRow[];
  const hasOpen = list.some((c) => c.statut !== "cloturee");
  const latestId = list[0]?.id;

  const stats = useMemo(() => {
    const list = campagnes as CampagneRow[];
    return {
      campagnes: list.length,
      inscrits: list.reduce((s, c) => s + c.nb_patients, 0),
      examines: list.reduce((s, c) => s + c.nb_examines, 0),
      payes: list.reduce((s, c) => s + c.nb_payes, 0),
    };
  }, [campagnes]);

  const statItems = [
    { lbl: "Campagnes", val: stats.campagnes, cls: "text-primary" },
    { lbl: "Total inscrits", val: stats.inscrits, cls: "text-primary" },
    { lbl: "Examinés", val: stats.examines, cls: "text-emerald-600" },
    { lbl: "Payés", val: stats.payes, cls: "text-amber-600" },
  ];

  return (
    <DashboardShell
      role={isAdmin ? "admin" : "agent_vente"}
      title="Campagnes Ophtalmo"
      subtitle="Dépistage et consultations ophtalmologiques"
      accent={isAdmin ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <h2 className="text-base font-semibold">Toutes les campagnes</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Suivi des campagnes et de leurs patients
          </p>
        </div>
        {isAdmin && !frozen && (
          <div className="flex flex-col items-end gap-2">
            <Button
              disabled={hasOpen}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" /> Nouvelle campagne
            </Button>
            {hasOpen && (
              <p className="max-w-[280px] text-right text-[11px] text-muted-foreground">
                Clôturez la campagne en cours avant d'en créer une nouvelle.
              </p>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-4 gap-2">
        {statItems.map((s) => (
          <div key={s.lbl} className="rounded-lg border border-border bg-card px-2 py-2.5 shadow-sm sm:px-4 sm:py-3">
            <p className="text-[10px] font-medium uppercase leading-tight text-muted-foreground sm:text-[11px]">{s.lbl}</p>
            <p className={`mt-1 text-lg font-semibold tabular-nums sm:text-2xl ${s.cls}`}>{s.val}</p>
          </div>
        ))}
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : (campagnes as CampagneRow[]).length === 0 ? (
        <Card className="rounded-lg">
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            <CalendarDays className="mx-auto mb-3 h-10 w-10 opacity-30" />
            Aucune campagne pour le moment.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(campagnes as CampagneRow[]).map((c) => (
            <Card key={c.id} className="flex flex-col rounded-lg border-border shadow-sm">
              <CardContent className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-sm font-semibold leading-snug">{c.nom}</h3>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {c.medecin || "Médecin non précisé"}
                      {c.date_campagne
                        ? ` · ${new Date(c.date_campagne).toLocaleDateString("fr-FR")}`
                        : " · Date à définir"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUT_BADGE[c.statut]}`}
                  >
                    {STATUT_LABEL[c.statut]}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{c.lieu || "Lieu non précisé"}</span>
                  <span className="inline-flex items-center gap-1.5"><Banknote className="h-3.5 w-3.5" />{c.prix_consultation.toFixed(2)} DH</span>
                </div>

                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${c.nb_patients ? Math.round((c.nb_examines / c.nb_patients) * 100) : 0}%` }}
                  />
                </div>

                <div className="mt-3 grid grid-cols-3 divide-x divide-border border-y border-border py-2">
                  {[
                    { label: "Inscrits", value: c.nb_patients, cls: "text-primary" },
                    { label: "Examinés", value: c.nb_examines, cls: "text-emerald-600" },
                    { label: "Payés", value: c.nb_payes, cls: "text-amber-600" },
                  ].map((item) => (
                    <div key={item.label} className="text-center">
                      <p className={`text-lg font-semibold tabular-nums ${item.cls}`}>{item.value}</p>
                      <p className="text-[10px] text-muted-foreground">{item.label}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
                  <Button
                    size="sm"
                    className="h-8"
                    onClick={() =>
                      navigate({
                        to: "/dashboard/campagnes/$id",
                        params: { id: c.id },
                      })
                    }
                  >
                    <Eye className="mr-1.5 h-3.5 w-3.5" /> Voir les patients
                  </Button>
                  {isAdmin && !frozen && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="ml-auto h-8"
                        title="Modifier"
                        onClick={() => {
                          setEditing(c);
                          setFormOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {c.statut === "cloturee" && c.id === latestId && !hasOpen && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          disabled={reopenMut.isPending}
                          onClick={() => reopenMut.mutate(c)}
                        >
                          Réactiver
                        </Button>
                      )}
                      {c.statut !== "cloturee" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          disabled={closeMut.isPending}
                          onClick={() => closeMut.mutate(c)}
                        >
                          Clôturer
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-destructive"
                        title="Supprimer"
                        onClick={() => setDeleting(c)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <CampagneFormDialog
        open={formOpen}
        onOpenChange={(o) => {
          setFormOpen(o);
          if (!o) setEditing(null);
        }}
        initial={
          editing
            ? {
                nom: editing.nom,
                date_campagne: editing.date_campagne ?? "",
                medecin: editing.medecin ?? "",
                lieu: editing.lieu ?? "",
                prix_consultation: editing.prix_consultation,
                statut: editing.statut,
                notes: editing.notes ?? "",
              }
            : undefined
        }
        submitting={saveMut.isPending}
        onSubmit={(v) => saveMut.mutate(v)}
      />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette campagne ?</AlertDialogTitle>
            <AlertDialogDescription>
              « {deleting?.nom} » et ses inscriptions seront supprimées. Les clients
              créés restent dans la base.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleting && delMut.mutate(deleting.id)}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </div>
    </DashboardShell>
  );
}
