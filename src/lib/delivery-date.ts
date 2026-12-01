// Delivery date helpers.
// - Moroccan public holidays and Sundays are excluded.
// - "vision_loin" / "vision_pres" / "lentilles" → today + 2 business days.
// - "double_foyer" / "progressif"                → today + 7 business days.

const MA_HOLIDAYS: Record<string, string> = {
  "01-01": "Jour de l'An",
  "01-11": "Manifeste de l'Indépendance",
  "05-01": "Fête du Travail",
  "07-30": "Fête du Trône",
  "08-14": "Récupération Oued Ed-Dahab",
  "08-20": "Révolution du Roi et du Peuple",
  "08-21": "Fête de la Jeunesse",
  "11-06": "Marche Verte",
  "11-18": "Fête de l'Indépendance",
  "2026-03-20": "Aïd al-Fitr",
  "2026-03-21": "Aïd al-Fitr (2e jour)",
  "2026-05-27": "Aïd al-Adha",
  "2026-05-28": "Aïd al-Adha (2e jour)",
  "2026-06-17": "Premier Moharram",
  "2026-08-26": "Aïd al-Mawlid",
};

function isoOf(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isNonWorkingDay(d: Date): boolean {
  return isNonWorking(d);
}

/** Nom du jour férié marocain pour cette date, sinon null. */
export function holidayLabelFor(d: Date = new Date()): string | null {
  const iso = isoOf(d);
  return MA_HOLIDAYS[iso] ?? MA_HOLIDAYS[iso.slice(5)] ?? null;
}


function isNonWorking(d: Date): boolean {
  // Sunday = 0
  if (d.getDay() === 0) return true;
  const iso = isoOf(d);
  return Boolean(MA_HOLIDAYS[iso] ?? MA_HOLIDAYS[iso.slice(5)]);
}

/**
 * Add N business days to `from`, skipping Sundays and Moroccan holidays.
 * Business days start counting from the day after `from`.
 */
export function addBusinessDays(from: Date, n: number): Date {
  const d = new Date(from);
  let added = 0;
  while (added < n) {
    d.setDate(d.getDate() + 1);
    if (!isNonWorking(d)) added++;
  }
  return d;
}

export type CommandeType =
  | "vision_loin"
  | "vision_pres"
  | "double_foyer"
  | "progressif"
  | "lentilles"
  | "";

export function deliveryDaysForType(type: CommandeType): number {
  if (type === "progressif" || type === "double_foyer") return 6;
  if (type === "lentilles") return 2;
  return 1;
}

/**
 * Nombre de jours non ouvrés consécutifs à partir de `from` (inclus).
 * Ex : si aujourd'hui est férié et demain aussi → 2.
 */
export function nonWorkingStreakFrom(from: Date = new Date()): number {
  const d = new Date(from);
  let n = 0;
  while (isNonWorking(d)) {
    n++;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

/** ISO delivery date suggested for a given commande type (from today). */
export function suggestedDeliveryDate(type: CommandeType): string {
  // Si aujourd'hui (et éventuellement les jours suivants) sont fériés/dimanche,
  // le retard s'ajoute : on démarre le décompte après cette série.
  const start = new Date();
  const streak = nonWorkingStreakFrom(start);
  if (streak > 0) start.setDate(start.getDate() + streak - 1);
  const target = addBusinessDays(start, deliveryDaysForType(type));
  return isoOf(target);
}


/**
 * Receipt-facing delivery date = internal delivery date + 1 business day
 * (skips Sundays and Moroccan holidays). Always applied on the receipt,
 * regardless of how the delivery date was set.
 */
export function receiptDeliveryDate(iso: string): string {
  const [y, m, d] = iso.split("-").map((v) => parseInt(v, 10));
  if (!y || !m || !d) return iso;
  const base = new Date(y, m - 1, d);
  const shifted = addBusinessDays(base, 1);
  return isoOf(shifted);
}
