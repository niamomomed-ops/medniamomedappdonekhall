import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";
import { assertAnyRole, isAdminUser } from "@/lib/server-roles";
import { isMirroredAdvanceTransaction } from "@/lib/caisse-transaction-utils";

async function assertCaisseAccess(supabase: any, userId: string) {
  await assertAnyRole(
    supabase,
    userId,
    ["admin", "agent_vente"],
    "Forbidden: caisse access reserved to admin and agent_vente",
  );
}

// Best-effort server-side backup after a caisse closure (manual or auto).
// Uses the admin client to bypass the role check inside runBackupNow so the
// backup runs for sales agents too. Honors the `on_caisse_close` setting via
// runBackup() — disabled => no-op.
async function triggerCaisseCloseBackup(): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runBackup } = await import("@/lib/backup-runner.server");
    await runBackup(supabaseAdmin as any, { trigger: "caisse_close" });
  } catch (e) {
    console.error("[caisse-close backup] failed:", (e as Error).message);
  }
}

// Best-effort backup on caisse opening (manual or auto). Limited to once per
// day inside runBackup(); the manual "Tester maintenant" stays unlimited.
async function triggerCaisseOpenBackup(): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runBackup } = await import("@/lib/backup-runner.server");
    await runBackup(supabaseAdmin as any, { trigger: "caisse_open" });
  } catch (e) {
    console.error("[caisse-open backup] failed:", (e as Error).message);
  }
}

export const listCaisses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCaisseAccess(context.supabase, context.userId);
    const isAdmin = await isAdminUser(context.supabase, context.userId);
    let q: any = context.supabase
      .from("caisses")
      .select("*")
      .order("created_at", { ascending: false });
    if (!isAdmin) q = q.or(`agent_id.eq.${context.userId},opened_by.eq.${context.userId}`);
    const { data: caisses, error } = await q;
    if (error) throw new Error(error.message);
    const list = caisses ?? [];
    if (list.length === 0) return [];


    const ids = list.map((c: any) => c.id);
    const agentIds = Array.from(
      new Set(
        list
          .map((c: any) => c.agent_id ?? c.opened_by)
          .filter(Boolean) as string[],
      ),
    );

const chunk = <T,>(arr: T[], n = 100): T[][] =>
  Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const idChunks = chunk(ids);

const [txResults, cmdResults, agentsRes] = await Promise.all([
  Promise.all(
    idChunks.map((part) =>
      context.supabase
        .from("transactions")
        .select("caisse_id, type, amount, description, is_manual")
        .in("caisse_id", part),
    ),
  ),
  Promise.all(
    idChunks.map((part) =>
      context.supabase.from("commandes").select("caisse_id, avance").in("caisse_id", part),
    ),
  ),
  agentIds.length > 0
    ? context.supabase.from("personnel").select("id, name").in("id", agentIds)
    : Promise.resolve({ data: [] as any[] }),
]);
const tErr = txResults.find((r) => r.error)?.error;
const kErr = cmdResults.find((r) => r.error)?.error;
if (tErr) throw new Error(tErr.message);
if (kErr) throw new Error(kErr.message);
const txs = txResults.flatMap((r) => r.data ?? []);
const cmds = cmdResults.flatMap((r) => r.data ?? []);

    const agentNames: Record<string, string> = {};
    for (const a of (agentsRes as any).data ?? []) agentNames[a.id] = a.name;

    const byId: Record<string, { manualIn: number; charges: number; avances: number }> = {};
    for (const id of ids) byId[id] = { manualIn: 0, charges: 0, avances: 0 };
    for (const t of txs ?? []) {
      if (isMirroredAdvanceTransaction(t)) continue;
      const b = byId[t.caisse_id];
      if (!b) continue;
      const amt = Number(t.amount ?? 0);
      if (t.type === "entree") b.manualIn += amt;
      else if (t.type === "sortie") b.charges += amt;
    }
    for (const c of cmds ?? []) {
      if (!c.caisse_id) continue;
      const b = byId[c.caisse_id];
      if (!b) continue;
      b.avances += Number(c.avance ?? 0);
    }

    return list.map((c: any) => {
      const b = byId[c.id] ?? { manualIn: 0, charges: 0, avances: 0 };
      const opening = Number(c.opening_balance ?? 0);
      const encaissements = b.avances + b.manualIn;
      const expected = opening + encaissements - b.charges;
      const aid = c.agent_id ?? c.opened_by;
      return {
        ...c,
        agent_name: aid ? agentNames[aid] ?? null : null,
        summary: {
          opening_balance: opening,
          encaissements,
          charges: b.charges,
          expected_balance: expected,
        },
      };
    });
  });

