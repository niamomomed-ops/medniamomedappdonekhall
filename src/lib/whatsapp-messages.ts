// Pure builders for WhatsApp messages used across the app.
// Callers use these to feed the copy-to-clipboard buttons and to keep
// dialog message content in sync.

import { buildFournisseurMessage } from "@/lib/whatsapp-fournisseur";
import {
  buildReclamationMessage,
  type ReclamationDetail,
} from "@/lib/whatsapp-reclamation";
import { pickupMessage, type PickupOrderType, type WhatsappMessageKind } from "@/lib/whatsapp-pickup";
import { buildBirthdayMessage } from "@/lib/birthday";
import type { Entreprise } from "@/hooks/useEntreprise";

export function buildSignature(e: Entreprise | null | undefined): string {
  if (!e || !e.nom) return "";
  const lines = ["--", e.nom];
  if (e.telephone) lines.push(`📞 ${e.telephone}`);
  const addr = [e.adresse, e.ville].filter(Boolean).join(", ");
  if (addr) lines.push(`📍 ${addr}`);
  return "\n\n" + lines.join("\n");
}

export function buildDetteMessage(
  clientNom: string | null,
  dette: number,
  entreprise: Entreprise | null | undefined,
): string {
  const nom = (clientNom ?? "").trim() || "Cher client";
  const societe = entreprise?.nom || "notre établissement";
  const montant = dette.toFixed(2);
  const fr = `Bonjour ${nom}, nous espérons que vous allez bien. Nous nous permettons de vous rappeler qu'un reste de ${montant} DH est en attente de règlement chez ${societe}. Merci de bien vouloir passer pour le régler à votre convenance. Bien cordialement.`;
  const ar = `السلام عليكم ${nom}، نتمنى أن تكونوا بخير. نود تذكيركم بأن هناك مبلغ متبقٍ قدره ${montant} درهم بذمتكم لدى ${societe}. نرجو منكم المرور لتسويته في أقرب وقت ممكن. شكراً لتفهمكم.`;
  return `${fr}\n\n${ar}${buildSignature(entreprise ?? null)}`;
}

export function buildCarteMessage(
  clientNom: string | null,
  entreprise: Entreprise | null | undefined,
): string {
  const nom = (clientNom ?? "").trim();
  const societe = entreprise?.nom || "notre établissement";
  const fr = `Bonjour ${nom}, merci pour votre confiance chez ${societe}. Veuillez trouver ci-joint votre carte de correction personnelle à conserver précieusement.`;
  const ar = `السلام عليكم، نشكركم على ثقتكم في ${societe}. تجدون رفقته بطاقة التصحيح البصري الخاصة بكم، يُرجى الاحتفاظ بها بعناية.`;
  return `${fr}\n\n${ar}${buildSignature(entreprise ?? null)}`;
}

export function buildPickupMessageFull(
  clientName: string | null | undefined,
  type: PickupOrderType,
  kind: WhatsappMessageKind = "pickup",
  entreprise: Entreprise | null | undefined,
): string {
  return pickupMessage(clientName, type, kind) + buildSignature(entreprise ?? null);
}

export function buildCommanderFournisseurMessage(
  cmd: any,
  entreprise: Entreprise | null | undefined,
  casseMode = false,
): string {
  const prefix: string[] = [];
  let eyesOverride: "both" | "od" | "og" | null | undefined = undefined;
  if (casseMode) {
    const dateStr = cmd?.created_at
      ? new Date(cmd.created_at).toLocaleDateString("fr-FR")
      : "—";
    prefix.push(
      `Casse montage — Référence : ${cmd?.numero_commande ?? "—"} — Commande originale passée le ${dateStr}`,
    );
    eyesOverride = (cmd?.casse_eye as any) ?? (cmd?.eyes_ordered as any) ?? "both";
  }
  return buildFournisseurMessage(cmd, {
    prefix,
    eyesOverride,
    magasinNom: entreprise?.nom ?? null,
  });
}

export function buildReclamationMessageFull(
  cmd: any,
  detail: ReclamationDetail,
  entreprise: Entreprise | null | undefined,
): string {
  return buildReclamationMessage(cmd, detail, entreprise?.nom ?? null);
}

export { buildBirthdayMessage };
