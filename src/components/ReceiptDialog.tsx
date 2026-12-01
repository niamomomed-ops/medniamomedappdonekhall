import { PrintLabel } from "@/components/PrintLabel";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MessageCircle, Printer, X } from "lucide-react";
import { useLogoUrl } from "@/hooks/useLogoUrl";
import { TYPE_LABELS } from "@/lib/commande-labels";
import { ClientQRCode } from "@/components/ClientQRCode";

import { useResolvedEntreprise } from "@/hooks/useEntrepriseProfils";
import { ProfilSocieteSelector } from "@/components/ProfilSocieteSelector";
import { useEntrepriseProfils } from "@/hooks/useEntrepriseProfils";
import { useAddon } from "@/hooks/useAddon";
import { printDocument } from "@/lib/print/print";
import { formatPhoneDisplay } from "@/lib/phone";
import { printHeaderHtml } from "@/lib/print/print-header";
import { receiptDeliveryDate } from "@/lib/delivery-date";

export type ReceiptGroupItem = {
  id: string;
  numero_commande: string | null;
  monthly_position: number | null;
  type: string | null;
  monture_source: "boutique" | "donnee" | null;
  montant: number;
  reste: number;
  date_commande: string | null;
  duplicated?: boolean;
};

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  storeName?: string | null;
  /** UUID de la commande — encodé dans le QR (addon QR Scan). */
  commandeId?: string | null;
  numeroCommande: string | null;
  clientName: string | null;
  telephone: string | null;
  /** Numéro WhatsApp du client (prioritaire pour l'envoi du reçu). */
  whatsapp?: string | null;
  total: number;
  verse: number;
  reste: number;
  type?: string | null;
  montureSource?: "boutique" | "donnee" | null;
  dateCreation?: string | null;
  dateLivraison?: string | null;
  caissePosition?: number | null;
  accountingAdvance?: number;
  /** Nom de l'agent de vente affiché au bas du reçu comptable. */
  salesAgentName?: string | null;
  /** Réutilise le format du reçu comptable pour une entrée/sortie de caisse. */
  transaction?: {
    type: "entree" | "sortie";
    description: string | null;
    amount: number;
  };
  /** N'affiche et n'imprime que le bloc « Reçu pour comptabilité ». */
  accountingOnly?: boolean;
  title?: string;
  cancelLabel?: string;
  onAfterAction?: (action: "print" | "cancel") => void;
  deleted?: boolean;
  /** Skip the dialog UI and launch print directly (still needs the receipt DOM). */
  autoPrint?: boolean;
  /** Appelé quand le navigateur bloque la fenêtre d'impression (popup). */
  onPrintBlocked?: () => void;
  /** Inclut le reçu compta avec le reçu client (coché par défaut). */
  includeAccounting?: boolean;
  /** Profil société imposé (impression multiple). */
  profilId?: string | null;
  /** Si fourni : renvoie le HTML au lieu d'imprimer (impression multiple). */
  onCollectHtml?: (html: string) => void;
  /** Mode reçu groupé : agrège plusieurs commandes du même client. */
  grouped?: {
    items: ReceiptGroupItem[];
    /** URL encodée dans le QR pour re-générer/afficher le reçu groupé. */
    qrValue?: string | null;
  };
};

const fmt = (n: number) =>
  `${n.toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} DH`;

const formatDate = (iso?: string | null) => {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - s.length));

const WIDTH = 42;

function centered(s: string) {
  const p = Math.max(0, Math.floor((WIDTH - s.length) / 2));
  return " ".repeat(p) + s;
}

function line(label: string, value: string) {
  return pad(label, WIDTH - value.length) + value;
}

