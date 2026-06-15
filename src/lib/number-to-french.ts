// Conversion d'un entier 0–999999 en lettres françaises (orthographe rectifiée).
// Utilisé pour le montant en lettres des factures (dirhams).

const UNITS = [
  "zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
  "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize",
  "dix-sept", "dix-huit", "dix-neuf",
];

const TENS: Record<number, string> = {
  20: "vingt",
  30: "trente",
  40: "quarante",
  50: "cinquante",
  60: "soixante",
  70: "soixante",
  80: "quatre-vingt",
  90: "quatre-vingt",
};

function under100(n: number): string {
  if (n < 20) return UNITS[n];
  const t = Math.floor(n / 10) * 10;
  const u = n - t;
  if (t === 70 || t === 90) {
    const base = TENS[t];
    return `${base}-${UNITS[10 + u]}`;
  }
  if (u === 0) return TENS[t] + (t === 80 ? "s" : "");
  if (u === 1 && t !== 80) return `${TENS[t]} et un`;
  return `${TENS[t]}-${UNITS[u]}`;
}

function under1000(n: number): string {
  if (n < 100) return under100(n);
  const c = Math.floor(n / 100);
  const r = n - c * 100;
  const cent = c === 1 ? "cent" : `${UNITS[c]} cent${r === 0 ? "s" : ""}`;
  return r === 0 ? cent : `${cent} ${under100(r)}`;
}

export function numberToFrench(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (n === 0) return "zéro";
  if (n > 999999) return n.toString();
  if (n < 1000) return under1000(n);
  const thousands = Math.floor(n / 1000);
  const rest = n - thousands * 1000;
  const milleTxt = thousands === 1 ? "mille" : `${under1000(thousands)} mille`;
  return rest === 0 ? milleTxt : `${milleTxt} ${under1000(rest)}`;
}

/** Montant en dirhams (et centimes le cas échéant). */
export function montantEnLettres(total: number): string {
  const entier = Math.floor(total);
  const cents = Math.round((total - entier) * 100);
  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const main = `${capitalize(numberToFrench(entier))} dirham${entier > 1 ? "s" : ""}`;
  if (cents === 0) return main;
  return `${main} et ${numberToFrench(cents)} centime${cents > 1 ? "s" : ""}`;
}
