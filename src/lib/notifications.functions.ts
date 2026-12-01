import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";
import { getEffectiveRoles } from "@/lib/server-roles";

export type NotificationType =
  | "casse_montage"
  | "reclamation_en_cours"
  | "transition"
  | "mutuelle_demande"
  | "mutuelle_remplie"
  | "commande_supprimee"
  | "monture_demande"
  | "commande_modifiee";

export type NotificationRow = {
  id: string;
  commande_id: string | null;
  mutuelle_demande_id: string | null;
  target_user_id: string | null;
  type: NotificationType;
  message: string;
  created_at: string;
  read: boolean;
};

const NOTIF_LIMIT = 40;

/**
 * Helper used by other server-fn handlers to insert a notification.
 * Best-effort: never throws (notifications should not break the main action).
 */
export async function insertNotification(
  sb: any,
  params: {
    commande_id: string;
    type: NotificationType;
    numero_commande: string | null;
    client_nom?: string | null;
    label: string;
    agent_name: string | null;
    user_id: string | null;
  },
) {
  try {
    const num = params.numero_commande ?? "Commande";
    const client = params.client_nom ? ` du ${params.client_nom}` : "";
    const agent = params.agent_name ? ` — par ${params.agent_name}` : "";
    const message = `[${num}]${client} ${params.label}${agent}`;
    await sb.from("notifications").insert({
      commande_id: params.commande_id,
      type: params.type,
      message,
      created_by: params.user_id,
    });
  } catch {
    // swallow
  }
}