export function ReceiptDialog({
  open,
  onOpenChange,
  commandeId,
  numeroCommande,
  clientName,
  telephone,
  whatsapp,
  total,
  verse,
  reste,
  type,
  montureSource,
  dateCreation,
  storeName,
  dateLivraison,
  caissePosition,
  accountingAdvance,
  salesAgentName,
  transaction,
  accountingOnly = false,
  title = "Reçu client",
  cancelLabel = "Fermer",
  onAfterAction,
  deleted = false,
  autoPrint = false,
  onPrintBlocked,
  includeAccounting = false,
  grouped,
  profilId = null,
  onCollectHtml,
}: Props) {
  const { data: allProfils = [] } = useEntrepriseProfils();
  const hasMultipleProfils = allProfils.length > 1;
  // Quand plusieurs profils existent : le sélecteur doit être vide au départ
  // et l'utilisateur doit choisir avant d'imprimer.
  const { active: entreprise, selectedId, setSelectedId } = useResolvedEntreprise({
    autoDefault: !hasMultipleProfils,
  });
  const [userPicked, setUserPicked] = useState(Boolean(profilId));
  const [includeAccountingReceipt, setIncludeAccountingReceipt] = useState(accountingOnly || includeAccounting);
  useEffect(() => {
    if (open) {
      setIncludeAccountingReceipt(accountingOnly || includeAccounting);
      if (profilId) {
        setUserPicked(true);
        setSelectedId(profilId);
      } else {
        setUserPicked(false);
        if (hasMultipleProfils) setSelectedId(null as any);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hasMultipleProfils, accountingOnly, profilId]);
  const handleProfilChange = (id: string) => {
    setUserPicked(true);
    setSelectedId(id);
  };
  const profilMissing = !accountingOnly && !transaction && hasMultipleProfils && !userPicked && !profilId;
  const { data: logoUrl } = useLogoUrl(entreprise?.logo_url);
  const { enabled: qrEnabled } = useAddon("qr_scan");
  const dash = "-".repeat(WIDTH);
  const solded = reste <= 0.005;
  const isGrouped = !!grouped && grouped.items.length > 0;
  const isTransaction = Boolean(transaction);

  const typeLabel = type ? TYPE_LABELS[type] ?? null : null;
  const libelleVerre =
    type === "lentilles"
      ? "Lentilles"
      : montureSource === "boutique"
        ? "Verre correcteur + Monture"
        : "Verre correcteur";

  const headerLine = isGrouped
    ? `REÇU GROUPÉ  -  ${formatDate(dateCreation)}`
    : [numeroCommande, formatDate(dateCreation)].filter(Boolean).join("  -  ");

  let livraisonTexte: string | null = null;
  if (dateLivraison) {
    const isoMatch = /^\d{4}-\d{2}-\d{2}/.exec(dateLivraison);
    const isoBase = isoMatch ? isoMatch[0] : null;
    const shiftedIso = isoBase ? receiptDeliveryDate(isoBase) : null;
    const d = shiftedIso ? new Date(shiftedIso + "T00:00:00") : new Date(dateLivraison);
    if (!isNaN(d.getTime())) {
      const jour = d.toLocaleDateString("fr-FR", { weekday: "long" });
      const dateF = d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
      livraisonTexte = `${jour.charAt(0).toUpperCase() + jour.slice(1)} ${dateF} soir`;
    }
  }

  // Split lines in two blocks so grouped items can be rendered as JSX
  // (with stylized "Payé"/"Doublé" stamps) between them.
  const headerLines: string[] = [];
  headerLines.push(headerLine);
  if (!isGrouped && typeLabel) headerLines.push(`· ${typeLabel} ·`);
  headerLines.push("");
  if (clientName) headerLines.push(`Client : ${clientName}`);
  if (telephone) headerLines.push(`Tel    : ${formatPhoneDisplay(telephone)}`);
  headerLines.push(dash);
  if (isGrouped) {
    headerLines.push(centered(`DÉTAILS (${grouped!.items.length} commandes)`));
    headerLines.push(dash);
  } else {
    headerLines.push(centered("DÉTAILS COMMANDE"));
    headerLines.push(dash);
    headerLines.push(libelleVerre);
    headerLines.push(line("Total TTC", fmt(total)));
  }

  const bottomLines: string[] = [];
  if (isGrouped) {
    bottomLines.push(dash);
    bottomLines.push(centered("TOTAUX"));
    bottomLines.push(dash);
    bottomLines.push(line("Total TTC", fmt(total)));
  }
  bottomLines.push(dash);
  bottomLines.push(centered("PAIEMENT"));
  bottomLines.push(dash);
  bottomLines.push(line("Versé", fmt(verse)));

  const handlePrintReceipt = () => {
    // Mode « compta seule » : on n'imprime que le bloc comptabilité.
    const acctOnlyEl = accountingOnly || isTransaction ? document.querySelector(".accounting-receipt") : null;
    const content = acctOnlyEl ?? document.getElementById("receipt");
    if (!content) {
      if (onCollectHtml) onOpenChange(false);
      return;
    }

    const clone = content.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-no-print="true"]').forEach((el) => el.remove());

    // Bloc « Reçu pour comptabilité » : il vit en dehors de #receipt (au-dessus
    // du reçu dans le popup). On le clone et on le place en tête de la page
    // imprimée quand la case est cochée.
    if (!accountingOnly && !isTransaction && !isGrouped && includeAccountingReceipt) {
      const acct = document.querySelector(".accounting-receipt");
      if (acct) clone.insertBefore(acct.cloneNode(true) as HTMLElement, clone.firstChild);
    }

    // Le rouleau thermique ne rend pas les emojis (📍📞🟢🌐✅…) : ils sortent
    // comme des carrés noirs. On les retire du HTML imprimé.
    const stripEmoji = (s: string) =>
      s
        .replaceAll("✂", "__RECEIPT_SCISSORS__")
        .replace(
          /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F000}-\u{1F02F}\u{1F0A0}-\u{1F0FF}\u{FE0F}]/gu,
          "",
        )
        .replaceAll("__RECEIPT_SCISSORS__", "✂");
    const cleanedReceipt = stripEmoji(clone.outerHTML);

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>${isTransaction ? (transaction?.type === "entree" ? "Entrée" : "Sortie") : accountingOnly ? "Reçu comptabilité" : "Reçu client"}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            html {
              width: 100%;
              margin: 0;
              padding: 0;
              background: #fff;
            }
            body {
              font-family: 'Courier New', Courier, monospace;
              font-size: 11px;
              font-weight: 900;
              line-height: 1.35;
              color: #000;
              width: 80mm;
              max-width: 80mm;
              margin: 0 auto;
              padding: 3mm 0;
              text-align: center;
              background: #fff;
            }
            #receipt,
            .receipt-body {
              width: 79mm;
              max-width: 79mm;
              margin: 0 auto;
              display: flex;
              flex-direction: column;
              align-items: center;
              text-align: center;
              font-weight: 900;
              border: 0 !important;
              border-radius: 0 !important;
              background: #fff !important;
              color: #000 !important;
              padding: 0 !important;
            }
            .recu-section   { margin-top: 2px; margin-bottom: 2px; padding: 0; }
            .recu-separator { margin: 3px 0; }
            .recu-row       { line-height: 1.3; margin: 1px 0; }
            /* Les lignes du reçu sont mises en forme avec des espaces (labels
               à gauche, montants à droite). On les affiche en inline-block
               centré sur la page tout en gardant l'alignement interne. */
            pre { margin: 0 auto; display: block; width: max-content; max-width: 100%; text-align: left; white-space: pre; font-weight: 900; }
            .receipt-body > * { text-align: center; margin-left: auto; margin-right: auto; }
            .receipt-body { text-align: center; }
            strong, b { font-weight: 900; }
            /* Tailwind utility classes utilisées dans le DOM du reçu.
               La fenêtre d'impression ne charge pas Tailwind — sans ces
               équivalents, le rendu diffère du popup (labels/amounts
               désalignés, texte non centré, monospace perdu). */
            .font-mono { font-family: 'Courier New', Courier, monospace; }
            .font-bold { font-weight: 900; }
            .font-extrabold { font-weight: 900; }
            .text-center { text-align: center; }
            .text-left { text-align: left; }
            .whitespace-pre { white-space: pre; }
            .inline-block { display: inline-block; }
            .block { display: block; }
            .flex { display: flex; }
            .flex-col { flex-direction: column; }
            .items-center { align-items: center; }
            .justify-center { justify-content: center; }
            .mx-auto { margin-left: auto; margin-right: auto; }
            .my-0 { margin-top: 0; margin-bottom: 0; }
            .mb-2 { margin-bottom: 8px; }
            .mt-2 { margin-top: 8px; }
            .p-4 { padding: 0; }
            .pb-2 { padding-bottom: 8px; }
            .gap-1 { gap: 4px; }
            .leading-tight { line-height: 1.2; }
            .leading-snug { line-height: 1.35; }
            .italic { font-style: italic; }
            .uppercase { text-transform: uppercase; }
            .border-b { border-bottom: 1px dashed rgba(0,0,0,0.3); }
            .border-dashed { border-style: dashed; }
            .accounting-receipt {
              width: 76mm;
              margin: 0 auto 5mm;
              padding: 2mm 1mm 4mm;
              color: #000;
              text-align: center;
              border-bottom: 2px dashed #000;
              page-break-inside: avoid;
              break-inside: avoid;
            }
            .accounting-title { font-size: 14px; font-weight: 900; text-transform: uppercase; margin-bottom: 2mm; }
            .accounting-position { font-size: 34px; line-height: 1; font-weight: 900; margin: 2mm 0; }
            .accounting-details { font-size: 12px; line-height: 1.45; font-weight: 900; }
            .accounting-advance-label { margin-top: 3mm; font-size: 14px; font-weight: 900; text-transform: uppercase; }
            .accounting-advance { font-size: 30px; line-height: 1.1; font-weight: 900; margin: 1mm 0 2mm; }
            .accounting-cut { font-size: 18px; line-height: 1; transform: translateY(5mm); background: #fff; display: inline-block; padding: 0 2mm; }
            .deleted-watermark {
              position: fixed;
              top: 50%;
              left: 50%;
              transform: translate(-50%, -50%) rotate(-30deg);
              font-size: 28px;
              font-weight: bold;
              color: rgba(220, 38, 38, 0.28);
              border: 4px solid rgba(220, 38, 38, 0.28);
              padding: 6px 16px;
              white-space: nowrap;
              pointer-events: none;
              z-index: 9999;
              text-transform: uppercase;
              letter-spacing: 2px;
            }
            @page { size: 80mm auto; margin: 0; }
            html { margin: 0 !important; padding: 0 !important; width: 80mm !important; }
            body { margin: 0 auto !important; width: 80mm !important; padding: 2mm 0 !important; }
            @media print {
              html { width: 80mm !important; margin: 0 !important; padding: 0 !important; }
              body { width: 80mm !important; margin: 0 auto !important; padding: 2mm 0 !important; }
              body > * { page-break-inside: avoid; break-inside: avoid; }
              .toolbar, button, [data-no-print] { display: none !important; }
            }
          </style>
        </head>
        <body><div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>${deleted ? '<div class="deleted-watermark">Commande supprimée</div>' : ''}${accountingOnly || isTransaction ? '' : printHeaderHtml(storeName)}${cleanedReceipt}<div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>
          <script>
            window.addEventListener('load', function () {
              setTimeout(function () { try { window.print(); } catch (e) {} }, 200);
            });
          </script>
        </body>
      </html>
    `;

    if (onCollectHtml) {
      onCollectHtml(html);
      onOpenChange(false);
      return;
    }
    void printDocument({
      kind: "recu",
      html,
      fallbackWindow: { width: 600, height: 900 },
    }).then((res) => {
      if (res.blocked) {
        onPrintBlocked?.();
        return;
      }
      onOpenChange(false);
      onAfterAction?.("print");
    });
  };

  const waDigits = (whatsapp || telephone || "").replace(/\D+/g, "");
  const waPhone = waDigits.startsWith("212")
    ? waDigits
    : waDigits.replace(/^0+/, "").length === 9
      ? `212${waDigits.replace(/^0+/, "")}`
      : waDigits.replace(/^0+/, "");
  const canWhatsapp = waPhone.length >= 8;

  const handleWhatsapp = () => {
    if (!canWhatsapp) return;
    const societe = entreprise?.nom ?? "";
    const nom = (clientName ?? "").trim();

    // Format WhatsApp : lignes simples séparées par une ligne vide.
    // Pas de bloc de code ni de séparateurs ---- (mal rendus sur WhatsApp).
    const msg: string[] = [];

    if (societe) msg.push(societe);
    msg.push(`🧾 ${headerLine}`);
    if (clientName) msg.push(`Client : ${clientName}`);

    if (isGrouped) {
      grouped!.items.forEach((it) => {
        const num = it.numero_commande ?? "—";
        const mp = it.monthly_position != null ? ` #${it.monthly_position}` : "";
        const lib =
          it.type === "lentilles"
            ? "Lentilles"
            : it.monture_source === "boutique"
              ? "Verre correcteur + Monture"
              : "Verre correcteur";
        msg.push(`🧾 ${num}${mp}`);
        msg.push(lib);
        msg.push(`Total : ${fmt(it.montant)}`);
        if (it.reste > 0.005) msg.push(`Reste dû : ${fmt(it.reste)}`);
        else msg.push("PAYÉ");
        if (it.duplicated) msg.push("DOUBLÉ");
      });
      msg.push(`Total TTC : ${fmt(total)}`);
      msg.push(`Versé : ${fmt(verse)}`);
      if (solded) msg.push("SOLDÉ");
      else msg.push(`Reste dû : ${fmt(reste)}`);
    } else {
      msg.push(libelleVerre);
      msg.push(`Total : ${fmt(total)}`);
      msg.push(`Versé : ${fmt(verse)}`);
      if (solded) msg.push("SOLDÉ");
      else msg.push(`Reste dû : ${fmt(reste)}`);
    }

    if (livraisonTexte) {
      msg.push(`Livraison prévue : ${livraisonTexte}`);
      msg.push("(Sauf Dimanche ou jour férié)");
    }

    const addr = [entreprise?.adresse, (entreprise as any)?.ville].filter(Boolean).join(", ");
    if (addr) msg.push(`📍 ${addr}`);
    const tel = entreprise?.telephone_magasin || entreprise?.telephone;
    if (tel) msg.push(`📞 ${formatPhoneDisplay(tel)}`);

    const fr = `Bonjour ${nom || ""}, merci pour votre confiance chez ${societe}. Voici votre reçu.`.replace("  ", " ");
    const ar = `السلام عليكم، شكراً على ثقتكم في ${societe}. هذا هو وصلكم.`;

    const finFr = "Nous vous contacterons dès que votre commande sera prête.";
    const finAr = "سنتصل بكم بمجرد أن يكون طلبكم جاهزاً.";

    const parts = [fr, ar, ...msg, finFr, finAr].filter((s) => s !== "");

    const text = parts.join("\n");

    window.open(
      `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const handleCancel = () => {
    onOpenChange(false);
    onAfterAction?.("cancel");
  };

  // Auto-print: quand `open && autoPrint`, on attend que le DOM du reçu soit
  // monté puis on déclenche l'impression, ce qui referme aussitôt la modal.
  const autoTriggered = useRef(false);
  useEffect(() => {
    if (!open) {
      autoTriggered.current = false;
      return;
    }
    if (!autoPrint || autoTriggered.current) return;
    if (profilMissing) return;
    autoTriggered.current = true;
    const t = setTimeout(() => handlePrintReceipt(), onCollectHtml ? 300 : 60);
    return () => {
      clearTimeout(t);
      // Si l'effet est annulé avant le déclenchement, autoriser un nouvel essai.
      autoTriggered.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoPrint, profilMissing]);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleCancel(); else onOpenChange(o); }}>
      <DialogContent
        className={
          "flex max-h-[90vh] flex-col sm:max-w-md" +
          ((autoPrint && !profilMissing) ? " pointer-events-none opacity-0" : "")
        }
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto">
          {!accountingOnly && !isTransaction && (
            <div data-no-print="true" className="print:hidden mb-3">
              <ProfilSocieteSelector
                selectedId={selectedId}
                onChange={handleProfilChange}
                label="Profil société pour ce reçu"
              />
              {profilMissing && (
                <p className="mt-1.5 text-xs text-destructive">
                  Sélectionner un profil société pour imprimer.
                </p>
              )}
            </div>
          )}

          {!isGrouped && (includeAccountingReceipt || isTransaction) && (
            <section
              className="accounting-receipt mx-auto mb-[5mm] w-[76mm] max-w-full border-b-2 border-dashed border-black bg-white px-[1mm] pt-[2mm] pb-[4mm] text-center font-mono font-black text-black"
              aria-label={transaction ? "Reçu transaction" : "Reçu pour comptabilité"}
            >
              {transaction ? (
                <>
                  <div className="accounting-title mb-[2mm] text-[14px] font-black uppercase">
                    {transaction.type === "entree" ? "Entrée" : "Sortie"}
                  </div>
                  <div className="accounting-details text-[12px] leading-[1.45] font-black">
                    <div>Date : {formatDate(dateCreation)}</div>
                    <div>Descriptif : {transaction.description?.trim() || "—"}</div>
                  </div>
                  <div className="accounting-advance-label mt-[3mm] text-[14px] font-black uppercase">
                    Montant en DH
                  </div>
                  <div className="accounting-advance mt-[1mm] mb-[2mm] text-[30px] leading-[1.1] font-black">
                    {transaction.type === "sortie" ? "-" : ""}
                    {fmt(transaction.amount)}
                  </div>
                </>
              ) : (
                <>
                  <div className="accounting-title mb-[2mm] text-[14px] font-black uppercase">
                    Reçu pour comptabilité
                  </div>
                  <div className="accounting-position my-[2mm] text-[34px] leading-none font-black">
                    N° {caissePosition ?? "—"}
                  </div>
                  <div className="accounting-details text-[12px] leading-[1.45] font-black">
                    <div>Commande : {numeroCommande ?? "—"}</div>
                    <div>Date commande : {formatDate(dateCreation)}</div>
                    <div>Type : {typeLabel ?? type ?? "—"}</div>
                    <div>Client : {clientName ?? "—"}</div>
                  </div>
                  <div className="accounting-advance-label mt-[3mm] text-[14px] font-black uppercase">
                    Avance en DH
                  </div>
                  <div className="accounting-advance mt-[1mm] mb-[2mm] text-[30px] leading-[1.1] font-black">
                    {fmt(accountingAdvance ?? verse)}
                  </div>
                </>
              )}
              <div className="accounting-details mt-[3mm] text-[12px] leading-[1.45] font-black">
                Agent de vente : {salesAgentName?.trim() || "—"}
              </div>
              <div
                className="accounting-cut inline-block translate-y-[5mm] bg-white px-[2mm] text-[18px] leading-none"
                aria-hidden="true"
              >
                ✂
              </div>
            </section>
          )}

          <div
            id="receipt"
            hidden={accountingOnly || isTransaction}
            className={
              (accountingOnly || isTransaction ? "hidden " : "") +
              "receipt-body relative flex flex-col items-center rounded-md border border-border bg-white px-1 py-3 text-center font-mono text-[10px] font-bold leading-snug text-black"
            }
          >
            {deleted && (
              <div
                data-no-print="true"
                className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center"
                aria-hidden
              >
                <span
                  className="rotate-[-30deg] whitespace-nowrap border-4 border-red-600/30 px-4 py-1 text-2xl font-bold uppercase tracking-widest text-red-600/30"
                >
                  Commande supprimée
                </span>
              </div>
            )}
            {entreprise?.nom && (
              <div
                className="recu-section mb-2 flex flex-col items-center gap-1 border-b border-dashed border-black/30 text-center"
                style={{ padding: "2mm 1mm" }}
              >
                {entreprise.logo_url && logoUrl && (
                  <img
                    src={logoUrl}
                    alt={entreprise.nom}
                    style={{ maxHeight: 50, maxWidth: 120, objectFit: "contain", display: "block", margin: "0 auto" }}
                  />
                )}
                <div className="text-[11px] leading-tight">
                  <div className="font-bold uppercase">{entreprise.nom}</div>
                  {entreprise.slogan && <div className="italic">{entreprise.slogan}</div>}
                  {(entreprise.adresse || entreprise.ville) && (
                    <div>📍 {[entreprise.adresse, entreprise.ville].filter(Boolean).join(", ")}</div>
                  )}
                  {(entreprise.telephone_magasin || entreprise.telephone) && (
                    <div>📞 {formatPhoneDisplay(entreprise.telephone_magasin || entreprise.telephone)}</div>
                  )}
                  {(entreprise.whatsapp_magasin || entreprise.whatsapp) && (
                    <div>🟢 WhatsApp : {formatPhoneDisplay(entreprise.whatsapp_magasin || entreprise.whatsapp)}</div>
                  )}
                  {entreprise.site_web && <div>🌐 {entreprise.site_web}</div>}
                </div>
              </div>
            )}
            <pre className="recu-section mx-auto my-0 inline-block whitespace-pre font-mono text-left font-extrabold">
{headerLines.join("\n")}
            </pre>
            {isGrouped && (
              <div className="recu-section mx-auto flex w-full flex-col items-stretch gap-2">
                {grouped!.items.map((it) => {
                  const num = it.numero_commande ?? "—";
                  const mp = it.monthly_position != null ? ` #${it.monthly_position}` : "";
                  const tLabel = it.type ? TYPE_LABELS[it.type] ?? it.type : "";
                  const lib =
                    it.type === "lentilles"
                      ? "Lentilles"
                      : it.monture_source === "boutique"
                        ? "Verre + Monture"
                        : "Verre correcteur";
                  const itemSolded = it.reste <= 0.005;
                  const itemLines: string[] = [];
                  itemLines.push(`${num}${mp}`);
                  if (tLabel) itemLines.push(`  ${tLabel}`);
                  itemLines.push(`  ${lib}`);
                  itemLines.push(line("  Total", fmt(it.montant)));
                  if (!itemSolded) itemLines.push(line("  Reste", fmt(it.reste)));
                  return (
                    <div key={it.id} className="relative mx-auto w-full">
                      <pre className="mx-auto my-0 inline-block whitespace-pre font-mono text-left font-extrabold">
{itemLines.join("\n")}
                      </pre>
                      <div className="mt-1 flex items-center justify-center gap-2">
                        {it.duplicated && (
                          <span
                            style={{
                              display: "inline-block",
                              transform: "rotate(-6deg)",
                              border: "2px solid #dc2626",
                              color: "#dc2626",
                              padding: "2px 8px",
                              borderRadius: 4,
                              fontWeight: "bold",
                              fontSize: 11,
                              letterSpacing: 2,
                              textTransform: "uppercase",
                            }}
                          >
                            Doublé
                          </span>
                        )}
                        {itemSolded && (
                          <span
                            style={{
                              display: "inline-block",
                              transform: "rotate(-8deg)",
                              border: "2px solid #16a34a",
                              color: "#16a34a",
                              padding: "2px 10px",
                              borderRadius: 4,
                              fontWeight: "bold",
                              fontSize: 13,
                              letterSpacing: 2,
                              textTransform: "uppercase",
                            }}
                          >
                            Payé
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <pre className="recu-section mx-auto my-0 inline-block whitespace-pre font-mono text-left font-extrabold">
{bottomLines.join("\n")}
            </pre>
            {solded ? (
              <p className="recu-row mx-auto my-0 text-center font-extrabold">
                <span
                  style={{
                    display: "inline-block",
                    transform: "rotate(-12deg)",
                    border: "3px solid #16a34a",
                    color: "#16a34a",
                    padding: "4px 14px",
                    borderRadius: 6,
                    fontWeight: "bold",
                    fontSize: 22,
                    letterSpacing: 2,
                    textTransform: "uppercase",
                  }}
                >
                  Soldé
                </span>
              </p>
            ) : (
              <pre className="recu-row mx-auto my-0 inline-block whitespace-pre font-mono text-left font-extrabold">{line("Reste dû", fmt(reste))}</pre>
            )}
            {livraisonTexte && (
              <pre className="recu-section mx-auto my-0 inline-block whitespace-pre font-mono text-left font-extrabold">
{dash}
{"\n"}Livraison prévue le:
{"\n"}  {livraisonTexte}
{"\n"}  <span className="text-[10px] font-normal italic">(sauf Dimanche ou jour férié)</span>
              </pre>
            )}
            <pre className="recu-section mx-auto my-0 inline-block whitespace-pre font-mono text-left font-extrabold">
{dash}
{"\n"}
{centered("Merci de votre confiance !")}
{"\n"}
{dash}
            </pre>
            {qrEnabled && (isGrouped ? grouped?.qrValue : commandeId) && (
              <div className="recu-section mt-2 flex flex-col items-center gap-1.5">
                <ClientQRCode
                  value={(isGrouped ? grouped!.qrValue! : commandeId) as string}
                  size={72}
                />
                <div className="text-[10px]">Scan QR</div>
              </div>
            )}
          </div>
        </div>

        {!isGrouped && !accountingOnly && !isTransaction && (
          <label className="flex cursor-pointer items-center gap-2 border-t pt-3 text-sm font-medium print:hidden">
            <Checkbox
              checked={includeAccountingReceipt}
              onCheckedChange={(checked) => setIncludeAccountingReceipt(checked === true)}
            />
            <span>Reçu compta</span>
          </label>
        )}

        <div className="flex justify-end gap-2 pt-3 print:hidden">
          <Button variant="outline" onClick={handleCancel}>
            <X className="mr-1.5 h-4 w-4" /> {cancelLabel}
          </Button>
          {!accountingOnly && !isTransaction && (
          <Button
            variant="outline"
            className="border-emerald-500/50 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
            onClick={handleWhatsapp}
            disabled={!canWhatsapp}
            title={
              waPhone.length < 8
                ? "Numéro de téléphone manquant"
                : "Envoyer le reçu par WhatsApp"
            }
          >
            <MessageCircle className="mr-1.5 h-4 w-4" /> Envoyer reçu
          </Button>
          )}
          <Button onClick={handlePrintReceipt} disabled={profilMissing}>
            <Printer className="mr-1.5 h-4 w-4" /> <PrintLabel />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

