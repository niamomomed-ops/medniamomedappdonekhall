import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type CommandeGroupItem = {
  id: string;
  numero_commande: string | null;
  monthly_position: number | null;
  status: string | null;
  type: string | null;
  monture_source: "boutique" | "donnee" | null;
  created_at: string;
  date_commande: string | null;
  date_livraison: string | null;
  montant: number;
  avance: number;
  versements_total: number;
  reste: number;
  based_on_id: string | null;
};

export type CommandeGroupPayload = {
  client: {
    id: string;
    nom_complet: string | null;
    telephone: string | null;
  };
  items: CommandeGroupItem[];
  totals: {
    montant: number;
    verse: number;
    reste: number;
  };
};

export const listCommandesGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        ids: z.array(z.string().uuid()).min(1).max(50),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<CommandeGroupPayload> => {
    const sb = context.supabase as any;
    const { data: rows, error } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, monthly_position, status, type, monture_source, montant, avance, created_at, date_commande, date_livraison, based_on_id, client_id, clients(id, nom_complet, telephone)",
      )
      .in("id", data.ids);
    if (error) throw new Error(error.message);
    const list = (rows ?? []) as any[];
    if (list.length === 0) throw new Error("Aucune commande trouvée");
    const clientIds = new Set(list.map((r) => r.client_id));
    if (clientIds.size > 1) {
      throw new Error("Toutes les commandes doivent appartenir au même client");
    }
    // Charger tous les versements pour toutes les commandes
    const { data: vs, error: vErr } = await sb
      .from("versements")
      .select("commande_id, amount")
      .in("commande_id", data.ids);
    if (vErr) throw new Error(vErr.message);
    const versByCmd: Record<string, number> = {};
    for (const v of (vs ?? []) as any[]) {
      versByCmd[v.commande_id] =
        (versByCmd[v.commande_id] ?? 0) + Number(v.amount ?? 0);
    }

    // Trier par created_at asc pour un affichage stable
    list.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

    const items: CommandeGroupItem[] = list.map((r) => {
      const versTotal = versByCmd[r.id] ?? 0;
      const montant = Number(r.montant ?? 0);
      const avance = Number(r.avance ?? 0);
      return {
        id: r.id,
        numero_commande: r.numero_commande,
        monthly_position: r.monthly_position ?? null,
        status: r.status ?? null,
        type: r.type ?? null,
        monture_source: r.monture_source ?? null,
        created_at: r.created_at,
        date_commande: r.date_commande ?? null,
        date_livraison: r.date_livraison ?? null,
        montant,
        avance,
        versements_total: versTotal,
        reste: Math.max(0, montant - avance - versTotal),
        based_on_id: r.based_on_id ?? null,
      };
    });

    const totals = items.reduce(
      (acc, it) => {
        acc.montant += it.montant;
        acc.verse += it.avance + it.versements_total;
        acc.reste += it.reste;
        return acc;
      },
      { montant: 0, verse: 0, reste: 0 },
    );

    const cli = list[0].clients ?? {};
    return {
      client: {
        id: cli.id ?? list[0].client_id,
        nom_complet: cli.nom_complet ?? null,
        telephone: cli.telephone ?? null,
      },
      items,
      totals,
    };
  });
