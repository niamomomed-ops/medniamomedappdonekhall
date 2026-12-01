import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save, AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DateField } from "@/components/ui/date-field";
import { Switch } from "@/components/ui/switch";

import { CorrectionInput } from "@/components/CorrectionInput";
import { EpHpInput } from "@/components/EpHpInput";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listFournisseursForSelect } from "@/lib/fournisseurs.functions";
import { updateCommandeInfos } from "@/lib/commandes.functions";
import { TYPE_LABELS } from "@/lib/commande-labels";

const TYPES = ["vision_loin", "vision_pres", "double_foyer", "progressif", "lentilles"] as const;

function addSphere(baseVL: string, addition: string): string {
  if (baseVL === "" || baseVL === null || baseVL === undefined) return "";
  const b = parseFloat(baseVL.replace(/^\+/, ""));
  if (Number.isNaN(b)) return baseVL;
  const a = addition === "" ? 0 : parseFloat(addition.replace(/^\+/, ""));
  if (Number.isNaN(a)) return baseVL;
  const r = b + a;
  const t = r.toFixed(2);
  return r > 0 ? `+${t}` : t;
}
function subSphere(displayed: string, addition: string): string {
  if (displayed === "") return "";
  const d = parseFloat(displayed.replace(/^\+/, ""));
  if (Number.isNaN(d)) return displayed;
  const a = addition === "" ? 0 : parseFloat(addition.replace(/^\+/, ""));
  if (Number.isNaN(a)) return displayed;
  const r = d - a;
  const t = r.toFixed(2);
  return r > 0 ? `+${t}` : t;
}


function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function NumInput({
  value,
  onChange,
  min,
  signed,
  step,
}: {
  value: string;
  onChange: (v: string) => void;
  min?: number;
  signed?: boolean;
  step?: number;
}) {
  return (
    <CorrectionInput
      value={value}
      onChange={onChange}
      min={min}
      step={step}
      allowNegative={min === undefined || min < 0}
      showPositiveSign={signed}
    />
  );
}

