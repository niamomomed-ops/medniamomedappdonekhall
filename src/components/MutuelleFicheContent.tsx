import { formatCorrectionDisplay } from "@/lib/correction-display";
import { ClientQRCode } from "@/components/ClientQRCode";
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

const TYPE_LABELS: Record<string, string> = {
  vision_loin: "VL",
  vision_de_loin: "VL",
  vision_pres: "VP",
  vision_de_pres: "VP",
  double_foyer: "DF",
  progressif: "PRG",
  lentilles: "Lentilles",
};

const ADMIN_TYPE_LABELS: Record<string, string> = {
  vision_loin: "Vision de loin",
  vision_pres: "Vision de près",
  double_foyer: "Double foyer",
  progressif: "Progressif",
  lentilles: "Lentilles",
};

function montureLabel(m?: string | null): string {
  if (m === "donnee") return "Donnée";
  if (m === "boutique") return "Boutique";
  return "—";
}

const fmtMoney = (n: number) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const SC_TYPE_LABEL: Record<string, string> = {
  vl: "Vision de loin",
  vp: "Vision de près",
  vl_vp: "VL + VP",
  autre: "Autre",
};

const ADMIN_SC_TYPE_LABEL: Record<string, string> = {
  vl: "Vision de loin (VL)",
  vp: "Vision de près (VP)",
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

const adminSourceLabel = (s: string) =>
  s === "interne" ? "Interne" : s === "externe" ? "Externe" : "Mixte";

const statutLabel = (s: string) =>
  s === "remplie" ? "Remplie" : s === "livree" ? "Livrée" : "En attente";

/** Contenu du ticket 72mm (agent de vente) — aussi utilisé pour l'impression groupée. */
export function MutuelleFicheContent({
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
}: {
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
}) {
  const qrValue = demandeId
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/dashboard/mutuelles/${demandeId}`
    : null;

  return (
    <div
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
  );
}

export type AdminFicheEntreprise = {
  nom: string | null;
  slogan: string | null;
  telephone: string | null;
  site_web: string | null;
  logo_url: string | null;
  couleur_principale: string | null;
};

/** Contenu de la fiche A5 (admin) — aussi utilisé pour l'impression groupée. */
export function MutuelleAdminFicheContent({
  entreprise,
  logoUrl,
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
}: {
  entreprise: AdminFicheEntreprise | null;
  logoUrl?: string | null;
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
  commandes: MutuellePrintCommande[];
  total: number;
  sansCommande?: SansCommandeInfo | null;
}) {
  const couleur = entreprise?.couleur_principale || "#6366F1";

  return (
    <div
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
                  : ADMIN_SC_TYPE_LABEL[sansCommande.type] ?? sansCommande.type}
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
                    {ADMIN_TYPE_LABELS[c.type] ?? c.type}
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
        <InfoRow label="Source" value={adminSourceLabel(source)} />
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
