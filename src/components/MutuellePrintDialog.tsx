import { PrintLabel } from "@/components/PrintLabel";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatCorrectionDisplay } from "@/lib/correction-display";
import { Printer, X } from "lucide-react";
import { openBrowserPrint } from "@/lib/print/print";
import { ClientQRCode } from "@/components/ClientQRCode";
import { printHeaderHtml } from "@/lib/print/print-header";
import { formatPhoneDisplay } from "@/lib/phone";

export type MutuellePrintCommande = {
  numero_commande: string | null;
  type: string;
  monture_source?: string | null;
  montant: number;
};

export type SansCommandeInfo = {
  type: "vl" | "vp" | "vl_vp" | "autre";
  type_autre: string | null;
  a_remplir_admin: boolean;
  od_sphere: number | null;
  od_cylindre: number | null;
  od_axe: number | null;
  og_sphere: number | null;
  og_cylindre: number | null;
  og_axe: number | null;
  addition: number | null;
};

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  magasinNom: string | null;
  numeroDemande: string;
  demandeId?: string;
  clientNom: string | null;
  clientAge: number | null;
  clientTelephone?: string | null;
  organisme: string | null;
  source: "interne" | "externe" | "mixte";
  dette: number;
  commandes: MutuellePrintCommande[];
  total: number;
  hasBeneficiaire?: boolean;
  clientOrigineNom?: string | null;
  sansCommande?: SansCommandeInfo | null;
  createdByName?: string | null;
};

const TYPE_LABELS: Record<string, string> = {
  vision_loin: "VL",
  vision_de_loin: "VL",
  vision_pres: "VP",
  vision_de_pres: "VP",
  double_foyer: "DF",
  progressif: "PRG",
  lentilles: "Lentilles",
};

function montureLabel(m?: string | null): string {
  if (m === "donnee") return "Donnée";
  if (m === "boutique") return "Boutique";
  return "—";
}

const fmtMoney = (n: number) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtNum = (n: number | null): string =>
  n == null ? "—" : n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const SC_TYPE_LABEL: Record<string, string> = {
  vl: "Vision de loin",
  vp: "Vision de près",
  vl_vp: "VL + VP",
  autre: "Autre",
};

const cellBorder: React.CSSProperties = {
  border: "1px solid #000",
  padding: "3px 6px",
};

function sourceLabel(s: "interne" | "externe" | "mixte"): string {
  if (s === "interne") return "Interne — MDC : NON";
  if (s === "externe") return "Externe — MDC : OUI";
  return "Mixte — MDC : OUI";
}

