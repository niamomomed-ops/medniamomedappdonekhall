// Message WhatsApp (en arabe) envoyé aux patients inscrits à une campagne
// ophtalmologique pour confirmer leur rendez-vous (matin / après-midi).

export type CampagnePeriode = "matin" | "apm";

export const CAMPAGNE_PERIODE_LABELS: Record<CampagnePeriode, string> = {
  matin: "Matin (08h00 – 13h00)",
  apm: "Après-midi (14h30 – 19h00)",
};

/** Libellés courts, pour la colonne « Créneau ». */
export const CAMPAGNE_PERIODE_SHORT: Record<CampagnePeriode, string> = {
  matin: "Matin",
  apm: "Après-midi",
};

function firstName(name: string | null | undefined): string {
  const n = (name ?? "").trim();
  if (!n) return "";
  return n;
}

/** Numéro au format wa.me (chiffres, indicatif Maroc par défaut). */
export function campagneWaNumber(raw: string | null | undefined): string {
  const t = (raw ?? "").replace(/[\s\-.()]/g, "");
  if (!t) return "";
  if (t.startsWith("+")) return t.slice(1).replace(/\D/g, "");
  const digits = t.replace(/\D/g, "");
  if (digits.startsWith("212")) return digits;
  if (digits.startsWith("0")) return "212" + digits.slice(1);
  return digits;
}

function arabicDate(iso: string | null | undefined): string {
  if (!iso) return "تاريخ سيتم تأكيده قريبا";
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  if (Number.isNaN(d.getTime())) return "تاريخ سيتم تأكيده قريبا";
  try {
    return d.toLocaleDateString("ar-MA", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return d.toLocaleDateString("fr-FR");
  }
}

export function buildCampagneWhatsappMessage(opts: {
  patientNom: string | null | undefined;
  campagneNom?: string | null;
  dateCampagne?: string | null;
  medecin?: string | null;
  lieu?: string | null;
  periode: CampagnePeriode;
  magasinNom?: string | null;
}): string {
  const nom = firstName(opts.patientNom) || "السيد(ة)";
  const date = arabicDate(opts.dateCampagne);
  const medecin = (opts.medecin ?? "").trim()
    ? `الدكتور ${opts.medecin!.trim()}`
    : "طبيب العيون";
  const heures =
    opts.periode === "matin"
      ? "صباحا ما بين الساعة 08:00 و 13:00"
      : "بعد الزوال ما بين الساعة 14:30 و 19:00";
  const lieu = (opts.lieu ?? "").trim();
  const magasin = (opts.magasinNom ?? "").trim();

  const lines = [
    `السلام عليكم ${nom},`,
    "",
    `يسرنا إخباركم أن ${medecin} سيكون متواجدا يوم ${date} في إطار حملة طب العيون.`,
    `موعدكم محدد ${heures}.`,
  ];
  if (lieu) lines.push(`المكان: ${lieu}.`);
  lines.push("", "نرجو منكم الحضور في الوقت المحدد. شكرا على ثقتكم.");
  if (magasin) lines.push("", `-- ${magasin}`);
  return lines.join("\n");
}

export function campagneWaHref(phone: string | null | undefined, message: string) {
  const num = campagneWaNumber(phone);
  if (!num) return null;
  return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
}

/**
 * Message court de rappel : le patient doit payer son rendez-vous
 * (campagne ophtalmologique) pour le sécuriser / le confirmer.
 */
export function buildCampagneRappelPaiementMessage(opts: {
  patientNom: string | null | undefined;
  montant?: number | null;
  magasinNom?: string | null;
}): string {
  const nom = firstName(opts.patientNom) || "السيد(ة)";
  const magasin = (opts.magasinNom ?? "").trim();
  const chez = magasin ? ` chez ${magasin}` : "";
  const ld = magasin ? ` لدى ${magasin}` : "";
  const montant =
    typeof opts.montant === "number" && opts.montant > 0
      ? opts.montant.toFixed(2)
      : null;

  const fr = montant
    ? `Bonjour ${nom}, pour sécuriser votre rendez-vous${chez}, merci de régler le montant de ${montant} DH. Sans règlement, le rendez-vous ne peut pas être confirmé. Merci de votre compréhension.`
    : `Bonjour ${nom}, pour sécuriser votre rendez-vous${chez}, merci de passer régler le montant dû. Sans règlement, le rendez-vous ne peut pas être confirmé. Merci de votre compréhension.`;

  const ar = montant
    ? `السلام عليكم ${nom}، لتأكيد وحجز موعدكم${ld}، يرجى تسديد مبلغ ${montant} درهم. في حال عدم التسديد لا يمكن تأكيد الموعد. شكراً لتفهمكم.`
    : `السلام عليكم ${nom}، لتأكيد وحجز موعدكم${ld}، يرجى تسديد المبلغ المستحق. في حال عدم التسديد لا يمكن تأكيد الموعد. شكراً لتفهمكم.`;

  return `${fr}\n\n${ar}`;
}