export const getCaisse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertCaisseAccess(context.supabase, context.userId);
    const { data: caisse, error } = await context.supabase
      .from("caisses")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!caisse) throw new Error("Caisse introuvable");

    let openedByName: string | null = null;
    if (caisse.opened_by) {
      const { data: p } = await context.supabase
        .from("personnel")
        .select("name")
        .eq("id", caisse.opened_by)
        .maybeSingle();
      openedByName = p?.name ?? null;
    }
    return { ...caisse, opened_by_name: openedByName };
  });

export type JournalMovement = {
  id: string;
  occurred_at: string;
  kind: "ouverture" | "avance" | "entree" | "charge" | "fermeture" | "fermeture_auto";
  reference: string;
  client: string;
  amount: number;
  display_only?: boolean;
  monthly_position?: number | null;
  monthly_position_created_at?: string | null;
  created_by_name?: string | null;
  is_external_creator?: boolean;
  /** Type de la commande concernée (vision_loin, progressif, ...) si applicable. */
  commande_type?: string | null;
};

/** Extrait un numéro de commande (CMD-XXXXX) d'une description de transaction. */
function extractNumeroCommande(desc: string | null | undefined): string | null {
  if (!desc) return null;
  const m = desc.match(/CMD[-\s]?\d+/i);
  return m ? m[0].toUpperCase().replace(/\s/g, "-") : null;
}

function extractClientFromDescription(desc: string | null | undefined): string | null {
  if (!desc) return null;
  const s = desc.trim();
  // "Versement commande CMD-XXX — Client Name"
  let m = s.match(/^Versement commande\s+\S+\s+[—-]\s+(.+)$/);
  if (m) return m[1].trim();
  // "Règlement récupération — CMD-XXX — Client Name (mode)"
  m = s.match(/^R[èe]glement r[ée]cup[ée]ration\s+[—-]\s+\S+\s+[—-]\s+(.+?)(?:\s+\([^)]*\))?$/);
  if (m) return m[1].trim();
  // "Remboursement dette client Client Name"
  m = s.match(/^Remboursement dette client\s+(.+)$/);
  if (m) return m[1].trim();
  return null;
}

/**
 * Retire le nom du client de la description : il est déjà affiché dans la
 * colonne « Client » du journal (app + PDF).
 */
function stripClientFromDescription(desc: string | null | undefined): string | null {
  if (!desc) return null;
  const s = desc.trim();
  let m = s.match(/^(Versement commande\s+\S+)\s+[—-]\s+.+$/);
  if (m) return m[1].trim();
  m = s.match(
    /^(R[èe]glement r[ée]cup[ée]ration\s+[—-]\s+\S+)\s+[—-]\s+.+?(\s*\([^)]*\))?$/,
  );
  if (m) return `${m[1].trim()}${m[2] ? ` ${m[2].trim()}` : ""}`;
  m = s.match(/^(Remboursement dette client)\s+.+$/);
  if (m) return m[1].trim();
  return s;
}





