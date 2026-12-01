import { PrintLabel } from "@/components/PrintLabel";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X } from "lucide-react";
import { openBrowserPrint } from "@/lib/print/print";
import { printHeaderHtml } from "@/lib/print/print-header";
import { useLogoUrl } from "@/hooks/useLogoUrl";
import { useEntrepriseProfils, profilToEntreprise } from "@/hooks/useEntrepriseProfils";
import { ProfilSocieteSelector } from "@/components/ProfilSocieteSelector";
import { useEffect, useState } from "react";
import { formatCorrectionDisplay } from "@/lib/correction-display";
import { ClientQRCode } from "@/components/ClientQRCode";


export type MutuelleAdminPrintCommande = {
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
  entreprise: {
    nom: string | null;
    slogan: string | null;
    telephone: string | null;
    site_web: string | null;
    logo_url: string | null;
    couleur_principale: string | null;
  } | null;
  numeroDemande: string;
  demandeId?: string;

  beneficiaireNom: string | null;
  beneficiaireAge: number | null;
  beneficiaireOrganisme: string | null;
  hasBeneficiaire: boolean;
  clientOrigineNom: string | null;
  source: "interne" | "externe" | "mixte";
  statut: "en_attente" | "remplie" | "livree";
  createdAt: string;
  commandes: MutuelleAdminPrintCommande[];
  total: number;
  sansCommande?: SansCommandeInfo | null;
  hideProfilSelector?: boolean;
};

const SC_TYPE_LABEL: Record<string, string> = {
  vl: "Vision de loin (VL)",
  vp: "Vision de près (VP)",
  vl_vp: "VL + VP",
  autre: "Autre",
};

const fmtNum = (n: number | null): string =>
  n == null ? "—" : n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TYPE_LABELS: Record<string, string> = {
  vision_loin: "Vision de loin",
  vision_pres: "Vision de près",
  double_foyer: "Double foyer",
  progressif: "Progressif",
  lentilles: "Lentilles",
};

const fmtMoney = (n: number) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const sourceLabel = (s: string) =>
  s === "interne" ? "Interne" : s === "externe" ? "Externe" : "Mixte";

const statutLabel = (s: string) =>
  s === "remplie" ? "Remplie" : s === "livree" ? "Livrée" : "En attente";

