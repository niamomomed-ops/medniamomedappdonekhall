import { supabase } from "@/integrations/supabase/client";

export type CarteTypeVerre = "monofocal" | "double_foyer" | "progressif";
export type CarteStatutEnvoi = "non_envoyee" | "envoyee";

export const CARTE_TYPE_VERRE_LABELS: Record<CarteTypeVerre, string> = {
  monofocal: "Monofocal",
  double_foyer: "Double Foyer",
  progressif: "Progressif",
};

export type Carte = {
  id: string;
  commande_id: string;
  client_id: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  date_issue: string;
  date_expiration: string;
  type_verre: CarteTypeVerre;
  type_verre_detail: string | null;
  dp_mm: number | null;
  sphere_od: number | null;
  cylindre_od: number | null;
  axe_od: number | null;
  add_od: number | null;
  sphere_og: number | null;
  cylindre_og: number | null;
  axe_og: number | null;
  add_og: number | null;
  statut_envoi: CarteStatutEnvoi;
};

export type CarteWithRelations = Carte & {
  clients: { id: string; nom_complet: string; telephone: string | null; whatsapp: string | null } | null;
  commandes: { id: string; numero_commande: string | null; created_by: string | null; type: string | null } | null;
};


const sb = () => supabase as any;

export async function getCarteByCommande(commandeId: string): Promise<Carte | null> {
  const { data, error } = await sb()
    .from("cartes")
    .select("*")
    .eq("commande_id", commandeId)
    .maybeSingle();
  if (error) {
    if ((error as any).code === "42P01") return null;
    throw new Error(error.message);
  }
  return (data as Carte) ?? null;
}

export async function listCartes(opts: { onlyMine?: boolean; userId?: string | null } = {}): Promise<CarteWithRelations[]> {
  const rows: CarteWithRelations[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb()
      .from("cartes")
      .select(
        "*, clients(id, nom_complet, telephone, whatsapp), commandes(id, numero_commande, created_by, type)",
      )
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) {
      if ((error as any).code === "42P01") return [];
      throw new Error(error.message);
    }
    rows.push(...((data ?? []) as CarteWithRelations[]));
    if ((data ?? []).length < 1000) break;
  }
  if (opts.onlyMine && opts.userId) {
    return rows.filter((r) => r.commandes?.created_by === opts.userId);
  }
  return rows;
}


export type CarteInput = Omit<
  Carte,
  "id" | "created_at" | "updated_at" | "created_by" | "statut_envoi"
> & { id?: string };

export async function upsertCarte(input: CarteInput): Promise<Carte> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id ?? null;

  if (!input.id && input.commande_id) {
    const found = await getCarteByCommande(input.commande_id);
    if (found) input = { ...input, id: found.id };
  }
  if (input.id) {
    const { id, ...rest } = input;
    const { data, error } = await sb()
      .from("cartes")
      .update({ ...rest, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Carte;
  }
  const { data, error } = await sb()
    .from("cartes")
    .insert({ ...input, created_by: uid })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as Carte;
}

export async function markCarteEnvoyee(id: string): Promise<void> {
  const { error } = await sb()
    .from("cartes")
    .update({ statut_envoi: "envoyee", updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function countCartesNonEnvoyees(): Promise<number> {
  const { count, error } = await sb()
    .from("cartes")
    .select("id", { count: "exact", head: true })
    .eq("statut_envoi", "non_envoyee");
  if (error) {
    if ((error as any).code === "42P01") return 0;
    return 0;
  }
  return count ?? 0;
}

export function computeExpiration(dateIssueIso: string): string {
  const d = new Date(dateIssueIso);
  d.setFullYear(d.getFullYear() + 1);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}
