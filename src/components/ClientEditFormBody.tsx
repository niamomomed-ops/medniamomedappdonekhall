import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EpHpInput } from "@/components/EpHpInput";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listSalesAgents } from "@/lib/personnel.functions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ClientExtraFields,
  emptyExtras,
  extrasFromClient,
  extrasToPayload,
  WhatsappToggleField,
  type ClientExtraValues,
} from "@/components/ClientExtraFields";
import { PhoneInput } from "@/components/PhoneInput";
import { isValidPhone } from "@/lib/phone";
import { sanitizeNameInput } from "@/lib/name";
import { splitNomComplet } from "@/lib/client-name";
import { toast } from "sonner";

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
// Clé insensible à l'ordre et aux espaces : "SALMA KAK" == "KAK SALMA" ==
// "SALMAKAK" == "KAK SALMA" (on trie les lettres après avoir retiré les espaces)
const nameKey = (s: string) =>
  normalize(s)
    .replace(/\s+/g, "")
    .split("")
    .sort()
    .join("");
const normalizePhone = (s: string) => s.replace(/[^\d]/g, "");

const CURRENT_YEAR = new Date().getFullYear();
function ageFromDate(d: string | undefined | null): string {
  if (!d) return "";
  const m = /^(\d{4})/.exec(d);
  if (!m) return "";
  const y = parseInt(m[1], 10);
  if (!Number.isFinite(y)) return "";
  const age = CURRENT_YEAR - y;
  return age >= 0 && age <= 150 ? String(age) : "";
}

export type ClientLike = {
  id: string;
  nom_complet: string;
  civilite?: string | null;
  nom?: string | null;
  prenom?: string | null;
  date_naissance: string;
  email: string;
  telephone: string;
  adresse: string;
  cin?: string | null;
  mutuelle?: string | null;
  mutuelle_autre?: string | null;
  whatsapp?: string | null;
  ep_od?: number | null;
  ep_og?: number | null;
};

export type ClientFormValues = {
  tel_indispo?: boolean;
  nom_complet: string;
  civilite: string | null;
  nom: string | null;
  prenom: string | null;
  date_naissance: string;
  email: string;
  telephone: string;
  adresse: string;
  cin: string | null;
  mutuelle: string | null;
  mutuelle_autre: string | null;
  whatsapp: string | null;
  ep_od: number | null;
  ep_og: number | null;
};

