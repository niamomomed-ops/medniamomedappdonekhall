/**
 * Helpers for phone numbers used across all forms.
 *
 * Storage format (BDD): international digits without the "+" and without
 * any national trunk "0" — e.g. "212623125487". This is the format used
 * for tel: links, WhatsApp URLs and API calls.
 *
 * Display format (UI): national trunk "0" + local number — e.g.
 * "0623125487". This is what we show on client sheets, receipts, lists.
 *
 * Input UI: a dial-code dropdown (COUNTRY_CODES) + a local input that
 * the user can type starting with "0" or not (any leading 0 is stripped
 * before storage).
 */

export type CountryCode = {
  code: string; // dial code without "+" e.g. "212"
  name: string; // "Maroc"
  flag: string; // "🇲🇦"
  localMaxLen?: number; // max local digits (without leading 0)
};

/** Short curated list requested by the user. */
export const COUNTRY_CODES: CountryCode[] = [
  { code: "212", name: "Maroc", flag: "🇲🇦", localMaxLen: 9 },
  { code: "33", name: "France", flag: "🇫🇷", localMaxLen: 9 },
  { code: "34", name: "Espagne", flag: "🇪🇸", localMaxLen: 9 },
  { code: "32", name: "Belgique", flag: "🇧🇪", localMaxLen: 9 },
  { code: "1", name: "USA / Canada", flag: "🇺🇸", localMaxLen: 10 },
  { code: "971", name: "Émirats arabes unis", flag: "🇦🇪", localMaxLen: 9 },
  { code: "966", name: "Arabie saoudite", flag: "🇸🇦", localMaxLen: 9 },
  { code: "39", name: "Italie", flag: "🇮🇹", localMaxLen: 10 },
  { code: "49", name: "Allemagne", flag: "🇩🇪", localMaxLen: 11 },
  { code: "44", name: "Royaume-Uni", flag: "🇬🇧", localMaxLen: 10 },
  { code: "31", name: "Pays-Bas", flag: "🇳🇱", localMaxLen: 9 },
  { code: "41", name: "Suisse", flag: "🇨🇭", localMaxLen: 9 },
  { code: "351", name: "Portugal", flag: "🇵🇹", localMaxLen: 9 },
  { code: "352", name: "Luxembourg", flag: "🇱🇺", localMaxLen: 9 },
  { code: "216", name: "Tunisie", flag: "🇹🇳", localMaxLen: 8 },
  { code: "213", name: "Algérie", flag: "🇩🇿", localMaxLen: 9 },
  { code: "222", name: "Mauritanie", flag: "🇲🇷", localMaxLen: 8 },
  { code: "221", name: "Sénégal", flag: "🇸🇳", localMaxLen: 9 },
  { code: "225", name: "Côte d'Ivoire", flag: "🇨🇮", localMaxLen: 10 },
  { code: "20", name: "Égypte", flag: "🇪🇬", localMaxLen: 10 },
  { code: "974", name: "Qatar", flag: "🇶🇦", localMaxLen: 8 },
  { code: "965", name: "Koweït", flag: "🇰🇼", localMaxLen: 8 },
  { code: "973", name: "Bahreïn", flag: "🇧🇭", localMaxLen: 8 },
  { code: "968", name: "Oman", flag: "🇴🇲", localMaxLen: 8 },
  { code: "90", name: "Turquie", flag: "🇹🇷", localMaxLen: 10 },
  { code: "961", name: "Liban", flag: "🇱🇧", localMaxLen: 8 },
  { code: "962", name: "Jordanie", flag: "🇯🇴", localMaxLen: 9 },
  { code: "7", name: "Russie", flag: "🇷🇺", localMaxLen: 10 },
  { code: "86", name: "Chine", flag: "🇨🇳", localMaxLen: 11 },
  { code: "91", name: "Inde", flag: "🇮🇳", localMaxLen: 10 },
  { code: "61", name: "Australie", flag: "🇦🇺", localMaxLen: 9 },
  { code: "27", name: "Afrique du Sud", flag: "🇿🇦", localMaxLen: 9 },
  { code: "46", name: "Suède", flag: "🇸🇪", localMaxLen: 9 },
  { code: "47", name: "Norvège", flag: "🇳🇴", localMaxLen: 8 },
  { code: "45", name: "Danemark", flag: "🇩🇰", localMaxLen: 8 },
  { code: "358", name: "Finlande", flag: "🇫🇮", localMaxLen: 10 },
];

export const DEFAULT_DIAL_CODE = "212";
/** Legacy: raw prefix used by some inputs. */
export const DEFAULT_PHONE_PREFIX = DEFAULT_DIAL_CODE;

/** Keep digits only. */
export function digitsOnly(s: string): string {
  return (s ?? "").replace(/\D+/g, "");
}