export const getCaisseJournal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertCaisseAccess(context.supabase, context.userId);

    const { data: caisse, error } = await context.supabase
      .from("caisses")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!caisse) throw new Error("Caisse introuvable");

    let openedByName: string | null = null;
    if (caisse.opened_by) {
      const { data: p } = await context.supabase
        .from("personnel")
        .select("name")
        .eq("id", caisse.opened_by)
        .maybeSingle();
      openedByName = p?.name ?? null;
    }
    let agentName: string | null = openedByName;
    const agentId = (caisse as any).agent_id ?? null;
    if (agentId) {
      const { data: a } = await context.supabase
        .from("personnel")
        .select("name")
        .eq("id", agentId)
        .maybeSingle();
      agentName = a?.name ?? openedByName;
    }

    const [{ data: txs, error: tErr }, { data: cmds, error: kErr }] = await Promise.all([
      context.supabase
        .from("transactions")
        .select("id, created_at, type, amount, description, created_by, is_manual")
        .eq("caisse_id", data.id),

      context.supabase
        .from("commandes")
        .select("id, created_at, numero_commande, monthly_position, avance, client_id, type")
        .eq("caisse_id", data.id),
    ]);
    if (tErr) throw new Error(tErr.message);
    if (kErr) throw new Error(kErr.message);

    const clientIds = Array.from(
      new Set((cmds ?? []).map((c: any) => c.client_id).filter(Boolean)),
    );
    const clientsById: Record<string, string> = {};
    if (clientIds.length > 0) {
      const { data: cls, error: clErr } = await context.supabase
        .from("clients")
        .select("id, nom_complet")
        .in("id", clientIds);
      if (clErr) throw new Error(clErr.message);
      for (const c of cls ?? []) clientsById[c.id] = c.nom_complet;
    }

    const creatorIds = Array.from(
      new Set(((txs ?? []) as any[]).map((t) => t.created_by).filter(Boolean)),
    ) as string[];
    const creatorsById: Record<string, string> = {};
    if (creatorIds.length > 0) {
      const { data: people, error: pErr } = await context.supabase
        .from("personnel")
        .select("id, name")
        .in("id", creatorIds);
      if (pErr) throw new Error(pErr.message);
      for (const p of people ?? []) creatorsById[p.id] = p.name;
    }
    const caisseOwnerId = (caisse as any).agent_id ?? caisse.opened_by ?? null;


    const opening = Number(caisse.opening_balance ?? 0);
    const movements: JournalMovement[] = [];

    if (caisse.opened_at) {
      movements.push({
        id: `opening-${caisse.id}`,
        occurred_at: caisse.opened_at,
        kind: "ouverture",
        reference: "Solde de démarrage",
        client: "—",
        amount: opening,
      });
    }

    // Type de commande par numéro (pour les avances et les transactions liées).
    const typeByNumero: Record<string, string | null> = {};
    for (const c of (cmds as any[]) ?? []) {
      if (c.numero_commande) typeByNumero[String(c.numero_commande).toUpperCase()] = c.type ?? null;
    }
    const missingNumeros = Array.from(
      new Set(
        ((txs as any[]) ?? [])
          .map((t) => extractNumeroCommande(t.description))
          .filter((n): n is string => !!n && !(n in typeByNumero)),
      ),
    );
    if (missingNumeros.length > 0) {
      const { data: extra } = await (context.supabase as any)
        .from("commandes")
        .select("numero_commande, type")
        .in("numero_commande", missingNumeros);
      for (const c of (extra ?? []) as any[]) {
        if (c.numero_commande) typeByNumero[String(c.numero_commande).toUpperCase()] = c.type ?? null;
      }
    }

    for (const c of (cmds as any[]) ?? []) {
      const avance = Number(c.avance ?? 0);
      if (avance <= 0) continue;
      movements.push({
        id: `cmd-${c.id}`,
        occurred_at: c.created_at,
        kind: "avance",
        reference: c.numero_commande ?? "—",
        client: c.client_id ? clientsById[c.client_id] ?? "—" : "—",
        amount: avance,
        monthly_position: c.monthly_position ?? null,
        monthly_position_created_at: c.created_at ?? null,
        commande_type: c.type ?? null,
      });
    }


    for (const t of (txs as any[]) ?? []) {
      if (isMirroredAdvanceTransaction(t)) continue;
      const amt = Number(t.amount ?? 0);
      const createdBy = t.created_by ?? null;
      const createdByName = createdBy ? creatorsById[createdBy] ?? null : null;
      const isExternal =
        !!createdBy && (!caisseOwnerId || createdBy !== caisseOwnerId);
      const clientName = extractClientFromDescription(t.description);
      const numTx = extractNumeroCommande(t.description);
      const typeTx = numTx ? (typeByNumero[numTx] ?? null) : null;
      if (t.type === "entree") {
        movements.push({
          id: `tx-${t.id}`,
          occurred_at: t.created_at,
          kind: "entree",
          reference: stripClientFromDescription(t.description) ?? "Entrée manuelle",
          client: clientName ?? "—",
          amount: amt,
          created_by_name: createdByName,
          is_external_creator: isExternal,
          commande_type: typeTx,
        });
      } else if (t.type === "sortie") {
        movements.push({
          id: `tx-${t.id}`,
          occurred_at: t.created_at,
          kind: "charge",
          reference: stripClientFromDescription(t.description) ?? "Charge",
          client: clientName ?? "—",
          amount: -amt,
          created_by_name: createdByName,
          is_external_creator: isExternal,
          commande_type: typeTx,
        });
      }
    }



    if (caisse.status === "closed" && caisse.closed_at) {
      movements.push({
        id: `closing-${caisse.id}`,
        occurred_at: caisse.closed_at,
        kind: caisse.auto_closed ? "fermeture_auto" : "fermeture",
        reference: caisse.auto_closed
          ? "Solde final (fermeture automatique)"
          : "Solde final",
        client: "—",
        amount: Number(caisse.closing_balance ?? 0),
        display_only: true,
      });
    }

    movements.sort(
      (a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime(),
    );

    const encaissements = movements
      .filter((m) => m.kind === "avance" || m.kind === "entree")
      .reduce((s, m) => s + m.amount, 0);
    const charges = movements
      .filter((m) => m.kind === "charge")
      .reduce((s, m) => s + Math.abs(m.amount), 0);
    const expected = opening + encaissements - charges;
    const finalBal =
      caisse.closing_balance != null ? Number(caisse.closing_balance) : null;
    const ecart = finalBal != null ? finalBal - expected : null;

    return {
      caisse: { ...caisse, opened_by_name: openedByName, agent_name: agentName },
      movements,
      summary: {
        opening_balance: opening,
        encaissements,
        charges,
        expected_balance: expected,
        final_balance: finalBal,
        ecart,
      },
    };
  });

