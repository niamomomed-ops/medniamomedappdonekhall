import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Save, X } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { PhoneInput } from "@/components/PhoneInput";
import { listFournisseursForSelect } from "@/lib/fournisseurs.functions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAddon } from "@/hooks/useAddon";
import {
  createAncienneCommande,
  getFirstRealCommandeDate,
} from "@/lib/anciennes-commandes.functions";
import { listClients } from "@/lib/clients.functions";
import { sanitizeNameInput } from "@/lib/name";
import { splitNomComplet } from "@/lib/client-name";
import { CorrectionInput } from "@/components/CorrectionInput";
import { EpHpInput } from "@/components/EpHpInput";
import { Card, CardContent } from "@/components/ui/card";


export const Route = createFileRoute("/dashboard/commandes/ancienne")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <AnciennePage />
    </RoleGuard>
  ),
});

const TYPE_COMMANDE_OPTS = [
  { v: "vision_loin", l: "Vision de loin", verre: "Monofocal" },
  { v: "vision_pres", l: "Vision de près", verre: "Monofocal" },
  { v: "vl_vp", l: "Vision de loin + Vision de près", verre: "Progressif" },
  { v: "double_foyer", l: "Double foyer", verre: "Double foyer" },
  { v: "progressif", l: "Progressif", verre: "Progressif" },
  { v: "lunette", l: "Lentilles", verre: "Monofocal" },
] as const;


const MUTUELLE_OPTS = ["AMO", "CNSS", "FAR", "CNOPS", "SANLAM", "Autre"] as const;
const CIVILITES = ["M.", "Mme", "Mlle", "Enf."] as const;

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
const normalizePhone = (s: string) => s.replace(/[^\d]/g, "");

type ClientLite = {
  id: string;
  nom_complet: string | null;
  civilite: string | null;
  prenom: string | null;
  nom: string | null;
  telephone: string | null;
  mutuelle: string | null;
  mutuelle_autre: string | null;
  ep_od?: number | null;
  ep_og?: number | null;
};

