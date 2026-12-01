import { PrintLabel } from "@/components/PrintLabel";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, Loader2, Printer, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { CorrectionInput } from "@/components/CorrectionInput";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useEntrepriseProfils } from "@/hooks/useEntrepriseProfils";
import { useLogoUrl } from "@/hooks/useLogoUrl";
import { getDemandeMutuelle } from "@/lib/mutuelles.functions";
import {
  createFactureMutuelle,
  getFactureByMutuelle,
  updateFactureMutuelle,
  listFactureCountsByDate,
} from "@/lib/factures-mutuelle.functions";
import { useAddon } from "@/hooks/useAddon";
import { DeliveryCalendar } from "@/components/DeliveryCalendar";
import { montantEnLettres } from "@/lib/number-to-french";
import {
  buildFactureMutuelleHtml,
  openFactureMutuellePrint,
  pickTemplate,
  type FactureMutuellePrintData,
} from "@/lib/facture-mutuelle-print";

const INDICE_OPTIONS = ["1.50", "1.56", "1.59", "1.60", "1.67", "1.74"];
const TYPE_OPTIONS = ["Organique", "Minérale", "Progressif"];
const TRAITEMENT_OPTIONS = [
  "Blanc",
  "Anti-reflet",
  "Photochromique brun",
  "Photochromique gris",
  "Anti lumière bleue",
  "Anti lumière bleue anti UV",
];