export const openNewCaisse = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        opening_balance: z.number().min(0).max(99999999),
        auto_close_at: z.string().datetime().nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertCaisseAccess(context.supabase, context.userId);

    // Vérifier si l'agent connecté a déjà une caisse ouverte
    const isAdmin = await isAdminUser(context.supabase, context.userId);

    let checkQ: any = context.supabase
      .from("caisses")
      .select("id")
      .eq("status", "open");
    if (!isAdmin) checkQ = checkQ.eq("agent_id", context.userId);
    const { data: openOnes, error: checkErr } = await checkQ;
    if (checkErr) throw new Error(checkErr.message);
    if ((openOnes ?? []).length > 0) {
      throw new Error(
        isAdmin
          ? "Une caisse est déjà ouverte."
          : "Vous avez déjà une caisse ouverte. Fermez-la avant d'en ouvrir une autre.",
      );
    }

    // Une seule caisse par journée (00:00 → 23:59, heure Maroc = UTC+00)
    const nowD = casablancaNow();
    const dayStart = casablancaTimeToUtc(nowD, 0, 0).toISOString();
    const dayEnd = casablancaTimeToUtc(nowD, 23, 59).toISOString();
    const { data: todayOnes, error: dayErr } = await (context.supabase as any)
      .from("caisses")
      .select("id")
      .gte("opened_at", dayStart)
      .lte("opened_at", dayEnd)
      .or(`agent_id.eq.${context.userId},opened_by.eq.${context.userId}`)
      .limit(1);
    if (dayErr) throw new Error(dayErr.message);
    if ((todayOnes ?? []).length > 0) {
      throw new Error(
        "Une caisse a déjà été ouverte aujourd'hui. Une seule caisse est autorisée par journée.",
      );
    }

    const { data: created, error } = await context.supabase
      .from("caisses")
      .insert({
        label: `Caisse ${new Date().toLocaleString("fr-FR")}`,
        opening_balance: data.opening_balance,
        status: "open",
        opened_at: new Date().toISOString(),
        opened_by: context.userId,
        agent_id: context.userId,
        auto_close_at: data.auto_close_at ?? null,
        auto_closed: false,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    // Fire-and-forget backup on opening (max once per day, server-side)
    await triggerCaisseOpenBackup();
    return created;
  });

export const closeCaisse = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        closing_balance: z.number().min(0).max(99999999).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertCaisseAccess(context.supabase, context.userId);
    const { error } = await context.supabase
      .from("caisses")
      .update({
        status: "closed",
        closed_at: new Date().toISOString(),
        closed_by: context.userId,
        closing_balance: data.closing_balance ?? null,
      })
      .eq("id", data.id)
      .eq("status", "open");
    if (error) throw new Error(error.message);
    // Fire-and-forget backup (server-side, runs even if the agent isn't admin)
    await triggerCaisseCloseBackup();
    return { ok: true };
  });

