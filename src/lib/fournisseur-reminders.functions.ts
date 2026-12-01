import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";

export type DueFournisseurReminder = {
  id: string;
  commande_id: string;
  next_reminder_at: string;
  numero_commande: string | null;
  client_nom: string | null;
  fournisseur_nom: string | null;
  status: string | null;
  created_at: string | null;
};

/**
 * Called after "Commander au fournisseur" WhatsApp send.
 * Upserts a reminder row for the current user + commande, scheduled 15min later.
 */
export const scheduleFournisseurReminder = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z.object({ commande_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    // Première apparition : 2 minutes après le clic WhatsApp "Commander".
    const nextAt = new Date(Date.now() + 2 * 60 * 1000).toISOString();
    const { error } = await sb
      .from("fournisseur_order_reminders")
      .upsert(
        {
          commande_id: data.commande_id,
          user_id: context.userId,
          next_reminder_at: nextAt,
          dismissed_at: null,
          completed_at: null,
        },
        { onConflict: "commande_id,user_id" },
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Reminders due (next_reminder_at <= now) for the current user, not dismissed / completed. */
export const listDueFournisseurReminders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DueFournisseurReminder[]> => {
    const sb = context.supabase as any;
    const nowIso = new Date().toISOString();

    // Auto-seed: pour toute commande qui doit encore être commandée (statut
    // commande_creee ou casse_montage) et pas encore livrée / supprimée,
    // on s'assure qu'une ligne de rappel existe pour l'utilisateur courant.
    // Ainsi le rappel se déclenche même si le bouton WhatsApp "Commander"
    // n'a jamais été cliqué.
    try {
      const { data: pendingCmds } = await sb
        .from("commandes")
        .select("id, created_by")
        .in("status", ["commande_creee"])
        .is("deleted_at", null)
        .eq("created_by", context.userId);
      const pendingIds = ((pendingCmds ?? []) as any[]).map((c) => c.id);
      if (pendingIds.length > 0) {
        const { data: existingRows } = await sb
          .from("fournisseur_order_reminders")
          .select("commande_id, dismissed_at, completed_at")
          .eq("user_id", context.userId)
          .in("commande_id", pendingIds);
        const seen = new Map<string, any>();
        for (const r of (existingRows ?? []) as any[]) seen.set(r.commande_id, r);
        const toInsert = pendingIds
          .filter((id: string) => !seen.has(id))
          .map((id: string) => ({
            commande_id: id,
            user_id: context.userId,
            next_reminder_at: nowIso,
            dismissed_at: null,
            completed_at: null,
          }));
        if (toInsert.length > 0) {
          await sb
            .from("fournisseur_order_reminders")
            .upsert(toInsert, { onConflict: "commande_id,user_id" });
        }
      }
    } catch {
      /* non-blocking : on continue à retourner ce qu'on a */
    }

    const { data: rows, error } = await sb
      .from("fournisseur_order_reminders")
      .select(
        "id, commande_id, next_reminder_at, commandes(numero_commande, status, created_at, created_by, reclamation_detail, reclamation_resolved_at, clients(nom_complet), fournisseurs(nom))",
      )
      .eq("user_id", context.userId)
      .is("dismissed_at", null)
      .is("completed_at", null)
      .lte("next_reminder_at", nowIso)
      .order("next_reminder_at", { ascending: true })
      .limit(20);
    if (error) throw new Error(error.message);

    return (rows ?? [])
      .filter((r: any) => {
        const st = r.commandes?.status;
        if (r.commandes?.created_by !== context.userId) return false;
        // Do NOT show "verre commandé" reminder for casse_montage / reclamation.
        if (st !== "commande_creee") return false;
        const rd = r.commandes?.reclamation_detail;
        const resolved = r.commandes?.reclamation_resolved_at;
        if (rd && !resolved) {
          const active =
            rd.od === "manquant" || rd.od === "errone" || rd.og === "manquant" || rd.og === "errone";
          if (active) return false;
        }
        return true;
      })
      .map((r: any) => ({
        id: r.id,
        commande_id: r.commande_id,
        next_reminder_at: r.next_reminder_at,
        numero_commande: r.commandes?.numero_commande ?? null,
        client_nom: r.commandes?.clients?.nom_complet ?? null,
        fournisseur_nom: r.commandes?.fournisseurs?.nom ?? null,
        status: r.commandes?.status ?? null,
        created_at: r.commandes?.created_at ?? null,
      }));
  });

/** Snooze : re-schedule for 15 minutes later. */
export const snoozeFournisseurReminder = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z.object({ commande_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    // Répétition : toutes les 5 minutes tant que non traité.
    const nextAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const { error } = await sb
      .from("fournisseur_order_reminders")
      .update({ next_reminder_at: nextAt })
      .eq("commande_id", data.commande_id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** "Ne plus me rappeler" for this commande. */
export const dismissFournisseurReminder = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z.object({ commande_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { error } = await sb
      .from("fournisseur_order_reminders")
      .update({ dismissed_at: new Date().toISOString() })
      .eq("commande_id", data.commande_id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