export function ClientEditFormBody({
  initial,
  existing,
  currentId,
  submitting,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: Partial<ClientLike>;
  existing: ClientLike[];
  currentId?: string;
  submitting: boolean;
  submitLabel: string;
  onSubmit: (v: ClientFormValues) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const navigate = useNavigate();
  const t = useT();
  const seed = splitNomComplet(initial.nom_complet ?? "");
  // Civilité, email, adresse et CIN sont masqués du formulaire :
  // en édition, on préserve les valeurs existantes et on les renvoie inchangées.
  const preservedCivilite =
    (initial.civilite as string | undefined) ?? seed.civilite ?? "";
  const preservedEmail = initial.email ?? "";
  const preservedAdresse = initial.adresse ?? "";
  const [nomComplet, setNomComplet] = useState(
    (initial.nom_complet as string | undefined) ?? "",
  );
  const [age, setAge] = useState<string>(ageFromDate(initial.date_naissance));
  const [tel, setTel] = useState(initial.telephone ?? "");
  const [epOd, setEpOd] = useState<string>(
    initial.ep_od != null ? String(initial.ep_od) : "",
  );
  const [epOg, setEpOg] = useState<string>(
    initial.ep_og != null ? String(initial.ep_og) : "",
  );
  const [extras, setExtras] = useState<ClientExtraValues>(() =>
    initial && initial.id
      ? extrasFromClient({
          cin: initial.cin ?? null,
          mutuelle: initial.mutuelle ?? null,
          mutuelle_autre: initial.mutuelle_autre ?? null,
          whatsapp: initial.whatsapp ?? null,
          telephone: initial.telephone ?? "",
        })
      : emptyExtras(),
  );
  const [phoneDupConsent, setPhoneDupConsent] = useState(false);
  const [nameDupConsent, setNameDupConsent] = useState(false);
  const isCreate = !currentId;
    const { role } = useAuth();
  const isAdmin = role === "admin";
    const fetchSalesAgents = useServerFn(listSalesAgents);
  const agentsQ = useQuery({
    queryKey: ["sales-agents"],
    queryFn: () => fetchSalesAgents(),
    enabled: isAdmin && isCreate,
  });
  const [assignedAgentId, setAssignedAgentId] = useState<string>("");
  const [telIndispo, setTelIndispo] = useState(false);


  const telNorm = normalizePhone(tel);
  // Le numéro factice "tél indisponible" déclenche les alertes de doublon
  // comme un numéro réel.
  const phoneDup = telNorm.length >= 4
    ? existing.find(
        (c) => c.id !== currentId && normalizePhone(c.telephone ?? "") === telNorm,
      )
    : null;
  useEffect(() => {
    if (!phoneDup) setPhoneDupConsent(false);
  }, [phoneDup]);

  
  const nomCompletKey = nameKey(nomComplet);
  // Le nom complet doit contenir au moins nom + prénom (deux mots) pour
  // que le contrôle de duplication soit fiable.
  const nameWords = nomComplet.trim().split(/\s+/).filter(Boolean);
  const nameTooShort = isCreate && nameWords.length < 2;
  // Comparaison insensible à l'ordre nom/prénom et aux espaces :
  // "salma kak" == "kak salma" == "salmakak" == "kaksalma"
  const nameDup = nomCompletKey.length >= 3
    ? existing.find((c) => {
        if (c.id === currentId) return false;
        return nameKey(c.nom_complet ?? "") === nomCompletKey;
      })
    : null;
  useEffect(() => {
    if (!nameDup) setNameDupConsent(false);
  }, [nameDup]);

  // Même nom (ordre prénom/nom indifférent) + même numéro => doublon certain :
  // on bloque la création, sans case de confirmation.
  const bothDup =
    nomCompletKey.length >= 3 && telNorm.length >= 4
      ? existing.find((c) => {
          if (c.id === currentId) return false;
          return (
            normalizePhone(c.telephone ?? "") === telNorm &&
            nameKey(c.nom_complet ?? "") === nomCompletKey
          );
        })
      : null;
  useEffect(() => {
    if (bothDup) {
      setPhoneDupConsent(false);
      setNameDupConsent(false);
    }
  }, [bothDup]);

  const phoneValid = isValidPhone(tel);
  const phoneEmpty = telNorm.length === 0;

  const toggleTelIndispo = (on: boolean) => {
    setTelIndispo(on);
    if (on) {
      setTel("");
      setExtras((p) => ({ ...p, whatsapp_same: true, whatsapp: "" }));
    } else {
      setExtras((p) => ({ ...p, whatsapp_same: false }));
    }
  };

  const goTo = (id: string) => navigate({ to: "/dashboard/clients/$id", params: { id } });

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
                if (
          bothDup ||
          nameTooShort ||
          (phoneDup && !phoneDupConsent) ||
          (nameDup && !isAdmin) ||
          (isCreate && !telIndispo && (!tel.trim() || !phoneValid)) ||
          (isAdmin && isCreate && !assignedAgentId)
        )
          return;
        const telephone = telIndispo ? "" : tel.trim();
        const civ = preservedCivilite.trim();
        const nc = sanitizeNameInput(nomComplet.trim());
        const split = splitNomComplet(nc);
        const pr = split.prenom;
        const nm = split.nom;
        const ageNum = parseInt(age, 10);
        const dateNaissance =
          Number.isFinite(ageNum) && ageNum > 0 && ageNum <= 150
            ? `${CURRENT_YEAR - ageNum}-01-01`
            : "";
        await onSubmit({
          tel_indispo: telIndispo,
		            assigned_agent_id: isAdmin && isCreate && assignedAgentId ? assignedAgentId : null,
          nom_complet: nc,
          civilite: civ || null,
          prenom: pr || null,
          nom: nm || null,
          date_naissance: dateNaissance,
          email: preservedEmail.trim(),
          telephone,
          adresse: preservedAdresse.trim(),
          ep_od: epOd.trim() === "" ? null : parseFloat(epOd),
          ep_og: epOg.trim() === "" ? null : parseFloat(epOg),
          ...extrasToPayload(extras, telephone),
        });
      }}
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="cef-nom-complet">{t("label.nom_complet")}</Label>
          <Input id="cef-nom-complet" className="uppercase" value={nomComplet} onChange={(e) => setNomComplet(e.target.value.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ' \-]/g, ""))} required maxLength={150} />
          {nameTooShort && (
            <p className="text-xs text-destructive">
              Veuillez saisir le nom et le prénom (au moins deux mots).
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cef-age">{t("label.age")}</Label>
          <Input
            id="cef-age"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder={t("label.age")}
            value={age}
            onChange={(e) => setAge(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
          />
        </div>
      </div>
      {bothDup && (
        <div className="space-y-2 rounded-md border border-red-500/40 bg-red-500/10 p-2.5">
          <p className="text-xs font-medium text-red-800 dark:text-red-200">
            Un client avec ce nom et ce numéro de téléphone existe déjà (
            {bothDup.nom_complet}). La création d'un doublon est impossible.{" "}
            <button
              type="button"
              onClick={() => goTo(bothDup.id)}
              className="underline font-medium hover:no-underline"
            >
              Voir le client existant
            </button>
          </p>
        </div>
      )}
      {!bothDup && nameDup && (
        <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
          <p className="text-xs text-amber-800 dark:text-amber-200">
            Un client avec ce nom existe déjà ({nameDup.nom_complet}).{" "}
            <button
              type="button"
              onClick={() => goTo(nameDup.id)}
              className="underline font-medium hover:no-underline"
            >
              Voir le client existant
            </button>
          </p>

        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="cef-tel">{t("label.telephone")}{isCreate && <span className="text-destructive ml-0.5">*</span>}</Label>
            <label
              htmlFor="cef-tel-indispo"
              className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground"
            >
              Tél indisponible
              <Switch
                id="cef-tel-indispo"
                checked={telIndispo}
                onCheckedChange={toggleTelIndispo}
              />
            </label>
          </div>
          <PhoneInput
            id="cef-tel"
            value={tel}
            onChange={setTel}
            required={isCreate && !telIndispo}
            disabled={telIndispo}
            invalid={
              !telIndispo &&
              ((isCreate && !phoneEmpty && !phoneValid) ||
                (Boolean(phoneDup) && !phoneDupConsent))
            }
          />
          {isCreate && !telIndispo && phoneEmpty && (
            <p className="text-xs text-destructive">
              Le numéro de téléphone est obligatoire pour créer un client.
            </p>
          )}
          {isCreate && !telIndispo && !phoneEmpty && !phoneValid && (
            <p className="text-xs text-destructive">
              Le numéro de téléphone saisi n'est pas valide.
            </p>
          )}
        </div>
      </div>
      {!bothDup && phoneDup && (
          <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
            <p className="text-xs text-amber-800 dark:text-amber-200">
              Un client avec ce numéro existe déjà ({phoneDup.nom_complet}).{" "}
              <button
                type="button"
                onClick={() => goTo(phoneDup.id)}
                className="underline font-medium hover:no-underline"
              >
                Voir le client existant
              </button>
            </p>
            <label className="flex cursor-pointer items-start gap-2 text-xs text-amber-900 dark:text-amber-100">
              <Checkbox
                checked={phoneDupConsent}
                onCheckedChange={(c) => setPhoneDupConsent(c === true)}
                className="mt-0.5"
              />
              <span>Je confirme vouloir enregistrer avec ce numéro déjà utilisé.</span>
            </label>
          </div>
        )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <WhatsappToggleField value={extras} onChange={setExtras} idPrefix="cef" phone={tel} locked={telIndispo} />
      </div>
      <div className="space-y-2 rounded-lg border border-border p-2.5">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("label.ep_pupil_mm")}
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="cef-epod" className="text-xs">{t("label.ep_od_short")}</Label>
            <EpHpInput value={epOd} onChange={setEpOd} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cef-epog" className="text-xs">{t("label.ep_og_short")}</Label>
            <EpHpInput value={epOg} onChange={setEpOg} />
          </div>
        </div>
      </div>
      <ClientExtraFields value={extras} onChange={setExtras} idPrefix="cef" />
	        {isAdmin && isCreate && (
        <div className="space-y-1.5">
          <Label>Affecter ce client à l'agent *</Label>
          <Select value={assignedAgentId} onValueChange={setAssignedAgentId}>
            <SelectTrigger>
              <SelectValue placeholder="Choisir un agent de vente" />
            </SelectTrigger>
            <SelectContent>
              {((agentsQ.data as { id: string; name: string }[] | undefined) ?? []).map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("btn.cancel")}
          </Button>
        )}
        <Button
          type="submit"
          disabled={
            submitting ||
            !!bothDup ||
            nameTooShort ||
            (!!phoneDup && !phoneDupConsent) ||
                        (!!nameDup && !isAdmin) ||
                        (isCreate && !telIndispo && (phoneEmpty || !phoneValid)) ||
            (isAdmin && isCreate && !assignedAgentId)
          }
        >
          {submitting ? t("btn.saving") : submitLabel}
        </Button>
      </div>
    </form>
  );
}