export const getOpenCaisseSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCaisseAccess(context.supabase, context.userId);

    const isAdmin = await isAdminUser(context.supabase, context.userId);

    let q: any = context.supabase.from("caisses").select("*").eq("status", "open");
    if (!isAdmin) q = q.eq("agent_id", context.userId);
    const { data: caisse, error: cErr } = await q.maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!caisse) return null;

    const { data: txs, error: tErr } = await context.supabase
      .from("transactions")
      .select("type, amount, description, is_manual")
      .eq("caisse_id", caisse.id);
    if (tErr) throw new Error(tErr.message);

    const { data: cmds, error: kErr } = await context.supabase
      .from("commandes")
      .select("avance")
      .eq("caisse_id", caisse.id);
    if (kErr) throw new Error(kErr.message);

    const manualIn = (txs ?? [])
      .filter((t: any) => !isMirroredAdvanceTransaction(t))
      .filter((t: any) => t.type === "entree")
      .reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
    const charges = (txs ?? [])
      .filter((t: any) => !isMirroredAdvanceTransaction(t))
      .filter((t: any) => t.type === "sortie")
      .reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
    const avances = (cmds ?? []).reduce(
      (s: number, c: any) => s + Number(c.avance ?? 0),
      0,
    );

    const opening = Number(caisse.opening_balance ?? 0);
    const encaissements = avances + manualIn;
    const expected = opening + encaissements - charges;

    return {
      id: caisse.id,
      opening_balance: opening,
      encaissements,
      avances,
      manual_in: manualIn,
      charges,
      expected_balance: expected,
      auto_close_at: (caisse as any).auto_close_at ?? null,
    };
  });

/** Position chronologique d'une commande dans la caisse à laquelle elle appartient. */
export const getCommandeCaissePosition = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ commandeId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertCaisseAccess(context.supabase, context.userId);

    const { data: commande, error } = await context.supabase
      .from("commandes")
      .select("id, caisse_id, created_at")
      .eq("id", data.commandeId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!commande?.caisse_id) return null;

    const { data: commandes, error: listError } = await context.supabase
      .from("commandes")
      .select("id, created_at")
      .eq("caisse_id", commande.caisse_id)
      .lte("created_at", commande.created_at)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (listError) throw new Error(listError.message);

    const position = (commandes ?? []).findIndex((item: any) => item.id === commande.id);
    return position >= 0 ? position + 1 : null;
  });


// Sweep: closes any open caisse whose auto_close_at has passed.
// Closing balance is set equal to the expected balance (ecart = 0).
// Returns the list of caisses that were just auto-closed.
export async function sweepAutoCloseCaisses(supabase: any) {
  const nowIso = new Date().toISOString();
  const { data: due, error } = await supabase
    .from("caisses")
    .select("*")
    .eq("status", "open")
    .not("auto_close_at", "is", null)
    .lte("auto_close_at", nowIso);
  if (error) throw new Error(error.message);
  if (!due || due.length === 0) return [];

  const closed: any[] = [];
  for (const c of due) {
    const [{ data: txs }, { data: cmds }] = await Promise.all([
      supabase.from("transactions").select("type, amount, description, is_manual").eq("caisse_id", c.id),
      supabase.from("commandes").select("avance").eq("caisse_id", c.id),
    ]);
    const opening = Number(c.opening_balance ?? 0);
    const manualIn = (txs ?? [])
      .filter((t: any) => !isMirroredAdvanceTransaction(t))
      .filter((t: any) => t.type === "entree")
      .reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
    const charges = (txs ?? [])
      .filter((t: any) => !isMirroredAdvanceTransaction(t))
      .filter((t: any) => t.type === "sortie")
      .reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
    const avances = (cmds ?? []).reduce(
      (s: number, k: any) => s + Number(k.avance ?? 0),
      0,
    );
    const expected = opening + manualIn + avances - charges;

    const { data: upd, error: uErr } = await supabase
      .from("caisses")
      .update({
        status: "closed",
        closed_at: nowIso,
        closed_by: null,
        closing_balance: expected,
        auto_closed: true,
      })
      .eq("id", c.id)
      .eq("status", "open")
      .select()
      .single();
    if (!uErr && upd) closed.push(upd);
  }
  if (closed.length > 0) {
    // Trigger backup once per sweep (covers auto-closures done by pg_cron too)
    await triggerCaisseCloseBackup();
  }
  return closed;
}

export const runAutoCloseSweep = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .handler(async ({ context }) => {
    await assertCaisseAccess(context.supabase, context.userId);
    const closed = await sweepAutoCloseCaisses(context.supabase);
    return closed.map((c: any) => ({
      id: c.id,
      closed_at: c.closed_at as string,
    }));
  });

