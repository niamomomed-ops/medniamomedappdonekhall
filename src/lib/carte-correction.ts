/**
 * Corrections affichées sur la carte d'authenticité.
 *
 * Règle métier : pour les commandes de type « vision de près », « double foyer »
 * et « progressif », les champs de correction de la carte doivent toujours
 * afficher les valeurs de VISION DE LOIN (celles de la prescription), et
 * l'addition est renseignée lorsqu'elle existe.
 */

export type CorrectionValues = {
  od_sphere: number | null;
  od_cylinder: number | null;
  od_axe: number | null;
  od_addition: number | null;
  og_sphere: number | null;
  og_cylinder: number | null;
  og_axe: number | null;
  og_addition: number | null;
};

/** Types de commande dont la correction carte provient de la vision de loin. */
export const CARTE_VL_TYPES = ["vision_pres", "double_foyer", "progressif"];

const n = (v: unknown): number | null =>
  v == null || v === "" ? null : Number(v);

/**
 * Retourne les valeurs de correction à utiliser pour la carte.
 * `prescription` (vision de loin + addition) prime pour les types VP/DF/PRG.
 */
export function carteCorrectionValues(
  type: string | null | undefined,
  commande: Partial<CorrectionValues> | null | undefined,
  prescription: Partial<CorrectionValues> | null | undefined,
): CorrectionValues {
  const useVl = !!prescription && CARTE_VL_TYPES.includes(type ?? "");
  const src = (useVl ? prescription : commande) ?? {};
  return {
    od_sphere: n(src.od_sphere),
    od_cylinder: n(src.od_cylinder),
    od_axe: n(src.od_axe),
    od_addition: n(prescription?.od_addition ?? commande?.od_addition),
    og_sphere: n(src.og_sphere),
    og_cylinder: n(src.og_cylinder),
    og_axe: n(src.og_axe),
    og_addition: n(prescription?.og_addition ?? commande?.og_addition),
  };
}
