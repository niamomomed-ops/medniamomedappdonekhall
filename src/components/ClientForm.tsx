import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EpHpInput } from "@/components/EpHpInput";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ClientExtraFields,
  emptyExtras,
  extrasFromClient,
  extrasToPayload,
  WhatsappToggleField,
  type ClientExtraValues,
} from "@/components/ClientExtraFields";
import { composeNomComplet, splitNomComplet } from "@/lib/client-name";
import { PhoneInput } from "@/components/PhoneInput";
import { sanitizeNameInput } from "@/lib/name";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
export type ClientFormValues = {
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

export type ClientLite = {
  id: string;
  nom_complet: string;
  civilite?: string | null;
  nom?: string | null;
  prenom?: string | null;
  date_naissance?: string;
  email?: string;
  telephone: string;
  adresse?: string;
  cin?: string | null;
  mutuelle?: string | null;
  mutuelle_autre?: string | null;
  whatsapp?: string | null;
  ep_od?: number | null;
  ep_og?: number | null;
};

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
const normalizePhone = (s: string) => s.replace(/[^\d]/g, "");

const CURRENT_YEAR = new Date().getFullYear();

function yearFromDate(d: string | undefined): string {
  if (!d) return "";
  const m = /^(\d{4})/.exec(d);
  return m ? m[1] : "";
}

export function ClientForm({
  initial,
  existing,
  currentId,
  submitLabel,
  submitting,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<ClientLite>;
  existing: ClientLite[];
  currentId?: string;
  submitLabel: string;
  submitting: boolean;
  onSubmit: (v: ClientFormValues) => Promise<void>;
  onCancel?: () => void;
}) {
  const navigate = useNavigate();
  const t = useT();
  const seed = splitNomComplet(initial?.nom_complet ?? "");
  // Civilité, email, adresse and CIN are hidden from the form but their
  // existing values (on edit) are preserved and re-sent unchanged.
  const preservedCivilite =
    (initial?.civilite as string | undefined) ?? seed.civilite ?? "";
  const preservedEmail = initial?.email ?? "";
  const preservedAdresse = initial?.adresse ?? "";
  const [prenom, setPrenom] = useState((initial?.prenom as string | undefined) ?? seed.prenom ?? "");
  const [nomFam, setNomFam] = useState((initial?.nom as string | undefined) ?? seed.nom ?? "");
  const [year, setYear] = useState<string>(yearFromDate(initial?.date_naissance));
  const [tel, setTel] = useState(initial?.telephone ?? "");
  const [epOd, setEpOd] = useState<string>(
    initial?.ep_od != null ? String(initial.ep_od) : "",
  );
  const [epOg, setEpOg] = useState<string>(
    initial?.ep_og != null ? String(initial.ep_og) : "",
  );
  const [extras, setExtras] = useState<ClientExtraValues>(() =>
    initial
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
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const telNorm = normalizePhone(tel);
  const phoneDup =
    telNorm.length >= 4
      ? existing.find(
          (c) => c.id !== currentId && normalizePhone(c.telephone ?? "") === telNorm,
        )
      : null;
  useEffect(() => {
    if (!phoneDup) setPhoneDupConsent(false);
  }, [phoneDup]);

  const prenomNorm = normalize(prenom);
  const nomNorm = normalize(nomFam);
  const nameDup =
    prenomNorm.length >= 2 && nomNorm.length >= 2
      ? existing.find((c) => {
          if (c.id === currentId) return false;
          const cp = normalize(c.prenom ?? "");
          const cn = normalize(c.nom ?? "");
          return cp === prenomNorm && cn === nomNorm;
        })
      : null;
  useEffect(() => {
    if (!nameDup) setNameDupConsent(false);
  }, [nameDup]);

  const goTo = (cid: string) =>
    navigate({ to: "/dashboard/clients/$id", params: { id: cid } });

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          (phoneDup && !phoneDupConsent) ||
                    (nameDup && !isAdmin)
        )
          return;
        const telephone = tel.trim();
        const civ = preservedCivilite.trim();
        const pr = sanitizeNameInput(prenom.trim());
		const nm = sanitizeNameInput(nomFam.trim());
        const nomComplet = composeNomComplet({ civilite: civ, prenom: pr, nom: nm });
        const yearNum = parseInt(year, 10);
        const dateNaissance =
          Number.isFinite(yearNum) && yearNum >= 1900 && yearNum <= CURRENT_YEAR
            ? `${yearNum}-01-01`
            : "";
        await onSubmit({
          nom_complet: nomComplet,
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
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="cf-prenom">{t("label.prenom")}</Label>
          <Input id="cf-prenom" className="uppercase" value={prenom} onChange={(e) => setPrenom(e.target.value.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ' \-]/g, ""))} required maxLength={100} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cf-nom">{t("label.nom")}</Label>
          <Input id="cf-nom" className="uppercase" value={nomFam} onChange={(e) => setNomFam(e.target.value.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ' \-]/g, ""))} required maxLength={100} />
        </div>
      </div>
      {nameDup && (
        <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
          <p className="text-xs text-amber-800 dark:text-amber-200">
            Un client avec ce prénom et ce nom existe déjà ({nameDup.nom_complet}).{" "}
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

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="cf-year">{t("label.year_birth")}</Label>
          <Input
            id="cf-year"
            type="number"
            inputMode="numeric"
            min={1900}
            max={CURRENT_YEAR}
            placeholder={t("ph.year")}
            value={year}
            onChange={(e) => setYear(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cf-tel">{t("label.telephone")}</Label>
          <PhoneInput
            id="cf-tel"
            value={tel}
            onChange={setTel}
            invalid={Boolean(phoneDup) && !phoneDupConsent}
          />
        </div>
      </div>

      {phoneDup && (
        <div className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
          <p className="text-xs text-amber-800 dark:text-amber-200">
            Un client avec ce numéro de téléphone existe déjà ({phoneDup.nom_complet}).{" "}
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
            <span>Je confirme vouloir créer ce nouveau client avec ce numéro de téléphone déjà utilisé.</span>
          </label>
        </div>
      )}

      <WhatsappToggleField value={extras} onChange={setExtras} idPrefix="cf" phone={tel} />
      <ClientExtraFields value={extras} onChange={setExtras} idPrefix="cf" />

      <div className="space-y-2 rounded-lg border border-border p-2.5">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("label.ep_group")}
        </Label>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="cf-epod" className="text-xs">{t("label.ep_od")}</Label>
            <EpHpInput value={epOd} onChange={setEpOd} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cf-epog" className="text-xs">{t("label.ep_og")}</Label>
            <EpHpInput value={epOg} onChange={setEpOg} />
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t("btn.cancel")}
          </Button>
        )}
        <Button
          type="submit"
          disabled={
            submitting ||
            (Boolean(phoneDup) && !phoneDupConsent) ||
                        (Boolean(nameDup) && !isAdmin)
          }
        >
          {submitting ? t("btn.saving") : submitLabel}
        </Button>
      </div>
    </form>
  );
}
