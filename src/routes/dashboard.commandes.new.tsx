import { useT } from "@/lib/i18n";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Save, ChevronDown } from "lucide-react";
import { DateField } from "@/components/ui/date-field";

import { z } from "zod";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CorrectionInput } from "@/components/CorrectionInput";
import { EpHpInput } from "@/components/EpHpInput";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth, ROLE_HOME } from "@/lib/auth";
import { listClients } from "@/lib/clients.functions";
import { listFournisseursForSelect } from "@/lib/fournisseurs.functions";
import { createCommande, isCaisseOpen, getCommande, getCurrentMonthlyCount } from "@/lib/commandes.functions";
import { getClientDebt } from "@/lib/dettes.functions";
import { MonthlyPositionChip } from "@/components/MonthlyPositionChip";


import { listPrescriptions } from "@/lib/prescriptions.functions";
import { updatePrescriptionAddition } from "@/lib/prescriptions.functions";
import { TYPE_LABELS, CASSE_EYE_LABELS, EYES_ORDERED_LABELS } from "@/lib/commande-labels";
import { Switch } from "@/components/ui/switch";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { ConfirmCodeField, randomConfirmCode } from "@/components/ConfirmCodeField";

import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { suggestedDeliveryDate } from "@/lib/delivery-date";
import { useAddon } from "@/hooks/useAddon";



const searchSchema = z.object({
  client_id: z.string().uuid().optional(),
  prescription_id: z.string().uuid().optional(),
  replace_from: z.string().uuid().optional(),
  reorder_from: z.string().uuid().optional(),
});

export const Route = createFileRoute("/dashboard/commandes/new")({
  validateSearch: (s) => searchSchema.parse(s),
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <NewCommandeScreen />
    </RoleGuard>
  ),
});

const TYPES = ["vision_loin", "vision_pres", "double_foyer", "progressif", "lentilles"] as const;

function MaybeShell({
  embedded,
  role,
  title,
  accent,
  children,
}: {
  embedded?: boolean;
  role: "admin" | "agent_vente";
  title: string;
  accent: string;
  children: React.ReactNode;
}) {
  if (embedded) return <div className="space-y-4">{children}</div>;
  return (
    <DashboardShell role={role} title={title} subtitle="" accent={accent}>
      {children}
    </DashboardShell>
  );
}

type SplitApi = { validate: () => boolean; create: () => Promise<any> };
type SharedCtx = {
  clientId: string;
  dateCommande: string;
  dateLivraison: string;
  urgent: boolean;
  onRegister: (type: string, api: SplitApi) => void;
  onMoney: (type: string, montant: number, avance: number, gratuit: boolean) => void;
};

function NewCommandeScreen() {
  const t = useT();
  const { role } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";
  const [split, setSplit] = useState(false);
  const { enabled: vlvpEnabled, isLoading: vlvpLoading } = useAddon(
    "vision_loin_pres" as any,
  );
  useEffect(() => {
    if (!vlvpLoading && !vlvpEnabled && split) setSplit(false);
  }, [vlvpLoading, vlvpEnabled, split]);

  const fetchClients = useServerFn(listClients);
  const { data: clients } = useQuery({
    queryKey: ["clients-select"],
    queryFn: () => fetchClients(),
    enabled: split,
  });

  const clientId = search.client_id ?? "";
  const clientName = useMemo(() => {
    const list = (clients as any[] | undefined) ?? [];
    return list.find((c) => c.id === clientId)?.nom_complet ?? "";
  }, [clients, clientId]);

  const [dateCommande, setDateCommande] = useState<string>(() =>
    new Date().toLocaleDateString("sv-SE"),
  );
  const [dateLivraison, setDateLivraison] = useState<string>(() =>
    suggestedDeliveryDate("vision_loin"),
  );
  const [urgent, setUrgent] = useState(false);
  const [confirmValid, setConfirmValid] = useState(false);
  const [busy, setBusy] = useState(false);
  const fallbackCode = useMemo(() => randomConfirmCode(), []);

  const apis = useRef<Record<string, SplitApi>>({});
  const [money, setMoney] = useState<Record<string, { m: number; a: number; g: boolean }>>({});
  const onRegister = useCallback((ty: string, api: SplitApi) => {
    apis.current[ty] = api;
  }, []);
  const onMoney = useCallback((ty: string, m: number, a: number, g: boolean) => {
    setMoney((prev) =>
      prev[ty] && prev[ty].m === m && prev[ty].a === a && prev[ty].g === g
        ? prev
        : { ...prev, [ty]: { m, a, g } },
    );
  }, []);

  const totalMontant = (money.vision_loin?.m ?? 0) + (money.vision_pres?.m ?? 0);
  const totalAvance = (money.vision_loin?.a ?? 0) + (money.vision_pres?.a ?? 0);
  const totalReste = Math.max(0, totalMontant - totalAvance);
  // Une commande gratuite n'exige pas de montant : le total peut rester à 0.
  const allGratuit = ["vision_loin", "vision_pres"].every((ty) => money[ty]?.g);
  const montantOk = allGratuit || totalMontant > 0;

  const minLivraison = new Date().toLocaleDateString("sv-SE");

  const shared: SharedCtx = {
    clientId,
    dateCommande,
    dateLivraison,
    urgent,
    onRegister,
    onMoney,
  };

  const submitAll = async () => {
    if (!clientId) {
      toast.error(t("warn.no_client_selected"));
      return;
    }
    if (!montantOk) {
      toast.error("Le montant total doit être supérieur à 0.");
      return;
    }
    if (!confirmValid) {
      toast.error("Veuillez recopier le code de confirmation.");
      return;
    }
    for (const ty of ["vision_loin", "vision_pres"] as const) {
      const api = apis.current[ty];
      if (!api) return;
      if (!api.validate()) {
        toast.error(`${TYPE_LABELS[ty]} : veuillez corriger le formulaire.`);
        return;
      }
    }

    setBusy(true);
    try {
      const c1 = await apis.current.vision_loin.create();
      const c2 = await apis.current.vision_pres.create();
      toast.success("Les 2 commandes ont été créées.");
      const ids = [c1?.id, c2?.id].filter(Boolean).join(",");
      navigate({
        to: "/dashboard/clients/$id",
        params: { id: clientId },
        search: ids ? ({ group_receipt: ids } as never) : undefined,
        hash: "commandes",
      });
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur lors de la création");
    } finally {
      setBusy(false);
    }
  };

  if (!split)
    return (
      <CreateCommandePage
        onSelectSplit={vlvpEnabled ? () => setSplit(true) : undefined}
      />
    );

  return (
    <DashboardShell
      role={guardRole}
      title={t("btn.new_commande")}
      subtitle="Vision de loin + Vision de près"
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      <div className="mb-4">
        <Button variant="outline" size="sm" onClick={() => setSplit(false)}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Revenir au formulaire simple
        </Button>
      </div>

      <div className="space-y-4">
        {/* Bloc nouvelle commande (partagé) */}
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("sec.nouvelle_commande")}
            </p>
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <h2 className="mt-1 text-xl font-semibold md:text-2xl md:font-bold">
                {t("sec.commande")}
                {clientName && (
                  <>
                    {" — "}
                    <span className="text-primary">{clientName}</span>
                  </>
                )}
              </h2>
              <div className="flex flex-col gap-3 md:flex-row md:items-start">
                <div className="min-w-[200px]">
                  <Field label={t("label.date_commande")}>
                    <DateField
                      value={dateCommande}
                      onChange={setDateCommande}
                      max={new Date().toLocaleDateString("sv-SE")}
                    />
                  </Field>
                </div>
                <div className="min-w-[200px]">
                  <Field label={t("label.date_livraison")}>
                    <DateField
                      value={dateLivraison}
                      onChange={setDateLivraison}
                      min={minLivraison}
                      disableNonWorking
                    />
                  </Field>
                </div>
                <Card className="w-full md:w-auto">
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div className="flex items-start gap-3">
                      <AlertTriangle
                        className={`mt-0.5 h-5 w-5 ${urgent ? "text-red-600" : "text-muted-foreground"}`}
                      />
                      <p className="text-sm font-medium">{t("label.commande_urgente")}</p>
                    </div>
                    <Switch checked={urgent} onCheckedChange={setUrgent} />
                  </CardContent>
                </Card>
              </div>
            </div>
            {!clientId && (
              <p className="mt-2 text-sm text-destructive">{t("warn.no_client_selected")}</p>
            )}
          </CardContent>
        </Card>

        {/* Bloc type (partagé) */}
        <Card>
          <CardContent className="p-4">
            <Field label={t("label.type_star")}>
              <Input value="Vision de loin + Vision de près" readOnly disabled />
            </Field>
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          {(["vision_loin", "vision_pres"] as const).map((ft) => (
            <div key={ft} className="rounded-xl border border-border p-3">
              <h3 className="mb-3 rounded-md bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground">
                {TYPE_LABELS[ft]}
              </h3>
              <CreateCommandePage embedded forcedType={ft} shared={shared} />
            </div>
          ))}
        </div>

        {/* Récapitulatif + confirmation (partagés) */}
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="p-4">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground md:text-lg md:font-bold">
              Récapitulatif
            </h3>
            <div className="grid gap-4 md:grid-cols-4">
              <Field label="Total montant">
                <Input value={totalMontant.toFixed(2)} readOnly disabled />
              </Field>
              <Field label="Total avances">
                <Input value={totalAvance.toFixed(2)} readOnly disabled />
              </Field>
              <Field label="Total restes">
                <Input value={totalReste.toFixed(2)} readOnly disabled />
              </Field>
              <div className="space-y-1.5 rounded-lg bg-primary/10 p-2 ring-2 ring-primary/60">
                <Label className="text-xs font-bold uppercase tracking-wide text-primary">
                  {t("label.code_confirmation")}
                </Label>
                <ConfirmCodeField
                  amount={totalAvance > 0 ? totalAvance : undefined}
                  code={totalAvance > 0 ? undefined : fallbackCode}
                  onValidChange={setConfirmValid}
                  compact
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setSplit(false)}>
            {t("btn.cancel")}
          </Button>
          <Button
            onClick={submitAll}
            disabled={busy || !clientId || !montantOk || !confirmValid}
          >

            <Save className="mr-2 h-4 w-4" />
            {busy ? t("btn.creating") : t("btn.create_commande")}
          </Button>
        </div>
      </div>
    </DashboardShell>
  );
}

