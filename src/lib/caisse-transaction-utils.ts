export function isMirroredAdvanceTransaction(tx: unknown): boolean {
  const row = tx as { type?: unknown; description?: unknown; is_manual?: unknown } | null;
  return (
    row?.type === "entree" &&
    row?.is_manual !== true &&
    /^avance commande\b/i.test(String(row?.description ?? "").trim())
  );
}