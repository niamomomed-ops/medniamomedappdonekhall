import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";
import { isAdminUser } from "@/lib/server-roles";

export type TransferTarget = {
  /** Jour au format YYYY-MM-DD */
  date: string;
  caisse_id: string;
  status: string | null;
};

/** Types de mouvements transférables. */
export type TransferKind = "transaction" | "avance";

const isoDay = (v: string | null | undefined) =>
  v ? new Date(v).toISOString().slice(0, 10) : null;

const todayIso = () => new Date().toISOString().slice(0, 10);

const kindSchema = z.enum(["transaction", "avance"]);

type Ctx = {
  kind: TransferKind;
  /** Ligne source (transaction ou commande) */
  row: any;
  caisse: any;
  agentId: string;
};

async function loadContext(
  sb: any,
  kind: TransferKind,
  rowId: string,
): Promise<Ctx> {
  let row: any = null;
  if (kind === "transaction") {
    const { data, error } = await sb
      .from("transactions")
      .select("id, caisse_id, amount, type, description, created_at")
      .eq("id", rowId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    row = data;
    if (!row) throw new Error("Transaction introuvable");
  } else {
    const { data, error } = await sb
      .from("commandes")
      .select("id, caisse_id, avance, numero_commande, created_at")
      .eq("id", rowId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    row = data;
    if (!row) throw new Error("Commande introuvable");
  }
  if (!row.caisse_id) throw new Error("Mouvement sans caisse");

  const { data: caisse, error: cErr } = await sb
    .from("caisses")
    .select("id, agent_id, opened_by, opened_at, status")
    .eq("id", row.caisse_id)
    .maybeSingle();
  if (cErr) throw new Error(cErr.message);
  if (!caisse) throw new Error("Caisse introuvable");

  const agentId = caisse.agent_id ?? caisse.opened_by ?? null;
  if (!agentId) throw new Error("Aucun agent rattaché à la caisse");
  return { kind, row, caisse, agentId: agentId as string };
}

/** Jours antérieurs (même agent) disposant d'au moins une caisse. */
export const listTransferTargets = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        transaction_id: z.string().uuid(),
        kind: kindSchema.default("transaction"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<TransferTarget[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sb = supabaseAdmin as any;
    const { caisse, agentId } = await loadContext(sb, data.kind, data.transaction_id);
    // Admin, ou l'agent propriétaire de la caisse (cas admin ayant basculé
    // sur un compte agent, ou contrôle de rôle indisponible via RLS).
    if (agentId !== context.userId && !(await isAdminUser(context.supabase, context.userId))) {
      throw new Error("Accès réservé aux administrateurs");
    }


    const { data: caisses, error } = await sb
      .from("caisses")
      .select("id, agent_id, opened_by, opened_at, status")
      .or(`agent_id.eq.${agentId},opened_by.eq.${agentId}`)
      .order("opened_at", { ascending: false });
    if (error) throw new Error(error.message);

    // Borne : jour de la caisse source (ou aujourd'hui si inconnu).
    const limit = isoDay(caisse.opened_at) ?? todayIso();
    const byDate = new Map<string, TransferTarget>();
    for (const c of ((caisses ?? []) as any[])) {
      const day = isoDay(c.opened_at);
      if (!day) continue;
      if (day >= limit) continue; // uniquement les jours antérieurs
      if (c.id === caisse.id) continue;
      if (!byDate.has(day)) {
        byDate.set(day, { date: day, caisse_id: c.id, status: c.status ?? null });
      }
    }
    return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
  });

/** Déplace les lignes compagnes (miroirs / versements) liées au mouvement. */
async function moveCompanions(
  sb: any,
  ctx: Ctx,
  fromCaisseId: string,
  toCaisseId: string,
) {
  const amount = Number(
    (ctx.kind === "transaction" ? ctx.row.amount : ctx.row.avance) ?? 0,
  );
  const at = new Date(ctx.row.created_at ?? Date.now()).getTime();
  const near = (v: any) =>
    Math.abs(new Date(v ?? 0).getTime() - at) <= 5 * 60 * 1000;

  const moveOne = async (table: string, id: string) => {
    await sb.from(table).update({ caisse_id: toCaisseId }).eq("id", id);
  };

  if (ctx.kind === "transaction") {
    // Un versement (commande ou dette client) enregistré en même temps.
    for (const table of ["versements", "client_versements"]) {
      const { data: rows } = await sb
        .from(table)
        .select("id, amount, created_at")
        .eq("caisse_id", fromCaisseId);
      const match = ((rows ?? []) as any[]).find(
        (r) => Math.abs(Number(r.amount ?? 0) - amount) < 0.01 && near(r.created_at),
      );
      if (match) {
        await moveOne(table, match.id);
        break;
      }
    }
    return;
  }

  // Avance de commande : déplacer l'écriture miroir "Avance commande …".
  const { data: txs } = await sb
    .from("transactions")
    .select("id, amount, description, type, created_at, is_manual")
    .eq("caisse_id", fromCaisseId)
    .eq("type", "entree");
  const mirror = ((txs ?? []) as any[]).find(
    (t) =>
      t.is_manual !== true &&
      /^avance commande\b/i.test(String(t.description ?? "").trim()) &&
      Math.abs(Number(t.amount ?? 0) - amount) < 0.01 &&
      near(t.created_at),
  );
  if (mirror) await moveOne("transactions", mirror.id);
}

export const transferTransaction = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        transaction_id: z.string().uuid(),
        target_caisse_id: z.string().uuid(),
        kind: kindSchema.default("transaction"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sb = supabaseAdmin as any;

    const log = async (status: "success" | "failed", message: string) => {
      try {
        await sb.from("addon_schedule_logs").insert({
          job_name: "transfer-transaction",
          status,
          message,
        });
      } catch {
        /* table absente : on ignore */
      }
    };

    try {
      const ctx = await loadContext(sb, data.kind, data.transaction_id);
      const { row, caisse, agentId } = ctx;
      if (
        agentId !== context.userId &&
        !(await isAdminUser(context.supabase, context.userId))
      ) {
        throw new Error("Accès réservé aux administrateurs");
      }
      if (data.target_caisse_id === caisse.id) {
        throw new Error("La caisse de destination est identique à la caisse actuelle");
      }

      const { data: target, error: tErr } = await sb
        .from("caisses")
        .select("id, agent_id, opened_by, opened_at, status")
        .eq("id", data.target_caisse_id)
        .maybeSingle();
      if (tErr) throw new Error(tErr.message);
      if (!target) throw new Error("Caisse de destination introuvable");

      const targetAgent = target.agent_id ?? target.opened_by ?? null;
      if (targetAgent !== agentId) {
        throw new Error("La caisse de destination appartient à un autre agent");
      }
      const day = isoDay(target.opened_at);
      const limit = isoDay(caisse.opened_at) ?? todayIso();
      if (!day || day >= limit) {
        throw new Error("Transfert impossible : la caisse choisie n'est pas antérieure");
      }

      const table = ctx.kind === "transaction" ? "transactions" : "commandes";
      const { error: uErr } = await sb
        .from(table)
        .update({ caisse_id: target.id })
        .eq("id", row.id);
      if (uErr) throw new Error(uErr.message);

      await moveCompanions(sb, ctx, caisse.id, target.id);

      await log(
        "success",
        `Mouvement ${ctx.kind} ${row.id} transféré de la caisse ${caisse.id} vers ${target.id} (${day}) par ${context.userId}`,
      );
      return { ok: true, target_caisse_id: target.id as string, date: day };
    } catch (e) {
      await log("failed", `Mouvement ${data.transaction_id} : ${(e as Error).message}`);
      throw e;
    }
  });
