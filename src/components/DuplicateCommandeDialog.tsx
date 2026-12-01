import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, ChevronDown } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DateField } from "@/components/ui/date-field";
import { EpHpInput } from "@/components/EpHpInput";
import { CorrectionInput } from "@/components/CorrectionInput";
import { useT } from "@/lib/i18n";
import { TYPE_LABELS } from "@/lib/commande-labels";
import { suggestedDeliveryDate } from "@/lib/delivery-date";
import {
  ConfirmCodeField,
  randomConfirmCode,
} from "@/components/ConfirmCodeField";
import {
  createCommande,
  getCommande,
  isCaisseOpen,
} from "@/lib/commandes.functions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commandeId: string | null;
  clientNom?: string | null;
  onDuplicated?: (newId: string) => void;
};

export function DuplicateCommandeDialog({
  open,
  onOpenChange,
  commandeId,
  clientNom,
  onDuplicated,
}: Props) {
  const t = useT();
  const qc = useQueryClient();
  const fetchOne = useServerFn(getCommande);
  const fetchCaisse = useServerFn(isCaisseOpen);
  const doCreate = useServerFn(createCommande);

  const { data: src } = useQuery({
    queryKey: ["commande", commandeId],
    queryFn: () => fetchOne({ data: { id: commandeId as string } }),
    enabled: Boolean(commandeId && open),
  });
  const { data: openCaisse } = useQuery({
    queryKey: ["caisse-open-status"],
    queryFn: () => fetchCaisse(),
    enabled: open,
  });

  const [montureSource, setMontureSource] = useState<"" | "boutique" | "donnee">("");
  const [montant, setMontant] = useState("0");
  const [avance, setAvance] = useState("0");
  const [gratuit, setGratuit] = useState(false);
  const [dateLivraison, setDateLivraison] = useState("");
  const [confirmValid, setConfirmValid] = useState(false);
  const fallbackCode = useMemo(() => randomConfirmCode(), []);

  // Écarts pupillaires (VL/VP/DF)
  const [ecartsOpen, setEcartsOpen] = useState(false);
  const [reuseEcarts, setReuseEcarts] = useState(false);
  const [epOd, setEpOd] = useState("");
  const [epOg, setEpOg] = useState("");
  const [hpOd, setHpOd] = useState("");
  const [hpOg, setHpOg] = useState("");

  // Mesures progressif
  const [reuseProgressive, setReuseProgressive] = useState(false);
  const [grandDia, setGrandDia] = useState("");
  const [hauteurCal, setHauteurCal] = useState("");
  const [pont, setPont] = useState("");

  // Prefill from source when it loads.
  useEffect(() => {
    if (!open) return;
    const s: any = src;
    if (!s) return;
    // Radio must start unselected — force user to reconfirm.
    setMontureSource("");
    setMontant("");
    setAvance("0");
    setGratuit(false);
    // Prefill delivery date from the source order.
    // La date de livraison n'est pas héritée : suggestion recalculée selon le type.
    setDateLivraison(suggestedDeliveryDate((s.type as any) ?? ""));
    setConfirmValid(false);
    const s2 = (v: any) => (v === null || v === undefined ? "" : String(v));
    setReuseEcarts(false);
    setEcartsOpen(false);
    // EP OD/OG toujours prérempli depuis la fiche client
    setEpOd(s2(s.clients?.ep_od));
    setEpOg(s2(s.clients?.ep_og));
    setHpOd("");
    setHpOg("");
    setReuseProgressive(false);
    setGrandDia("");
    setHauteurCal("");
    setPont("");
  }, [src, open]);

  useEffect(() => {
    const s: any = src;
    if (!s) return;
    const s2 = (v: any) => (v === null || v === undefined ? "" : String(v));
    if (reuseEcarts) {
      setEpOd(s2(s.progressive?.ecart_pupillaire_od));
      setEpOg(s2(s.progressive?.ecart_pupillaire_og));
      setHpOd(s2(s.progressive?.hauteur_pupillaire_od));
      setHpOg(s2(s.progressive?.hauteur_pupillaire_og));
      setEcartsOpen(true);
    } else {
      // EP viennent du client, HP remis à vide
      setEpOd(s2(s.clients?.ep_od));
      setEpOg(s2(s.clients?.ep_og));
      setHpOd("");
      setHpOg("");
    }
  }, [reuseEcarts, src]);

  useEffect(() => {
    const s: any = src;
    if (!s) return;
    const s2 = (v: any) => (v === null || v === undefined ? "" : String(v));
    if (reuseProgressive) {
      setEpOd(s2(s.progressive?.ecart_pupillaire_od));
      setEpOg(s2(s.progressive?.ecart_pupillaire_og));
      setHpOd(s2(s.progressive?.hauteur_pupillaire_od));
      setHpOg(s2(s.progressive?.hauteur_pupillaire_og));
      setGrandDia(s2(s.progressive?.grand_diametre));
      setHauteurCal(s2(s.progressive?.hauteur_calibre));
      setPont(s2(s.progressive?.pont));
    } else {
      setEpOd(s2(s.clients?.ep_od));
      setEpOg(s2(s.clients?.ep_og));
      setHpOd("");
      setHpOg("");
      setGrandDia("");
      setHauteurCal("");
      setPont("");
    }
  }, [reuseProgressive, src]);

  const reste = useMemo(() => {
    const m = parseFloat(montant) || 0;
    const a = parseFloat(avance) || 0;
    return (m - a).toFixed(2);
  }, [montant, avance]);

  const isLentilles = (src as any)?.type === "lentilles";
  const isProgressif = (src as any)?.type === "progressif";
  const hasEcarts =
    (src as any)?.type === "vision_loin" ||
    (src as any)?.type === "vision_pres" ||
    (src as any)?.type === "double_foyer";
  const srcType = (src as any)?.type as string | undefined;
  const typeLabel = srcType ? TYPE_LABELS[srcType] ?? srcType : "";
  const typeChipClass = isLentilles
    ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30"
    : isProgressif
      ? "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30"
      : "bg-primary/15 text-primary border-primary/30";

  const minLivraison = useMemo(() => {
    const d = new Date();
    if (isProgressif) d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  }, [isProgressif]);

  const mut = useMutation({
    mutationFn: async () => {
      const s: any = src;
      if (!s) throw new Error("Source introuvable");
      const m = parseFloat(montant) || 0;
      const a = parseFloat(avance) || 0;
      if (m < 0) throw new Error(t("dup.err_montant"));
      if (a > m + 0.001) throw new Error(t("dup.err_avance"));
      if (!dateLivraison) throw new Error(t("dup.err_date"));
      if (dateLivraison < minLivraison)
        throw new Error(isProgressif ? t("dup.err_date_prog") : t("dup.err_date"));
      if (!isLentilles && !montureSource)
        throw new Error(t("dup.err_monture_source"));

      const today = new Date().toISOString().slice(0, 10);
      const toNum = (v: string) => {
        const t = String(v).trim();
        if (t === "") return null;
        const n = parseFloat(t.replace(",", "."));
        return Number.isFinite(n) ? n : null;
      };
      const payload: any = {
        client_id: s.client_id,
        prescription_id: s.prescription_id ?? null,
        fournisseur_id: s.fournisseur_id ?? null,
        type: s.type,
        date_livraison: dateLivraison,
        date_commande: today,
        montant: m,
        avance: a,
        monture_source: isLentilles ? null : montureSource || null,
        monture_marque:
          !isLentilles && montureSource === "boutique"
            ? s.monture_marque ?? null
            : null,
        monture_client_provided:
          !isLentilles && montureSource === "donnee"
            ? true
            : null,
        type_verres: s.type_verres ?? null,
        lentilles: isLentilles ? s.lentilles ?? null : null,
        quantite: Number(s.quantite) || 1,
        notes: s.notes ?? null,
        urgent: Boolean(s.urgent),
        od_sphere: s.od_sphere,
        od_cylinder: s.od_cylinder,
        od_axe: s.od_axe,
        od_addition: isLentilles ? null : s.od_addition,
        og_sphere: s.og_sphere,
        og_cylinder: s.og_cylinder,
        og_axe: s.og_axe,
        og_addition: isLentilles ? null : s.og_addition,
        eyes_ordered: s.eyes_ordered ?? "both",
        lentille_type: isLentilles ? s.lentille_type ?? "origine" : null,
        based_on_id: s.id,
      };
      if (isProgressif) {
        payload.progressive = {
          ecart_pupillaire_od: toNum(epOd),
          ecart_pupillaire_og: toNum(epOg),
          hauteur_pupillaire_od: toNum(hpOd),
          hauteur_pupillaire_og: toNum(hpOg),
          grand_diametre: toNum(grandDia),
          hauteur_calibre: toNum(hauteurCal),
          pont: toNum(pont),
        };
      } else if (hasEcarts) {
        payload.progressive = {
          ecart_pupillaire_od: toNum(epOd),
          ecart_pupillaire_og: toNum(epOg),
          hauteur_pupillaire_od: toNum(hpOd),
          hauteur_pupillaire_og: toNum(hpOg),
          grand_diametre: null,
          hauteur_calibre: null,
          pont: null,
        };
      }
      return doCreate({ data: payload });
    },
    onSuccess: (created: any) => {
      toast.success(t("dup.toast_created"));
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
      qc.invalidateQueries({ queryKey: ["commandes-monthly-count"] });
      onOpenChange(false);
      onDuplicated?.(created.id);
    },
    onError: (e: any) => toast.error(String(e?.message ?? e)),
  });

  const noCaisse = openCaisse === null;
  const displayName = clientNom || (src as any)?.clients?.nom_complet || "";
  const submitDisabled =
    mut.isPending ||
    noCaisse ||
    !src ||
    !confirmValid ||
    (!isLentilles && !montureSource) ||
    !dateLivraison ||
    (!gratuit && (parseFloat(montant) || 0) <= 0) ||
    (parseFloat(avance) || 0) > (parseFloat(montant) || 0) + 0.001;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-3xl lg:max-w-5xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Copy className="h-4 w-4" />
            {t("dup.title")}
            {displayName && (
              <span className="text-primary">— {displayName}</span>
            )}
            {typeLabel && (
              <span
                className={`ml-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${typeChipClass}`}
              >
                {typeLabel}
              </span>
            )}
          </DialogTitle>
          <DialogDescription>{t("dup.desc")}</DialogDescription>
        </DialogHeader>

        {noCaisse ? (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            {t("dup.err_no_caisse")}
          </p>
        ) : !src ? (
          <p className="p-3 text-sm text-muted-foreground">…</p>
        ) : (
          <div className="space-y-4">
            {!isLentilles && (
              <section className="rounded-lg border border-border p-3 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("dup.section_monture")}
                </p>
                <div className="flex flex-wrap gap-4 pt-1">
                  {[
                    { v: "boutique", label: t("dup.opt_boutique") },
                    { v: "donnee", label: t("dup.opt_donnee") },
                  ].map((opt) => (
                    <label
                      key={opt.v}
                      className="inline-flex items-center gap-2 cursor-pointer text-sm"
                    >
                      <input
                        type="radio"
                        name="dup-monture-source"
                        value={opt.v}
                        checked={montureSource === opt.v}
                        onChange={() => setMontureSource(opt.v as any)}
                        className="h-4 w-4 accent-primary"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </section>
            )}

            {hasEcarts && (
              <div className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setEcartsOpen((v) => !v)}
                    aria-expanded={ecartsOpen}
                    className={`flex items-center gap-2 text-left ${ecartsOpen ? "mb-3" : ""}`}
                  >
                    <ChevronDown
                      className={`h-4 w-4 text-muted-foreground transition-transform ${ecartsOpen ? "" : "-rotate-90"}`}
                    />
                    <span className="text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-muted-foreground">
                      Écarts pupillaires
                    </span>
                  </button>
                  <label className="flex items-center gap-2 text-xs">
                    <Switch checked={reuseEcarts} onCheckedChange={(v) => setReuseEcarts(!!v)} />
                    <span>Utiliser les mêmes valeurs</span>
                  </label>
                </div>
                {ecartsOpen && (
                  <div className={`grid gap-4 md:grid-cols-4 ${reuseEcarts ? "opacity-60" : ""}`}>
                    <DupField label="EP OD (mm)">
                      <EpHpInput value={epOd} onChange={() => {}} disabled />
                    </DupField>
                    <DupField label="EP OG (mm)">
                      <EpHpInput value={epOg} onChange={() => {}} disabled />
                    </DupField>
                    <DupField label="HP OD (mm)">
                      <EpHpInput value={hpOd} onChange={reuseEcarts ? () => {} : setHpOd} disabled={reuseEcarts} />
                    </DupField>
                    <DupField label="HP OG (mm)">
                      <EpHpInput value={hpOg} onChange={reuseEcarts ? () => {} : setHpOg} disabled={reuseEcarts} />
                    </DupField>
                  </div>
                )}
              </div>
            )}

            {isProgressif && (
              <div className="rounded-lg border border-border p-3">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-muted-foreground">
                    Mesures progressif
                  </h3>
                  <label className="flex items-center gap-2 text-xs">
                    <Switch checked={reuseProgressive} onCheckedChange={(v) => setReuseProgressive(!!v)} />
                    <span>Utiliser les mêmes valeurs</span>
                  </label>
                </div>
                <div className={reuseProgressive ? "opacity-60" : ""}>
                  <div className="grid gap-4 md:grid-cols-4">
                    <DupField label="EP OD (mm)">
                      <EpHpInput value={epOd} onChange={() => {}} disabled />
                    </DupField>
                    <DupField label="EP OG (mm)">
                      <EpHpInput value={epOg} onChange={() => {}} disabled />
                    </DupField>
                    <DupField label="HP OD (mm)">
                      <EpHpInput value={hpOd} onChange={reuseProgressive ? () => {} : setHpOd} disabled={reuseProgressive} />
                    </DupField>
                    <DupField label="HP OG (mm)">
                      <EpHpInput value={hpOg} onChange={reuseProgressive ? () => {} : setHpOg} disabled={reuseProgressive} />
                    </DupField>
                  </div>
                  <div className="mt-4 grid gap-4 md:grid-cols-3">
                    <DupField label="Grand diamètre (mm)">
                      <CorrectionInput value={grandDia} onChange={reuseProgressive ? () => {} : setGrandDia} min={0} allowNegative={false} />
                    </DupField>
                    <DupField label="Hauteur calibre (mm)">
                      <CorrectionInput value={hauteurCal} onChange={reuseProgressive ? () => {} : setHauteurCal} min={0} allowNegative={false} />
                    </DupField>
                    <DupField label="Pont (mm)">
                      <CorrectionInput value={pont} onChange={reuseProgressive ? () => {} : setPont} min={0} allowNegative={false} />
                    </DupField>
                  </div>
                </div>
              </div>
            )}

            {/* Paiement block — identical to "Ajouter commande" */}
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-muted-foreground">
                  {t("sec.info_financieres")}
                </h3>
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={gratuit}
                    onCheckedChange={(v) => {
                      setGratuit(!!v);
                      if (v) {
                        setMontant("0");
                        setAvance("0");
                      }
                    }}
                  />
                  <span>{t("label.commande_gratuite")}</span>
                </label>
              </div>
              <div className="grid gap-4 md:grid-cols-4">
                <PayField label={t("label.montant_total")}>
                  <Input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={montant}
                    onFocus={(e) => {
                      if (parseFloat(montant) === 0) {
                        setMontant("");
                        requestAnimationFrame(() => e.target.select?.());
                      } else {
                        e.target.select?.();
                      }
                    }}
                    onBlur={() => {
                      if (montant.trim() === "") setMontant("0");
                    }}
                    onChange={(e) => setMontant(e.target.value)}
                    disabled={gratuit}
                  />
                </PayField>
                <PayField label={t("label.avance")}>
                  <Input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={avance}
                    onFocus={(e) => {
                      if (parseFloat(avance) === 0) {
                        setAvance("");
                        requestAnimationFrame(() => e.target.select?.());
                      } else {
                        e.target.select?.();
                      }
                    }}
                    onBlur={() => {
                      if (avance.trim() === "") setAvance("0");
                    }}
                    onChange={(e) => setAvance(e.target.value)}
                    disabled={gratuit}
                  />
                </PayField>
                <PayField label={t("label.reste")}>
                  <Input value={reste} readOnly disabled />
                </PayField>
                <PayField label={t("label.date_livraison")}>
                  <DateField
                    value={dateLivraison}
                    onChange={setDateLivraison}
                    min={minLivraison}
                  />
                </PayField>
              </div>
              <div className="mt-4 space-y-1.5 rounded-lg bg-primary/10 p-3 ring-2 ring-primary/60">
                <Label className="text-xs font-bold uppercase tracking-wide text-primary">
                  {t("label.code_confirmation")}
                </Label>
                <ConfirmCodeField
                  amount={parseFloat(avance) > 0 ? parseFloat(avance) : undefined}
                  code={parseFloat(avance) > 0 ? undefined : fallbackCode}
                  onValidChange={setConfirmValid}
                  compact
                />
              </div>
              {(parseFloat(avance) || 0) >
                (parseFloat(montant) || 0) + 0.001 && (
                <p className="mt-4 text-xs text-destructive">
                  {t("warn.avance_gt_total")}
                </p>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("btn.cancel")}
          </Button>
          <Button
            onClick={() => mut.mutate()}
            disabled={submitDisabled}
          >
            {mut.isPending ? t("dup.submitting") : t("dup.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function DupField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-bold">{label}</Label>
      {children}
    </div>
  );
}
