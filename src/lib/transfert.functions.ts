import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireNotFrozen } from "@/integrations/supabase/freeze-middleware";
import { assertAnyRole, isAdminUser } from "@/lib/server-roles";

export type TransfertResult = {
  ok: true;
  avance_transferee: boolean;
  raison: string | null;
};

/**
 * Transfère la propriété d'une commande (commande, correction, client) d'un
 * agent de vente vers un autre. L'avance (rattachée à la caisse de création)
 * n'est transférée que si la caisse de l'émetteur ouverte au moment de la
 * création ET la caisse du destinataire ouverte au même moment sont toujours
 * ouvertes.
 */
export const transferCommande = createServerFn({ method: "POST" })
  .middleware([requireNotFrozen])
  .inputValidator((input) =>
    z
      .object({
        commande_id: z.string().uuid(),
        to_agent_id: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<TransfertResult> => {
    await assertAnyRole(
      context.supabase,
      context.userId,
      ["admin", "agent_vente"],
      "Forbidden: transfert réservé aux agents de vente",
    );
    const admin = await isAdminUser(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sb = supabaseAdmin as any;

    const { data: cmd, error: cErr } = await sb
      .from("commandes")
      .select(
        "id, numero_commande, created_by, created_at, client_id, prescription_id, caisse_id, avance",
      )
      .eq("id", data.commande_id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!cmd) throw new Error("Commande introuvable");

    const fromAgentId: string | null = cmd.created_by ?? null;
    if (!admin && fromAgentId !== context.userId) {
      throw new Error("Vous ne pouvez transférer que vos propres commandes.");
    }
    if (data.to_agent_id === fromAgentId) {
      throw new Error("L'agent destinataire doit être différent de l'agent actuel.");
    }

    const { data: dest, error: dErr } = await sb
      .from("personnel")
      .select("id, name, role, status")
      .eq("id", data.to_agent_id)
      .maybeSingle();
    if (dErr) throw new Error(dErr.message);
    if (!dest || dest.status !== "active" || dest.role !== "agent_vente") {
      throw new Error("Agent destinataire invalide.");
    }

    let fromName: string | null = null;
    if (fromAgentId) {
      const { data: src } = await sb
        .from("personnel")
        .select("name")
        .eq("id", fromAgentId)
        .maybeSingle();
      fromName = src?.name ?? null;
    }

    // 1) Commande
    const { error: uErr } = await sb
      .from("commandes")
      .update({ created_by: data.to_agent_id })
      .eq("id", cmd.id);
    if (uErr) throw new Error(uErr.message);

    // 2) Correction liée
    if (cmd.prescription_id) {
      await sb
        .from("prescriptions")
        .update({ created_by: data.to_agent_id })
        .eq("id", cmd.prescription_id);
    }

    // 3) Client associé
    if (cmd.client_id) {
      await sb
        .from("clients")
        .update({ created_by: data.to_agent_id })
        .eq("id", cmd.client_id);
    }

    // 4) Avance (via la caisse de la commande)
    let avanceTransferee = false;
    let raison: string | null = null;
    const avance = Number(cmd.avance ?? 0);

    if (avance <= 0) {
      raison = "Aucune avance sur cette commande";
    } else if (!cmd.caisse_id) {
      raison = "Aucune caisse rattachée à la commande";
    } else {
      const { data: caisseA } = await sb
        .from("caisses")
        .select("id, status, agent_id, opened_by, opened_at, closed_at")
        .eq("id", cmd.caisse_id)
        .maybeSingle();
      if (!caisseA || caisseA.status !== "open") {
        raison =
          "La caisse de l'agent émetteur ouverte lors de la création est fermée";
      } else {
        // Caisse du destinataire ouverte au moment de la création de la commande
        const createdAt = cmd.created_at as string;
        const { data: caissesB } = await sb
          .from("caisses")
          .select("id, status, agent_id, opened_at, closed_at")
          .eq("agent_id", data.to_agent_id)
          .lte("opened_at", createdAt)
          .order("opened_at", { ascending: false })
          .limit(5);
        const caisseB = ((caissesB ?? []) as any[]).find(
          (c) => !c.closed_at || c.closed_at >= createdAt,
        );
        if (!caisseB) {
          raison =
            "Aucune caisse du destinataire n'était ouverte au moment de la création";
        } else if (caisseB.status !== "open") {
          raison = "La caisse du destinataire (ouverte à la création) est fermée";
        } else {
          const { error: mvErr } = await sb
            .from("commandes")
            .update({ caisse_id: caisseB.id })
            .eq("id", cmd.id);
          if (mvErr) throw new Error(mvErr.message);
          avanceTransferee = true;
        }
      }
    }

    // 5) Historique
    const details = [
      `De : ${fromName ?? "—"}`,
      `Vers : ${dest.name}`,
      avanceTransferee
        ? `Avance transférée : oui (${avance.toFixed(2)} DH)`
        : `Avance transférée : non${raison ? ` — ${raison}` : ""}`,
    ].join("\n");

    await sb.from("order_history").insert({
      commande_id: cmd.id,
      old_status: details,
      new_status: "commande_transferee",
      changed_by: context.userId,
    });

    return { ok: true, avance_transferee: avanceTransferee, raison };
  });
