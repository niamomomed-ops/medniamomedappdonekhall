// Rendez-vous helpers (pure functions, no server access).

export const RDV_DUREE_OPTIONS = [3, 6, 9, 12] as const;
export type RdvDureeMois = (typeof RDV_DUREE_OPTIONS)[number];
export const RDV_DEFAULT_DUREE: RdvDureeMois = 12;
export const RDV_REMINDER_LEAD_DAYS = 0;
/** RDV date = date_livraison + duree_mois - RDV_ADVANCE_DAYS. */
export const RDV_ADVANCE_DAYS = 7;

/** Add N months to a YYYY-MM-DD date (clamps day when target month is shorter). */
export function addMonthsIso(iso: string, months: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10) - 1;
  const d = parseInt(m[3], 10);
  const target = new Date(y, mo + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, lastDay));
  const yy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, "0");
  const dd = String(target.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/** reminder_date = date_livraison + duree_mois - RDV_ADVANCE_DAYS (7 jours avant l'anniversaire). */
export function computeReminderDate(
  dateLivraison: string | null | undefined,
  dureeMois: number | null | undefined,
): string | null {
  if (!dateLivraison || !dureeMois) return null;
  const anniv = addMonthsIso(dateLivraison, dureeMois);
  if (!anniv) return null;
  return shiftIso(anniv, -RDV_ADVANCE_DAYS);
}

/** Whole days between today and target (positive = future, negative = past). */
export function daysUntil(iso: string): number {
  const [y, m, d] = iso.split("-").map((v) => parseInt(v, 10));
  const target = new Date(y, m - 1, d).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - today) / (24 * 3600 * 1000));
}

export function formatFrDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function formatRdvCell(iso: string): string {
  const n = daysUntil(iso);
  if (n === 0) return `${formatFrDate(iso)} (aujourd'hui)`;
  if (n > 0) return `${formatFrDate(iso)} (dans ${n} jour${n > 1 ? "s" : ""})`;
  const p = Math.abs(n);
  return `${formatFrDate(iso)} (il y a ${p} jour${p > 1 ? "s" : ""})`;
}

export function todayIso(): string {
  const now = new Date();
  const yy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function shiftIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map((v) => parseInt(v, 10));
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}