export function EditCommandeInfosDialog({
  open,
  onOpenChange,
  commande,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  commande: any;
}) {
  const qc = useQueryClient();
  const fetchFournisseurs = useServerFn(listFournisseursForSelect);
  const doUpdate = useServerFn(updateCommandeInfos);

  const { data: fournisseurs } = useQuery({
    queryKey: ["fournisseurs-select"],
    queryFn: () => fetchFournisseurs(),
    enabled: open,
  });

  
  const dateCommandeStr = useMemo(() => {
    const raw = commande?.date_commande ?? commande?.created_at ?? null;
    if (!raw) return null;
    return String(raw).slice(0, 10);
  }, [commande?.date_commande, commande?.created_at]);
  const s = (v: any) => (v === null || v === undefined ? "" : String(v));

  const [type, setType] = useState<(typeof TYPES)[number] | "">("");
  const [dateLivraison, setDateLivraison] = useState("");
  
  const [fournisseurId, setFournisseurId] = useState("");
  const [montureSource, setMontureSource] = useState<"" | "boutique" | "donnee">("");
  const [montureMarque, setMontureMarque] = useState("");
  const [montureClientProvided, setMontureClientProvided] = useState(false);
  const [typeVerres, setTypeVerres] = useState("");
  const [verreCommandePar, setVerreCommandePar] = useState("");
  const [lentilles, setLentilles] = useState("");
  const [lentilleType, setLentilleType] = useState<"origine" | "spherique">("origine");
  const [notes, setNotes] = useState("");
  const [urgent, setUrgent] = useState(false);

  const [odSphere, setOdSphere] = useState("");
  const [odCylinder, setOdCylinder] = useState("");
  const [odAxe, setOdAxe] = useState("");
  const [odAddition, setOdAddition] = useState("");
  const [ogSphere, setOgSphere] = useState("");
  const [ogCylinder, setOgCylinder] = useState("");
  const [ogAxe, setOgAxe] = useState("");
  const [ogAddition, setOgAddition] = useState("");
  // Base "Vision de loin" — référence pour le recalcul VP = VL + Add.
  const [odSphereBaseVL, setOdSphereBaseVL] = useState("");
  const [ogSphereBaseVL, setOgSphereBaseVL] = useState("");


  // Progressive
  const [epOd, setEpOd] = useState("");
  const [epOg, setEpOg] = useState("");
  const [hpOd, setHpOd] = useState("");
  const [hpOg, setHpOg] = useState("");
  const [grandDia, setGrandDia] = useState("");
  const [hauteurCal, setHauteurCal] = useState("");
  const [pont, setPont] = useState("");

  // Prefill from commande on open
  useEffect(() => {
    if (!open || !commande) return;
    const prescription = commande.prescriptions ?? null;
    const snapshotOrPrescription = (key: string, fallbackAllowed: boolean) => {
      const value = commande[key];
      if (value !== null && value !== undefined) return s(value);
      return fallbackAllowed ? s(prescription?.[key]) : "";
    };
    const signed = (v: string) => {
      if (v === "") return "";
      const n = Number(v.replace(/^\+/, ""));
      if (!Number.isFinite(n)) return v;
      const t = n.toFixed(2);
      return n > 0 ? `+${t}` : t;
    };
    setType((commande.type as any) ?? "");
    setDateLivraison(s(commande.date_livraison));
    setFournisseurId(s(commande.fournisseur_id));
    setMontureSource((commande.monture_source as any) ?? "");
    setMontureMarque(s(commande.monture_marque));
    setMontureClientProvided(Boolean(commande.monture_client_provided));
    setTypeVerres(s(commande.type_verres));
    setVerreCommandePar(s(commande.verre_commande_par));
    setLentilles(s(commande.lentilles));
    setLentilleType((commande.lentille_type as any) ?? "origine");
    setNotes(s(commande.notes));
    setUrgent(Boolean(commande.urgent));
    // Base VL : si la commande est en VP, on déduit la sphère VL = sphère affichée − addition
    const odS = signed(snapshotOrPrescription("od_sphere", true));
    const ogS = signed(snapshotOrPrescription("og_sphere", true));
    const odA = signed(snapshotOrPrescription("od_addition", true));
    const ogA = signed(snapshotOrPrescription("og_addition", true));
    setOdSphere(odS);
    setOdCylinder(signed(snapshotOrPrescription("od_cylinder", true)));
    setOdAxe(snapshotOrPrescription("od_axe", true));
    setOdAddition(odA);
    setOgSphere(ogS);
    setOgCylinder(signed(snapshotOrPrescription("og_cylinder", true)));
    setOgAxe(snapshotOrPrescription("og_axe", true));
    setOgAddition(ogA);
    setOdSphereBaseVL(commande.type === "vision_pres" ? subSphere(odS, odA) : odS);
    setOgSphereBaseVL(commande.type === "vision_pres" ? subSphere(ogS, ogA) : ogS);

    const p = commande.progressive ?? {};
    const cli = commande.clients ?? {};
    setEpOd(cli.ep_od != null ? String(cli.ep_od) : "0");
    setEpOg(cli.ep_og != null ? String(cli.ep_og) : "0");
    setHpOd(s(p.hauteur_pupillaire_od));
    setHpOg(s(p.hauteur_pupillaire_og));
    setGrandDia(s(p.grand_diametre));
    setHauteurCal(s(p.hauteur_calibre));
    setPont(s(p.pont));
  }, [open, commande]);

  // Recalcul automatique VL ↔ VP : sphère affichée = base VL + addition
  useEffect(() => {
    if (type === "vision_pres") {
      setOdSphere(addSphere(odSphereBaseVL, odAddition));
      setOgSphere(addSphere(ogSphereBaseVL, ogAddition));
    } else if (type === "vision_loin") {
      setOdSphere(odSphereBaseVL);
      setOgSphere(ogSphereBaseVL);
    }
  }, [type, odAddition, ogAddition, odSphereBaseVL, ogSphereBaseVL]);

  // Édition manuelle de la sphère : on met à jour la base VL pour cohérence
  const handleOdSphereChange = (v: string) => {
    setOdSphere(v);
    setOdSphereBaseVL(type === "vision_pres" ? subSphere(v, odAddition) : v);
  };
  const handleOgSphereChange = (v: string) => {
    setOgSphere(v);
    setOgSphereBaseVL(type === "vision_pres" ? subSphere(v, ogAddition) : v);
  };

  const eyes = (commande?.eyes_ordered ?? "both") as "both" | "od" | "og";
  const showOD = eyes !== "og";
  const showOG = eyes !== "od";
  const showAddition = type === "progressif" || type === "double_foyer" || type === "vision_pres";
  const isLentilles = type === "lentilles";


  const mut = useMutation({
    mutationFn: () => {
      const toNum = (v: string) => (v === "" ? null : parseFloat(v));
      const toInt = (v: string) => (v === "" ? null : parseInt(v, 10));
      const payload: any = {
        id: commande.id,
        type,
        date_livraison: dateLivraison || null,
        fournisseur_id: fournisseurId || null,
        monture_source: isLentilles ? null : montureSource || null,
        monture_marque:
          !isLentilles && montureSource === "boutique" ? montureMarque || null : null,
        monture_client_provided:
          !isLentilles && montureSource === "donnee" ? montureClientProvided : null,
        type_verres: isLentilles ? null : typeVerres || null,
        verre_commande_par: verreCommandePar.trim() ? verreCommandePar.trim() : null,
        lentilles: isLentilles ? lentilles || null : null,
        lentille_type: isLentilles ? lentilleType : null,
        notes: notes.trim() ? notes.trim() : null,
        urgent,
        od_sphere: toNum(odSphere),
        od_cylinder: isLentilles && lentilleType === "spherique" ? null : toNum(odCylinder),
        od_axe: isLentilles && lentilleType === "spherique"
          ? null
          : ((toNum(odCylinder) ?? 0) === 0 ? 0 : toInt(odAxe)),
        od_addition: isLentilles ? null : toNum(odAddition),
        og_sphere: toNum(ogSphere),
        og_cylinder: isLentilles && lentilleType === "spherique" ? null : toNum(ogCylinder),
        og_axe: isLentilles && lentilleType === "spherique"
          ? null
          : ((toNum(ogCylinder) ?? 0) === 0 ? 0 : toInt(ogAxe)),
        og_addition: isLentilles ? null : toNum(ogAddition),

        progressive:
          type === "progressif"
            ? {
                ecart_pupillaire_od: toNum(epOd),
                ecart_pupillaire_og: toNum(epOg),
                hauteur_pupillaire_od: toNum(hpOd),
                hauteur_pupillaire_og: toNum(hpOg),
                grand_diametre: toNum(grandDia),
                hauteur_calibre: toNum(hauteurCal),
                pont: toNum(pont),
              }
            : type === "vision_loin" || type === "vision_pres" || type === "double_foyer"
              ? {
                  ecart_pupillaire_od: toNum(epOd),
                  ecart_pupillaire_og: toNum(epOg),
                  hauteur_pupillaire_od: toNum(hpOd),
                  hauteur_pupillaire_og: toNum(hpOg),
                  grand_diametre: null,
                  hauteur_calibre: null,
                  pont: null,
                }
              : null,
      };
      return doUpdate({ data: payload });
    },
    onSuccess: (res: any) => {
      if (res?.changed === 0) {
        toast.info("Aucune modification");
      } else {
        toast.success("Commande modifiée");
      }
      qc.invalidateQueries({ queryKey: ["commande", commande.id] });
      qc.invalidateQueries({ queryKey: ["commandes"] });
      qc.invalidateQueries({ queryKey: ["client"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = () => {
    if (!type) {
      toast.error("Type obligatoire");
      return;
    }
    if (!dateLivraison) {
      toast.error("Date de livraison obligatoire");
      return;
    }
    if (dateCommandeStr && dateLivraison < dateCommandeStr) {
      toast.error("La date de livraison ne peut pas être antérieure à la date de commande");
      return;
    }
    if (!isLentilles && !montureSource) {
      toast.error("Sélectionnez la source de la monture");
      return;
    }
    if (!isLentilles && !typeVerres.trim()) {
      toast.error("Type de verre obligatoire");
      return;
    }
    if (isLentilles && !lentilles.trim()) {
      toast.error("Modèle / référence des lentilles obligatoire");
      return;
    }
    mut.mutate();
  };

  const numero = commande?.numero_commande ?? "—";
  const clientName = commande?.clients?.nom_complet ?? "—";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle>
            Modification commande {numero} du client {clientName}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 pb-4">
          {/* Type & date de livraison en premier */}
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Type *">
              <Select value={type || undefined} onValueChange={(v) => setType(v as any)}>
                <SelectTrigger>
                  <SelectValue placeholder="-- Sélectionner --" />
                </SelectTrigger>
                <SelectContent>
                  {TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Date de livraison *">
              <DateField
                value={dateLivraison}
                onChange={setDateLivraison}
                min={dateCommandeStr ?? undefined}
              />
            </Field>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className={`mt-0.5 h-5 w-5 ${urgent ? "text-red-600" : "text-muted-foreground"}`}
              />
              <div>
                <p className="text-sm font-medium">Commande urgente</p>
                <p className="text-xs text-muted-foreground">Marquer cette commande comme prioritaire</p>
              </div>
            </div>
            <Switch checked={urgent} onCheckedChange={setUrgent} aria-label="Commande urgente" />
          </div>


          {/* Correction */}
          {type && (
            <div className="rounded-lg border border-border p-4">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Correction
              </h3>

              {isLentilles && (
                <div className="mb-3">
                  <Field label="Type de lentille">
                    <div className="inline-flex rounded-md border border-border bg-background p-1">
                      <button
                        type="button"
                        onClick={() => setLentilleType("origine")}
                        className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                          lentilleType === "origine"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Origine
                      </button>
                      <button
                        type="button"
                        onClick={() => setLentilleType("spherique")}
                        className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                          lentilleType === "spherique"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Sphérique
                      </button>
                    </div>
                  </Field>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                {showOD && (
                  <div className="space-y-3 rounded border border-border p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Œil droit (OD)
                    </p>
                    <div className="grid grid-cols-1 gap-3">
                      <Field label="Sphère">
                        <NumInput value={odSphere} onChange={handleOdSphereChange} signed />
                      </Field>
                      {!(isLentilles && lentilleType === "spherique") && (
                        <>
                          <Field label="Cylindre">
                            <NumInput value={odCylinder} onChange={(v) => { setOdCylinder(v); }} signed />
                          </Field>
                          <Field label="Axe">
                            <CorrectionInput
                              value={odAxe}
                              onChange={setOdAxe}
                              step={1}
                              decimals={0}
                              min={0}
                              max={180}
                              allowNegative={false}
                              disabled={(() => { const n = parseFloat(odCylinder.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })()}
                            />
                          </Field>
                        </>
                      )}
                      {!isLentilles && showAddition && (
                        <Field label="Addition">
                          <NumInput value={odAddition} onChange={setOdAddition} min={0} signed step={0.5} />
                        </Field>
                      )}
                    </div>
                  </div>
                )}
                {showOG && (
                  <div className="space-y-3 rounded border border-border p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Œil gauche (OG)
                    </p>
                    <div className="grid grid-cols-1 gap-3">
                      <Field label="Sphère">
                        <NumInput value={ogSphere} onChange={handleOgSphereChange} signed />
                      </Field>
                      {!(isLentilles && lentilleType === "spherique") && (
                        <>
                          <Field label="Cylindre">
                            <NumInput value={ogCylinder} onChange={(v) => { setOgCylinder(v); }} signed />
                          </Field>
                          <Field label="Axe">
                            <CorrectionInput
                              value={ogAxe}
                              onChange={setOgAxe}
                              step={1}
                              decimals={0}
                              min={0}
                              max={180}
                              allowNegative={false}
                              disabled={(() => { const n = parseFloat(ogCylinder.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })()}
                            />
                          </Field>
                        </>
                      )}
                      {!isLentilles && showAddition && (
                        <Field label="Addition">
                          <NumInput value={ogAddition} onChange={setOgAddition} min={0} signed step={0.5} />
                        </Field>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {(type === "vision_loin" || type === "vision_pres" || type === "double_foyer") && (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <Field label="EP OD (mm)">
                    <EpHpInput value={epOd} onChange={setEpOd} />
                  </Field>
                  <Field label="EP OG (mm)">
                    <EpHpInput value={epOg} onChange={setEpOg} />
                  </Field>
                  <Field label="HP OD (mm)">
                    <EpHpInput value={hpOd} onChange={setHpOd} />
                  </Field>
                  <Field label="HP OG (mm)">
                    <EpHpInput value={hpOg} onChange={setHpOg} />
                  </Field>
                </div>
              )}
              {type === "progressif" && (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <Field label="EP OD (mm)">
                    <EpHpInput value={epOd} onChange={setEpOd} />
                  </Field>
                  <Field label="EP OG (mm)">
                    <EpHpInput value={epOg} onChange={setEpOg} />
                  </Field>
                  <Field label="HP OD (mm)">
                    <EpHpInput value={hpOd} onChange={setHpOd} />
                  </Field>
                  <Field label="HP OG (mm)">
                    <EpHpInput value={hpOg} onChange={setHpOg} />
                  </Field>
                  <Field label="Grand diamètre (mm)">
                    <NumInput value={grandDia} onChange={setGrandDia} min={0} />
                  </Field>
                  <Field label="Hauteur calibre (mm)">
                    <NumInput value={hauteurCal} onChange={setHauteurCal} min={0} />
                  </Field>
                  <Field label="Pont (mm)">
                    <NumInput value={pont} onChange={setPont} min={0} />
                  </Field>
                </div>
              )}
            </div>
          )}

          {/* Fournisseur */}
          <Field label="Fournisseur">
            <Select value={fournisseurId || undefined} onValueChange={setFournisseurId}>
              <SelectTrigger>
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {((fournisseurs as any[]) ?? []).map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.nom}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {/* Monture & verres — recopie du style "ajouter commande" */}
          {!isLentilles && (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Monture (source) *">
                <Select
                  value={montureSource || undefined}
                  onValueChange={(v) => setMontureSource(v as any)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="-- Sélectionner --" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="boutique">Boutique</SelectItem>
                    <SelectItem value="donnee">Donnée par le client</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              {montureSource === "boutique" ? (
                <Field label="Marque de la monture">
                  <Input
                    value={montureMarque}
                    onChange={(e) => setMontureMarque(e.target.value)}
                    placeholder="Ex: Ray-Ban, Oakley…"
                  />
                </Field>
              ) : montureSource === "donnee" ? (
                <Field label="Statut monture client">
                  <div className="inline-flex rounded-md border border-border bg-background p-1">
                    <button
                      type="button"
                      onClick={() => setMontureClientProvided(true)}
                      className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                        montureClientProvided
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Fournie
                    </button>
                    <button
                      type="button"
                      onClick={() => setMontureClientProvided(false)}
                      className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                        !montureClientProvided
                          ? "bg-amber-500 text-white"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Non fournie
                    </button>
                  </div>
                </Field>
              ) : (
                <div />
              )}

              <Field label="Type de verre *">
                <Input
                  value={typeVerres}
                  onChange={(e) => setTypeVerres(e.target.value)}
                  placeholder="Ex: Anti-reflet, Photochromique…"
                />
              </Field>

              <Field label="Verre commandé par">
                <Input
                  value={verreCommandePar}
                  onChange={(e) => setVerreCommandePar(e.target.value)}
                  placeholder="Nom de la personne"
                  maxLength={255}
                />
              </Field>
            </div>
          )}

          {isLentilles && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Modèle / référence des lentilles *">
                <Input
                  value={lentilles}
                  onChange={(e) => setLentilles(e.target.value)}
                  placeholder="Référence / modèle"
                />
              </Field>

              <Field label="Lentilles commandées par">
                <Input
                  value={verreCommandePar}
                  onChange={(e) => setVerreCommandePar(e.target.value)}
                  placeholder="Nom de la personne"
                  maxLength={255}
                />
              </Field>
            </div>
          )}

          <Field label="Notes">
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observations, remarques…"
              maxLength={2000}
              rows={3}
            />
          </Field>
        </div>

        <DialogFooter className="sticky bottom-0 border-t border-border bg-background px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button onClick={submit} disabled={mut.isPending}>
            <Save className="mr-2 h-4 w-4" />
            {mut.isPending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
