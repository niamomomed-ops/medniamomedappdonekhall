import { PrintLabel } from "@/components/PrintLabel";
import { useRef, useState } from "react";
import { IdCard, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useLogoUrl } from "@/hooks/useLogoUrl";
import { ClientQRCode } from "@/components/ClientQRCode";
import { useResolvedEntreprise } from "@/hooks/useEntrepriseProfils";
import { ProfilSocieteSelector } from "@/components/ProfilSocieteSelector";
import { printDocument } from "@/lib/print/print";
import { formatPhoneDisplay } from "@/lib/phone";
import { printHeaderHtml } from "@/lib/print/print-header";
import { useT } from "@/lib/i18n";

export function CarteDeVisiteButton() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { active: entreprise, selectedId, setSelectedId } = useResolvedEntreprise();
  const { data: logoUrl } = useLogoUrl(entreprise?.logo_url);
  const ticketRef = useRef<HTMLDivElement>(null);

  const nom = entreprise?.nom ?? "";
  const slogan = entreprise?.slogan ?? "";
  const telephoneRaw = entreprise?.telephone_magasin || entreprise?.telephone || "";
  const whatsappRaw = entreprise?.whatsapp_magasin || entreprise?.whatsapp || "";
  const telephone = formatPhoneDisplay(telephoneRaw);
  const whatsapp = formatPhoneDisplay(whatsappRaw);
  const siteWeb = entreprise?.site_web ?? "";
  const adresse = [entreprise?.adresse, entreprise?.ville]
    .filter(Boolean)
    .join(", ");

  // Use the stored international format for the WhatsApp URL.
  const waSource = whatsappRaw || telephoneRaw;
  const telDigits = waSource.replace(/\D/g, "");
  const waUrl = telDigits ? `https://api.whatsapp.com/send?phone=${telDigits}` : "";

  const handlePrint = () => {
    if (!ticketRef.current) return;
    // Le rouleau thermique ne rend pas les emojis (📞🌐📍…) : on les retire
    // du HTML imprimé.
    const stripEmoji = (s: string) =>
      s.replace(
        /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F000}-\u{1F02F}\u{1F0A0}-\u{1F0FF}\u{FE0F}]/gu,
        "",
      );
    const html = stripEmoji(ticketRef.current.innerHTML);
    const full = `<!doctype html><html><head><meta charset="utf-8"><title>Carte de visite</title>
<style>
@page { size: 80mm auto; margin: 0 }
* { box-sizing: border-box; }
body { font-family: 'Courier New', monospace; font-size: 12px; width: 72mm; margin: 0 auto; padding: 2mm 0; text-align: center; color: #000; }
html { margin: 0 !important; padding: 0 !important; width: 80mm !important; }
@media print {
  html, body { width: 80mm !important; margin: 0 auto !important; padding: 2mm 0 !important; }
  body > * { page-break-inside: avoid; break-inside: avoid; }
  .toolbar, button, [data-no-print] { display: none !important; }
}
img.logo { max-width: 70px; margin: 0 auto 4px; display: block; }
.sep-eq { border-top: 1px solid #000; margin: 4px 0; }
.sep-dash { border-top: 1px dashed #000; margin: 4px 0; }
.carte-row { margin: 2px 0; line-height: 1.3; }
.carte-section { margin-top: 3px; margin-bottom: 3px; }
.info { text-align: center; padding: 2px 0; font-size: 20px; }
.qr { margin: 6px auto; display: block; }
.small { font-size: 10px; color: #555; }
.nom { font-weight: bold; font-size: 20px; }
.slogan { font-size: 20px; }
</style></head><body><div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>${printHeaderHtml(nom)}${html}<div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>
<script>
  window.addEventListener('load', function () {
    setTimeout(function () { try { window.print(); } catch (e) {} }, 200);
  });
</script>
</body></html>`;

    void printDocument({
      kind: "carte_visite",
      html: full,
      fallbackWindow: { width: 600, height: 900 },
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <IdCard className="mr-2 h-4 w-4" />
          {t("header.carte_visite")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xs">
        <DialogHeader>
          <DialogTitle>Carte de visite</DialogTitle>
        </DialogHeader>

        <ProfilSocieteSelector
          selectedId={selectedId}
          onChange={setSelectedId}
          label="Profil société"
        />

        <div
          ref={ticketRef}
          className="mx-auto bg-white p-3 text-black"
          style={{
            width: "72mm",
            fontFamily: "'Courier New', monospace",
            fontSize: "12px",
            textAlign: "center",
          }}
        >
          {logoUrl && (
            <img src={logoUrl} alt="logo" className="logo mx-auto block" style={{ maxWidth: 70 }} />
          )}
          <div className="sep-eq" />
          <div className="carte-row nom" style={{ fontSize: 20, fontWeight: "bold" }}>{nom}</div>
          {slogan && <div className="carte-row slogan" style={{ fontSize: 20 }}>{slogan}</div>}
          <div className="sep-eq" />
          {telephone && (
            <div className="carte-row info" style={{ fontSize: 20, fontWeight: "bold", textAlign: "center" }}>Tél : {telephone}</div>
          )}
          {whatsapp && (
            <div className="carte-row info" style={{ fontSize: 20, fontWeight: "bold", textAlign: "center" }}>WhatsApp : {whatsapp}</div>
          )}
          {siteWeb && <div className="carte-row info" style={{ fontSize: 20, textAlign: "center" }}>Web : {siteWeb}</div>}
          {adresse && <div className="carte-row info" style={{ fontSize: 20, textAlign: "center" }}>Adr : {adresse}</div>}
          {waUrl && (
            <>
              <div className="sep-dash" />
              <div className="qr" style={{ margin: "6px auto" }}>
                <ClientQRCode value={waUrl} size={80} style={{ margin: "0 auto" }} />
              </div>
              <div className="carte-row small">
                Scanner pour nous contacter sur WhatsApp
              </div>
              <div className="sep-dash" />
            </>
          )}
          <div className="carte-row">Nous sommes à votre service !</div>
          <div className="sep-eq" />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Fermer
          </Button>
          <Button onClick={handlePrint}>
            <Printer className="mr-2 h-4 w-4" />
            <PrintLabel />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