export function MutuelleAdminPrintDialog({
  open,
  onOpenChange,
  entreprise: entrepriseProp,
  numeroDemande,
  demandeId,

  beneficiaireNom,
  beneficiaireAge,
  beneficiaireOrganisme,
  hasBeneficiaire,
  clientOrigineNom,
  source,
  statut,
  createdAt,
  commandes,
  total,
  sansCommande,
  hideProfilSelector = false,
}: Props) {
  const { data: profils = [] } = useEntrepriseProfils();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Auto-sélection : si 1 seul profil OU si selector caché → pick le 1er.
  useEffect(() => {
    if (!selectedId && profils.length >= 1 && (hideProfilSelector || profils.length === 1)) {
      setSelectedId(profils[0].id);
    }
  }, [profils, selectedId, hideProfilSelector]);
  // Réinitialiser à chaque ouverture quand plusieurs profils existent et selector visible.
  useEffect(() => {
    if (open && !hideProfilSelector && profils.length > 1) setSelectedId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const selected = profils.find((p) => p.id === selectedId) ?? null;
  const entreprise = selected ? profilToEntreprise(selected) : profils.length === 0 ? entrepriseProp : null;
  const couleur = entreprise?.couleur_principale || "#6366F1";
  const { data: logoUrl } = useLogoUrl(entreprise?.logo_url);
  const needsProfilChoice = !hideProfilSelector && profils.length > 1;
  const canPrint = profils.length === 0 || !!selectedId;

  const handlePrint = () => {
    if (!canPrint) return;
    const content = document.getElementById("mutuelle-admin-print");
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
              font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
              color: #111827;
              background: #fff;
              padding: 0;
            }
            @page { size: A5; margin: 10mm; }
          </style>
        </head>
        <body>${printHeaderHtml(entreprise?.nom ?? null)}${content.innerHTML}</body>
      </html>
    `;
    openBrowserPrint(html);
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Demande de remboursement mutuelle</DialogTitle>
        </DialogHeader>

        {!hideProfilSelector && (
          <div className="print:hidden">
            <ProfilSocieteSelector
              selectedId={selectedId}
              onChange={setSelectedId}
              label="Profil société pour cette impression *"
            />
            {needsProfilChoice && !selectedId && (
              <p className="mt-1.5 text-xs font-medium text-destructive">
                Veuillez sélectionner un profil société avant d'imprimer.
              </p>
            )}
          </div>
        )}

        {canPrint && entreprise && (
        <div
          id="mutuelle-admin-print"
          style={{
            fontFamily: "'Inter', sans-serif",
            maxWidth: 600,
            margin: "0 auto",
            padding: 32,
            background: "#fff",
            color: "#111827",
          }}
        >
          {/* HEADER */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 16,
              marginBottom: 24,
              paddingBottom: 16,
              borderBottom: `2px solid ${couleur}`,
            }}
          >
            {logoUrl && (
              <img
                src={logoUrl}
                alt=""
                style={{ width: 64, height: 64, objectFit: "contain" }}
              />
            )}
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: "#111827" }}>
                {entreprise?.nom ?? ""}
              </div>
              {entreprise?.slogan && (
                <div style={{ fontSize: 13, color: "#6b7280", marginTop: 2 }}>
                  {entreprise.slogan}
                </div>
              )}
              <div style={{ fontSize: 12, color: "#6b7280", marginTop: 4 }}>
                {[entreprise?.telephone, entreprise?.site_web].filter(Boolean).join(" — ")}
              </div>
            </div>
          </div>

          {/* TITRE */}
          <div
            style={{
              textAlign: "center",
              fontSize: 14,
              fontWeight: 600,
              color: "#374151",
              letterSpacing: "0.05em",
              margin: "16px 0 4px",
              textTransform: "uppercase",
            }}
          >
            Demande de remboursement mutuelle
          </div>
          <div
            style={{
              textAlign: "center",
              fontSize: 28,
              fontWeight: 800,
              color: couleur,
              marginBottom: 24,
              letterSpacing: "0.02em",
            }}
          >
            {numeroDemande}
          </div>

          {/* SECTION BÉNÉFICIAIRE / CLIENT */}
          <div
            style={{
              background: "#eff6ff",
              borderLeft: `4px solid ${couleur}`,
              borderRadius: 4,
              padding: 16,
              marginBottom: 20,
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.08em",
                color: "#6b7280",
                marginBottom: 12,
                textTransform: "uppercase",
              }}
            >
              📋 Informations {hasBeneficiaire ? "bénéficiaire" : "client"}
            </div>
            <InfoRow label="Nom" value={beneficiaireNom ?? "—"} />
            <InfoRow label="Âge" value={beneficiaireAge != null ? `${beneficiaireAge} ans` : "—"} />
            <InfoRow label="Organisme" value={beneficiaireOrganisme ?? "—"} />
            {hasBeneficiaire && clientOrigineNom && (
              <div
                style={{
                  marginTop: 10,
                  paddingTop: 8,
                  borderTop: "1px dashed #cbd5e1",
                  fontSize: 12,
                  color: "#6b7280",
                  fontStyle: "italic",
                  textAlign: "center",
                }}
              >
                — Client d'origine : {clientOrigineNom} —
              </div>
            )}
          </div>

          {/* COMMANDES ou DEMANDE SANS COMMANDE */}
          <div style={{ marginBottom: 20 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.08em",
                color: "#6b7280",
                marginBottom: 12,
                textTransform: "uppercase",
              }}
            >
              {commandes.length === 0 && sansCommande
                ? "📝 Demande sans commande"
                : "🛒 Commandes concernées"}
            </div>

            {commandes.length === 0 && sansCommande ? (
              <div
                style={{
                  border: "1px solid #e5e7eb",
                  borderRadius: 6,
                  padding: 14,
                  fontSize: 15,
                  lineHeight: 1.7,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                  <span style={{ color: "#6b7280", fontWeight: 700 }}>Type de vision</span>
                  <span style={{ fontWeight: 700, color: "#111827" }}>
                    {sansCommande.type === "autre"
                      ? sansCommande.type_autre || "Autre"
                      : SC_TYPE_LABEL[sansCommande.type] ?? sansCommande.type}
                  </span>
                </div>
                {sansCommande.a_remplir_admin ? (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "8px 10px",
                      background: "#fef3c7",
                      borderRadius: 4,
                      fontWeight: 700,
                      color: "#92400e",
                      textAlign: "center",
                    }}
                  >
                    Correction à remplir par l'admin
                  </div>
                ) : (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                      <span style={{ color: "#6b7280", fontWeight: 700 }}>OD</span>
                      <span style={{ fontWeight: 700, color: "#111827", fontVariantNumeric: "tabular-nums" }}>
                        {formatCorrectionDisplay(
                          sansCommande.od_sphere,
                          sansCommande.od_cylindre,
                          sansCommande.od_axe,
                          sansCommande.addition,
                          true,
                        )}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                      <span style={{ color: "#6b7280", fontWeight: 700 }}>OG</span>
                      <span style={{ fontWeight: 700, color: "#111827", fontVariantNumeric: "tabular-nums" }}>
                        {formatCorrectionDisplay(
                          sansCommande.og_sphere,
                          sansCommande.og_cylindre,
                          sansCommande.og_axe,
                          sansCommande.addition,
                          true,
                        )}
                      </span>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div style={{ borderTop: "1px solid #e5e7eb" }}>
                {commandes.map((c, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "10px 4px",
                      borderBottom: "1px solid #f3f4f6",
                      fontSize: 15,
                    }}
                  >
                    <div style={{ display: "flex", gap: 16 }}>
                      <span style={{ fontWeight: 700, color: "#111827" }}>
                        {c.numero_commande ?? "—"}
                      </span>
                      <span style={{ color: "#6b7280", fontWeight: 600 }}>
                        {TYPE_LABELS[c.type] ?? c.type}
                      </span>
                    </div>
                    <span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                      {fmtMoney(Number(c.montant))} DH
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div
              style={{
                background: couleur,
                color: "#fff",
                padding: "12px 16px",
                borderRadius: 6,
                display: "flex",
                justifyContent: "space-between",
                fontWeight: 700,
                fontSize: 18,
                marginTop: 12,
              }}
            >
              <span>TOTAL</span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtMoney(total)} DH</span>
            </div>
          </div>


          {/* PIED */}
          <div
            style={{
              borderTop: "1px solid #e5e7eb",
              paddingTop: 12,
              fontSize: 15,
            }}
          >
            <InfoRow
              label="Date demande"
              value={new Date(createdAt).toLocaleDateString("fr-FR")}
            />
            <InfoRow label="Source" value={sourceLabel(source)} />
            <InfoRow label="Statut" value={statutLabel(statut)} />
          </div>

          {demandeId && (
            <div style={{ marginTop: 16, textAlign: "center" }}>
              <div style={{ display: "inline-block", padding: 10, background: "#fff" }}>
                <ClientQRCode
                  value={`${typeof window !== "undefined" ? window.location.origin : ""}/dashboard/mutuelles/${demandeId}`}
                  size={190}
                />
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, marginTop: 8, color: "#111827" }}>
                Scanner pour confirmer la livraison
              </div>
            </div>
          )}
        </div>
        )}


        <div className="flex justify-end gap-2 print:hidden">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            <X className="mr-1.5 h-4 w-4" /> Fermer
          </Button>
          <Button
            onClick={handlePrint}
            disabled={!canPrint}
            style={{ backgroundColor: couleur, color: "#fff" }}
          >
            <Printer className="mr-1.5 h-4 w-4" /> <PrintLabel />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: "6px 0",
        borderBottom: "1px solid #f3f4f6",
        fontSize: 16,
      }}
    >
      <span style={{ color: "#6b7280", fontWeight: 700 }}>{label}</span>
      <span style={{ fontWeight: 700, color: "#111827" }}>{value}</span>
    </div>
  );
}
