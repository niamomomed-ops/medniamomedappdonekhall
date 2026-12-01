import { telHref } from "@/lib/phone";
// Helpers to build pickup contact links (tel: + wa.me) for a ready commande.
import { isValidPhone } from "@/lib/phone";

export type PickupOrderType = string | null | undefined;

/**
 * Which bilingual WhatsApp message to send.
 * - "pickup": commande prête (statut "en_reception").
 * - "frame_request": demander au client d'apporter sa monture
 *   (statut "verre_recu" + monture client non fournie).
 */
export type WhatsappMessageKind = "pickup" | "frame_request" | "mutuelle_invoice_ready";

function firstName(name: string | null | undefined): string {
  if (!name) return "";
  return name.trim().split(/\s+/)[0] ?? "";
}

function normalisePhone(raw: string | null | undefined): string {
  if (!raw) return "";
  // wa.me expects digits only (with country code, no +).
  return raw.replace(/[^\d]/g, "");
}

/** Returns the WhatsApp-preferred number (distinct whatsapp, else telephone). */
export function pickupWhatsappNumber(
  telephone: string | null | undefined,
  whatsapp: string | null | undefined,
): string {
  const wa = (whatsapp ?? "").trim();
  if (wa && isValidPhone(wa)) return wa;
  const tel = (telephone ?? "").trim();
  if (tel && isValidPhone(tel)) return tel;
  return "";
}

export function pickupTelHref(telephone: string | null | undefined): string | null {
  const t = (telephone ?? "").trim();
  if (!t || !isValidPhone(t)) return null;
  return telHref(t);
}

/**
 * Build the bilingual (FR + AR) pickup message.
 * Picks the noun based on the commande type ("lentilles" vs anything else → lunettes).
 */
export function pickupMessage(
  fullName: string | null | undefined,
  type: PickupOrderType,
  kind: WhatsappMessageKind = "pickup",
): string {
  const fullSafe = (fullName ?? "").trim() || "Client";
  const isLentilles = (type ?? "").toLowerCase() === "lentilles";

  if (kind === "frame_request") {
    const fr = `Bonjour ${fullSafe}, votre verre est arrivé. Merci de passer déposer votre monture pour que nous puissions commencer le montage.`;
    const ar = `مرحباً، وصل زجاجك. نرجو منك المرور لإحضار إطارك حتى نتمكن من البدء في التركيب. شكراً.`;
    return `${fr}\n${ar}`;
  }

  if (kind === "mutuelle_invoice_ready") {
    const fr = `Bonjour ${fullSafe}, votre facture mutuelle est prête. Vous pouvez passer la récupérer à l'agence. Merci.`;
    const ar = `مرحباً، فاتورة التأمين الصحي الخاصة بكم جاهزة. يمكنكم المرور لاستلامها من المحل. شكراً.`;
    return `${fr}\n${ar}`;
  }

  const fr = isLentilles
    ? `Bonjour ${fullSafe}, vos lentilles sont prêtes. Vous pouvez passer les récupérer. Merci.`
    : `Bonjour ${fullSafe}, vos lunettes sont prêtes. Vous pouvez passer les récupérer. Merci.`;
  const ar = isLentilles
    ? `مرحباً، عدساتك أصبحت جاهزة. يمكنك المرور لاستلامها. شكراً.`
    : `مرحباً، نظارتك أصبحت جاهزة. يمكنك المرور لاستلامها. شكراً.`;

  return `${fr}\n${ar}`;
}

export function pickupWhatsappHref(
  telephone: string | null | undefined,
  whatsapp: string | null | undefined,
  fullName: string | null | undefined,
  type: PickupOrderType,
): string | null {
  const target = normalisePhone(pickupWhatsappNumber(telephone, whatsapp));
  if (!target) return null;
  const msg = encodeURIComponent(pickupMessage(fullName, type));
  return `https://api.whatsapp.com/send?phone=${target}&text=${msg}`;
}
