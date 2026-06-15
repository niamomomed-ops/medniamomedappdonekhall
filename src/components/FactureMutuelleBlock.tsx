import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, Loader2, Printer, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useEntrepriseProfils } from "@/hooks/useEntrepriseProfils";
import { useLogoUrl } from "@/hooks/useLogoUrl";
import { getDemandeMutuelle } from "@/lib/mutuelles.functions";
import {
  createFactureMutuelle,
  getFactureByMutuelle,
  updateFactureMutuelle,
} from "@/lib/factures-mutuelle.functions";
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
  const [prixMonture, setPrixMonture] = useState("0");
  const [prixVerre, setPrixVerre] = useState("0");
  const [payeeEspece, setPayeeEspece] = useState(true);
  const [showCodeInpe, setShowCodeInpe] = useState(true);

  const firstCmdId = mutuelle?.demande_mutuelle_commandes?.[0]?.commande_id as string | undefined;
  const prescQ = useQuery({
    queryKey: ["facmut-presc", firstCmdId],
    enabled: !!firstCmdId && !existingFac,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("commandes")
        .select("prescriptions(od_sphere, od_cylinder, od_axe, od_addition, og_sphere, og_cylinder, og_axe, og_addition)")
        .eq("id", firstCmdId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.prescriptions ?? null;
    },
  });

  useEffect(() => {
    if (existingFac) {
      setProfilId(existingFac.profil_id ?? "");
      setDate(existingFac.date_facture);
      setNomFacture(stripCivility(existingFac.nom_facture ?? ""));
      setVerreDesc(existingFac.verre_description ?? "");
      // Parse segments séparés par " — " et classifie chaque partie
      const segments = (existingFac.verre_description ?? "").split(/\s*[—-]\s*/).map((s) => s.trim()).filter(Boolean);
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
      const defaultProfil = profils.find((p) => p.is_default) ?? profils[0];
      if (defaultProfil && !profilId) setProfilId(defaultProfil.id);
      if (!nomFacture) {
        setNomFacture(stripCivility(mutuelle.beneficiaire_nom || mutuelle.clients?.nom_complet || ""));
      }
      if (mutuelle.prix_monture != null && prixMonture === "0") setPrixMonture(String(mutuelle.prix_monture));
      if (mutuelle.prix_verre != null && prixVerre === "0") setPrixVerre(String(mutuelle.prix_verre));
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

  // Reconstruit verre_description à partir des dropdowns (ordre: type, traitement, indice)
  useEffect(() => {
    if (!verreIndice && !verreType && !verreTraitement) return;
    const parts: string[] = [];
    if (verreType) parts.push(verreType);
    if (verreTraitement) parts.push(verreTraitement);
    if (verreIndice) parts.push(`Indice ${verreIndice}`);
    setVerreDesc(parts.join(" — "));
  }, [verreIndice, verreType, verreTraitement]);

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
    date_facture: date,
    nom_facture: stripCivility(nomFacture),
    beneficiaire_nom: stripCivility(mutuelle?.beneficiaire_nom) || null,
    verre_description: verreDesc || null,
    od_sphere: odS === "" ? null : Number(odS),
    od_cylindre: odC === "" ? null : Number(odC),
    od_axe: odA === "" ? null : Number(odA),
    od_addition: addition === "" ? null : Number(addition),
    og_sphere: ogS === "" ? null : Number(ogS),
    og_cylindre: ogC === "" ? null : Number(ogC),
    og_axe: ogA === "" ? null : Number(ogA),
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
        od_axe: odA === "" ? null : Number(odA),
        od_addition: addition === "" ? null : Number(addition),
        og_sphere: ogS === "" ? null : Number(ogS),
        og_cylindre: ogC === "" ? null : Number(ogC),
        og_axe: ogA === "" ? null : Number(ogA),
        og_addition: addition === "" ? null : Number(addition),
        lentilles: lentilles || null,
        prix_monture: pMonture,
        prix_verre: pVerre,
        payee_espece: payeeEspece,
        source_correction: source,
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
      qc.invalidateQueries({ queryKey: ["facture-mutuelle", id] });
      qc.invalidateQueries({ queryKey: ["entreprise_profils"] });
      qc.invalidateQueries({ queryKey: ["mutuelles-list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const readOnlyCorr = isExterne || readOnly;
  const readOnlyName = isExterne || readOnly;

  if (mutQ.isLoading) {
    return <p className="text-muted-foreground">Chargement…</p>;
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold">
          {existingFac ? `Facture ${existingFac.numero_facture}` : "Nouvelle facture"}
          {readOnly && <span className="ml-2 text-xs font-normal text-muted-foreground">(lecture seule)</span>}
        </h3>
      </div>

      {isExterne && (
        <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          ⚠️ Correction externe — nom et correction non modifiables
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <h4 className="text-sm font-semibold">Profil entreprise</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Profil *</Label>
                <Select value={profilId} onValueChange={setProfilId} disabled={isEdit || readOnly}>
                  <SelectTrigger><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                  <SelectContent>
                    {profils.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nom}{p.is_default ? " · défaut" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>N° Facture</Label>
                <Input value={previewNumero} readOnly className="bg-muted/40 font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label>Date *</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={readOnly} />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <h4 className="text-sm font-semibold">Nom client</h4>
            <div className="space-y-1.5">
              <Label>Nom sur la facture *</Label>
              <Input value={nomFacture} onChange={(e) => setNomFacture(e.target.value)} disabled={readOnlyName} />
              {mutuelle?.beneficiaire_nom && (
                <p className="text-xs text-muted-foreground">
                  Bénéficiaire détecté : <b>{stripCivility(mutuelle.beneficiaire_nom)}</b>
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <h4 className="text-sm font-semibold">Correction optique</h4>
            <CorrectionRow label="OD" s={odS} c={odC} a={odA}
              onS={setOdS} onC={setOdC} onA={setOdA} disabled={readOnlyCorr} />
            <CorrectionRow label="OG" s={ogS} c={ogC} a={ogA}
              onS={setOgS} onC={setOgC} onA={setOgA} disabled={readOnlyCorr} />
            <div className="space-y-1.5">
              <Label>ADD (addition)</Label>
              <Input
                lang="en"
                type="number"
                min="0"
                step="0.25"
                value={addition}
                onChange={(e) => {
                  const raw = e.target.value.replace(",", ".");
                  if (raw === "") { setAddition(""); return; }
                  const n = Number(raw);
                  if (Number.isNaN(n)) { setAddition(raw); return; }
                  setAddition(n < 0 ? "0" : raw);
                }}
                disabled={readOnlyCorr}
                className="max-w-[180px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Lentilles (optionnel)</Label>
              <Input value={lentilles} onChange={(e) => setLentilles(e.target.value)} disabled={readOnlyCorr} />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <h4 className="text-sm font-semibold">Verre</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Type</Label>
                <Select value={verreType} onValueChange={setVerreType} disabled={readOnly}>
                  <SelectTrigger><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                  <SelectContent>
                    {TYPE_OPTIONS.map((v) => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Traitement</Label>
                <Select value={verreTraitement} onValueChange={setVerreTraitement} disabled={readOnly}>
                  <SelectTrigger><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                  <SelectContent>
                    {TRAITEMENT_OPTIONS.map((v) => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Indice</Label>
                <Select value={verreIndice} onValueChange={setVerreIndice} disabled={readOnly}>
                  <SelectTrigger><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                  <SelectContent>
                    {INDICE_OPTIONS.map((v) => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Description finale (auto, modifiable)</Label>
              <Input
                value={verreDesc}
                onChange={(e) => setVerreDesc(e.target.value)}
                placeholder="ex: Indice 1.56 — Organique — Anti-reflet"
                disabled={readOnly}
              />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <h4 className="text-sm font-semibold">Tarification</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Prix Monture (DH) *</Label>
                <Input type="number" min="0" step="0.01" value={prixMonture} onChange={(e) => setPrixMonture(e.target.value)} disabled={readOnly} />
              </div>
              <div className="space-y-1.5">
                <Label>Prix Verre (DH) *</Label>
                <Input type="number" min="0" step="0.01" value={prixVerre} onChange={(e) => setPrixVerre(e.target.value)} disabled={readOnly} />
              </div>
              <div className="space-y-1.5">
                <Label>Total TTC (DH)</Label>
                <Input value={total.toFixed(2)} readOnly className="bg-muted/40 font-semibold" />
              </div>
            </div>
            <p className="rounded-md border border-border bg-muted/30 p-2 text-sm">
              <span className="text-muted-foreground">Montant en lettres :</span>{" "}
              <i>{montantEnLettres(total)}</i>
            </p>
          </div>

          <div className="rounded-xl border border-border bg-background p-4 space-y-2">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={payeeEspece} onCheckedChange={(v) => setPayeeEspece(!!v)} disabled={readOnly} />
              Payée en espèce (stamp sur la facture)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={showCodeInpe} onCheckedChange={(v) => setShowCodeInpe(!!v)} disabled={readOnly} />
              Afficher le Code INPE (stamp bleu sous le total)
            </label>
            {showCodeInpe && !profil?.code_inpe && (
              <p className="text-xs text-amber-600">
                ⚠️ Aucun code INPE configuré pour ce profil société.
              </p>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={handleImprimer}>
              <Printer className="mr-2 h-4 w-4" /> Imprimer
            </Button>
            {!readOnly && (
              <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
                {saveMut.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Enregistrer
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-sm font-semibold flex items-center gap-1.5">
            <Eye className="h-4 w-4" /> Aperçu
          </h4>
          <div className="rounded-xl border border-border bg-white">
            <iframe
              title="Aperçu facture"
              className="h-[800px] w-full rounded-xl"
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
  const norm = (v: string) => v.replace(",", ".");
  return (
    <div className="space-y-1.5">
      <Label>{label} — Sph / Cyl / Axe</Label>
      <div className="grid grid-cols-3 gap-2">
        <Input lang="en" type="number" step="0.25" value={s} onChange={(e) => onS(norm(e.target.value))} placeholder="Sph" disabled={disabled} />
        <Input lang="en" type="number" step="0.25" value={c} onChange={(e) => onC(norm(e.target.value))} placeholder="Cyl" disabled={disabled} />
        <Input lang="en" type="number" min="0" max="180" step="1" value={a} onChange={(e) => onA(norm(e.target.value))} placeholder="Axe" disabled={disabled} />
      </div>
    </div>
  );
}
