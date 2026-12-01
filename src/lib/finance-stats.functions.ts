import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isAdminUser } from "@/lib/server-roles";
import { isMirroredAdvanceTransaction } from "@/lib/caisse-transaction-utils";

const InputSchema = z.object({
  from: z.string(), // ISO date (inclusive start)
  to: z.string(),   // ISO date (inclusive end)
  agentId: z.string().uuid().nullable().optional(),
});

export type FinanceDayBucket = {
  date: string; // YYYY-MM-DD
  avances: number;
  versements: number;
  client_versements: number;
  transactions_in: number;
  transactions_out: number;
  entrees: number; // avances + transactions_in, sans recompter les tables sources des transactions
  charges: number; // transactions_out
  net: number;     // entrees - charges
};

export type FinanceStats = {
  buckets: FinanceDayBucket[];
  totals: {
    avances: number;
    versements: number;
    client_versements: number;
    transactions_in: number;
    transactions_out: number;
    entrees: number;
    charges: number;
    net: number;
  };
  bestDay: { date: string; amount: number } | null;
  daysWithActivity: number;
};

function toDayKey(d: string): string {
  // "2026-07-08T12:34:56Z" -> "2026-07-08"
  return d.slice(0, 10);
}

export const getFinanceStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data, context }): Promise<FinanceStats> => {
    const { supabase, userId } = context;
    const admin = await isAdminUser(supabase, userId);
    if (!admin) throw new Error("Forbidden: admin only");

    // Bornes inclusives sur la journée
    const fromISO = `${data.from}T00:00:00.000Z`;
    const toISO = `${data.to}T23:59:59.999Z`;

    // 1) Avances des commandes (créées / datées dans la période, avance > 0)
    //    On privilégie date_commande si présent, sinon created_at.
    const agentId = data.agentId ?? null;
    // Lecture par pages de 1000 (PostgREST plafonne à 1000 lignes par requête).
    // Chaque appel reconstruit la requête, avec un tri sur id pour des pages stables.
    const readAll = async (build: () => any): Promise<{ data: any[]; error: any }> => {
      const PAGE = 1000;
      const all: any[] = [];
      for (let from = 0; ; from += PAGE) {
        const res = await build().order("id", { ascending: true }).range(from, from + PAGE - 1);
        if (res.error) return { data: all, error: res.error };
        all.push(...(res.data ?? []));
        if ((res.data ?? []).length < PAGE) break;
      }
      return { data: all, error: null };
    };

    const [cmdRes, versRes, cliVersRes, txRes] = await Promise.all([
      readAll(() => {
        let q = supabase
          .from("commandes")
          .select("avance, date_commande, created_at, created_by")
          .gt("avance", 0)
          .or(
            `and(date_commande.gte.${data.from},date_commande.lte.${data.to}),` +
              `and(date_commande.is.null,created_at.gte.${fromISO},created_at.lte.${toISO})`,
          );
        if (agentId) q = q.eq("created_by", agentId);
        return q;
      }),
      readAll(() => {
        let q = supabase
          .from("versements")
          .select("amount, created_at, created_by")
          .gte("created_at", fromISO)
          .lte("created_at", toISO);
        if (agentId) q = q.eq("created_by", agentId);
        return q;
      }),
      readAll(() => {
        let q = supabase
          .from("client_versements")
          .select("amount, created_at, created_by")
          .gte("created_at", fromISO)
          .lte("created_at", toISO);
        if (agentId) q = q.eq("created_by", agentId);
        return q;
      }),
      readAll(() => {
        let q = supabase
          .from("transactions")
          .select("amount, type, description, is_manual, created_at, created_by")
          .gte("created_at", fromISO)
          .lte("created_at", toISO);
        if (agentId) q = q.eq("created_by", agentId);
        return q;
      }),
    ]);

    if (cmdRes.error) throw new Error(cmdRes.error.message);
    if (versRes.error) throw new Error(versRes.error.message);
    if (cliVersRes.error) throw new Error(cliVersRes.error.message);
    if (txRes.error) throw new Error(txRes.error.message);

    const map = new Map<string, FinanceDayBucket>();
    const ensure = (date: string): FinanceDayBucket => {
      let b = map.get(date);
      if (!b) {
        b = {
          date,
          avances: 0,
          versements: 0,
          client_versements: 0,
          transactions_in: 0,
          transactions_out: 0,
          entrees: 0,
          charges: 0,
          net: 0,
        };
        map.set(date, b);
      }
      return b;
    };

    // Breakdown informationnel — ces montants sont déjà reflétés dans transactions
    // (mirroring automatique). Ils ne s'ajoutent PAS aux entrées pour éviter le double comptage.
    for (const r of (cmdRes.data ?? []) as any[]) {
      const day = r.date_commande ?? toDayKey(r.created_at);
      if (!day || day < data.from || day > data.to) continue;
      const b = ensure(day);
      b.avances += Number(r.avance ?? 0);
    }
    for (const r of (versRes.data ?? []) as any[]) {
      const b = ensure(toDayKey(r.created_at));
      b.versements += Number(r.amount ?? 0);
    }
    for (const r of (cliVersRes.data ?? []) as any[]) {
      const b = ensure(toDayKey(r.created_at));
      b.client_versements += Number(r.amount ?? 0);
    }
    // Source de vérité pour le cash flow : la table transactions.
    // On filtre uniquement le miroir "Avance commande" (déjà exclu du journal caisse).
    for (const r of (txRes.data ?? []) as any[]) {
      if (isMirroredAdvanceTransaction(r)) continue;
      const b = ensure(toDayKey(r.created_at));
      if (r.type === "entree") b.transactions_in += Number(r.amount ?? 0);
      else if (r.type === "sortie") b.transactions_out += Number(r.amount ?? 0);
    }

    // Générer toutes les journées de la plage pour un axe X continu.
    // entrees = avances (miroir "Avance commande" filtré) + toutes autres transactions entrée.
    // Les versements commande / client sont déjà comptés dans transactions_in via leur miroir.
    const buckets: FinanceDayBucket[] = [];
    const start = new Date(`${data.from}T00:00:00Z`);
    const end = new Date(`${data.to}T00:00:00Z`);
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = d.toISOString().slice(0, 10);
      const b = map.get(key) ?? ensure(key);
      b.entrees = b.avances + b.transactions_in;
      b.charges = b.transactions_out;
      b.net = b.entrees - b.charges;
      buckets.push(b);
    }

    const totals = buckets.reduce(
      (acc, b) => {
        acc.avances += b.avances;
        acc.versements += b.versements;
        acc.client_versements += b.client_versements;
        acc.transactions_in += b.transactions_in;
        acc.transactions_out += b.transactions_out;
        acc.entrees += b.entrees;
        acc.charges += b.charges;
        acc.net += b.net;
        return acc;
      },
      {
        avances: 0,
        versements: 0,
        client_versements: 0,
        transactions_in: 0,
        transactions_out: 0,
        entrees: 0,
        charges: 0,
        net: 0,
      },
    );

    let bestDay: { date: string; amount: number } | null = null;
    let daysWithActivity = 0;
    for (const b of buckets) {
      if (b.entrees > 0 || b.charges > 0) daysWithActivity += 1;
      if (b.net > 0 && (!bestDay || b.net > bestDay.amount)) {
        bestDay = { date: b.date, amount: b.net };
      }
    }

    return { buckets, totals, bestDay, daysWithActivity };
  });