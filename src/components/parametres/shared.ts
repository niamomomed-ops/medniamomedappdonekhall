import { supabase } from "@/integrations/supabase/client";

export const TABLES = [
  "entreprise",
  "entreprise_profils",
  "personnel",
  "clients",
  "client_felicitations",
  "client_versements",
  "fournisseurs",
  "caisses",
  "prescriptions",
  "correction_annexes",
  "commandes",
  "order_history",
  "versements",
  "transactions",
  "progressive_measurements",
  "factures",
  "demandes_mutuelles",
  "demande_mutuelle_history",
  "demande_mutuelle_commandes",
  "dettes",
  "notifications",
  "notification_reads",
  "backup_settings",
  "backup_runs",
  "user_roles",
] as const;

export type TableName = (typeof TABLES)[number];
export type AnyResetKey = TableName;

export const RESET_ORDER: TableName[] = [
  "correction_annexes",
  "demande_mutuelle_history",
  "demande_mutuelle_commandes",
  "factures",
  "demandes_mutuelles",
  "progressive_measurements",
  "order_history",
  "versements",
  "transactions",
  "dettes",
  "notification_reads",
  "notifications",
  "client_felicitations",
  "client_versements",
  "commandes",
  "prescriptions",
  "caisses",
  "fournisseurs",
  "clients",
];

export const FULL_RESET_TABLES: TableName[] = [...RESET_ORDER];

export type SelectiveItem = {
  key: AnyResetKey;
  label: string;
  deps?: AnyResetKey[];
  description?: string;
};

export const SELECTIVE_TABLES: SelectiveItem[] = [
  { key: "commandes", label: "Commandes", deps: ["order_history", "versements", "progressive_measurements"] },
  { key: "clients", label: "Clients", deps: ["commandes", "order_history", "versements", "progressive_measurements", "client_felicitations", "client_versements"] },
  { key: "caisses", label: "Caisses", deps: ["transactions"] },
  { key: "fournisseurs", label: "Fournisseurs" },
  { key: "prescriptions", label: "Prescriptions", deps: ["correction_annexes"] },
  {
    key: "correction_annexes",
    label: "Annexes justificatives",
    description:
      "Supprime aussi : fichiers dans Supabase Storage (bucket correction-annexes)",
  },
  { key: "versements", label: "Versements seuls" },
  { key: "client_versements", label: "Versements client (globaux)" },
  { key: "client_felicitations", label: "Félicitations clients" },
  { key: "transactions", label: "Transactions seules" },
  { key: "order_history", label: "Historique statuts" },
  { key: "progressive_measurements", label: "Mesures progressif" },
  { key: "demandes_mutuelles", label: "Demandes mutuelles", deps: ["demande_mutuelle_history", "demande_mutuelle_commandes", "factures"] },
  { key: "demande_mutuelle_history", label: "Historique demandes mutuelles" },
  { key: "demande_mutuelle_commandes", label: "Liens demande mutuelle ↔ commande" },
  { key: "factures", label: "Factures mutuelles" },
  { key: "dettes", label: "Dettes" },
  { key: "notifications", label: "Notifications", deps: ["notification_reads"] },
  { key: "notification_reads", label: "Lectures de notifications" },
];

export async function deleteAnnexesWithStorage(): Promise<void> {
  const { data: annexes, error } = await (supabase as any)
    .from("correction_annexes")
    .select("id, file_path");
  if (error) throw new Error(`correction_annexes (lecture) : ${error.message}`);
  if (!annexes || annexes.length === 0) return;

  const filePaths = annexes
    .map((a: { file_path: string }) => a.file_path)
    .filter(Boolean);
  if (filePaths.length > 0) {
    const { error: storageError } = await supabase.storage
      .from("correction-annexes")
      .remove(filePaths);
    if (storageError) {
      console.error("Erreur suppression Storage:", storageError);
    }
  }

  const { error: delError } = await (supabase as any)
    .from("correction_annexes")
    .delete()
    .neq("id", "00000000-0000-0000-0000-000000000000");
  if (delError) throw new Error(`correction_annexes : ${delError.message}`);
}

export function ts() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`;
}

export function downloadBlob(content: string, filename: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