/**
 * Legacy sanitizer (Morocco-only, keeps "212" prefix in the raw string).
 * Kept for backwards compatibility with non-client forms (entreprise,
 * fournisseurs…). Prefer PhoneInput + composePhoneStored for new code.
 */
export function sanitizePhoneInput(raw: string): string {
  const d = digitsOnly(raw);
  if (!d) return DEFAULT_PHONE_PREFIX;
  if (d.startsWith(DEFAULT_PHONE_PREFIX)) return d.slice(0, 12);
  return (DEFAULT_PHONE_PREFIX + d).slice(0, 12);
}

/** Sort dial codes longest-first for prefix matching. */
const CODES_SORTED = [...COUNTRY_CODES].sort(
  (a, b) => b.code.length - a.code.length,
);

/**
 * Parse a stored phone (e.g. "212623125487") back to
 * { dialCode: "212", local: "0623125487" } for display / editing.
 * Falls back to Morocco if nothing matches.
 */
export function parsePhoneStored(stored: string | null | undefined): {
  dialCode: string;
  local: string; // includes leading "0"
} {
  const d = digitsOnly(stored ?? "");
  if (!d) return { dialCode: DEFAULT_DIAL_CODE, local: "" };
  const hit = CODES_SORTED.find((c) => d.startsWith(c.code));
  if (hit) {
    const rest = d.slice(hit.code.length);
    return { dialCode: hit.code, local: rest ? "0" + rest : "" };
  }
  return { dialCode: DEFAULT_DIAL_CODE, local: "0" + d };
}

/**
 * Compose the stored format from a dial code + user-entered local part.
 * The local part may or may not start with "0" — leading zeros are
 * always stripped before concatenation.
 */
export function composePhoneStored(
  dialCode: string,
  local: string,
): string {
  const dc = digitsOnly(dialCode) || DEFAULT_DIAL_CODE;
  const loc = digitsOnly(local).replace(/^0+/, "");
  if (!loc) return "";
  return dc + loc;
}

/**
 * Human-friendly display:
 * - Morocco (dial code 212) → strip "212", prepend national trunk "0".
 *   "212623125487" → "0623125487".
 * - Other countries → prepend international prefix "00" + full digits.
 *   "34612345678" → "0034612345678".
 */
export function formatPhoneDisplay(stored: string | null | undefined): string {
  let d = digitsOnly(stored ?? "");
  if (!d) return "";
  // Legacy international display/storage variants (ex. "00212623125487")
  // doivent être normalisés avant de traiter les numéros nationaux.
  while (d.startsWith("00") && d.slice(2).startsWith(DEFAULT_DIAL_CODE)) {
    d = d.slice(2);
  }
  // Legacy: phone déjà stocké au format national marocain (ex. "0623125487").
  // On ne préfixe pas "00", on renvoie tel quel.
  if (d.startsWith("0")) return d;
  if (d.startsWith(DEFAULT_DIAL_CODE)) {
    const rest = d.slice(DEFAULT_DIAL_CODE.length);
    return rest ? "0" + rest : "";
  }
  return "00" + d;
}


/** Valid Moroccan phone: exactly 12 digits starting with 212. */
export function isValidMoroccanPhone(raw: string | null | undefined): boolean {
  const d = digitsOnly(raw ?? "");
  return d.length === 12 && d.startsWith(DEFAULT_DIAL_CODE);
}

/**
 * Valid international phone: digits must start with a known dial code from
 * COUNTRY_CODES, and the local part length must fit within the country's
 * localMaxLen (fallback: E.164 bounds 7..15 total digits).
 */
export function isValidPhone(raw: string | null | undefined): boolean {
  const d = digitsOnly(raw ?? "");
  if (d.length < 7 || d.length > 15) return false;
  const hit = CODES_SORTED.find((c) => d.startsWith(c.code));
  if (!hit) return false;
  const local = d.slice(hit.code.length);
    if (hit.code === DEFAULT_DIAL_CODE) return /^[567]\d{8}$/.test(local);
  if (local.length < 6) return false;
  if (hit.localMaxLen && local.length > hit.localMaxLen) return false;
  return true;
}

/** Label shown when a phone is missing or invalid. */
export const PHONE_MISSING_LABEL = "N° de téléphone absent/erroné";

/** International display with "+" (ex. "212623…" → "+212623…", "0623…" → "+212623…"). */
export function formatPhoneIntl(stored: string | null | undefined): string {
  let d = digitsOnly(stored ?? "");
  if (!d) return "";
  while (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = DEFAULT_DIAL_CODE + d.slice(1);
  return "+" + d;
}

/** tel: href with international "+" prefix. */
export function telHref(stored: string | null | undefined): string {
  return `tel:${formatPhoneIntl(stored)}`;
}

/** wa.me href with international digits (no "+"). */
export function waHref(stored: string | null | undefined): string {
  return `https://wa.me/${formatPhoneIntl(stored).replace(/^\+/, "")}`;
}