// Called on login/dashboard mount by any authenticated user. Triggers the
// full auto-open sweep (all agent_vente) via the admin client so a single
// login at any time of day catches up any missed auto-open (10:00 local).
// Also — for agent_vente — returns whether their own caisse was opened.
export const ensureMyCaisseAutoOpened = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const casa = casablancaNow();
    if (casa.getUTCDay() === 0) return { opened: false, reason: "sunday" };

    const { data: addon } = await (context.supabase as any)
      .from("addons_settings")
      .select("enabled")
      .eq("addon_key", "auto_ouverture_caisse")
      .maybeSingle();
    if (!addon?.enabled) return { opened: false, reason: "addon_disabled" };

    // Run full sweep (all agents) via admin client — bypasses per-agent RLS.
    let sweptCount = 0;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const created = await sweepAutoOpenCaisses(supabaseAdmin as any);
      sweptCount = created.length;
    } catch (e) {
      console.error("[ensureMyCaisseAutoOpened] sweep failed:", (e as Error).message);
    }

    // If the caller is agent_vente, return their own open caisse state.
    const { data: roles } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const isAgentVente = ((roles ?? []) as any[]).some(
      (r) => r.role === "agent_vente",
    );
    if (!isAgentVente) return { opened: sweptCount > 0, swept: sweptCount };

    const { data: mine } = await context.supabase
      .from("caisses")
      .select("id")
      .eq("status", "open")
      .eq("agent_id", context.userId)
      .maybeSingle();
    return { opened: !!mine, swept: sweptCount, caisse: mine ?? null };
  });

// Admin only: re-open a previously closed caisse. Clears closure fields.
export const reopenCaisse = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    if (!(await isAdminUser(context.supabase, context.userId))) {
      throw new Error("Forbidden: admin only");
    }
    const { data: caisse, error } = await (context.supabase as any)
      .from("caisses")
      .select("id, status, agent_id, opened_by")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!caisse) throw new Error("Caisse introuvable");
    if (caisse.status !== "closed") throw new Error("Cette caisse n'est pas fermée");

    // Refuser si l'agent a déjà une autre caisse ouverte
    const ownerId = caisse.agent_id ?? caisse.opened_by;
    if (ownerId) {
      const { data: other } = await (context.supabase as any)
        .from("caisses")
        .select("id")
        .eq("status", "open")
        .eq("agent_id", ownerId)
        .maybeSingle();
      if (other) {
        throw new Error(
          "Cet agent a déjà une caisse ouverte — fermez-la avant de rouvrir celle-ci.",
        );
      }
    }

    const { error: uErr } = await (context.supabase as any)
      .from("caisses")
      .update({
        status: "open",
        closed_at: null,
        closed_by: null,
        closing_balance: null,
        auto_closed: false,
        auto_close_at: null,
      })
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);
    return { ok: true };
  });


// Aggregated summary across all currently open caisses (admin view).
export const getAllOpenCaissesSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await isAdminUser(context.supabase, context.userId))) {
      throw new Error("Forbidden: admin only");
    }
    const { data: caisses, error } = await context.supabase
      .from("caisses")
      .select("id, opening_balance")
      .eq("status", "open");
    if (error) throw new Error(error.message);
    const list = (caisses ?? []) as any[];
    if (list.length === 0) {
      return { count: 0, opening_balance: 0, encaissements: 0, charges: 0, expected_balance: 0 };
    }
    const ids = list.map((c) => c.id);
    const [{ data: txs }, { data: cmds }] = await Promise.all([
      context.supabase.from("transactions").select("caisse_id, type, amount, description, is_manual").in("caisse_id", ids),
      context.supabase.from("commandes").select("caisse_id, avance").in("caisse_id", ids),
    ]);
    const opening = list.reduce((s, c) => s + Number(c.opening_balance ?? 0), 0);
    const manualIn = (txs ?? [])
      .filter((t: any) => !isMirroredAdvanceTransaction(t))
      .filter((t: any) => t.type === "entree")
      .reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
    const charges = (txs ?? [])
      .filter((t: any) => !isMirroredAdvanceTransaction(t))
      .filter((t: any) => t.type === "sortie")
      .reduce((s: number, t: any) => s + Number(t.amount ?? 0), 0);
    const avances = (cmds ?? []).reduce(
      (s: number, c: any) => s + Number(c.avance ?? 0),
      0,
    );
    const encaissements = avances + manualIn;
    return {
      count: list.length,
      opening_balance: opening,
      encaissements,
      charges,
      expected_balance: opening + encaissements - charges,
    };
  });

