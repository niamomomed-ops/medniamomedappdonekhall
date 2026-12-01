/**
 * Sanitizer for "Nom" / "Prénom" fields.
 * Allowed: latin letters (incl. accents), spaces, apostrophes, hyphens.
 * Disallowed: digits and any other special characters.
 * Always stored in UPPERCASE.
 */
export function sanitizeNameInput(raw: string): string {
  return (raw ?? "")
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿ' \-]/g, "")
    .toUpperCase();
}