function AnciennePage() {
  const navigate = useNavigate();
  const addon = useAddon("saisie_historique");
  const fetchFirstDate = useServerFn(getFirstRealCommandeDate);
  const fetchClients = useServerFn(listClients);
  const createMut = useMutation({
    mutationFn: useServerFn(createAncienneCommande),
  });
  const firstDateQ = useQuery({
    queryKey: ["first-real-commande-date"],
    queryFn: () => fetchFirstDate(),
    enabled: addon.enabled,
  });
  const clientsQ = useQuery({
    queryKey: ["clients"],
    queryFn: () => fetchClients(),
    enabled: addon.enabled,
  });
  const clients = (clientsQ.data as ClientLite[] | undefined) ?? [];

  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [civilite, setCivilite] = useState<string>("");
  const [nomComplet, setNomComplet] = useState("");
  const [telephone, setTelephone] = useState("212");
  const [mutuelle, setMutuelle] = useState<string>("");
  const [mutuelleAutre, setMutuelleAutre] = useState("");

  const [dateCommande, setDateCommande] = useState("");
  const [typeCommande, setTypeCommande] = useState<(typeof TYPE_COMMANDE_OPTS)[number]["v"]>("vision_loin");
  const [typeVerres, setTypeVerres] = useState<string>("");
    const fetchFournisseurs = useServerFn(listFournisseursForSelect);
  const fournisseursQ = useQuery({
    queryKey: ["fournisseurs-select"],
    queryFn: () => fetchFournisseurs(),
  });
  const [fournisseurId, setFournisseurId] = useState<string>("");
  useEffect(() => {
    if (fournisseurId) return;
    const list = (fournisseursQ.data as any[] | undefined) ?? [];
    const def = list.find((f) => f.is_default) ?? list[0];
    if (def?.id) setFournisseurId(def.id);
  }, [fournisseursQ.data, fournisseurId]);
  // Suggestions de type de verre (mêmes options que dans commandes/new)
  const typeVerresSuggestions: string[] = (() => {
    const out: string[] = [];
    for (const b of ["Blanc", "AR", "Bleu"]) out.push(`Organique ${b}`);
    for (const b of ["Brun", "Gris"]) out.push(`Croma ${b}`);
    for (const b of ["Blanc", "AR", "Bleu"]) out.push(`Minérale ${b}`);
    for (const b of ["Gris", "Brun"]) out.push(`Solaire ${b}`);
    return out;
  })();
  // Quand une combinaison est choisie, on ajoute un espace pour continuer la saisie
  const onTypeVerresChange = (v: string) => {
    setTypeVerres(typeVerresSuggestions.includes(v) ? v + " " : v);
  };
  const [total, setTotal] = useState("0");
  const [avanceDifferente, setAvanceDifferente] = useState(false);
  const [avance, setAvance] = useState("");

  const [odSph, setOdSph] = useState("");
  const [odCyl, setOdCyl] = useState("");
  const [odAxe, setOdAxe] = useState("");
  const [ogSph, setOgSph] = useState("");
  const [ogCyl, setOgCyl] = useState("");
  const [ogAxe, setOgAxe] = useState("");
  const [addition, setAddition] = useState("");

  // Mesures progressif (affichées seulement quand type = progressif)
  const [epOd, setEpOd] = useState("");
  const [epOg, setEpOg] = useState("");
  const [hpOd, setHpOd] = useState("");
  const [hpOg, setHpOg] = useState("");
  const [grandDia, setGrandDia] = useState("");
  const [hauteurCal, setHauteurCal] = useState("");
  const [pont, setPont] = useState("");
  const [progErrors, setProgErrors] = useState<Record<string, string>>({});
  const [epPrefilled, setEpPrefilled] = useState<string | null>(null);

  const [phoneDupConsent, setPhoneDupConsent] = useState(false);
  const [nameDupConsent, setNameDupConsent] = useState(false);

  const locked = selectedClientId !== null;

  // Duplicate detection (skip when an existing client is already selected)
  const telNorm = normalizePhone(telephone);
  const phoneDup = !locked && telNorm.length >= 4
    ? clients.find((c) => normalizePhone(c.telephone ?? "") === telNorm) ?? null
    : null;
  useEffect(() => { if (!phoneDup) setPhoneDupConsent(false); }, [phoneDup]);

  const nomCompletNorm = normalize(nomComplet);
  const nameDup = !locked && nomCompletNorm.length >= 3
    ? clients.find(
        (c) => normalize(c.nom_complet ?? `${c.prenom ?? ""} ${c.nom ?? ""}`.trim()) === nomCompletNorm,
      ) ?? null
    : null;
  useEffect(() => { if (!nameDup) setNameDupConsent(false); }, [nameDup]);

  function selectExisting(c: ClientLite) {
    setSelectedClientId(c.id);
    setCivilite(c.civilite || "");
    setNomComplet(c.nom_complet ?? `${c.prenom ?? ""} ${c.nom ?? ""}`.trim());
    setTelephone(c.telephone ?? "");
    setMutuelle(c.mutuelle ?? "");
    setMutuelleAutre(c.mutuelle_autre ?? "");
    setPhoneDupConsent(false);
    setNameDupConsent(false);
    setEpOd(c.ep_od != null ? String(c.ep_od) : "0");
    setEpOg(c.ep_og != null ? String(c.ep_og) : "0");
    setHpOd((v) => (v === "" ? "0" : v));
    setHpOg((v) => (v === "" ? "0" : v));
    setEpPrefilled(c.id);
  }

  function clearSelectedClient() {
    setSelectedClientId(null);
    setCivilite("");
    setNomComplet("");
    setTelephone("212");

    setMutuelle("");
    setMutuelleAutre("");
  }

  const minDateIso = firstDateQ.data ? firstDateQ.data.slice(0, 10) : null;
  const dateError = useMemo(() => {
    if (!dateCommande || !minDateIso) return null;
    return dateCommande >= minDateIso
      ? "Cette date est postérieure à la première commande enregistrée."
      : null;
  }, [dateCommande, minDateIso]);

  const canSubmit =
    nomComplet.trim() &&
    dateCommande &&
    !dateError &&
    typeVerres.trim() &&
    (!phoneDup || phoneDupConsent) &&
    (!nameDup || nameDupConsent) &&
    !createMut.isPending;


  function onTypeChange(v: (typeof TYPE_COMMANDE_OPTS)[number]["v"]) {
    setTypeCommande(v);
  }

  function resetForm() {
    setSelectedClientId(null);
    setCivilite("");
    setNomComplet("");
    setTelephone("212");
    setMutuelle("");
    setMutuelleAutre("");
    setDateCommande("");
    setTypeCommande("vision_loin");
    setTypeVerres("");
    setTotal("0");
    setAvanceDifferente(false);
    setAvance("");
    setOdSph("");
    setOdCyl("");
    setOdAxe("");
    setOgSph("");
    setOgCyl("");
    setOgAxe("");
    setAddition("");
    setEpOd("");
    setEpOg("");
    setHpOd("");
    setHpOg("");
    setGrandDia("");
    setHauteurCal("");
    setPont("");
    setProgErrors({});
    setEpPrefilled(null);
    setPhoneDupConsent(false);
    setNameDupConsent(false);
  }

  const validateProgressive = () => {
    const errs: Record<string, string> = {};
    const required = (v: string, key: string) => {
      if (v.trim() === "") { errs[key] = "Champ obligatoire"; return false; }
      const n = parseFloat(v);
      if (Number.isNaN(n)) { errs[key] = "Valeur numérique invalide"; return false; }
      return true;
    };
    const positive = (v: string, key: string) => {
      if (!required(v, key)) return;
      if (parseFloat(v) <= 0) errs[key] = "La valeur doit être strictement positive";
    };
    const positiveOrZero = (v: string, key: string) => {
      if (!required(v, key)) return;
      if (parseFloat(v) < 0) errs[key] = "La valeur doit être positive";
    };
    positiveOrZero(epOd, "epOd");
    positiveOrZero(epOg, "epOg");
    positiveOrZero(hpOd, "hpOd");
    positiveOrZero(hpOg, "hpOg");
    positive(grandDia, "grandDia");
    positive(hauteurCal, "hauteurCal");
    positive(pont, "pont");
    return errs;
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    // Mesures progressif optionnelles: 0 par défaut si non saisies.
    try {
      const totalNum = Number(total || 0);
      const avanceNum = avanceDifferente
        ? (avance.trim() === "" ? 0 : Number(avance || 0))
        : totalNum;
      const toNum = (v: string) => (v.trim() === "" ? null : Number(v));
      await createMut.mutateAsync({
        data: {
          client_id: selectedClientId,
          civilite: null,
          prenom: (splitNomComplet(nomComplet).prenom || nomComplet.trim()),
          nom: splitNomComplet(nomComplet).nom || "",
          telephone: telephone.trim(),
          mutuelle: (mutuelle || null) as any,
          mutuelle_autre: mutuelle === "Autre" ? mutuelleAutre.trim() : null,
          date_commande: dateCommande,
          type_commande: typeCommande,
		  fournisseur_id: fournisseurId || null,
          type_verres: typeVerres.trim(),
          total: totalNum,
          avance: avanceNum,
          od_sphere: Number((odSph || "0").replace(/^\+/, "")) || 0,
          od_cylinder: Number((odCyl || "0").replace(/^\+/, "")) || 0,
          od_axe: (Number((odCyl || "0").replace(/^\+/, "")) || 0) === 0 ? 0 : Number(odAxe || 0),
          og_sphere: Number((ogSph || "0").replace(/^\+/, "")) || 0,
          og_cylinder: Number((ogCyl || "0").replace(/^\+/, "")) || 0,
          og_axe: (Number((ogCyl || "0").replace(/^\+/, "")) || 0) === 0 ? 0 : Number(ogAxe || 0),
          addition: Number(addition || 0),
          progressive:
            typeCommande === "progressif"
              ? {
                  ecart_pupillaire_od: toNum(epOd),
                  ecart_pupillaire_og: toNum(epOg),
                  hauteur_pupillaire_od: toNum(hpOd),
                  hauteur_pupillaire_og: toNum(hpOg),
                  grand_diametre: toNum(grandDia),
                  hauteur_calibre: toNum(hauteurCal),
                  pont: toNum(pont),
                }
              : null,
        },
      });
      toast.success("Commande historique enregistrée.");
      resetForm();
      clientsQ.refetch();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  if (addon.isLoading) {
    return (
      <DashboardShell role="agent_vente" title="Anciennes commandes" subtitle="" accent="bg-emerald-500">
        <div className="text-sm text-muted-foreground">Chargement…</div>
      </DashboardShell>
    );
  }
  if (!addon.enabled) {
    return (
      <DashboardShell role="agent_vente" title="Anciennes commandes" subtitle="" accent="bg-emerald-500">
        <div className="rounded-xl border border-border bg-card p-6 text-sm">
          <p className="font-medium">Fonctionnalité désactivée.</p>
          <p className="mt-1 text-muted-foreground">
            Activez l'addon « Saisie historique » dans Paramètres → Addons.
          </p>
          <Button variant="outline" className="mt-4" onClick={() => navigate({ to: "/dashboard/commandes" })}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Retour
          </Button>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      role="agent_vente"
      title="Saisir une commande historique"
      subtitle="Crée client + prescription + commande livrée en un clic."
      accent="bg-emerald-500"
    >
      <form
        onSubmit={onSubmit}
        className="mx-auto max-w-5xl rounded-xl border border-border bg-card p-4 text-sm"
      >
        {locked && (
          <div className="mb-3 flex items-center justify-between rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-xs text-emerald-900 dark:text-emerald-100">
            <span>
              Client existant sélectionné — les informations personnelles sont verrouillées.
            </span>
            <Button type="button" size="sm" variant="ghost" onClick={clearSelectedClient}>
              <X className="mr-1 h-3.5 w-3.5" /> Désélectionner
            </Button>
          </div>
        )}

        {/* Ligne 1 — Client */}
        <div className="grid grid-cols-12 gap-2">
          <Field className="col-span-12 sm:col-span-6" label="Nom complet *">
            <Input className="h-9" value={nomComplet} onChange={(e) => setNomComplet(sanitizeNameInput(e.target.value))} disabled={locked} maxLength={150} />
          </Field>
          <Field className="col-span-12 sm:col-span-4" label="Téléphone">
            <PhoneInput value={telephone} onChange={setTelephone} disabled={locked} />
          </Field>
          <Field className="col-span-12 sm:col-span-2" label="Mutuelle">
            <Select value={mutuelle} onValueChange={setMutuelle} disabled={locked}>
              <SelectTrigger className="h-9"><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                {MUTUELLE_OPTS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>

          {mutuelle === "Autre" && (
            <Field className="col-span-12 sm:col-span-4 sm:col-start-9" label="Mutuelle (autre) *">
              <Input className="h-9" value={mutuelleAutre} onChange={(e) => setMutuelleAutre(e.target.value)} disabled={locked} />
            </Field>
          )}
        </div>

        {/* Alertes duplication */}
        {phoneDup && (
          <DupBanner
            label={`Un client avec ce numéro de téléphone existe déjà (${phoneDup.nom_complet ?? `${phoneDup.prenom ?? ""} ${phoneDup.nom ?? ""}`.trim()}).`}
            onSelect={() => selectExisting(phoneDup)}
            consent={phoneDupConsent}
            onConsent={setPhoneDupConsent}
            consentLabel="Je confirme vouloir créer un nouveau client avec ce numéro déjà utilisé."
          />
        )}
        {nameDup && (
          <DupBanner
            label={`Un client avec ce prénom et ce nom existe déjà (${nameDup.nom_complet ?? `${nameDup.prenom ?? ""} ${nameDup.nom ?? ""}`.trim()}).`}
            onSelect={() => selectExisting(nameDup)}
            consent={nameDupConsent}
            onConsent={setNameDupConsent}
            consentLabel="Je confirme vouloir créer un nouveau client avec ce même prénom et nom."
          />
        )}

        {/* Ligne 2 — Commande */}
        <div className="mt-3 grid grid-cols-12 gap-2">
          <Field className="col-span-6 sm:col-span-3" label="Date commande *">
            <DateField
              max={(() => {
                const today = new Date().toLocaleDateString("sv-SE");
                if (!minDateIso) return today;
                return minDateIso < today ? minDateIso : today;
              })()}
              value={dateCommande}
              onChange={setDateCommande}
              allowClear={false}
            />
          </Field>
          <Field className="col-span-6 sm:col-span-3" label="Type de commande *">
            <Select value={typeCommande} onValueChange={(v) => onTypeChange(v as any)}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TYPE_COMMANDE_OPTS.map((t) => <SelectItem key={t.v} value={t.v}>{t.l}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field className="col-span-6 sm:col-span-3" label="Type de verre *">
            <Input
              className="h-9"
              value={typeVerres}
              onChange={(e) => onTypeVerresChange(e.target.value)}
              placeholder="—"
              list="type-verres-suggestions"
              autoComplete="nope"
              data-lpignore="true"
              data-1p-ignore="true"
              data-form-type="other"
            />
            <datalist id="type-verres-suggestions">
              {typeVerresSuggestions.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </Field>

          <Field className="col-span-6 sm:col-span-3" label="Total (DH)">
            <Input
              className="h-9"
              type="number"
              min="0"
              step="0.01"
              value={total}
              onFocus={() => { if (total === "0") setTotal(""); }}
              onBlur={() => { if (total.trim() === "") setTotal("0"); }}
              onChange={(e) => setTotal(e.target.value)}
            />
          </Field>
          <div className="col-span-12 sm:col-span-6 flex items-end gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch checked={avanceDifferente} onCheckedChange={setAvanceDifferente} />
              <span>Avance différente du total</span>
            </label>
            {avanceDifferente && (
              <div className="flex-1">
                <Label className="text-xs text-muted-foreground">Avance (DH)</Label>
                <Input
                  className="h-9 mt-1"
                  type="number"
                  min="0"
                  step="0.01"
                  value={avance}
                  onChange={(e) => setAvance(e.target.value)}
                  placeholder="0"
                />
              </div>
            )}
          </div>
          {dateError && (
            <p className="col-span-12 text-xs text-destructive">{dateError}</p>
          )}
        </div>

        {/* Ligne 3 — Correction */}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div className="space-y-3 rounded-lg border border-border p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Œil droit (OD)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Sphère">
                <CorrectionInput value={odSph} onChange={setOdSph} showPositiveSign />
              </Field>
              <Field label="Cylindre">
                <CorrectionInput value={odCyl} onChange={(v) => { setOdCyl(v); }} showPositiveSign />
              </Field>
              <Field label="Axe">
                <CorrectionInput value={odAxe} onChange={setOdAxe} step={1} decimals={0} min={0} max={180} allowNegative={false} disabled={(() => { const n = parseFloat(odCyl.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })()} />
              </Field>
            </div>
          </div>
          <div className="space-y-3 rounded-lg border border-border p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Œil gauche (OG)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Sphère">
                <CorrectionInput value={ogSph} onChange={setOgSph} showPositiveSign />
              </Field>
              <Field label="Cylindre">
                <CorrectionInput value={ogCyl} onChange={(v) => { setOgCyl(v); }} showPositiveSign />
              </Field>
              <Field label="Axe">
                <CorrectionInput value={ogAxe} onChange={setOgAxe} step={1} decimals={0} min={0} max={180} allowNegative={false} disabled={(() => { const n = parseFloat(ogCyl.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })()} />
              </Field>
            </div>
          </div>
          <div className="md:col-span-2">
            <Field className="sm:max-w-xs" label="Addition">
              <CorrectionInput value={addition} onChange={setAddition} min={0} allowNegative={false} showPositiveSign />
            </Field>
          </div>
		            <div className="md:col-span-2">
            <Field className="sm:max-w-xs" label="Fournisseur">
              <Select value={fournisseurId} onValueChange={setFournisseurId}>
                <SelectTrigger className="h-9"><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  {((fournisseursQ.data as any[] | undefined) ?? []).map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.nom}{f.is_default ? " · par défaut" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </div>



        {typeCommande === "progressif" && (
          <Card className="mt-3">
            <CardContent className="p-4">
              <h3 className="mb-2 text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-muted-foreground">
                Mesures progressif
              </h3>
              <div className="grid gap-4 md:grid-cols-4">
                <ProgField label="EP OD (mm)" error={progErrors.epOd}>
                  <EpHpInput value={epOd} onChange={(v) => { setEpOd(v); setProgErrors((p) => ({ ...p, epOd: "" })); }} invalid={!!progErrors.epOd} />
                </ProgField>
                <ProgField label="EP OG (mm)" error={progErrors.epOg}>
                  <EpHpInput value={epOg} onChange={(v) => { setEpOg(v); setProgErrors((p) => ({ ...p, epOg: "" })); }} invalid={!!progErrors.epOg} />
                </ProgField>
                <ProgField label="HP OD (mm)" error={progErrors.hpOd}>
                  <EpHpInput value={hpOd} onChange={(v) => { setHpOd(v); setProgErrors((p) => ({ ...p, hpOd: "" })); }} invalid={!!progErrors.hpOd} />
                </ProgField>
                <ProgField label="HP OG (mm)" error={progErrors.hpOg}>
                  <EpHpInput value={hpOg} onChange={(v) => { setHpOg(v); setProgErrors((p) => ({ ...p, hpOg: "" })); }} invalid={!!progErrors.hpOg} />
                </ProgField>
              </div>
              <div className="grid gap-4 md:grid-cols-3 mt-4">
                <ProgField label="Grand diamètre (mm)" error={progErrors.grandDia}>
                  <CorrectionInput value={grandDia} onChange={(v) => { setGrandDia(v); setProgErrors((p) => ({ ...p, grandDia: "" })); }} invalid={!!progErrors.grandDia} min={0} allowNegative={false} />
                </ProgField>
                <ProgField label="Hauteur calibre (mm)" error={progErrors.hauteurCal}>
                  <CorrectionInput value={hauteurCal} onChange={(v) => { setHauteurCal(v); setProgErrors((p) => ({ ...p, hauteurCal: "" })); }} invalid={!!progErrors.hauteurCal} min={0} allowNegative={false} />
                </ProgField>
                <ProgField label="Pont (mm)" error={progErrors.pont}>
                  <CorrectionInput value={pont} onChange={(v) => { setPont(v); setProgErrors((p) => ({ ...p, pont: "" })); }} invalid={!!progErrors.pont} min={0} allowNegative={false} />
                </ProgField>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Actions */}
        <div className="mt-4 flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => navigate({ to: "/dashboard/commandes" })}>
            Annuler
          </Button>
          <Button type="submit" size="sm" disabled={!canSubmit}>
            <Save className="mr-1.5 h-4 w-4" />
            Enregistrer
          </Button>
        </div>
      </form>
    </DashboardShell>
  );
}

function Field({
  className,
  label,
  children,
}: {
  className?: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function ProgField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

function DupBanner({
  label,
  onSelect,
  consent,
  onConsent,
  consentLabel,
}: {
  label: string;
  onSelect: () => void;
  consent: boolean;
  onConsent: (v: boolean) => void;
  consentLabel: string;
}) {
  return (
    <div className="mt-2 space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-amber-800 dark:text-amber-200">{label}</p>
        <Button type="button" size="sm" variant="outline" onClick={onSelect}>
          Utiliser ce client
        </Button>
      </div>
      <label className="flex cursor-pointer items-start gap-2 text-xs text-amber-900 dark:text-amber-100">
        <Checkbox
          checked={consent}
          onCheckedChange={(c) => onConsent(c === true)}
          className="mt-0.5"
        />
        <span>{consentLabel}</span>
      </label>
    </div>
  );
}