/** Liste les notifications récentes + flag read pour l'utilisateur courant. */
export const listNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<NotificationRow[]> => {
    const sb = context.supabase as any;
    const { data: notifs, error } = await sb
      .from("notifications")
      .select("id, commande_id, mutuelle_demande_id, target_user_id, type, message, created_by, created_at")
      .order("created_at", { ascending: false })
      .limit(NOTIF_LIMIT);
    if (error) throw new Error(error.message);

    // Filtrer : notifications ciblées doivent matcher l'utilisateur.
    let visible = (notifs ?? []).filter(
      (n: any) => !n.target_user_id || n.target_user_id === context.userId,
    );

    // Filtrage par rôle créateur / viewer
    const creatorIds = Array.from(
      new Set(visible.map((n: any) => n.created_by).filter(Boolean)),
    ) as string[];
    const roleByUser = new Map<string, string>();
    if (creatorIds.length > 0) {
      const [{ data: roles }, { data: pers }] = await Promise.all([
        sb.from("user_roles").select("user_id, role").in("user_id", creatorIds),
        sb.from("personnel").select("id, role, status").in("id", creatorIds),
      ]);
      for (const r of roles ?? []) roleByUser.set(r.user_id, r.role);
      for (const p of pers ?? []) {
        if (!roleByUser.has(p.id) && p.status === "active" && p.role) {
          roleByUser.set(p.id, p.role);
        }
      }
    }
    const effectiveRoles = await getEffectiveRoles(sb, context.userId);
    const viewerRole: string | null =
      effectiveRoles.includes("admin")
        ? "admin"
        : effectiveRoles.includes("agent_vente")
          ? "agent_vente"
          : effectiveRoles.includes("agent_montage")
            ? "agent_montage"
            : effectiveRoles.includes("imprimeur")
              ? "imprimeur"
              : null;

    visible = visible.filter((n: any) => {
      // Pas d'auto-notification
      if (n.created_by && n.created_by === context.userId) return false;
      const creatorRole = n.created_by ? roleByUser.get(n.created_by) : null;
      // Agent vente / admin : ne reçoivent de l'agent de montage que
      // casse_montage, reclamation_en_cours, et la transition "Finalisée".
      if (
        creatorRole === "agent_montage" &&
        (viewerRole === "admin" || viewerRole === "agent_vente")
      ) {
        if (n.type === "casse_montage" || n.type === "reclamation_en_cours") return true;
        if (n.type === "transition" && /Finalis/i.test(n.message ?? "")) return true;
        return false;
      }
      return true;
    });

    // P72 — Filtrage par ownership selon le rôle
    if (viewerRole === "agent_vente" || viewerRole === "agent_montage") {
      const cmdIds = Array.from(
        new Set(visible.map((n: any) => n.commande_id).filter(Boolean)),
      ) as string[];
      const mutIds = Array.from(
        new Set(visible.map((n: any) => n.mutuelle_demande_id).filter(Boolean)),
      ) as string[];

      const cmdInfo = new Map<string, { created_by: string | null; status: string | null }>();
      if (cmdIds.length > 0) {
        const { data: cmds } = await sb
          .from("commandes")
          .select("id, created_by, status")
          .in("id", cmdIds);
        for (const c of cmds ?? []) {
          cmdInfo.set(c.id, { created_by: c.created_by ?? null, status: c.status ?? null });
        }
      }
      const mutOwner = new Map<string, string | null>();
      if (mutIds.length > 0) {
        const { data: muts } = await sb
          .from("demandes_mutuelles")
          .select("id, created_by")
          .in("id", mutIds);
        for (const m of muts ?? []) mutOwner.set(m.id, m.created_by ?? null);
      }

      const MONTAGE_STATUSES = new Set(["verre_recu", "en_montage", "casse", "reclamation"]);

      visible = visible.filter((n: any) => {
        if (n.target_user_id && n.target_user_id === context.userId) return true;
        if (viewerRole === "agent_vente") {
          if (n.commande_id) {
            const info = cmdInfo.get(n.commande_id);
            if (info && info.created_by === context.userId) return true;
          }
          if (n.mutuelle_demande_id) {
            if (mutOwner.get(n.mutuelle_demande_id) === context.userId) return true;
          }
          return false;
        }
        // agent_montage
        if (n.commande_id) {
          const info = cmdInfo.get(n.commande_id);
          // Infos modifiées : visible dès que la commande est commandée.
          if (
            n.type === "commande_modifiee" &&
            info?.status &&
            info.status !== "commande_creee"
          ) {
            return true;
          }
          if (info && info.status && MONTAGE_STATUSES.has(info.status)) return true;
        }
        return false;
      });
    }


    const ids = visible.map((n: any) => n.id);
    let readSet = new Set<string>();
    if (ids.length > 0) {
      const { data: reads } = await sb
        .from("notification_reads")
        .select("notification_id")
        .eq("user_id", context.userId)
        .in("notification_id", ids);
      readSet = new Set((reads ?? []).map((r: any) => r.notification_id));
    }

    return visible.map((n: any) => ({
      id: n.id,
      commande_id: n.commande_id,
      mutuelle_demande_id: n.mutuelle_demande_id ?? null,
      target_user_id: n.target_user_id ?? null,
      type: n.type,
      message: n.message,
      created_at: n.created_at,
      read: readSet.has(n.id),
    }));
  });

/** Marque une notification comme lue. */
export const markNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { error } = await sb
      .from("notification_reads")
      .upsert(
        { notification_id: data.id, user_id: context.userId },
        { onConflict: "notification_id,user_id", ignoreDuplicates: true },
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Marque toutes les notifications visibles comme lues. */
export const markAllNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .handler(async ({ context }) => {
    const sb = context.supabase as any;
    const { data: notifs } = await sb
      .from("notifications")
      .select("id")
      .order("created_at", { ascending: false })
      .limit(NOTIF_LIMIT);
    const ids = (notifs ?? []).map((n: any) => n.id);
    if (ids.length === 0) return { ok: true, count: 0 };

    const rows = ids.map((id: string) => ({
      notification_id: id,
      user_id: context.userId,
    }));
    const { error } = await sb
      .from("notification_reads")
      .upsert(rows, { onConflict: "notification_id,user_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return { ok: true, count: rows.length };
  });