export function MutuellePrintDialog({
  open,
  onOpenChange,
  magasinNom,
  numeroDemande,
  demandeId,
  clientNom,
  clientAge,
  clientTelephone,
  organisme,
  source,
  dette,
  commandes,
  total,
  hasBeneficiaire,
  clientOrigineNom,
  sansCommande,
  createdByName,
}: Props) {
  const qrValue = demandeId
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/dashboard/mutuelles/${demandeId}`
    : null;

  const handlePrint = () => {
    const content = document.getElementById("mutuelle-print");
    if (!content) return;

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>Demande mutuelle ${numeroDemande}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
              font-family: 'Courier New', Courier, monospace;
              font-size: 13px;
              line-height: 1.45;
              color: #000;
              background: #fff;
              width: 72mm;
              font-weight: 600;
              padding: 2mm 3mm;
            }
            table { width: 100%; border-collapse: collapse; }
            td { font-size: 13px; font-weight: 600; }
            td.client-name-cell { font-size: 30px; font-weight: 900; }
            @page { size: 72mm auto; margin: 0; }
            @media print {
              html { margin: 0 !important; padding: 0 !important; }
              body { margin: 0 !important; padding: 2mm 3mm !important; }
            }
          </style>
        </head>
          <body><div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>${printHeaderHtml(magasinNom)}${content.innerHTML}<div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div></body>
      </html>
    `;

    openBrowserPrint(html);
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Demande mutuelle</DialogTitle>
        </DialogHeader>

        <div
          id="mutuelle-print"
          style={{
            width: "72mm",
            fontFamily: "'Courier New', monospace",
            fontSize: 13,
            fontWeight: 600,
            padding: "4mm",
            color: "#000",
            background: "#fff",
            margin: "0 auto",
          }}
        >
          {/* HEADER */}
          <div style={{ textAlign: "center", fontWeight: "bold", fontSize: 13, marginBottom: 4 }}>
            {magasinNom ?? ""}
          </div>
          <hr style={{ border: "1px solid #000", margin: "4px 0" }} />
          <div style={{ textAlign: "center", fontWeight: "bold", margin: "6px 0 2px" }}>
            DEMANDE MUTUELLE
          </div>
          <div style={{ textAlign: "center", fontWeight: "bold", marginBottom: 6 }}>
            {numeroDemande}
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", border: "1px solid #000" }}>
            <tbody>
              <tr>
                <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Client</td>
                <td className="client-name-cell" style={{ ...cellBorder, padding: 0 }}>
                  <div style={{ minHeight: 40, borderBottom: "1px solid #000" }}>&nbsp;</div>
                  <div style={{ fontSize: 18, fontWeight: 900, padding: "3px 6px" }}>{clientNom ?? ""}</div>
                </td>
              </tr>
              <tr>
                <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Tél</td>
                <td style={cellBorder}>{clientTelephone ? formatPhoneDisplay(clientTelephone) : "—"}</td>
              </tr>
              <tr>
                <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Âge</td>
                <td style={cellBorder}>{clientAge != null ? `${clientAge} ans` : "—"}</td>
              </tr>
              <tr>
                <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Organisme</td>
                <td style={cellBorder}>{organisme ?? "—"}</td>
              </tr>
              {hasBeneficiaire && clientOrigineNom && (
                <tr>
                  <td colSpan={2} style={cellBorder}>
                    (Client d&apos;origine : {clientOrigineNom})
                  </td>
                </tr>
              )}
              <tr>
                <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Source</td>
                <td style={cellBorder}>{sourceLabel(source)}</td>
              </tr>
              <tr>
                <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Dette</td>
                <td style={cellBorder}>{fmtMoney(dette)} DH</td>
              </tr>
            </tbody>
          </table>

          <div style={{ fontWeight: "bold", margin: "8px 0 4px" }}>
            {commandes.length === 0 && sansCommande
              ? "Demande sans commande :"
              : "Commandes concernées :"}
          </div>
          {commandes.length === 0 && sansCommande ? (
            <table style={{ width: "100%", borderCollapse: "collapse", border: "1px solid #000" }}>
              <tbody>
                <tr>
                  <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Type</td>
                  <td style={{ ...cellBorder, fontWeight: "bold" }}>
                    {sansCommande.type === "autre"
                      ? sansCommande.type_autre || "Autre"
                      : SC_TYPE_LABEL[sansCommande.type] ?? sansCommande.type}
                  </td>
                </tr>
                {sansCommande.a_remplir_admin ? (
                  <tr>
                    <td colSpan={2} style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>
                      À remplir par l'admin
                    </td>
                  </tr>
                ) : (
                  <>
                    <tr>
                      <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>OD</td>
                      <td style={{ ...cellBorder, fontWeight: "bold" }}>
                        {formatCorrectionDisplay(
                          sansCommande.od_sphere,
                          sansCommande.od_cylindre,
                          sansCommande.od_axe,
                          sansCommande.addition,
                          true,
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>OG</td>
                      <td style={{ ...cellBorder, fontWeight: "bold" }}>
                        {formatCorrectionDisplay(
                          sansCommande.og_sphere,
                          sansCommande.og_cylindre,
                          sansCommande.og_axe,
                          sansCommande.addition,
                          true,
                        )}
                      </td>
                    </tr>
                  </>
                )}
                <tr style={{ background: "#eee" }}>
                  <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Total</td>
                  <td style={{ ...cellBorder, fontWeight: "bold", textAlign: "right" }}>
                    {fmtMoney(total)} DH
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", border: "1px solid #000" }}>
              <tbody>
                {commandes.map((c, i) => (
                  <tr key={i}>
                    <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>
                      {c.numero_commande ?? "—"}
                    </td>
                    <td style={cellBorder}>{TYPE_LABELS[c.type] ?? c.type}</td>
                    <td style={cellBorder}>{montureLabel(c.monture_source)}</td>
                    <td style={{ ...cellBorder, textAlign: "right", whiteSpace: "nowrap" }}>
                      {fmtMoney(Number(c.montant))} DH
                    </td>
                  </tr>
                ))}
                <tr style={{ background: "#eee" }}>
                  <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Total</td>
                  <td colSpan={3} style={{ ...cellBorder, fontWeight: "bold", textAlign: "right" }}>
                    {fmtMoney(total)} DH
                  </td>
                </tr>
              </tbody>
            </table>
          )}

          {createdByName && (
            <div
              style={{
                marginTop: 8,
                textAlign: "center",
                border: "1px solid #000",
                padding: "4px 6px",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: "bold" }}>Créée par</div>
              <div style={{ fontSize: 14, fontWeight: "bold", textTransform: "uppercase" }}>
                {createdByName}
              </div>
            </div>
          )}

          {qrValue && (
            <div style={{ marginTop: 8, textAlign: "center" }}>
              <div style={{ display: "inline-block", padding: 4, background: "#fff" }}>
                <ClientQRCode value={qrValue} size={120} />
              </div>
              <div style={{ fontSize: 11, fontWeight: "bold", marginTop: 2 }}>
                Scanner pour confirmer la livraison
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 print:hidden">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            <X className="mr-1.5 h-4 w-4" /> Fermer
          </Button>
          <Button
            onClick={handlePrint}
            style={{ backgroundColor: "#6366F1", color: "#fff" }}
          >
            <Printer className="mr-1.5 h-4 w-4" /> <PrintLabel />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