function stripCivility(s: string | null | undefined): string {
  return (s ?? "").replace(/^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+/i, "").trim();
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

type Props = {
  demandeId: string;
  /** Lecture seule globale (ex: statut = livree). */
  readOnly?: boolean;
};

export function FactureMutuelleBlock({ demandeId: id, readOnly = false }: Props) {
  const qc = useQueryClient();

  const fetchMutuelle = useServerFn(getDemandeMutuelle);
  const fetchFacture = useServerFn(getFactureByMutuelle);
  const doCreate = useServerFn(createFactureMutuelle);
  const doUpdate = useServerFn(updateFactureMutuelle);
  const fetchFactureCounts = useServerFn(listFactureCountsByDate);
  const calendarAddon = useAddon("calendrier_facture");
  const dateVideAddon = useAddon("date_facture_vide");
  const [dateVide, setDateVide] = useState(false);
  const { data: factureCounts } = useQuery({
    queryKey: ["facture-counts-by-date"],
    queryFn: () => fetchFactureCounts(),
    enabled: calendarAddon.enabled,
  });

  const mutQ = useQuery({
    queryKey: ["mutuelle", id],
    queryFn: () => fetchMutuelle({ data: { id } }),
  });
  const facQ = useQuery({
    queryKey: ["facture-mutuelle", id],
    queryFn: () => fetchFacture({ data: { demande_mutuelle_id: id } }),
  });

  const { data: profils = [] } = useEntrepriseProfils();
  const existingFac = facQ.data;
  const isEdit = !!existingFac;

  const mutuelle = mutQ.data as any;
  const isExterne = mutuelle?.source_correction === "externe";

  const [profilId, setProfilId] = useState<string>("");
  const [date, setDate] = useState<string>(todayIso());
  const [nomFacture, setNomFacture] = useState<string>("");
  const [verreDesc, setVerreDesc] = useState<string>("");
  const [verreIndice, setVerreIndice] = useState<string>("");
  const [verreType, setVerreType] = useState<string>("");
  const [verreTraitement, setVerreTraitement] = useState<string>("");
  const [odS, setOdS] = useState(""); const [odC, setOdC] = useState(""); const [odA, setOdA] = useState("");
  const [ogS, setOgS] = useState(""); const [ogC, setOgC] = useState(""); const [ogA, setOgA] = useState("");
  const [addition, setAddition] = useState("");
  const [lentilles, setLentilles] = useState("");
  const [prixMonture, setPrixMonture] = useState("");
  const [prixVerre, setPrixVerre] = useState("");
  const [payeeEspece, setPayeeEspece] = useState(true);
  const [showCodeInpe, setShowCodeInpe] = useState(true);

  const firstCmdId = mutuelle?.demande_mutuelle_commandes?.[0]?.commande_id as string | undefined;
  const prescQ = useQuery({
    queryKey: ["facmut-presc", firstCmdId],
    enabled: !!firstCmdId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("commandes")
        .select("prescriptions(date_prescription, od_sphere, od_cylinder, od_axe, od_addition, og_sphere, og_cylinder, og_axe, og_addition)")
        .eq("id", firstCmdId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.prescriptions ?? null;
    },
  });
  // Date de prescription (déjà chargée) pour borner la date de facture (mdc = oui)
  const prescDateQ = useQuery({
    queryKey: ["facmut-presc-date", firstCmdId],
    enabled: !!firstCmdId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("commandes")
        .select("prescriptions(date_prescription)")
        .eq("id", firstCmdId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return ((data?.prescriptions as any)?.date_prescription as string | null) ?? null;
    },
  });
  const minFactureDate = prescDateQ.data ?? undefined;

  useEffect(() => {
    if (existingFac) {
      setProfilId(existingFac.profil_id ?? "");
      setDate(existingFac.date_facture);
      setDateVide(!!existingFac.date_vide);
      setNomFacture(stripCivility(existingFac.nom_facture ?? ""));
      setVerreDesc(existingFac.verre_description ?? "");
      // Parse segments séparés par " — " et classifie chaque partie
      const segments = (existingFac.verre_description ?? "").split(/\s+[—–]\s+/).map((s) => s.trim()).filter(Boolean);
      for (const seg of segments) {
        const im = /^Indice\s+([\d.]+)$/i.exec(seg);
        if (im) { setVerreIndice(im[1]); continue; }
        if (TYPE_OPTIONS.includes(seg)) { setVerreType(seg); continue; }
        if (TRAITEMENT_OPTIONS.includes(seg)) { setVerreTraitement(seg); continue; }
      }
      setOdS(existingFac.od_sphere?.toString() ?? "");
      setOdC(existingFac.od_cylindre?.toString() ?? "");
      setOdA(existingFac.od_axe?.toString() ?? "");
      setOgS(existingFac.og_sphere?.toString() ?? "");
      setOgC(existingFac.og_cylindre?.toString() ?? "");
      setOgA(existingFac.og_axe?.toString() ?? "");
      const add = existingFac.od_addition ?? existingFac.og_addition;
      setAddition(add?.toString() ?? "");
      setLentilles(existingFac.lentilles ?? "");
      setPrixMonture(String(existingFac.prix_monture ?? 0));
      setPrixVerre(String(existingFac.prix_verre ?? 0));
      setPayeeEspece(!!existingFac.payee_espece);
    } else if (mutuelle) {
      // Pas de profil par défaut : l'utilisateur doit choisir explicitement
      if (!nomFacture) {
        setNomFacture(stripCivility(mutuelle.beneficiaire_nom || mutuelle.clients?.nom_complet || ""));
      }
      if (mutuelle.prix_monture != null && prixMonture === "") setPrixMonture(String(mutuelle.prix_monture));
      if (mutuelle.prix_verre != null && prixVerre === "") setPrixVerre(String(mutuelle.prix_verre));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingFac, mutuelle, profils.length]);

  useEffect(() => {
    if (existingFac) return;
    const p = prescQ.data;
    if (!p) return;
    if (!odS && p.od_sphere != null) setOdS(String(p.od_sphere));
    if (!odC && p.od_cylinder != null) setOdC(String(p.od_cylinder));
    if (!odA && p.od_axe != null) setOdA(String(p.od_axe));
    if (!ogS && p.og_sphere != null) setOgS(String(p.og_sphere));
    if (!ogC && p.og_cylinder != null) setOgC(String(p.og_cylinder));
    if (!ogA && p.og_axe != null) setOgA(String(p.og_axe));
    if (!addition) {
      const a = p.od_addition ?? p.og_addition;
      if (a != null) setAddition(String(a));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prescQ.data, existingFac]);

  // Demande sans commande : récupérer la correction saisie dans la demande (sans_commande_*)
  useEffect(() => {
    if (existingFac) return;
    if (!mutuelle) return;
    if (firstCmdId) return; // priorité à la prescription liée à la commande
    if (!odS && mutuelle.sans_commande_od_sphere != null) setOdS(String(mutuelle.sans_commande_od_sphere));
    if (!odC && mutuelle.sans_commande_od_cylindre != null) setOdC(String(mutuelle.sans_commande_od_cylindre));
    if (!odA && mutuelle.sans_commande_od_axe != null) setOdA(String(mutuelle.sans_commande_od_axe));
    if (!ogS && mutuelle.sans_commande_og_sphere != null) setOgS(String(mutuelle.sans_commande_og_sphere));
    if (!ogC && mutuelle.sans_commande_og_cylindre != null) setOgC(String(mutuelle.sans_commande_og_cylindre));
    if (!ogA && mutuelle.sans_commande_og_axe != null) setOgA(String(mutuelle.sans_commande_og_axe));
    if (!addition && mutuelle.sans_commande_addition != null) setAddition(String(mutuelle.sans_commande_addition));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mutuelle, existingFac, firstCmdId]);

  // Reconstruit verre_description à partir des dropdowns (ordre: type, traitement, indice)
  useEffect(() => {
    if (!verreIndice && !verreType && !verreTraitement) return;
    const parts: string[] = [];
    if (verreType) parts.push(verreType);
    if (verreTraitement) parts.push(verreTraitement);
    if (verreIndice) parts.push(`Indice ${verreIndice}`);
    setVerreDesc(parts.join(" — "));
  }, [verreIndice, verreType, verreTraitement]);

  // --- Draft localStorage : persiste les infos saisies tant que la facture n'existe pas ---
  const draftKey = `facmut-draft:${id}`;
  // Restore once when no existing facture
  useEffect(() => {
    if (existingFac) return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.profilId) setProfilId(d.profilId);
      if (d.date) setDate(d.date);
      if (d.nomFacture) setNomFacture(d.nomFacture);
      if (d.verreDesc) setVerreDesc(d.verreDesc);
      if (d.verreIndice) setVerreIndice(d.verreIndice);
      if (d.verreType) setVerreType(d.verreType);
      if (d.verreTraitement) setVerreTraitement(d.verreTraitement);
      if (d.odS) setOdS(d.odS); if (d.odC) setOdC(d.odC); if (d.odA) setOdA(d.odA);
      if (d.ogS) setOgS(d.ogS); if (d.ogC) setOgC(d.ogC); if (d.ogA) setOgA(d.ogA);
      if (d.addition) setAddition(d.addition);
      if (d.lentilles) setLentilles(d.lentilles);
      if (d.prixMonture) setPrixMonture(d.prixMonture);
      if (d.prixVerre) setPrixVerre(d.prixVerre);
      if (typeof d.payeeEspece === "boolean") setPayeeEspece(d.payeeEspece);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingFac]);

  // Persist on change while there's no existing facture
  useEffect(() => {
    if (existingFac) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        profilId, date, nomFacture, verreDesc, verreIndice, verreType, verreTraitement,
        odS, odC, odA, ogS, ogC, ogA, addition, lentilles, prixMonture, prixVerre, payeeEspece,
      }));
    } catch { /* ignore */ }
  }, [existingFac, draftKey, profilId, date, nomFacture, verreDesc, verreIndice, verreType, verreTraitement,
      odS, odC, odA, ogS, ogC, ogA, addition, lentilles, prixMonture, prixVerre, payeeEspece]);


  const profil = useMemo(() => profils.find((p) => p.id === profilId) ?? null, [profils, profilId]);
  const { data: logoUrl } = useLogoUrl(profil?.logo_url);

  const previewNumero = useMemo(() => {
    if (existingFac) return existingFac.numero_facture;
    const last = (profil as any)?.dernier_num_facture;
    const next = (Number(last) || 0) + 1;
    return `FAC-${String(next).padStart(5, "0")}`;
  }, [existingFac, profil]);

  const pMonture = Number(prixMonture) || 0;
  const pVerre = Number(prixVerre) || 0;
  const total = pMonture + pVerre;

  const source: "interne" | "externe" = isExterne ? "externe" : "interne";

  const buildPrint = (): FactureMutuellePrintData => ({
    numero_facture: previewNumero,
    date_facture: dateVideAddon.enabled && dateVide ? "" : date,
    nom_facture: stripCivility(nomFacture),
    beneficiaire_nom: stripCivility(mutuelle?.beneficiaire_nom) || null,
    verre_description: verreDesc || null,
    od_sphere: odS === "" ? null : Number(odS),
    od_cylindre: odC === "" ? null : Number(odC),
    od_axe: odC === "" || Number(odC) === 0 ? 0 : (odA === "" ? null : Number(odA)),
    od_addition: addition === "" ? null : Number(addition),
    og_sphere: ogS === "" ? null : Number(ogS),
    og_cylindre: ogC === "" ? null : Number(ogC),
    og_axe: ogC === "" || Number(ogC) === 0 ? 0 : (ogA === "" ? null : Number(ogA)),
    og_addition: addition === "" ? null : Number(addition),
    lentilles: lentilles || null,
    prix_monture: pMonture,
    prix_verre: pVerre,
    total,
    montant_lettres: montantEnLettres(total),
    payee_espece: payeeEspece,
    show_code_inpe: showCodeInpe,
    profil: {
      nom: profil?.nom ?? null,
      slogan: profil?.slogan ?? null,
      adresse: profil?.adresse ?? null,
      telephone: profil?.telephone ?? null,
      whatsapp: profil?.whatsapp ?? null,
      email: profil?.email ?? null,
      site_web: profil?.site_web ?? null,
      ice: profil?.ice ?? null,
      rc: profil?.rc ?? null,
      if_fiscal: profil?.if_fiscal ?? null,
      ip: profil?.ip ?? null,
      cnss: profil?.cnss ?? null,
      patente: profil?.patente ?? null,
      code_inpe: profil?.code_inpe ?? null,
      couleur_principale: profil?.couleur_principale ?? null,
      logo_url: profil?.logo_url ?? null,
    },
    template: pickTemplate(profil?.nom),
  });

  const handleImprimer = () => {
    openFactureMutuellePrint(buildFactureMutuelleHtml(buildPrint(), logoUrl ?? null));
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!profilId) throw new Error("Sélectionnez un profil");
      if (!nomFacture.trim()) throw new Error("Le nom est requis");
      const payload = {
        profil_id: profilId,
        date_facture: date,
        nom_facture: stripCivility(nomFacture),
        beneficiaire_nom: stripCivility(mutuelle?.beneficiaire_nom) || null,
        verre_description: verreDesc || null,
        od_sphere: odS === "" ? null : Number(odS),
        od_cylindre: odC === "" ? null : Number(odC),
        od_axe: odC === "" || Number(odC) === 0 ? 0 : (odA === "" ? null : Number(odA)),
        od_addition: addition === "" ? null : Number(addition),
        og_sphere: ogS === "" ? null : Number(ogS),
        og_cylindre: ogC === "" ? null : Number(ogC),
        og_axe: ogC === "" || Number(ogC) === 0 ? 0 : (ogA === "" ? null : Number(ogA)),
        og_addition: addition === "" ? null : Number(addition),
        lentilles: lentilles || null,
        prix_monture: pMonture,
        prix_verre: pVerre,
        payee_espece: payeeEspece,
        source_correction: source,
        date_vide: dateVideAddon.enabled && dateVide,
      };
      if (existingFac) {
        return await doUpdate({ data: { id: existingFac.id, ...payload } as any });
      } else {
        return await doCreate({
          data: {
            ...payload,
            demande_mutuelle_id: id,
            client_id: mutuelle?.client_id,
          } as any,
        });
      }
    },
    onSuccess: () => {
      toast.success(existingFac ? "Facture mise à jour" : "Facture créée");
      try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
      qc.invalidateQueries({ queryKey: ["facture-mutuelle", id] });
      qc.invalidateQueries({ queryKey: ["entreprise_profils"] });
      qc.invalidateQueries({ queryKey: ["mutuelles-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const readOnlyCorr = readOnly;
  const readOnlyName = readOnly;

  // --- Valeurs "sources" actuelles (client + correction) pour détecter une divergence ---
  const srcNom = stripCivility(mutuelle?.beneficiaire_nom || mutuelle?.clients?.nom_complet || "");
  const p = prescQ.data as any;
  const srcCorr = firstCmdId
    ? {
        odS: p?.od_sphere, odC: p?.od_cylinder, odA: p?.od_axe,
        ogS: p?.og_sphere, ogC: p?.og_cylinder, ogA: p?.og_axe,
        add: p?.od_addition ?? p?.og_addition,
      }
    : {
        odS: mutuelle?.sans_commande_od_sphere, odC: mutuelle?.sans_commande_od_cylindre, odA: mutuelle?.sans_commande_od_axe,
        ogS: mutuelle?.sans_commande_og_sphere, ogC: mutuelle?.sans_commande_og_cylindre, ogA: mutuelle?.sans_commande_og_axe,
        add: mutuelle?.sans_commande_addition,
      };
  const asStr = (v: any) => (v === null || v === undefined || v === "" ? "" : String(Number(v)));
  const corrDiverge =
    (firstCmdId ? !!p : !!mutuelle) &&
    (asStr(srcCorr.odS) !== asStr(odS) ||
      asStr(srcCorr.odC) !== asStr(odC) ||
      asStr(srcCorr.odA) !== asStr(odA) ||
      asStr(srcCorr.ogS) !== asStr(ogS) ||
      asStr(srcCorr.ogC) !== asStr(ogC) ||
      asStr(srcCorr.ogA) !== asStr(ogA) ||
      asStr(srcCorr.add) !== asStr(addition));
  const nomDiverge = !!srcNom && srcNom !== stripCivility(nomFacture);
  const showSync = !!existingFac && !readOnly && (nomDiverge || corrDiverge);

  const resync = () => {
    if (nomDiverge && !readOnlyName) setNomFacture(srcNom);
    if (corrDiverge && !readOnlyCorr) {
      setOdS(asStr(srcCorr.odS)); setOdC(asStr(srcCorr.odC)); setOdA(asStr(srcCorr.odA));
      setOgS(asStr(srcCorr.ogS)); setOgC(asStr(srcCorr.ogC)); setOgA(asStr(srcCorr.ogA));
      setAddition(asStr(srcCorr.add));
    }
    toast.info("Valeurs actualisées — cliquez sur Enregistrer pour mettre à jour la facture.");
  };

  if (mutQ.isLoading) {
    return <p className="text-muted-foreground">Chargement…</p>;
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card p-3 sm:p-4">
      <div className="mb-3 min-w-0">
        <h3 className="min-w-0 break-words text-sm font-semibold">
          {existingFac ? `Facture ${existingFac.numero_facture}` : "Nouvelle facture"}
          {readOnly && <span className="ml-2 inline-block text-xs font-normal text-muted-foreground">(lecture seule)</span>}
        </h3>
      </div>

      {isExterne && (
        <div className="mb-4 min-w-0 break-words rounded-md border border-blue-300 bg-blue-50 p-3 text-sm text-blue-800">
          ℹ️ Correction externe — nom et correction modifiables
        </div>
      )}

      {showSync && (
        <div className="mb-4 flex min-w-0 flex-col items-stretch gap-3 rounded-md border border-blue-300 bg-blue-50 p-3 text-sm text-blue-900 sm:flex-row sm:flex-wrap sm:items-center">
          <span className="min-w-0 break-words">
            La fiche client / la correction ont changé depuis la création de cette facture
            {nomDiverge ? ` (nom actuel : ${srcNom})` : ""}.
          </span>
          <Button type="button" size="sm" variant="outline" onClick={resync} className="w-full whitespace-normal sm:w-auto">
            Actualiser depuis le client
          </Button>
        </div>
      )}



      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <div className="min-w-0 space-y-3 rounded-xl border border-border bg-background p-3 sm:p-4">
            <h4 className="break-words text-sm font-semibold">Profil entreprise</h4>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label>Profil *</Label>
                <Select value={profilId} onValueChange={setProfilId} disabled={isEdit || readOnly}>
                  <SelectTrigger className="min-w-0"><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                  <SelectContent>
                    {profils.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nom}{p.is_default ? " · défaut" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>N° Facture</Label>
                <Input value={previewNumero} readOnly className="bg-muted/40 font-mono" />
              </div>
              <div className="min-w-0 space-y-1.5 sm:col-span-2">
                {dateVideAddon.enabled && (
                  <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                    <Label htmlFor="date-vide" className="text-sm">Date vide sur la facture imprimée</Label>
                    <Switch id="date-vide" checked={dateVide} onCheckedChange={setDateVide} />
                  </div>
                )}
                <Label>Date *</Label>
                <DateField value={date} onChange={setDate} disabled={readOnly} min={minFactureDate} className="min-w-0" />
                {minFactureDate && (
                  <p className="break-words text-xs text-muted-foreground">
                    La date de la facture doit être ≥ date de la prescription ({minFactureDate.split("-").reverse().join("/")}).
                  </p>
                )}
                {calendarAddon.enabled && date && (factureCounts?.[date] ?? 0) > 0 && (
                  <p className="break-words text-xs font-medium text-primary">
                    {factureCounts![date]} facture(s) déjà générée(s) ce jour
                  </p>
                )}
                {calendarAddon.enabled && (
                  <div className="min-w-0 pt-2">
                    <div className="w-full min-w-0 max-w-[340px]">
                      <DeliveryCalendar
                        embedded
                        defaultOpen
                        weeks={2}
                        title="Calendrier factures"
                        shortTitle="Factures"
                        storageKey="facture-cal-dialog"
                        countLabel="facture(s) mutuelle"
                        countsMap={factureCounts ?? {}}
                        allowPastPick
                        onPick={(iso) => {
                          if (readOnly) return;
                          if (minFactureDate && iso < minFactureDate) return;
                          setDate(iso);
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="min-w-0 space-y-3 rounded-xl border border-border bg-background p-3 sm:p-4">
            <h4 className="text-sm font-semibold">Nom client</h4>
            <div className="min-w-0 space-y-1.5">
              <Label>Nom sur la facture *</Label>
              <Input value={nomFacture} onChange={(e) => setNomFacture(e.target.value)} disabled={readOnlyName} />
              {mutuelle?.beneficiaire_nom && (
                <p className="break-words text-xs text-muted-foreground">
                  Bénéficiaire détecté : <b>{stripCivility(mutuelle.beneficiaire_nom)}</b>
                </p>
              )}
            </div>
          </div>

          <div className="min-w-0 space-y-3 rounded-xl border border-border bg-background p-3 sm:p-4">
            <h4 className="text-sm font-semibold">Correction optique</h4>
            <CorrectionRow label="OD" s={odS} c={odC} a={odA}
              onS={setOdS} onC={setOdC} onA={setOdA} disabled={readOnlyCorr} />
            <CorrectionRow label="OG" s={ogS} c={ogC} a={ogA}
              onS={setOgS} onC={setOgC} onA={setOgA} disabled={readOnlyCorr} />
            <div className="min-w-0 space-y-1.5">
              <Label>ADD (addition)</Label>
              <CorrectionInput
                value={addition}
                onChange={setAddition}
                step={0.25}
                decimals={2}
                min={0}
                allowNegative={false}
                showPositiveSign
                disabled={readOnly}
                className="w-full min-w-0 max-w-[220px]"
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label>Lentilles (optionnel)</Label>
              <Input value={lentilles} onChange={(e) => setLentilles(e.target.value)} disabled={readOnlyCorr} />
            </div>
          </div>

          <div className="min-w-0 space-y-3 rounded-xl border border-border bg-background p-3 sm:p-4">
            <h4 className="text-sm font-semibold">Verre</h4>
            <div className="grid min-w-0 gap-3 sm:grid-cols-3">
              <div className="min-w-0 space-y-1.5">
                <Label>Type</Label>
                <Select value={verreType} onValueChange={setVerreType} disabled={readOnly}>
                  <SelectTrigger className="min-w-0"><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                  <SelectContent>
                    {TYPE_OPTIONS.map((v) => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Traitement</Label>
                <Select value={verreTraitement} onValueChange={setVerreTraitement} disabled={readOnly}>
                  <SelectTrigger className="min-w-0"><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                  <SelectContent>
                    {TRAITEMENT_OPTIONS.map((v) => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Indice</Label>
                <Select value={verreIndice} onValueChange={setVerreIndice} disabled={readOnly}>
                  <SelectTrigger className="min-w-0"><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                  <SelectContent>
                    {INDICE_OPTIONS.map((v) => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label className="break-words">Description finale (auto, modifiable)</Label>
              <Input
                value={verreDesc}
                onChange={(e) => setVerreDesc(e.target.value)}
                placeholder="ex: Indice 1.56 — Organique — Anti-reflet"
                disabled={readOnly}
              />
            </div>
          </div>

          <div className="min-w-0 space-y-3 rounded-xl border border-border bg-background p-3 sm:p-4">
            <h4 className="text-sm font-semibold">Tarification</h4>
            <div className="grid min-w-0 gap-3 sm:grid-cols-3">
              <div className="min-w-0 space-y-1.5">
                <Label>Prix Monture (DH) *</Label>
                <Input type="number" min="0" step="0.01" placeholder="0" value={prixMonture}
                  onFocus={(e) => { if (prixMonture === "0") setPrixMonture(""); e.currentTarget.select(); }}
                  onChange={(e) => setPrixMonture(e.target.value)} disabled={readOnly} />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Prix Verre (DH) *</Label>
                <Input type="number" min="0" step="0.01" placeholder="0" value={prixVerre}
                  onFocus={(e) => { if (prixVerre === "0") setPrixVerre(""); e.currentTarget.select(); }}
                  onChange={(e) => setPrixVerre(e.target.value)} disabled={readOnly} />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Total TTC (DH)</Label>
                <Input value={total.toFixed(2)} readOnly className="bg-muted/40 font-semibold" />
              </div>
            </div>
            <p className="break-words rounded-md border border-border bg-muted/30 p-2 text-sm">
              <span className="text-muted-foreground">Montant en lettres :</span>{" "}
              <i>{montantEnLettres(total)}</i>
            </p>
          </div>

          <div className="min-w-0 space-y-2 rounded-xl border border-border bg-background p-3 sm:p-4">
            <label className="flex min-w-0 items-start gap-2 text-sm">
              <Checkbox className="mt-0.5 shrink-0" checked={payeeEspece} onCheckedChange={(v) => setPayeeEspece(!!v)} disabled={readOnly} />
              <span className="min-w-0 break-words">Payée en espèce (stamp sur la facture)</span>
            </label>
            <label className="flex min-w-0 items-start gap-2 text-sm">
              <Checkbox className="mt-0.5 shrink-0" checked={showCodeInpe} onCheckedChange={(v) => setShowCodeInpe(!!v)} disabled={readOnly} />
              <span className="min-w-0 break-words">Afficher le Code INPE (stamp bleu sous le total)</span>
            </label>
            {showCodeInpe && !profil?.code_inpe && (
              <p className="text-xs text-amber-600">
                ⚠️ Aucun code INPE configuré pour ce profil société.
              </p>
            )}
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:justify-end">
            <Button variant="outline" onClick={handleImprimer} className="w-full whitespace-normal sm:w-auto">
              <Printer className="mr-2 h-4 w-4" /> <PrintLabel />
            </Button>
            {!readOnly && (
              <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending} className="w-full whitespace-normal sm:w-auto">
                {saveMut.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Enregistrer
              </Button>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <h4 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
            <Eye className="h-4 w-4 shrink-0" /> <span className="min-w-0 break-words">Aperçu</span>
          </h4>
          <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-white">
            <iframe
              title="Aperçu facture"
              className="block h-[65vh] min-h-[420px] max-h-[800px] w-full max-w-full rounded-xl border-0"
              srcDoc={buildFactureMutuelleHtml(buildPrint(), logoUrl ?? null)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function CorrectionRow({
  label, s, c, a, onS, onC, onA, disabled,
}: {
  label: string;
  s: string; c: string; a: string;
  onS: (v: string) => void; onC: (v: string) => void; onA: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-3">
      <div className="text-sm font-medium">{label}</div>
      <div className="min-w-0 space-y-2">
        <div className="min-w-0 space-y-1">
          <Label className="text-xs text-muted-foreground">Sphère</Label>
          <CorrectionInput value={s} onChange={onS} step={0.25} decimals={2} disabled={disabled} showPositiveSign />
        </div>
        <div className="min-w-0 space-y-1">
          <Label className="text-xs text-muted-foreground">Cylindre</Label>
          <CorrectionInput
            value={c}
            onChange={(v) => {
              onC(v);
            }}
            step={0.25}
            decimals={2}
            disabled={disabled}
            showPositiveSign
          />
        </div>
        <div className="min-w-0 space-y-1">
          <Label className="text-xs text-muted-foreground">Axe</Label>
          <CorrectionInput
            value={a}
            onChange={onA}
            step={1}
            decimals={0}
            min={0}
            max={180}
            allowNegative={false}
            disabled={disabled || (() => { const n = parseFloat(c.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })()}
          />
        </div>
      </div>
    </div>
  );
}
