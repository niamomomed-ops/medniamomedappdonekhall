const dayKey = (d: string) => new Date(d).toLocaleDateString("fr-CA");

/** Somme des versements faits le même jour que la commande, dans la même caisse. */
export function sameDayCaisseVersements(
  versements: { amount: number | string; caisse_id?: string | null; created_at: string }[],
  caisseId: string | null,
  dateCreation: string | null,
): number {
  if (!caisseId || !dateCreation) return 0;
  const day = dayKey(dateCreation);
  return versements
    .filter((v) => v.caisse_id === caisseId && dayKey(v.created_at) === day)
    .reduce((s, v) => s + Number(v.amount ?? 0), 0);
}
