import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isAdminUser } from "@/lib/server-roles";

const InputSchema = z.object({
  from: z.string(),
  to: z.string(),
  agentId: z.string().uuid().nullable().optional(),
});

export type CommandesDayBucket = {
  date: string;
  count: number;
  livrees: number;
  montant: number;
  avance: number;
};

export type CommandesStats = {
  buckets: CommandesDayBucket[];
  totals: {
    count: number;
    livrees: number;
    en_cours: number;
    supprimees: number;
    urgentes: number;
    doublees: number;
    montant: number;
    avance: number;
    reste: number;
  };
  byStatus: { status: string; count: number; montant: number }[];
  byType: { type: string; count: number; montant: number }[];
  bySourceCorrection: { source: "interne" | "externe" | "inconnue"; count: number; montant: number }[];
  bySourceMonture: { source: "boutique" | "donnee" | "inconnue"; count: number; montant: number }[];
  byAgent: { agentId: string | null; name: string; count: number; montant: number; livrees: number }[];
  bestDay: { date: string; count: number } | null;
  daysWithActivity: number;
  avgDeliveryDays: number | null;
};

function toDayKey(d: string): string {
  return d.slice(0, 10);
}

export const getCommandesStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data, context }): Promise<CommandesStats> => {
    const { supabase, userId } = context;
    const admin = await isAdminUser(supabase, userId);
    if (!admin) throw new Error("Forbidden: admin only");

    const fromISO = `${data.from}T00:00:00.000Z`;
    const toISO = `${data.to}T23:59:59.999Z`;
    const agentId = data.agentId ?? null;

        const SELECT =
      "id, status, type, montant, avance, urgent, created_at, created_by, date_commande, date_livraison, deleted_at, purged_at, based_on_id, monture_source, prescription_id, prescriptions(type)";
    const PAGE = 1000;
    const rows: any[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = supabase
        .from("commandes")
        .select(SELECT)
        .or(
          `and(date_commande.gte.${data.from},date_commande.lte.${data.to}),` +
            `and(date_commande.is.null,created_at.gte.${fromISO},created_at.lte.${toISO})`,
        )
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (agentId) q = q.eq("created_by", agentId);
      const { data: page, error } = await q;
      if (error) throw new Error(error.message);
      rows.push(...((page ?? []) as any[]));
      if ((page ?? []).length < PAGE) break;
    }

    // Somme des versements par commande (pour calcul du vrai reste)
    const ids = (rows ?? []).map((r: any) => r.id);
    const versSum = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 200) {
      const chunkIds = ids.slice(i, i + 200);
      for (let from = 0; ; from += 1000) {
        const { data: vers, error: vErr } = await supabase
          .from("versements")
          .select("commande_id, amount")
          .in("commande_id", chunkIds)
          .order("id", { ascending: true })
          .range(from, from + 999);
        if (vErr) throw new Error(vErr.message);
        for (const v of vers ?? []) {
          const cid = (v as any).commande_id as string;
          versSum.set(cid, (versSum.get(cid) ?? 0) + Number((v as any).amount ?? 0));
        }
        if ((vers ?? []).length < 1000) break;
      }
    }

    // Fetch personnel names
    const { data: pers } = await supabase.from("personnel").select("id, name");
    const nameMap = new Map<string, string>();
    for (const p of pers ?? []) nameMap.set(p.id, p.name);

    const byDay = new Map<string, CommandesDayBucket>();
    const byStatus = new Map<string, { count: number; montant: number }>();
    const byType = new Map<string, { count: number; montant: number }>();
    const bySourceCorrection = new Map<string, { count: number; montant: number }>();
    const bySourceMonture = new Map<string, { count: number; montant: number }>();
    const byAgent = new Map<string, { count: number; montant: number; livrees: number }>();

    const totals = {
      count: 0,
      livrees: 0,
      en_cours: 0,
      supprimees: 0,
      urgentes: 0,
      doublees: 0,
      montant: 0,
      avance: 0,
      reste: 0,
    };
    let deliveryDaysSum = 0;
    let deliveryDaysCount = 0;

    for (const r of rows ?? []) {
      const day = (r as any).date_commande ?? toDayKey((r as any).created_at);
      const b =
        byDay.get(day) ??
        { date: day, count: 0, livrees: 0, montant: 0, avance: 0 };
      const montant = Number((r as any).montant ?? 0);
      const avance = Number((r as any).avance ?? 0);
      b.count += 1;
      b.montant += montant;
      b.avance += avance;
      if ((r as any).status === "livree") b.livrees += 1;
      byDay.set(day, b);

      totals.count += 1;
      totals.montant += montant;
      totals.avance += avance;
      if ((r as any).status === "livree") totals.livrees += 1;
      if ((r as any).deleted_at && !(r as any).purged_at) totals.supprimees += 1;
      else if ((r as any).status !== "livree") totals.en_cours += 1;
      if ((r as any).urgent) totals.urgentes += 1;
      if ((r as any).based_on_id) totals.doublees += 1;
      // Reste à encaisser à la livraison : commandes non livrées, non supprimées
      if (!(r as any).deleted_at && (r as any).status !== "livree") {
        const sv = versSum.get((r as any).id) ?? 0;
        totals.reste += Math.max(0, montant - avance - sv);
      }

      const st = String((r as any).status ?? "");
      const sB = byStatus.get(st) ?? { count: 0, montant: 0 };
      sB.count += 1;
      sB.montant += montant;
      byStatus.set(st, sB);

      const tp = String((r as any).type ?? "");
      const tB = byType.get(tp) ?? { count: 0, montant: 0 };
      tB.count += 1;
      tB.montant += montant;
      byType.set(tp, tB);

      const presType = (r as any).prescriptions?.type;
      const srcCor = presType === "interne" || presType === "externe" ? presType : "inconnue";
      const scB = bySourceCorrection.get(srcCor) ?? { count: 0, montant: 0 };
      scB.count += 1;
      scB.montant += montant;
      bySourceCorrection.set(srcCor, scB);

      const ms = (r as any).monture_source;
      const srcM = ms === "boutique" || ms === "donnee" ? ms : "inconnue";
      const smB = bySourceMonture.get(srcM) ?? { count: 0, montant: 0 };
      smB.count += 1;
      smB.montant += montant;
      bySourceMonture.set(srcM, smB);

      const ag = (r as any).created_by ?? "unknown";
      const aB = byAgent.get(ag) ?? { count: 0, montant: 0, livrees: 0 };
      aB.count += 1;
      aB.montant += montant;
      if ((r as any).status === "livree") aB.livrees += 1;
      byAgent.set(ag, aB);

      // delivery delay
      const dc = (r as any).date_commande ?? toDayKey((r as any).created_at);
      const dl = (r as any).date_livraison;
      if (dc && dl && (r as any).status === "livree") {
        const days =
          (new Date(dl).getTime() - new Date(dc).getTime()) / (1000 * 60 * 60 * 24);
        if (Number.isFinite(days) && days >= 0) {
          deliveryDaysSum += days;
          deliveryDaysCount += 1;
        }
      }
    }
    // totals.reste déjà accumulé (non livrées, non supprimées)

    const buckets = Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date));
    let bestDay: { date: string; count: number } | null = null;
    for (const b of buckets) {
      if (!bestDay || b.count > bestDay.count) bestDay = { date: b.date, count: b.count };
    }

    return {
      buckets,
      totals,
      byStatus: Array.from(byStatus.entries()).map(([status, v]) => ({ status, ...v })),
      byType: Array.from(byType.entries()).map(([type, v]) => ({ type, ...v })),
      bySourceCorrection: Array.from(bySourceCorrection.entries()).map(([source, v]) => ({ source: source as any, ...v })),
      bySourceMonture: Array.from(bySourceMonture.entries()).map(([source, v]) => ({ source: source as any, ...v })),
      byAgent: Array.from(byAgent.entries()).map(([agentId, v]) => ({
        agentId: agentId === "unknown" ? null : agentId,
        name: nameMap.get(agentId) ?? "—",
        ...v,
      })),
      bestDay,
      daysWithActivity: buckets.length,
      avgDeliveryDays: deliveryDaysCount > 0 ? deliveryDaysSum / deliveryDaysCount : null,
    };
  });