// Heure de référence des planifications : UTC (aucun décalage appliqué).
export function casablancaNow(base = new Date()) {
  return new Date(base.getTime());
}

// Minuit / 23:59 du jour donné, en UTC.
function casablancaTimeToUtc(casa: Date, hour: number, minute: number) {
  return new Date(
    Date.UTC(
      casa.getUTCFullYear(),
      casa.getUTCMonth(),
      casa.getUTCDate(),
      hour,
      minute,
      0,
      0,
    ),
  );
}

// Auto-opens a caisse for every agent_vente that has no open caisse today,
// Monday to Saturday. Skipped when the addon is disabled or on Sunday.
// Opening balance = 0. Auto-close scheduled at today 23:59 local time.
export async function sweepAutoOpenCaisses(supabase: any) {
  const now = new Date();
  const casa = casablancaNow(now);
  if (casa.getUTCDay() === 0) return [];

  const { data: addon } = await supabase
    .from("addons_settings")
    .select("enabled, config")
    .eq("addon_key", "auto_ouverture_caisse")
    .maybeSingle();
  if (!addon?.enabled) return [];

  const cfg = (addon.config ?? {}) as Record<string, unknown>;
  const openHour = Number.isFinite(Number(cfg.open_hour))
    ? Math.min(23, Math.max(0, Number(cfg.open_hour)))
    : 10;
  const openMinute = Number.isFinite(Number(cfg.open_minute))
    ? Math.min(59, Math.max(0, Number(cfg.open_minute)))
    : 0;

  // Pas encore l'heure configurée (heure Maroc)
  const nowMin = casa.getUTCHours() * 60 + casa.getUTCMinutes();
  if (nowMin < openHour * 60 + openMinute) return [];


  // Fetch all agent_vente user ids
  const { data: roleRows, error: rErr } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("role", "agent_vente");
  if (rErr) throw new Error(rErr.message);
  const agentIds = Array.from(
    new Set(((roleRows ?? []) as any[]).map((r) => r.user_id).filter(Boolean)),
  ) as string[];
  if (agentIds.length === 0) return [];

  // Exclude agents who already have an OPEN caisse
  const { data: openCaisses } = await supabase
    .from("caisses")
    .select("agent_id")
    .eq("status", "open")
    .in("agent_id", agentIds);
  const alreadyOpen = new Set(
    ((openCaisses ?? []) as any[]).map((c) => c.agent_id).filter(Boolean),
  );

  // Also exclude agents who already had a caisse opened today (avoid
  // re-opening after they closed it manually, or after auto-close).
  // Older rows may not have agent_id set — check opened_by too.
  const startOfDay = casablancaTimeToUtc(casa, 0, 0);
  const agentIdsList = agentIds.join(",");
  const { data: todayCaisses } = await supabase
    .from("caisses")
    .select("agent_id, opened_by, opened_at")
    .gte("opened_at", startOfDay.toISOString())
    .or(`agent_id.in.(${agentIdsList}),opened_by.in.(${agentIdsList})`);
  const openedToday = new Set<string>();
  for (const c of (todayCaisses ?? []) as any[]) {
    if (c.agent_id) openedToday.add(c.agent_id);
    if (c.opened_by) openedToday.add(c.opened_by);
  }

  const toOpen = agentIds.filter(
    (id) => !alreadyOpen.has(id) && !openedToday.has(id),
  );
  if (toOpen.length === 0) return [];

  // Auto-close at 23:59 (heure Maroc)
  const closeAt = casablancaTimeToUtc(casa, 23, 59);

  const rows = toOpen.map((agentId) => ({
    label: `Caisse ${new Date().toLocaleString("fr-FR")} (auto)`,
    opening_balance: 0,
    status: "open",
    opened_at: now.toISOString(),
    opened_by: agentId,
    agent_id: agentId,
    auto_close_at: closeAt.toISOString(),
    auto_closed: false,
  }));

  const { data: created, error: insErr } = await supabase
    .from("caisses")
    .insert(rows)
    .select();
  if (insErr) throw new Error(insErr.message);
  if ((created ?? []).length > 0) await triggerCaisseOpenBackup();
  return created ?? [];
}

