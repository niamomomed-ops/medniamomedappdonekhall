import { useRef } from "react";
import { ReceiptText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ClientQRCode } from "@/components/ClientQRCode";
import { useAddon } from "@/hooks/useAddon";
import { useEntreprise } from "@/hooks/useEntreprise";
import { printDocument } from "@/lib/print/print";
import { printHeaderHtml } from "@/lib/print/print-header";

const BAND = `<div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>`;

/**
 * Bouton d'impression directe d'un ticket "Transaction" vierge (formulaire
 * papier) avec un QR code qui ouvre la pop-up « Ajouter une transaction ».
 * Visible uniquement quand l'addon "imprimer_recu_transaction" est actif.
 */
export function TransactionTicketButton() {
  const { enabled } = useAddon("imprimer_recu_transaction");
  const { entreprise } = useEntreprise();
  const qrRef = useRef<HTMLDivElement>(null);

  if (!enabled) return null;

  const storeName = entreprise?.nom ?? null;

  const qrUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/dashboard/transactions?nouvelle=1`
      : "/dashboard/transactions?nouvelle=1";

  const handlePrint = () => {
    const qrSvg = qrRef.current?.innerHTML ?? "";
    const html = `
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Transaction</title>
          <style>
            * { box-sizing: border-box; }
            body {
              font-family: 'Courier New', monospace;
              color: #000;
              margin: 0 auto !important;
              width: 80mm !important;
              padding: 2mm 0 !important;
            }
            .wrap { padding: 0 4mm; }
            h1 {
              text-align: center;
              font-size: 18px;
              margin: 6px 0 10px;
              text-transform: uppercase;
              letter-spacing: 2px;
            }
            .row { margin-bottom: 10px; }
            .lbl { font-size: 12px; font-weight: bold; }
            .box {
              border: 1px solid #000;
              height: 12mm;
              margin-top: 3px;
            }
            .box.tall { height: 22mm; }
            .nature { display: flex; gap: 6px; margin-top: 4px; }
            .nature > div {
              flex: 1;
              border: 1px solid #000;
              text-align: center;
              padding: 6px 2px;
              font-size: 12px;
              font-weight: bold;
            }
            .qr { text-align: center; margin-top: 10px; }
            .qr svg { width: 32mm; height: 32mm; }
            .qr-cap { font-size: 10px; margin-top: 2px; }
            @page { size: 80mm auto; margin: 0; }
            html { margin: 0 !important; padding: 0 !important; width: 80mm !important; }
            @media print {
              html { width: 80mm !important; margin: 0 !important; padding: 0 !important; }
              body { width: 80mm !important; margin: 0 auto !important; }
            }
          </style>
        </head>
        <body>
          ${BAND}
          ${printHeaderHtml(storeName)}
          <div class="wrap">
            <h1>Transaction</h1>
            <div class="row">
              <div class="lbl">Nature</div>
              <div class="nature">
                <div>Entrée &mdash; دخل</div>
                <div>Sortie &mdash; مصروف</div>
              </div>
            </div>
            <div class="row">
              <div class="lbl">Montant &mdash; المبلغ</div>
              <div class="box"></div>
            </div>
            <div class="row">
              <div class="lbl">Descriptif &mdash; الوصف</div>
              <div class="box tall"></div>
            </div>
            <div class="qr">
              ${qrSvg}
              <div class="qr-cap">Scanner pour saisir la transaction</div>
            </div>
          </div>
          ${BAND}
        </body>
      </html>
    `;
    void printDocument({
      kind: "recu",
      html,
      fallbackWindow: { width: 600, height: 900 },
    });
  };

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Imprimer un ticket transaction"
        title="Imprimer un ticket transaction"
        onClick={handlePrint}
      >
        <ReceiptText className="h-5 w-5" />
      </Button>
      <div ref={qrRef} className="hidden" aria-hidden>
        <ClientQRCode value={qrUrl} size={160} />
      </div>
    </>
  );
}
