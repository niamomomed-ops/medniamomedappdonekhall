import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Search, UserCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  ClientEditFormBody,
  type ClientFormValues,
  type ClientLike,
} from "@/components/ClientEditFormBody";
import {
  PrescriptionFormBody,
  type PrescriptionFormValues,
} from "@/components/PrescriptionFormBody";
import { listClients } from "@/lib/clients.functions";
import { searchClientsForCampagne } from "@/lib/campagnes.functions";
import { formatPhoneDisplay } from "@/lib/phone";

export type AddPatientValues = {
  client: ClientFormValues | null;
  client_id: string | null;
  montant: number;
  paye: boolean;
  confirme_appele: boolean;
  examine: boolean;
  prescription: PrescriptionFormValues | null;
};

export function AddCampagnePatientForm({
  prixConsultation,
  campagneDate,
  medecin,
  submitting,
  preselected,
  onCancel,
  onSubmit,
}: {
  prixConsultation: number;
  campagneDate?: string | null;
  medecin?: string | null;
  submitting: boolean;
  preselected?: { id: string; nom_complet: string; telephone: string | null } | null;
  onCancel: () => void;
  onSubmit: (v: AddPatientValues) => void;
}) {
  const [montant, setMontant] = useState(String(prixConsultation));
  const [paye, setPaye] = useState(true);
  const [confirme, setConfirme] = useState(false);
  const [examine, setExamine] = useState(false);
  const [step, setStep] = useState<"client" | "correction">("client");
  const [clientDraft, setClientDraft] = useState<ClientFormValues | null>(null);
  const [selected, setSelected] = useState<{
    id: string;
    nom_complet: string;
    telephone: string | null;
  } | null>(preselected ?? null);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (preselected) setSelected(preselected);
  }, [preselected]);


  const fetchClients = useServerFn(listClients);
  const doSearch = useServerFn(searchClientsForCampagne);

  const { data: all } = useQuery({
    queryKey: ["clients"],
    queryFn: () => fetchClients(),
  });
  const existing = (all as ClientLike[] | undefined) ?? [];

  const { data: results = [] } = useQuery({
    queryKey: ["campagne-client-search", q],
    queryFn: () => doSearch({ data: { q } }),
    enabled: q.trim().length >= 2 && !selected,
  });

  const montantNum = (() => {
    const m = parseFloat(montant.replace(",", "."));
    return Number.isFinite(m) ? m : 0;
  })();

  const today = new Date().toISOString().slice(0, 10);
  const prescriptionInitial = {
    type: "interne" as const,
    date_prescription: (campagneDate ?? "") || today,
    correction_par: medecin ?? "",
  };

  const submit = (client: ClientFormValues | null, p: PrescriptionFormValues | null) =>
    onSubmit({
      client,
      client_id: selected?.id ?? null,
      montant: montantNum,
      paye,
      confirme_appele: confirme,
      examine,
      prescription: p,
    });

  if (step === "correction") {
    return (
      <Card className="max-w-3xl lg:max-w-6xl">
        <CardContent className="p-4 sm:p-6">
          <PrescriptionFormBody
            submitLabel="Ajouter le patient"
            submitting={submitting}
            initial={prescriptionInitial}
            onCancel={() => setStep("client")}
            onSubmit={async (p) => {
              if (!selected && !clientDraft) return;
              submit(clientDraft, p);
            }}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="max-w-3xl lg:max-w-6xl">
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="space-y-2">
            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Patient existant (inscription à une campagne supplémentaire)
            </Label>
            {selected ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <UserCheck className="h-4 w-4 text-emerald-600" />
                  {selected.nom_complet}
                  {selected.telephone && (
                    <span className="text-muted-foreground">
                      · {formatPhoneDisplay(selected.telephone)}
                    </span>
                  )}
                </span>
                <Button variant="outline" size="sm" onClick={() => setSelected(null)}>
                  Changer
                </Button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    placeholder="Rechercher par nom ou téléphone…"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </div>
                {q.trim().length >= 2 && (
                  <div className="divide-y rounded-lg border border-border">
                    {(results as any[]).length === 0 ? (
                      <p className="p-3 text-sm text-muted-foreground">
                        Aucun patient trouvé — remplissez le formulaire ci-dessous.
                      </p>
                    ) : (
                      (results as any[]).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className="flex w-full items-center justify-between gap-2 p-3 text-left text-sm hover:bg-muted/50"
                          onClick={() => {
                            setSelected(r);
                            setQ("");
                          }}
                        >
                          <span className="font-medium">{r.nom_complet}</span>
                          <span className="text-muted-foreground">
                            {r.telephone ? formatPhoneDisplay(r.telephone) : "—"}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="space-y-3 rounded-lg border border-border p-3">
            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Inscription campagne
            </Label>
            <div className="space-y-1.5">
              <Label htmlFor="cp-montant">Montant</Label>
              <Input
                id="cp-montant"
                inputMode="decimal"
                value={montant}
                onChange={(e) => setMontant(e.target.value.replace(/[^\d.,]/g, ""))}
              />
            </div>
            {[
              { id: "cp-paye", lbl: "Payé", v: paye, set: setPaye },
              {
                id: "cp-confirme",
                lbl: "Confirmé / Appelé",
                v: confirme,
                set: setConfirme,
              },
              { id: "cp-examine", lbl: "Examiné", v: examine, set: setExamine },
            ].map((f) => (
              <div key={f.id} className="flex items-center justify-between">
                <Label htmlFor={f.id}>{f.lbl}</Label>
                <Switch id={f.id} checked={f.v} onCheckedChange={f.set} />
              </div>
            ))}
            {examine && (
              <p className="text-xs text-muted-foreground">
                La correction sera saisie à l'étape suivante.
              </p>
            )}
          </div>

          {selected ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={onCancel} disabled={submitting}>
                Annuler
              </Button>
              <Button
                disabled={submitting}
                onClick={() => {
                  if (examine) {
                    setStep("correction");
                    return;
                  }
                  submit(null, null);
                }}
              >
                {examine ? "Suivant : correction" : "Inscrire le patient"}
              </Button>
            </div>
          ) : (
            <ClientEditFormBody
              initial={clientDraft ? (clientDraft as Partial<ClientLike>) : {}}
              existing={existing}
              submitting={submitting}
              submitLabel={examine ? "Suivant : correction" : "Ajouter"}
              onCancel={onCancel}
              onSubmit={async (v) => {
                if (examine) {
                  setClientDraft(v);
                  setStep("correction");
                  return;
                }
                submit(v, null);
              }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