function CreateCommandePage({
  embedded,
  forcedType,
  onSelectSplit,
  shared,
}: {
  embedded?: boolean;
  forcedType?: (typeof TYPES)[number];
  onSelectSplit?: () => void;
  shared?: SharedCtx;
} = {}) {


  const t = useT();
  const { role } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();

  const fetchClients = useServerFn(listClients);
  const fetchFournisseurs = useServerFn(listFournisseursForSelect);
  const fetchCaisse = useServerFn(isCaisseOpen);
  const fetchPrescriptions = useServerFn(listPrescriptions);
  const doCreate = useServerFn(createCommande);
  const doUpdatePrescriptionAdd = useServerFn(updatePrescriptionAddition);
  const fetchOne = useServerFn(getCommande);
  const fetchMonthlyCount = useServerFn(getCurrentMonthlyCount);
  const fetchClientDebt = useServerFn(getClientDebt);
  const qc = useQueryClient();


  const { data: monthlyCount } = useQuery({
    queryKey: ["commandes-monthly-count"],
    queryFn: () => fetchMonthlyCount(),
  });


  const { data: sourceCmd } = useQuery({
    queryKey: ["commande", search.replace_from],
    queryFn: () => fetchOne({ data: { id: search.replace_from as string } }),
    enabled: Boolean(search.replace_from),
  });
  const { data: reorderCmd } = useQuery({
    queryKey: ["commande", search.reorder_from],
    queryFn: () => fetchOne({ data: { id: search.reorder_from as string } }),
    enabled: Boolean(search.reorder_from),
  });
  const [replacementApplied, setReplacementApplied] = useState<string | null>(null);
  const [reorderApplied, setReorderApplied] = useState<string | null>(null);
  const replacementEye = (sourceCmd as any)?.casse_eye as
    | "od"
    | "og"
    | "both"
    | undefined;
  const reorderNumero = (reorderCmd as any)?.numero_commande as string | undefined;

  const { data: clients } = useQuery({
    queryKey: ["clients-select"],
    queryFn: () => fetchClients(),
  });
  const { data: fournisseurs } = useQuery({
    queryKey: ["fournisseurs-select"],
    queryFn: () => fetchFournisseurs(),
  });
  const { data: openCaisse, isLoading: caisseLoading } = useQuery({
    queryKey: ["caisse-open-status"],
    queryFn: () => fetchCaisse(),
  });

  const [clientId, setClientId] = useState<string>(search.client_id ?? "");
  const [type, setType] = useState<(typeof TYPES)[number] | "">(forcedType ?? "");
  const [lentilleType, setLentilleType] = useState<"origine" | "spherique">("origine");
  const [dateLivraison, setDateLivraison] = useState<string>("");
  
  const [dateCommande, setDateCommande] = useState<string>(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  });
  const [fournisseurId, setFournisseurId] = useState<string>("");
  // Preselect the default fournisseur (fallback: first of the list).
  useEffect(() => {
    if (fournisseurId) return;
    const list = (fournisseurs as any[] | undefined) ?? [];
    const def = list.find((f) => f.is_default) ?? list[0];
    if (def?.id) setFournisseurId(def.id);
  }, [fournisseurs, fournisseurId]);
  const [montant, setMontant] = useState<string>("0");
  const [avance, setAvance] = useState<string>("0");
  const [gratuit, setGratuit] = useState<boolean>(false);
  const [montureSource, setMontureSource] = useState<"" | "boutique" | "donnee">("");
  const [montureMarque, setMontureMarque] = useState("");

  const [typeVerres, setTypeVerres] = useState("");
  const [lentilles, setLentilles] = useState("");
  const [quantite, setQuantite] = useState("1");

  // Suggestions de type de verre (mêmes options que dans commandes/ancienne)
  const SHOW_TYPE_VERRE_SUGGESTIONS = true;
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
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const [urgent, setUrgent] = useState(false);
  const [rdvDuree, setRdvDuree] = useState<string>("12");
  const { enabled: rdvEnabled } = useAddon("rendez_vous" as any);
  const [eyesOrdered, setEyesOrdered] = useState<"both" | "od" | "og" | "">("both");
  const [eyesError, setEyesError] = useState<string>("");

  // Code de confirmation pour la création de commande (affiché dans le bloc financier)
  const [confirmValid, setConfirmValid] = useState(false);
  const fallbackCode = useMemo(() => randomConfirmCode(), []);

  // Correction (snapshot, modifiable, ne modifie pas la prescription d'origine)
  const [odSphere, setOdSphere] = useState("");
  const [odCylinder, setOdCylinder] = useState("");
  const [odAxe, setOdAxe] = useState("");
  const [odAddition, setOdAddition] = useState("");
  const [ogSphere, setOgSphere] = useState("");
  const [ogCylinder, setOgCylinder] = useState("");
  const [ogAxe, setOgAxe] = useState("");
  const [ogAddition, setOgAddition] = useState("");
  const [prescriptionLoaded, setPrescriptionLoaded] = useState<string | null>(null);
  const [prescriptionLoadedType, setPrescriptionLoadedType] = useState<"interne" | "externe" | null>(null);
  // Vision de près: si la correction chargée n'a PAS d'addition (=0 ou vide),
  // on affiche un seul champ Addition + un toggle "OD + OG" activé par défaut.
  const [prescriptionHadAddition, setPrescriptionHadAddition] = useState(false);
  // Valeurs d'addition d'origine issues de la prescription — permettent de restaurer
  // l'addition quand l'utilisateur repasse en VP/DF/Progressif après un passage en VL.
  const [prescOdAdd, setPrescOdAdd] = useState("");
  const [prescOgAdd, setPrescOgAdd] = useState("");
  const [singleAddOn, setSingleAddOn] = useState(true);
  const [singleAddition, setSingleAddition] = useState("");
  const [zeroAddAck, setZeroAddAck] = useState(false);

  // Mode "single addition" actif : VP/DF/Progressif + aucune addition préexistante + toggle ON.
  const typeNeedsAddition =
    type === "vision_pres" || type === "double_foyer" || type === "progressif";
  const singleAddActive =
    typeNeedsAddition && !prescriptionHadAddition && singleAddOn;

  const additionBlocked = (() => {
    if (!typeNeedsAddition) return false;
    if (singleAddActive) {
      const n = parseFloat(singleAddition.replace(/^\+/, ""));
      return !Number.isFinite(n) || n === 0;
    }
    const odN = parseFloat(odAddition.replace(/^\+/, ""));
    const ogN = parseFloat(ogAddition.replace(/^\+/, ""));
    const odOk = Number.isFinite(odN) && odN !== 0;
    const ogOk = Number.isFinite(ogN) && ogN !== 0;
    const needOd = eyesOrdered !== "og";
    const needOg = eyesOrdered !== "od";
    if (needOd && needOg) return !(odOk || ogOk);
    if (needOd) return !odOk;
    return !ogOk;
  })();

  // Sync single addition -> od/og addition (et donc recalcul des sphères VP).
  useEffect(() => {
    if (!singleAddActive) return;
    setOdAddition(singleAddition);
    setOgAddition(singleAddition);
  }, [singleAddActive, singleAddition]);

  // Quand on désactive le toggle single, on vide le champ unique.
  useEffect(() => {
    if (!singleAddOn) setSingleAddition("");
  }, [singleAddOn]);

  // Vision de loin : pas d'addition. On force à 0 pour éviter d'envoyer une
  // valeur héritée d'une prescription précédente.
  useEffect(() => {
    if (type === "vision_loin") {
      setOdAddition("");
      setOgAddition("");
    } else if (
      (type === "vision_pres" || type === "double_foyer" || type === "progressif") &&
      prescriptionHadAddition
    ) {
      setOdAddition((v) => (v === "" ? prescOdAdd : v));
      setOgAddition((v) => (v === "" ? prescOgAdd : v));
    }
  }, [type, prescriptionHadAddition, prescOdAdd, prescOgAdd]);

  // Auto-set the suggested delivery date whenever the type changes.
  // VL / VP / Lentilles → today + 2 business days.
  // Double foyer / Progressif → today + 7 business days.
  // Sundays and Moroccan public holidays are skipped.
  useEffect(() => {
    if (shared) return;
    if (!type) return;
    setDateLivraison(suggestedDeliveryDate(type));
  }, [type, shared]);

  // Mode "vision de loin + vision de près" : champs partagés pilotés par le parent.
  useEffect(() => {
    if (!shared) return;
    setClientId(shared.clientId);
    setDateCommande(shared.dateCommande);
    setDateLivraison(shared.dateLivraison);
    setUrgent(shared.urgent);
  }, [shared?.clientId, shared?.dateCommande, shared?.dateLivraison, shared?.urgent]);

  // Bloc Correction déplié par défaut, repliable via chevron dans le titre.
  const [correctionOpen, setCorrectionOpen] = useState(true);
  // Bloc Écarts pupillaires caché par défaut, dépliable via chevron dans le titre.
  const [ecartsOpen, setEcartsOpen] = useState(false);
  // Sphère de base "Vision de loin" — référence pour le recalcul VP = VL + Add.
  const [odSphereBaseVL, setOdSphereBaseVL] = useState("");
  const [ogSphereBaseVL, setOgSphereBaseVL] = useState("");

  // Prefill correction values from the patient's latest prescription
  const { data: prescriptionList } = useQuery({
    queryKey: ["client-prescriptions", clientId],
    queryFn: () => fetchPrescriptions({ data: { client_id: clientId } }),
    enabled: Boolean(clientId),
  });

  // When prescriptions arrive, prefill once per client
  useMemo(() => {
    // When reordering, the source order's correction values take precedence.
    if (search.reorder_from) return;
    const rows = (prescriptionList as any[]) ?? [];
    if (!clientId || rows.length === 0) return;
    const target =
      (search.prescription_id && rows.find((r) => r.id === search.prescription_id)) ||
      rows[0];
    if (!target) return;
    if (prescriptionLoaded === target.id) return;
    const s = (v: any) => (v === null || v === undefined ? "" : String(v));
    const sign = (v: any) => {
      if (v === null || v === undefined || v === "") return "";
      const n = Number(v);
      if (!Number.isFinite(n)) return String(v);
      const t = n.toFixed(2);
      return n > 0 ? `+${t}` : t;
    };
    const odS = sign(target.od_sphere);
    const ogS = sign(target.og_sphere);
    const odA = s(target.od_addition);
    const ogA = s(target.og_addition);
    const odAn = Number(target.od_addition) || 0;
    const ogAn = Number(target.og_addition) || 0;
    setPrescriptionHadAddition(odAn > 0 || ogAn > 0);
    setPrescOdAdd(odA);
    setPrescOgAdd(ogA);
    setOdSphereBaseVL(odS);
    setOgSphereBaseVL(ogS);
    setOdCylinder(sign(target.od_cylinder));
    setOdAxe(s(target.od_axe));
    setOdAddition(odA);
    setOgCylinder(sign(target.og_cylinder));
    setOgAxe(s(target.og_axe));
    setOgAddition(ogA);
    if (type === "vision_pres") {
      setOdSphere(addSphere(odS, odA));
      setOgSphere(addSphere(ogS, ogA));
    } else {
      setOdSphere(odS);
      setOgSphere(ogS);
    }
    setPrescriptionLoaded(target.id);
    setPrescriptionLoadedType((target.type as "interne" | "externe" | undefined) ?? null);
  }, [prescriptionList, clientId, search.prescription_id, prescriptionLoaded, type]);

  // Recalcul automatique selon le type (VL ↔ VP) et l'addition
  useEffect(() => {
    if (type === "vision_pres") {
      setOdSphere(addSphere(odSphereBaseVL, odAddition));
      setOgSphere(addSphere(ogSphereBaseVL, ogAddition));
    } else if (type === "vision_loin" || type === "double_foyer" || type === "progressif") {
      setOdSphere(odSphereBaseVL);
      setOgSphere(ogSphereBaseVL);
    }
  }, [type, odAddition, ogAddition, odSphereBaseVL, ogSphereBaseVL]);

  // Prefill from a casse_montage source commande (partial replacement order)
  useEffect(() => {
    const src = sourceCmd as any;
    if (!src || !src.casse_eye) return;
    if (replacementApplied === src.id) return;
    setClientId(src.client_id ?? "");
    if (src.type) setType(src.type);
    if (src.fournisseur_id) setFournisseurId(src.fournisseur_id);
    if (src.type_verres) setTypeVerres(src.type_verres);
    const s = (v: any) => (v === null || v === undefined ? "" : String(v));
    if (src.casse_eye === "od" || src.casse_eye === "both") {
      setOdSphere(signStr(src.od_sphere));
      setOdSphereBaseVL(signStr(src.od_sphere));
      setOdCylinder(signStr(src.od_cylinder));
      setOdAxe(s(src.od_axe));
      setOdAddition(s(src.od_addition));
    }
    if (src.casse_eye === "og" || src.casse_eye === "both") {
      setOgSphere(signStr(src.og_sphere));
      setOgSphereBaseVL(signStr(src.og_sphere));
      setOgCylinder(signStr(src.og_cylinder));
      setOgAxe(s(src.og_axe));
      setOgAddition(s(src.og_addition));
    }
    setNotes(
      `Commande de remplacement (casse ${
        src.casse_eye === "both" ? "OD + OG" : src.casse_eye.toUpperCase()
      }) — référence ${src.numero_commande ?? src.id}`,
    );
    setEyesOrdered(src.casse_eye === "od" || src.casse_eye === "og" ? src.casse_eye : "both");
    setReplacementApplied(src.id);
  }, [sourceCmd, replacementApplied]);

  // Prefill from a "Commander à nouveau" source: copy every field, reset
  // delivery date / notes / urgency, generate a fresh order.
  useEffect(() => {
    const src = reorderCmd as any;
    if (!src) return;
    if (reorderApplied === src.id) return;
    const s = (v: any) => (v === null || v === undefined ? "" : String(v));
    setClientId(src.client_id ?? "");
    // Type de vision préremplie depuis la commande source.
    setType((src.type ?? "") as any);
    setFournisseurId(src.fournisseur_id ?? "");
    setTypeVerres(s(src.type_verres));
    setLentilles(s(src.lentilles));
    // Montant prérempli depuis la commande source.
    setMontant(s(src.montant));
    setAvance("0");
    setQuantite(s(src.quantite) || "1");
    // Informations monture préremplies depuis la commande source.
    setMontureSource((src.monture_source ?? "") as "" | "boutique" | "donnee");
    setMontureMarque(s(src.monture_marque));
    if (src.lentille_type) setLentilleType(src.lentille_type);

    // Yeux à commander préremplis par défaut (les deux yeux).
    setEyesOrdered("both");
    setOdSphere(signStr(src.od_sphere));
    setOdSphereBaseVL(src.type === "vision_pres" ? subSphere(signStr(src.od_sphere), s(src.od_addition)) : signStr(src.od_sphere));
    setOdCylinder(signStr(src.od_cylinder));
    setOdAxe(s(src.od_axe));
    setOdAddition(s(src.od_addition));
    setOgSphere(signStr(src.og_sphere));
    setOgSphereBaseVL(src.type === "vision_pres" ? subSphere(signStr(src.og_sphere), s(src.og_addition)) : signStr(src.og_sphere));
    setOgCylinder(signStr(src.og_cylinder));
    setOgAxe(s(src.og_axe));
    setOgAddition(s(src.og_addition));
    if (src.progressive) {
      setEpOd(s(src.progressive.ecart_pupillaire_od));
      setEpOg(s(src.progressive.ecart_pupillaire_og));
      setHpOd(s(src.progressive.hauteur_pupillaire_od));
      setHpOg(s(src.progressive.hauteur_pupillaire_og));
      setGrandDia(s(src.progressive.grand_diametre));
      setHauteurCal(s(src.progressive.hauteur_calibre));
      setPont(s(src.progressive.pont));
    }
    setUrgent(false);
    setDateLivraison("");
    setNotes("");
    setReorderApplied(src.id);
  }, [reorderCmd, reorderApplied]);


  // Édition manuelle : on garde la valeur saisie et on met à jour la base VL
  // pour rester cohérent (en VP, base = sphère affichée − addition).
  const handleOdSphereChange = (v: string) => {
    setOdSphere(v);
    setOdSphereBaseVL(type === "vision_pres" ? subSphere(v, odAddition) : v);
  };
  const handleOgSphereChange = (v: string) => {
    setOgSphere(v);
    setOgSphereBaseVL(type === "vision_pres" ? subSphere(v, ogAddition) : v);
  };

  // Progressive / Écarts pupillaires (VL, VP, DF, PRG)
  const [epOd, setEpOd] = useState("");
  const [epOg, setEpOg] = useState("");
  const [hpOd, setHpOd] = useState("");
  const [hpOg, setHpOg] = useState("");
  const [grandDia, setGrandDia] = useState("");
  const [hauteurCal, setHauteurCal] = useState("");
  const [pont, setPont] = useState("");
  const [progErrors, setProgErrors] = useState<Record<string, string>>({});
  const [epPrefilled, setEpPrefilled] = useState<string | null>(null);

  // Prefill EP OD/OG from client's fiche when a client is selected (once).
  // HP OD/OG default to "0". If the client has no EP, default "0".
  useEffect(() => {
    if (!clientId) return;
    if (epPrefilled === clientId) return;
    if (search.reorder_from) return;
    const list = (clients as any[] | undefined) ?? [];
    const cli = list.find((c) => c.id === clientId);
    if (!cli) return;
    setEpOd(cli.ep_od != null ? String(cli.ep_od) : "0");
    setEpOg(cli.ep_og != null ? String(cli.ep_og) : "0");
    setHpOd((v) => (v === "" ? "0" : v));
    setHpOg((v) => (v === "" ? "0" : v));
    setEpPrefilled(clientId);
  }, [clientId, clients, epPrefilled, search.reorder_from]);

  const validateProgressive = () => {
    const errs: Record<string, string> = {};
    const required = (v: string, key: string) => {
      if (v.trim() === "") {
        errs[key] = t("warn.required");
        return false;
      }
      const n = parseFloat(v);
      if (Number.isNaN(n)) {
        errs[key] = t("warn.invalid_num");
        return false;
      }
      return true;
    };
    const positive = (v: string, key: string) => {
      if (!required(v, key)) return;
      if (parseFloat(v) <= 0) errs[key] = t("warn.positive_strict");
    };
    const positiveOrZero = (v: string, key: string) => {
      if (!required(v, key)) return;
      if (parseFloat(v) < 0) errs[key] = t("warn.positive");
    };
    positive(epOd, "epOd");
    positive(epOg, "epOg");
    positive(hpOd, "hpOd");
    positive(hpOg, "hpOg");
    positive(grandDia, "grandDia");
    positive(hauteurCal, "hauteurCal");
    positive(pont, "pont");
    return errs;
  };




  const reste = useMemo(() => {
    const m = parseFloat(montant) || 0;
    const a = parseFloat(avance) || 0;
    return (m - a).toFixed(2);
  }, [montant, avance]);

  const clientName = useMemo(() => {
    const list = (clients as any[] | undefined) ?? [];
    return list.find((c) => c.id === clientId)?.nom_complet ?? "";
  }, [clients, clientId]);
  const clientPhone = useMemo(() => {
    const list = (clients as any[] | undefined) ?? [];
    return list.find((c) => c.id === clientId)?.telephone ?? null;
  }, [clients, clientId]);

  const odAxeNum = odAxe === "" ? null : parseInt(odAxe, 10);
  const ogAxeNum = ogAxe === "" ? null : parseInt(ogAxe, 10);
  const odCylZero = (() => { const n = parseFloat(odCylinder.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })();
  const ogCylZero = (() => { const n = parseFloat(ogCylinder.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })();
  const odAxeInvalid =
    !odCylZero && odAxe !== "" && (Number.isNaN(odAxeNum as number) || (odAxeNum as number) < 0 || (odAxeNum as number) > 180);
  const ogAxeInvalid =
    !ogCylZero && ogAxe !== "" && (Number.isNaN(ogAxeNum as number) || (ogAxeNum as number) < 0 || (ogAxeNum as number) > 180);

  const createMut = useMutation({
    mutationFn: async () => {
      const toNum = (v: string) => (v === "" ? null : parseFloat(v));
      const toInt = (v: string) => (v === "" ? null : parseInt(v, 10));
      const payload: any = {
        client_id: clientId,
        prescription_id:
          search.prescription_id ??
          ((reorderCmd as any)?.prescription_id ?? null),
        fournisseur_id: fournisseurId || null,
        type,
        date_livraison: dateLivraison || null,
        date_commande: dateCommande || null,
        rdv_duree_mois: rdvEnabled ? parseInt(rdvDuree, 10) : null,
        montant: parseFloat(montant) || 0,
        avance: parseFloat(avance) || 0,
        monture_source: type === "lentilles" ? null : montureSource,
        monture_marque:
          type !== "lentilles" && montureSource === "boutique"
            ? montureMarque || null
            : null,
        monture_client_provided:
          type !== "lentilles" && montureSource === "donnee" ? true : null,

        type_verres: typeVerres || null,
        lentilles: type === "lentilles" ? lentilles || null : null,
        quantite: parseInt(quantite, 10) || 1,
        notes: notes || null,
        urgent,
        od_sphere: toNum(odSphere),
        od_cylinder: type === "lentilles" && lentilleType === "spherique" ? null : toNum(odCylinder),
        od_axe: type === "lentilles" && lentilleType === "spherique"
          ? null
          : ((toNum(odCylinder) ?? 0) === 0 ? 0 : toInt(odAxe)),
        od_addition: type === "lentilles" ? null : toNum(odAddition),
        og_sphere: toNum(ogSphere),
        og_cylinder: type === "lentilles" && lentilleType === "spherique" ? null : toNum(ogCylinder),
        og_axe: type === "lentilles" && lentilleType === "spherique"
          ? null
          : ((toNum(ogCylinder) ?? 0) === 0 ? 0 : toInt(ogAxe)),
        og_addition: type === "lentilles" ? null : toNum(ogAddition),
        eyes_ordered: eyesOrdered || "both",
        lentille_type: type === "lentilles" ? lentilleType : null,
        based_on_id: search.reorder_from ?? null,
      };
      if (type === "progressif") {
        payload.progressive = {
          ecart_pupillaire_od: toNum(epOd),
          ecart_pupillaire_og: toNum(epOg),
          hauteur_pupillaire_od: toNum(hpOd),
          hauteur_pupillaire_og: toNum(hpOg),
          grand_diametre: toNum(grandDia),
          hauteur_calibre: toNum(hauteurCal),
          pont: toNum(pont),
        };
      } else if (
        type === "vision_loin" ||
        type === "vision_pres" ||
        type === "double_foyer"
      ) {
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
      const created = await doCreate({ data: payload });
      // Report de l'addition saisie sur la correction (prescription) liée.
      const linkedPrescriptionId =
        (search.prescription_id as string | undefined) ??
        (((reorderCmd as any)?.prescription_id ?? null) as string | null);
      if (linkedPrescriptionId && type !== "lentilles" && type !== "vision_loin") {
        const odAddVal = Math.max(0, parseFloat(odAddition.replace(/^\+/, "")) || 0);
        const ogAddVal = Math.max(0, parseFloat(ogAddition.replace(/^\+/, "")) || 0);
        if (odAddVal > 0 || ogAddVal > 0) {
          try {
            await doUpdatePrescriptionAdd({
              data: {
                id: linkedPrescriptionId,
                od_addition: odAddVal,
                og_addition: ogAddVal,
              },
            });
          } catch (e) {
            // Ne bloque pas la création de commande si le report échoue.
            console.warn("[commande.new] update prescription addition failed", e);
          }
        }
      }
      return created;
    },

    onSuccess: (created: any) => {
      qc.invalidateQueries({ queryKey: ["commandes-monthly-count"] });
      if (shared) return;
      toast.success(t("toast.commande_created"));
      setCreatedCommande(created);
      // `replace` : la page de création est retirée de l'historique pour qu'un
      // retour arrière (ou un refresh après un plantage) ne puisse pas
      // re-soumettre le formulaire et créer un doublon.
      navigate({
        to: "/dashboard/commandes/$id",
        params: { id: created.id },
        replace: true,
      });
    },


    onError: (e: Error) => toast.error(e.message),
  });

  const [createdCommande, setCreatedCommande] = useState<any>(null);
  const submittingRef = useRef(false);
  
  const [consentCylindreFab, setConsentCylindreFab] = useState(false);
  const [consentDette, setConsentDette] = useState(false);

  const { data: clientDebt } = useQuery({
    queryKey: ["client-debt", clientId],
    queryFn: () => fetchClientDebt({ data: { client_id: clientId } }),
    enabled: Boolean(clientId),
  });
  const detteMontant = (clientDebt as any)?.dette ?? 0;
  const hasDette = detteMontant > 0;
  // Reset consent when client changes.
  useEffect(() => {
    setConsentDette(false);
  }, [clientId]);

  const odCylNum = parseFloat(odCylinder);
  const ogCylNum = parseFloat(ogCylinder);
  const cylindreFabrication =
    type !== "" &&
    type !== "lentilles" &&
    ((!Number.isNaN(odCylNum) && eyesOrdered !== "og" && odCylNum < -3) ||
      (!Number.isNaN(ogCylNum) && eyesOrdered !== "od" && ogCylNum < -3));

  const cylindrePositif =
    type !== "" &&
    type !== "lentilles" &&
    ((!Number.isNaN(odCylNum) && eyesOrdered !== "og" && odCylNum > 0) ||
      (!Number.isNaN(ogCylNum) && eyesOrdered !== "od" && ogCylNum > 0));

  const minLivraison = (() => {
    const d = new Date();
    if (type === "progressif") d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  })();


  const guardRole = role === "agent_vente" ? "agent_vente" : "admin";
  const backHome = role ? ROLE_HOME[role] : "/dashboard/admin";

  const runValidation = (): boolean => {

    if (!clientId) {
      toast.error(t("toast.select_client"));
      return false;
    }
    if (!type) {
      toast.error(t("toast.type_vision_required"));
      return false;
    }
    if (odAxeInvalid || ogAxeInvalid) {
      toast.error(t("toast.axe_invalid"));
      return false;
    }
       if (typeNeedsAddition) {
      const isMult = (n: number) => Math.abs(n * 4 - Math.round(n * 4)) < 1e-9;
      if (singleAddActive) {
        const n = parseFloat(singleAddition.replace(/^\+/, ""));
        const nSafe = Number.isFinite(n) ? n : 0;
        if (nSafe <= 0) {
          toast.error("L'addition est obligatoire et doit être positive.");
          return false;
        }
        if (!isMult(nSafe)) {
          toast.error("L'addition doit être un multiple de 0,25.");
          return false;
        }
      } else {
        const odN = parseFloat(odAddition.replace(/^\+/, ""));
        const ogN = parseFloat(ogAddition.replace(/^\+/, ""));
        const odSafe = Number.isFinite(odN) ? odN : 0;
        const ogSafe = Number.isFinite(ogN) ? ogN : 0;
        const needOd = eyesOrdered !== "og";
        const needOg = eyesOrdered !== "od";
        if ((needOd && odSafe < 0) || (needOg && ogSafe < 0)) {
          toast.error("L'addition ne peut pas être négative.");
          return false;
        }
        if ((needOd && !isMult(odSafe)) || (needOg && !isMult(ogSafe))) {
          toast.error("L'addition doit être un multiple de 0,25.");
          return false;
        }
        const hasPositive = (needOd && odSafe > 0) || (needOg && ogSafe > 0);
        if (!hasPositive) {
          toast.error("Au moins un œil doit avoir une addition positive.");
          return false;
        }
      }
    }
    if (!eyesOrdered) {
      const msg = t("toast.select_eyes");
      setEyesError(msg);
      toast.error(msg);
      return false;
    }
    setEyesError("");
    if (type !== "lentilles") {
      if (!montureSource) {
        toast.error(t("toast.select_monture_source"));
        return false;
      }
      if (!typeVerres.trim()) {
        toast.error(t("toast.type_verre_required"));
        return false;
      }
    }
    if (type === "progressif") {
      const errs = validateProgressive();
      setProgErrors(errs);
      if (Object.keys(errs).length > 0) {
        toast.error(t("toast.progressif_incomplete"));
        return false;
      }
    } else {
      setProgErrors({});
    }
    if (!dateLivraison) {
      toast.error(t("toast.date_livraison_required"));
      return false;
    }
    if (dateLivraison < minLivraison) {
      toast.error(
        type === "progressif"
          ? "Pour un verre progressif, la date de livraison doit être au moins 7 jours après aujourd'hui."
          : "La date de livraison ne peut pas être antérieure à aujourd'hui.",
      );
      return false;
    }
    if (cylindreFabrication && !consentCylindreFab) {
      toast.error("Veuillez confirmer le surcoût / délai (cylindre de fabrication).");
      return false;
    }
    if (!gratuit && (parseFloat(montant) || 0) <= 0) {
      toast.error("Le montant doit être supérieur à 0.");
      return false;
    }
    if ((parseFloat(avance) || 0) > (parseFloat(montant) || 0) + 0.001) {
      toast.error(t("warn.avance_gt_total"));
      return false;
    }
    return true;
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // Verrou anti double-soumission (double-clic / double "Entrée").
    if (submittingRef.current || createMut.isPending || createdCommande) return;
    if (!runValidation()) return;
    submittingRef.current = true;
    createMut.mutate(undefined, {
      onSettled: () => {
        submittingRef.current = false;
      },
    });
  };

  // Enregistrement de l'API auprès du parent (mode split VL + VP).
  useEffect(() => {
    if (!shared || !forcedType) return;
    shared.onRegister(forcedType, {
      validate: runValidation,
      create: () => createMut.mutateAsync(),
    });
  });

  useEffect(() => {
    if (!shared || !forcedType) return;
    shared.onMoney(forcedType, parseFloat(montant) || 0, parseFloat(avance) || 0, gratuit);
  }, [montant, avance, gratuit, forcedType, shared?.onMoney]);



  if (!caisseLoading && !openCaisse) {
    return (
      <DashboardShell
        role={guardRole}
        title={t("btn.new_commande")}
        subtitle=""
        accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
      >
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-6 text-center">
          <p className="text-amber-900 dark:text-amber-200">
            {t("warn.no_caisse")}
          </p>
          <Button className="mt-4" onClick={() => navigate({ to: "/dashboard/caisses" })}>
            {t("btn.open_caisse")}
          </Button>
        </div>
      </DashboardShell>
    );
  }

  // Wait for the source order to be loaded AND applied before rendering the form,
  // so the Select inputs (Type / Fournisseur / Monture source) start out controlled
  // with the prefilled values instead of switching from uncontrolled → controlled
  // (Radix Select ignores the value change in that case).
  const reorderPending =
    Boolean(search.reorder_from) &&
    (!reorderCmd || reorderApplied !== (reorderCmd as any)?.id);
  if (reorderPending) {
    return (
      <DashboardShell
        role={guardRole}
        title={t("btn.new_commande")}
        subtitle=""
        accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
      >
        <div className="rounded-xl border border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
          Préparation du formulaire à partir de la commande précédente…
        </div>
      </DashboardShell>
    );
  }

  return (
    <MaybeShell
      embedded={embedded}
      role={guardRole}
      title={t("btn.new_commande")}
      accent={guardRole === "admin" ? "bg-primary" : "bg-emerald-500"}
    >
      {!embedded && (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <BackButton fallback="/dashboard/clients" />
        {monthlyCount && (
          <span className="inline-flex w-fit items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/10 px-3 py-1 text-sm font-semibold text-indigo-700 dark:text-indigo-300">
            🔢 Prochaine position : {monthlyCount.count + 1}/{monthlyCount.month}
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              ({monthlyCount.count} commande{monthlyCount.count > 1 ? "s" : ""} ce mois)
            </span>
          </span>
        )}
        {createdCommande?.monthly_position && (
          <MonthlyPositionChip
            position={createdCommande.monthly_position}
            createdAt={createdCommande.created_at}
            size="md"
          />
        )}
      </div>
      )}



      {replacementEye && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-900 dark:text-red-200">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">
              Commande de remplacement partielle —{" "}
              {CASSE_EYE_LABELS[replacementEye] ?? replacementEye}
            </p>
            <p className="text-xs">
              Seules les corrections de l'œil cassé sont pré-remplies. À recommander :{" "}
              <span className="font-semibold">
                {CASSE_EYE_LABELS[replacementEye] ?? replacementEye}
              </span>
              .
            </p>
          </div>
        </div>
      )}

      {search.reorder_from && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div>
            <p className="font-semibold">
              Nouvelle commande basée sur {reorderNumero ?? "une commande livrée"}
            </p>
            <p className="text-xs text-muted-foreground">
              Tous les champs ont été pré-remplis et restent modifiables. Saisissez une nouvelle
              date de livraison souhaitée.
            </p>
          </div>
        </div>
      )}



      <form onSubmit={submit} className="space-y-4">
        {hasDette && (
          <Card className="border-red-500/60 bg-red-500/10">
            <CardContent className="p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                <div className="space-y-3">
                  <p className="text-sm font-semibold text-red-900 dark:text-red-100">
                    {t("warn.dette_prefix")}{" "}
                    <span className="text-base">{Number(detteMontant).toFixed(2)} DH</span>.
                  </p>
                  <p className="text-xs text-red-900/80 dark:text-red-100/80">
                    {t("warn.dette_confirm")}
                  </p>
                  <label className="flex items-start gap-2 text-sm text-red-900 dark:text-red-100">
                    <Checkbox
                      checked={consentDette}
                      onCheckedChange={(v) => setConsentDette(!!v)}
                      className="mt-0.5"
                    />
                    <span>
                      {t("warn.dette_ack")}
                    </span>
                  </label>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {(!hasDette || consentDette) && (
          <>
        {!shared && (
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("sec.nouvelle_commande")}
            </p>
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <h2 className="mt-1 text-xl md:text-2xl font-semibold md:font-bold">
                {t("sec.commande")}
                {clientName && (
                  <>
                    {" — "}
                    <span className="text-primary">{clientName}</span>
                  </>
                )}
              </h2>
              <div className="flex flex-col gap-3 md:flex-row md:items-start">
			                  <div className="min-w-[220px]">
                  <Field label="Fournisseur">
                    <Select
                      value={fournisseurId || undefined}
                      onValueChange={(v) => setFournisseurId(v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t("ph.select")} />
                      </SelectTrigger>
                      <SelectContent>
                        {((fournisseurs as any[] | undefined) ?? []).map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.nom}
                            {f.is_default ? " · par défaut" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                <div className="min-w-[220px]">
                  <Field label={t("label.date_commande")}>
                    <DateField
                      value={dateCommande}
                      onChange={setDateCommande}
                      max={new Date().toLocaleDateString("sv-SE")}
                    />
                  </Field>
                </div>
                <Card className="w-full md:w-auto">
                  <CardContent className="flex items-center justify-between gap-4 p-4 md:min-w-[260px]">
                    <div className="flex items-start gap-3">
                      <AlertTriangle
                        className={`mt-0.5 h-5 w-5 ${urgent ? "text-red-600" : "text-muted-foreground"}`}
                      />
                      <div>
                        <p className="text-sm font-medium">{t("label.commande_urgente")}</p>
                      </div>
                    </div>
                    <Switch checked={urgent} onCheckedChange={setUrgent} aria-label={t("label.commande_urgente")} />
                  </CardContent>
                </Card>
              </div>
            </div>
            {!clientId && (
              <p className="mt-2 text-sm text-destructive">
                {t("warn.no_client_selected")}
              </p>
            )}
          </CardContent>
        </Card>
        )}


        <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-2">
          <div className={`grid gap-3 md:col-span-2 ${shared ? "md:grid-cols-2" : "md:grid-cols-[1fr_1fr_2fr]"}`}>
            {!shared && (
            <Field label={t("label.type_star")}>
              <Select
                value={type || undefined}
                disabled={Boolean(forcedType)}
                onValueChange={(v) => {
                  if (v === "vision_loin_pres") {
                    onSelectSplit?.();
                    return;
                  }
                  setType(v as any);
                  if (!eyesOrdered) setEyesOrdered("both");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("ph.select")} />
                </SelectTrigger>
                <SelectContent>
                  {TYPES.map((ty) => (
                    <Fragment key={ty}>
                      <SelectItem value={ty}>{TYPE_LABELS[ty]}</SelectItem>
                      {ty === "vision_pres" && !forcedType && onSelectSplit && (
                        <SelectItem value="vision_loin_pres">
                          Vision de loin + Vision de près
                        </SelectItem>
                      )}
                    </Fragment>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            )}




            {type !== "lentilles" && (
              <>
                <Field label="Monture (source) *">
                  <div className="flex flex-wrap gap-4 pt-1">
                    {[
                      { v: "boutique", label: "Boutique" },
                      { v: "donnee", label: "Donnée par le client" },
                    ].map((opt) => (
                      <label
                        key={opt.v}
                        className="inline-flex items-center gap-2 cursor-pointer text-sm"
                      >
                        <input
                          type="radio"
                          name="monture-source"
                          value={opt.v}
                          checked={montureSource === opt.v}
                          onChange={() => setMontureSource(opt.v as any)}

                          className="h-4 w-4 accent-primary"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </Field>



                <Field label="Type de verre *">
                  <Input
                    value={typeVerres}
                    onChange={(e) => onTypeVerresChange(e.target.value)}
                    placeholder="Ex: Anti-reflet, Photochromique…"
                    list={SHOW_TYPE_VERRE_SUGGESTIONS ? "type-verres-suggestions" : undefined}
                    autoComplete="nope"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                  />
                  {SHOW_TYPE_VERRE_SUGGESTIONS && typeVerresSuggestions.length > 0 && (
                    <datalist id="type-verres-suggestions">
                      {typeVerresSuggestions.map((v) => (
                        <option key={v} value={v} />
                      ))}
                    </datalist>
                  )}
                </Field>
              </>
            )}
          </div>

          {type === "lentilles" && (
            <Field label={t("label.lentilles")}>
              <Input
                value={lentilles}
                onChange={(e) => setLentilles(e.target.value)}
                placeholder={t("ph.lentille_ref")}
              />
            </Field>
          )}
          </CardContent>
        </Card>


        {/* Correction (prefilled from latest prescription, editable, no impact on patient file) */}
        {type && (
          <Card>
            <CardContent className="p-4">
              <button
                type="button"
                onClick={() => setCorrectionOpen((v) => !v)}
                aria-expanded={correctionOpen}
                className={`flex w-full flex-wrap items-center justify-between gap-2 text-left ${correctionOpen ? "mb-4" : ""}`}
              >
                <span className="flex items-center gap-2">
                  <ChevronDown
                    className={`h-4 w-4 text-red-600 transition-transform ${correctionOpen ? "" : "-rotate-90"}`}
                  />
                  <span className="flex flex-wrap items-center gap-2 text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-red-600">
                    Correction
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] md:text-xs font-bold tracking-wide ${
                        eyesOrdered === "od"
                          ? "bg-blue-100 text-blue-700 border border-blue-300"
                          : eyesOrdered === "og"
                          ? "bg-amber-100 text-amber-700 border border-amber-300"
                          : "bg-emerald-100 text-emerald-700 border border-emerald-300"
                      }`}
                    >
                      {eyesOrdered === "od" ? "OD SEULEMENT" : eyesOrdered === "og" ? "OG SEULEMENT" : "OD + OG"}
                    </span>
                    {type ? <span className="text-red-600">— {TYPE_LABELS[type] ?? type}</span> : null}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {prescriptionLoaded
                    ? "Pré-rempli depuis la dernière prescription. Modifiable — n'écrase pas le dossier patient."
                    : clientId
                    ? "Aucune prescription trouvée pour ce patient — saisie manuelle."
                    : "Sélectionnez un patient pour pré-remplir les valeurs."}
                </span>
              </button>

              {correctionOpen && (
                <>
              {type === "lentilles" && (
                <div className="mb-4">
                  <Field label={t("label.type_lentille")}>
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
                        {t("opt.origine")}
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
                        {t("opt.spherique")}
                      </button>
                    </div>
                  </Field>
                </div>
              )}

              <div className="mb-4">
                <Field label={t("label.yeux_commander")}>
                  <Select
                    value={eyesOrdered || undefined}
                    onValueChange={(v) => {
                      setEyesOrdered(v as "both" | "od" | "og");
                      setEyesError("");
                    }}
                  >
                    <SelectTrigger
                      className={eyesError ? "border-destructive focus-visible:ring-destructive" : ""}
                    >
                      <SelectValue placeholder={t("ph.eyes_select")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="both">{EYES_ORDERED_LABELS.both}</SelectItem>
                      <SelectItem value="od">{EYES_ORDERED_LABELS.od}</SelectItem>
                      <SelectItem value="og">{EYES_ORDERED_LABELS.og}</SelectItem>
                    </SelectContent>
                  </Select>
                  {eyesError && (
                    <p className="mt-1 text-xs font-medium text-destructive">{eyesError}</p>
                  )}
                </Field>
              </div>

              {(() => {
                const isVpCalc = type === "vision_pres" && prescriptionHadAddition;
                const isVpNeedsAdd = type === "vision_pres" && !prescriptionHadAddition;
                const fr = isVpNeedsAdd
                  ? "Saisi la valeur addition en bas, la correction pour vision de près sera automatiquement calculée"
                  : isVpCalc
                    ? "Ceci est la correction pour vision de près"
                    : "Ceci est la correction pour vision de loin";
                const ar = isVpNeedsAdd
                  ? "دخل قيمة الإضافة لتحت، العبار ديال القرب غادي يتحسب بوحدو"
                  : isVpCalc
                    ? "هذا قياس(عبار) القرب محسوب، بلا ماتزيدو والو"
                    : "هذا قياس(عبار) البعد";
                return (
                  <div className="animate-blink-green-red mb-4 rounded-lg border-2 px-3 py-2 text-center text-sm font-bold">
                    <div>{fr}</div>
                    <div dir="rtl" lang="ar">{ar}</div>
                  </div>
                );
              })()}

              <div className={`grid gap-6 ${shared ? "grid-cols-1" : "md:grid-cols-2"}`}>
                <div
                  className={`space-y-3 rounded-lg border border-border p-4 transition ${
                    eyesOrdered === "og" ? "pointer-events-none opacity-40" : ""
                  }`}
                  aria-disabled={eyesOrdered === "og"}
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Œil droit (OD)
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                    <Field label="Sphère">
                      {typeNeedsAddition || prescriptionLoadedType === "externe" ? (
                        <Input value={odSphere} readOnly disabled className="tabular-nums" />
                      ) : (
                        <NumInput value={odSphere} onChange={handleOdSphereChange} signed />
                      )}
                    </Field>
                    {type === "lentilles" && lentilleType === "spherique" ? (
                      <div className="flex items-end pb-2 text-xs text-muted-foreground">
                        sphérique
                      </div>
                    ) : (
                      <>
                        <Field label="Cylindre"><NumInput value={odCylinder} onChange={(v) => { setOdCylinder(v); }} signed disabled={prescriptionLoadedType === "externe"} /></Field>
                        <Field label="Axe">
                          <CorrectionInput
                            value={odAxe}
                            onChange={setOdAxe}
                            step={1}
                            decimals={0}
                            min={0}
                            max={180}
                            allowNegative={false}
                            invalid={odAxeInvalid}
                            disabled={prescriptionLoadedType === "externe" || (() => { const n = parseFloat(odCylinder.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })()}
                          />
                          {odAxeInvalid && (() => { const n = parseFloat(odCylinder.replace(/^\+/, "")); return Number.isFinite(n) && n !== 0; })() && (
                            <p className="mt-1 text-xs font-medium text-destructive">
                              {t("warn.axe_range")}
                            </p>
                          )}
                        </Field>
                      </>
                    )}
                    {typeNeedsAddition && !singleAddActive && (
                      <Field label="Addition">
                        <NumInput value={odAddition} onChange={(v) => { setOdAddition(v); setZeroAddAck(false); }} min={0} signed />
                      </Field>
                    )}
                  </div>
                </div>
                <div
                  className={`space-y-3 rounded-lg border border-border p-4 transition ${
                    eyesOrdered === "od" ? "pointer-events-none opacity-40" : ""
                  }`}
                  aria-disabled={eyesOrdered === "od"}
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Œil gauche (OG)
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                    <Field label="Sphère">
                      {typeNeedsAddition || prescriptionLoadedType === "externe" ? (
                        <Input value={ogSphere} readOnly disabled className="tabular-nums" />
                      ) : (
                        <NumInput value={ogSphere} onChange={handleOgSphereChange} signed />
                      )}
                    </Field>
                    {type === "lentilles" && lentilleType === "spherique" ? (
                      <div className="flex items-end pb-2 text-xs text-muted-foreground">
                        sphérique
                      </div>
                    ) : (
                      <>
                        <Field label="Cylindre"><NumInput value={ogCylinder} onChange={(v) => { setOgCylinder(v); }} signed disabled={prescriptionLoadedType === "externe"} /></Field>
                        <Field label="Axe">
                          <CorrectionInput
                            value={ogAxe}
                            onChange={setOgAxe}
                            step={1}
                            decimals={0}
                            min={0}
                            max={180}
                            allowNegative={false}
                            invalid={ogAxeInvalid}
                            disabled={prescriptionLoadedType === "externe" || (() => { const n = parseFloat(ogCylinder.replace(/^\+/, "")); return !Number.isFinite(n) || n === 0; })()}
                          />
                          {ogAxeInvalid && (() => { const n = parseFloat(ogCylinder.replace(/^\+/, "")); return Number.isFinite(n) && n !== 0; })() && (
                            <p className="mt-1 text-xs font-medium text-destructive">
                              {t("warn.axe_range")}
                            </p>
                          )}
                        </Field>
                      </>
                    )}
                    {typeNeedsAddition && !singleAddActive && (
                      <Field label="Addition">
                        <NumInput value={ogAddition} onChange={(v) => { setOgAddition(v); setZeroAddAck(false); }} min={0} signed />
                      </Field>
                    )}
                  </div>
                </div>
              </div>
              {prescriptionLoadedType === "externe" && prescriptionLoaded && clientId && (
                <div className="mt-4 rounded-lg border-2 border-amber-400 bg-amber-50 px-3 py-2 text-sm">
                  <p className="font-semibold text-amber-900">
                    Impossible de changer une correction provenante du médecin
                  </p>
                  <p dir="rtl" lang="ar" className="font-semibold text-amber-900">
                    ممنوع تغيير العبار ديال الطبيب
                  </p>
                  <Link
                    to="/dashboard/clients/$id/corrections/$prescriptionId/modifier"
                    params={{ id: clientId, prescriptionId: prescriptionLoaded }}
                    className="mt-1 inline-block text-sm font-medium text-primary underline"
                  >
                    Modifier la correction : <span dir="rtl" lang="ar">تغيير و تعديل العبار</span>
                  </Link>
                </div>
              )}
              {typeNeedsAddition && !prescriptionHadAddition && (
                <div className="mt-4 rounded-lg border border-border bg-muted/30 p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Addition
                  </p>
                  <label className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium">OD + OG (même addition)</span>
                    <Switch checked={singleAddOn} onCheckedChange={setSingleAddOn} />
                  </label>
                  {singleAddOn && (
                    <div className="mt-3 max-w-xs">
                      <Field label="Addition">
                        <NumInput
                          value={singleAddition}
                          onChange={(v) => { setSingleAddition(v); setZeroAddAck(false); }}
                          min={0}
                          signed
                        />
                      </Field>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Appliquée aux deux yeux{type === "vision_pres" ? ". Les sphères sont calculées automatiquement." : "."}
                      </p>
                    </div>
                  )}
                </div>
              )}
              {typeNeedsAddition && (() => {
                const needOd = eyesOrdered !== "og";
                const needOg = eyesOrdered !== "od";
                const isZero = singleAddActive
                  ? (parseFloat(singleAddition.replace(/^\+/, "")) || 0) === 0
                  : ((needOd && (parseFloat(odAddition.replace(/^\+/, "")) || 0) === 0) &&
                     (needOg && (parseFloat(ogAddition.replace(/^\+/, "")) || 0) === 0)) ||
                    (needOd && !needOg && (parseFloat(odAddition.replace(/^\+/, "")) || 0) === 0) ||
                    (needOg && !needOd && (parseFloat(ogAddition.replace(/^\+/, "")) || 0) === 0);
                if (!isZero) return null;
                return (
                  <div className="mt-3 rounded-md border border-red-400 bg-red-50 p-3 text-xs font-medium text-red-900">
                    Cette correction n'a pas d'addition. Pour une vision de près, un double foyer ou un progressif,
                    au moins un œil doit avoir une addition positive (multiple de 0,25). Si la correction du client
                    est incomplète, modifiez la correction au lieu de créer un nouveau client.
                  </div>
                );
              })()}
                </>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-muted-foreground">
                {t("sec.notes")}
                {cylindrePositif && (
                  <span
                    title="CYLINDRE POSITIF"
                    className="inline-flex items-center gap-1 rounded-full border border-amber-500/60 bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    Cylindre positif
                  </span>
                )}
              </h3>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={showNotes}
                  onCheckedChange={(v) => setShowNotes(!!v)}
                />
                <span>{showNotes ? t("label.masquer") : t("label.afficher")}</span>
              </label>
            </div>
            {cylindrePositif && (
              <div className="mb-3 flex items-center gap-2 rounded-md border border-amber-500/60 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                CYLINDRE POSITIF — cette mention sera imprimée sur la fiche monture.
              </div>
            )}
            {showNotes && (
              <Field label={t("label.notes")}>
                <Textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </Field>
            )}
          </CardContent>
        </Card>

        {(type === "vision_loin" || type === "vision_pres" || type === "double_foyer") && (
          <Card>
            <CardContent className="p-4">
              <button
                type="button"
                onClick={() => setEcartsOpen((v) => !v)}
                aria-expanded={ecartsOpen}
                className={`flex w-full items-center gap-2 text-left ${ecartsOpen ? "mb-4" : ""}`}
              >
                <ChevronDown
                  className={`h-4 w-4 text-muted-foreground transition-transform ${ecartsOpen ? "" : "-rotate-90"}`}
                />
                <span className="text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-muted-foreground">
                  Écarts pupillaires
                </span>
              </button>
              {ecartsOpen && (
              <div className="grid gap-4 md:grid-cols-4">
                <ProgField label="EP OD (mm)">
                  <EpHpInput value={epOd} onChange={setEpOd} />
                </ProgField>
                <ProgField label="EP OG (mm)">
                  <EpHpInput value={epOg} onChange={setEpOg} />
                </ProgField>
                <ProgField label="HP OD (mm)">
                  <EpHpInput value={hpOd} onChange={setHpOd} />
                </ProgField>
                <ProgField label="HP OG (mm)">
                  <EpHpInput value={hpOg} onChange={setHpOg} />
                </ProgField>
              </div>
              )}
            </CardContent>
          </Card>
        )}

        {type === "progressif" && (
          <Card>
            <CardContent className="p-4">
              <h3 className="mb-2 text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-muted-foreground">
                Mesures progressif
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                <ProgField label="EP OD (mm)" error={progErrors.epOd}>
                  <CorrectionInput value={epOd} onChange={(v) => { setEpOd(v); setProgErrors((p) => ({ ...p, epOd: "" })); }} invalid={!!progErrors.epOd} min={0} decimals={1} step={0.5} allowNegative={false} />
                </ProgField>
                <ProgField label="EP OG (mm)" error={progErrors.epOg}>
                  <CorrectionInput value={epOg} onChange={(v) => { setEpOg(v); setProgErrors((p) => ({ ...p, epOg: "" })); }} invalid={!!progErrors.epOg} min={0} decimals={1} step={0.5} allowNegative={false} />
                </ProgField>
              </div>
              <div className="grid gap-4 md:grid-cols-5 mt-4">
                <ProgField label="HP OD (mm)" error={progErrors.hpOd}>
                  <CorrectionInput value={hpOd} onChange={(v) => { setHpOd(v); setProgErrors((p) => ({ ...p, hpOd: "" })); }} invalid={!!progErrors.hpOd} min={0} decimals={0} step={1} allowNegative={false} />
                </ProgField>
                <ProgField label="HP OG (mm)" error={progErrors.hpOg}>
                  <CorrectionInput value={hpOg} onChange={(v) => { setHpOg(v); setProgErrors((p) => ({ ...p, hpOg: "" })); }} invalid={!!progErrors.hpOg} min={0} decimals={0} step={1} allowNegative={false} />
                </ProgField>
                <ProgField label="Grand diamètre (mm)" error={progErrors.grandDia}>
                  <NumInput value={grandDia} onChange={(v) => { setGrandDia(v); setProgErrors((p) => ({ ...p, grandDia: "" })); }} invalid={!!progErrors.grandDia} min={0} decimals={0} step={1} />
                </ProgField>
                <ProgField label="Hauteur calibre (mm)" error={progErrors.hauteurCal}>
                  <NumInput value={hauteurCal} onChange={(v) => { setHauteurCal(v); setProgErrors((p) => ({ ...p, hauteurCal: "" })); }} invalid={!!progErrors.hauteurCal} min={0} decimals={0} step={1} />
                </ProgField>
                <ProgField label="Pont (mm)" error={progErrors.pont}>
                  <NumInput value={pont} onChange={(v) => { setPont(v); setProgErrors((p) => ({ ...p, pont: "" })); }} invalid={!!progErrors.pont} min={0} decimals={0} step={1} />
                </ProgField>
              </div>

            </CardContent>
          </Card>
        )}


        {rdvEnabled && (
          <Card>
            <CardContent className="p-4">
              <div className="mb-3">
                <h3 className="text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-muted-foreground">
                  Rendez-vous
                </h3>
              </div>
              <div className="grid gap-4 md:grid-cols-4">
                <Field label="Rappel dans">
                  <Select value={rdvDuree} onValueChange={setRdvDuree}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="3">3 mois</SelectItem>
                      <SelectItem value="6">6 mois</SelectItem>
                      <SelectItem value="9">9 mois</SelectItem>
                      <SelectItem value="12">12 mois</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm md:text-lg font-semibold md:font-bold uppercase tracking-wide text-muted-foreground">
                {t("sec.info_financieres")}
              </h3>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={gratuit}
                  onCheckedChange={(v) => {
                    setGratuit(v);
                    if (v) {
                      setMontant("0");
                      setAvance("0");
                    }
                  }}
                />
                <span>{t("label.commande_gratuite")}</span>
              </label>
            </div>
            <div className={`grid gap-4 ${shared ? "md:grid-cols-3" : "md:grid-cols-5"}`}>
              <Field label={t("label.montant_total")}>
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
                  onBlur={() => { if (montant.trim() === "") setMontant("0"); }}
                  onChange={(e) => setMontant(e.target.value)}
                  disabled={gratuit}
                />
              </Field>
              <Field label={t("label.avance")}>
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
                  onBlur={() => { if (avance.trim() === "") setAvance("0"); }}
                  onChange={(e) => setAvance(e.target.value)}
                  disabled={gratuit}
                />
              </Field>
              <Field label={t("label.reste")}>
                <Input value={reste} readOnly disabled />
              </Field>
              {!shared && (
              <Field label={t("label.date_livraison")}>
                <DateField
                  value={dateLivraison}
                  onChange={setDateLivraison}
                  min={minLivraison}
                  disableNonWorking
                />
              </Field>
              )}
              {!shared && (
              <div className="space-y-1.5 rounded-lg bg-primary/10 p-2 ring-2 ring-primary/60">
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
              )}

            </div>
            {(parseFloat(avance) || 0) > (parseFloat(montant) || 0) + 0.001 && (
              <p className="mt-4 text-xs text-destructive">
                {t("warn.avance_gt_total")}
              </p>
            )}
          </CardContent>
        </Card>

        {cylindreFabrication && (
          <Card className="border-amber-500/50 bg-amber-50 dark:bg-amber-950/20">
            <CardContent className="p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                    {t("warn.cylindre_title")}
                  </p>
                  <p className="text-xs text-amber-900/80 dark:text-amber-100/80">
                    La valeur du cylindre dépasse −3.00 sur au moins un œil. Le verre devra être
                    fabriqué sur mesure, ce qui implique <b>une hausse de prix</b> et{" "}
                    <b>un délai de livraison plus long</b>.
                  </p>
                  <label className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-100">
                    <Checkbox
                      checked={consentCylindreFab}
                      onCheckedChange={(v) => setConsentCylindreFab(!!v)}
                      className="mt-0.5"
                    />
                    <span>
                      Je comprends et confirme que le client a été informé du surcoût et du
                      délai supplémentaire.
                    </span>
                  </label>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {!shared && (
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate({ to: backHome })}>
            {t("btn.cancel")}
          </Button>
          <Button
            type="submit"
            disabled={
              createMut.isPending ||
              Boolean(createdCommande) ||
              !confirmValid ||
              (parseFloat(avance) || 0) > (parseFloat(montant) || 0) + 0.001 ||
              (!gratuit && (parseFloat(montant) || 0) <= 0) ||
              (cylindreFabrication && !consentCylindreFab) ||
              additionBlocked
            }
          >
            <Save className="mr-2 h-4 w-4" />
            {createMut.isPending ? t("btn.creating") : t("btn.create_commande")}
          </Button>
        </div>
        )}

         </>
        )}
      </form>


    </MaybeShell>

  );
}


function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-bold">{label}</Label>
      {children}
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
      <Label className="text-sm font-bold">{label}</Label>
      {children}
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

function NumInput({
  value,
  onChange,
  invalid,
  min,
  signed,
  decimals,
  step,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
  min?: number;
  signed?: boolean;
  decimals?: number;
  step?: number;
  disabled?: boolean;
}) {
  return (
    <CorrectionInput
      value={value}
      onChange={onChange}
      invalid={invalid}
      min={min}
      decimals={decimals}
      step={step}
      allowNegative={min === undefined || min < 0}
      showPositiveSign={signed}
      disabled={disabled}
    />
  );
}


// Format signé (ajoute "+" pour les valeurs positives) — pour sphère/cylindre.
function signStr(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  const t = n.toFixed(2);
  return n > 0 ? `+${t}` : t;
}

// Sphère VP = Sphère VL + Addition. Conserve une représentation lisible (2 décimales).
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

// Inverse: sphère VL = sphère affichée − addition (utilisé après édition manuelle en VP).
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

