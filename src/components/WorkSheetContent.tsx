import { useAddon } from "@/hooks/useAddon";
import { ClientQRCode } from "@/components/ClientQRCode";
import { formatPhoneDisplay } from "@/lib/phone";

export type Eye = {
  sphere: number | null;
  cylinder: number | null;
  axe: number | null;
  addition: number | null;
};

export type Progressive = {
  ecart_pupillaire_od: number | null;
  ecart_pupillaire_og: number | null;
  hauteur_pupillaire_od: number | null;
  hauteur_pupillaire_og: number | null;
  grand_diametre: number | null;
  hauteur_calibre: number | null;
  pont: number | null;
} | null;

export type WorkSheetContentProps = {
  commandeId?: string | null;
  numeroCommande: string | null;
  clientName: string | null;
  dateNaissance: string | null;
  telephone: string | null;
  prescriptionType: string | null;
  type: string | null;
  lentilleType?: "origine" | "spherique" | null;
  od: Eye;
  og: Eye;
  eyesOrdered?: "both" | "od" | "og" | string | null;
  typeVerres: string | null;
  modeleLentilles: string | null;
  notes: string | null;
  montureSource: string | null;
  montureMarque: string | null;
  montureClientProvided: boolean | null;
  progressive: Progressive;
  total: number;
  avance: number;
  reste: number;
  /** Texte "ancien → nouveau" si le total a été modifié. */
  totalModified?: string | null;
  /** Texte "ancien → nouveau" si l'avance a été modifiée. */
  avanceModified?: string | null;
  verreCommandeLe: string | null;
  /** Nom de la personne qui a passé la commande du verre. */
  verreCommandePar?: string | null;
  dateLivraison: string | null;
  createdByName?: string | null;
  deleted?: boolean;
  clientEpOd?: number | null;
  clientEpOg?: number | null;
  monthlyPosition?: number | null;
  createdAt?: string | null;
  converted?: boolean;
  duplicated?: boolean;
  urgent?: boolean | null;
};

const fmtSigned = (n: number | null) =>
  n == null ? "" : n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2);
const fmtSphere = (n: number | null) =>
  n == null ? "" : Number(n) === 0 ? "Plan" : fmtSigned(n);
const fmtAxe = (n: number | null) => (n == null ? "" : String(n));
const fmtNum = (n: number | null) => (n == null ? "" : String(n));
const fmtDate = (d: string | null) =>
  d
    ? new Date(d).toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "";
const fmtMoney = (n: number) =>
  n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

function fmtPair(a: number | null, b: number | null): string {
  const parts: string[] = [];
  if (a != null) parts.push(`OD ${a}`);
  if (b != null) parts.push(`OG ${b}`);
  return parts.join(" / ");
}

function computeAge(d: string | null): number | null {
  if (!d) return null;
  const birth = new Date(d);
  if (isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age;
}

const cellBorderBase: React.CSSProperties = {
  border: "1px solid #000",
  padding: "0px 3px",
  fontWeight: "bold",
};
const cellBorderTight: React.CSSProperties = {
  border: "1px solid #000",
  padding: "0px 2px",
  fontWeight: "bold",
};

export function WorkSheetContent({
  commandeId,
  numeroCommande,
  clientName,
  dateNaissance,
  telephone,
  prescriptionType,
  type,
  lentilleType,
  od: odProp,
  og: ogProp,
  eyesOrdered,
  typeVerres,
  modeleLentilles,
  notes,
  montureSource,
  montureMarque,
  montureClientProvided,
  progressive,
  total,
  avance,
  reste,
  totalModified,
  avanceModified,
  verreCommandeLe,
  verreCommandePar = null,
  dateLivraison,
  createdByName,
  deleted = false,
  clientEpOd = null,
  clientEpOg = null,
  monthlyPosition,
  createdAt,
  converted = false,
  duplicated = false,
  urgent = false,
}: WorkSheetContentProps) {
  const { enabled: qrEnabled } = useAddon("qr_scan");
  const showOD = !eyesOrdered || eyesOrdered === "both" || eyesOrdered === "od";
  const showOG = !eyesOrdered || eyesOrdered === "both" || eyesOrdered === "og";

  function transposeEye<T extends Eye>(e: T): T {
    if (e.sphere == null && e.cylinder == null && e.axe == null) return e;
    const s = Number(e.sphere ?? 0);
    const c = Number(e.cylinder ?? 0);
    const a = e.axe == null ? null : Number(e.axe);
    return {
      ...e,
      sphere: s + c,
      cylinder: -c,
      axe: a == null ? null : c === 0 ? a : a <= 90 ? a + 90 : a - 90,
    };
  }

  const od = converted ? transposeEye(odProp) : odProp;
  const og = converted ? transposeEye(ogProp) : ogProp;

  const odCylPos = showOD && Number(odProp.cylinder ?? 0) > 0;
  const ogCylPos = showOG && Number(ogProp.cylinder ?? 0) > 0;
  const cylindrePositif = odCylPos || ogCylPos;
  const cylindrePositifDetail = odCylPos && ogCylPos ? "OD et OG" : odCylPos ? "OD" : ogCylPos ? "OG" : "";

  const isLentilles = type === "lentilles";
  const isPRG =
    !isLentilles &&
    (type === "progressif" || /progressif/i.test(typeVerres ?? ""));
  const cellBorder: React.CSSProperties = isPRG
    ? cellBorderTight
    : cellBorderBase;
  const isDF =
    !isLentilles &&
    !isPRG &&
    (type === "double_foyer" || /double\s*foyer/i.test(typeVerres ?? ""));
  const isVL = !isLentilles && !isPRG && !isDF && type === "vision_loin";
  const isVP =
    !isLentilles &&
    !isPRG &&
    !isDF &&
    !isVL &&
    (type === "vision_pres" ||
      (od.addition != null && Number(od.addition) > 0) ||
      (og.addition != null && Number(og.addition) > 0));
  const visionLabel = isLentilles
    ? "Lentilles"
    : isPRG
      ? "PRG"
      : isDF
        ? "DF"
        : isVP
          ? "VP"
          : "VL";

  const age = computeAge(dateNaissance);
  const today = new Date().toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const positionMonth = (() => {
    if (monthlyPosition == null) return null;
    if (createdAt) {
      const d = new Date(createdAt);
      if (!Number.isNaN(d.getTime())) return d.getMonth() + 1;
    }
    return new Date().getMonth() + 1;
  })();

  const mdc =
    prescriptionType === "externe"
      ? "OUI"
      : prescriptionType === "interne"
        ? "NON"
        : "";

  const montureLabel =
    montureSource === "donnee"
      ? "Donnée par client"
      : montureSource === "boutique"
        ? `Boutique${montureMarque ? ` — ${montureMarque}` : ""}${
            montureClientProvided != null
              ? ` (${montureClientProvided ? "Fournie" : "Non fournie"})`
              : ""
          }`
        : "";

  return (
    <div
      id="work-sheet"
      style={{
        width: "72mm",
        maxHeight: "168mm",
        overflow: "hidden",
        fontFamily: "'Courier New', monospace",
        fontSize: 13,
        lineHeight: 1.15,
        fontWeight: "bold",
        padding: isPRG ? "calc(1.5mm + 1px)" : "calc(2mm + 1px)",
        color: "#000",
        background: "#fff",
        margin: "0 auto",
        position: "relative",
      }}
    >
      {deleted && (
        <div
          data-no-print="true"
          className="no-print"
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 50,
          }}
          aria-hidden
        >
          <span
            style={{
              transform: "rotate(-30deg)",
              border: "4px solid rgba(220,38,38,0.30)",
              color: "rgba(220,38,38,0.30)",
              padding: "6px 16px",
              fontWeight: "bold",
              fontSize: 24,
              textTransform: "uppercase",
              letterSpacing: 2,
              whiteSpace: "nowrap",
            }}
          >
            Commande supprimée
          </span>
        </div>
      )}
      {/* HEADER */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 5, fontSize: 13 }}>
        <tbody>
          <tr>
            <td style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>COMMANDE #</td>
            <td style={{ paddingLeft: 6, fontWeight: "bold" }}>{numeroCommande ?? ""}</td>
            <td style={{ textAlign: "right", fontWeight: "bold" }}>
              <div>{visionLabel}</div>
              {Number(total) === 0 && Number(avance) === 0 && (
                <div
                  style={{
                    display: "inline-block",
                    marginTop: 2,
                    transform: "rotate(-8deg)",
                    border: "2px solid #059669",
                    color: "#059669",
                    padding: "1px 6px",
                    fontWeight: "bold",
                    fontSize: 9,
                    textTransform: "uppercase",
                    letterSpacing: 1,
                  }}
                >
                  Gratuite
                </div>
              )}
              {duplicated && (
                <div
                  style={{
                    display: "inline-block",
                    marginTop: 2,
                    transform: "rotate(-8deg)",
                    border: "2px solid #dc2626",
                    color: "#dc2626",
                    padding: "1px 6px",
                    fontWeight: "bold",
                    fontSize: 9,
                    textTransform: "uppercase",
                    letterSpacing: 1,
                  }}
                >
                  Doublé
                </div>
              )}
            </td>
          </tr>
          <tr>
            <td style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>Date</td>
            <td style={{ paddingLeft: 6, fontWeight: "bold" }} colSpan={2}>{today}</td>
          </tr>
          {monthlyPosition != null && positionMonth != null && (
            <tr>
              <td style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>Position</td>
              <td style={{ paddingLeft: 6, fontWeight: "bold" }} colSpan={2}>{monthlyPosition}/{positionMonth}</td>
            </tr>
          )}
          <tr>
            <td style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>Nom</td>
            <td style={{ paddingLeft: 6, fontWeight: "bold" }} colSpan={2}>{clientName ?? ""}</td>
          </tr>
        </tbody>
      </table>

      {/* BLOC ÉCRITURE MAIN — NOM EN ARABE */}
      <div style={{ marginTop: 4, marginBottom: 5 }}>
        <div style={{ fontWeight: "bold", fontSize: 11, marginBottom: 1 }}>Nom en arabe</div>
        <div
          style={{
            border: "1px solid #000",
            minHeight: 34,
            background: "#fff",
          }}
        />
      </div>

      <hr style={{ border: "1px solid #000", margin: "4px 0" }} />

      {/* CORRECTION */}
      <div style={{ textAlign: "center", fontWeight: "bold", margin: "4px 0" }}>
        Correction
      </div>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          border: "1px solid #000",
          marginBottom: 5,
        }}
      >
        <tbody>
          <tr style={{ background: "#eee" }}>
            <td style={cellBorder}></td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>SPH</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>CYL</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>AXE</td>
          </tr>
          <tr>
            <td style={{ ...cellBorder, fontWeight: "bold" }}>OD</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>{showOD ? fmtSphere(od.sphere) : ""}</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>{showOD ? fmtSigned(od.cylinder) : ""}</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>{showOD ? fmtAxe(od.axe) : ""}</td>
          </tr>
          <tr>
            <td style={{ ...cellBorder, fontWeight: "bold" }}>OG</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>{showOG ? fmtSphere(og.sphere) : ""}</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>{showOG ? fmtSigned(og.cylinder) : ""}</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>{showOG ? fmtAxe(og.axe) : ""}</td>
          </tr>
          {(isPRG || isDF) && (
            <tr style={{ background: "#f5f5f5" }}>
              <td style={{ ...cellBorder, fontWeight: "bold" }}>ADD</td>
              <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>
                {showOD ? `OD ${fmtSigned(od.addition)}` : ""}
              </td>
              <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>
                {showOG ? `OG ${fmtSigned(og.addition)}` : ""}
              </td>
              <td style={cellBorder}></td>
            </tr>
          )}
        </tbody>
      </table>

      {/* DOUBLE FOYER (DF uniquement) — titre seul, pas de champs montage */}
      {isDF && (
        <div
          style={{
            textAlign: "center",
            fontWeight: "bold",
            margin: "4px 0",
            background: "#ddd",
            padding: "1px",
            fontSize: 13,
          }}
        >
          DOUBLE FOYER
        </div>
      )}

      {/* ÉCARTS PUPILLAIRES (VL / VP / DF) — table EP/HP uniquement */}
      {(isVL || isVP || isDF) && (
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            border: "1px solid #000",
            marginBottom: 5,
          }}
        >
          <tbody>
            <tr>
              <td style={{ ...cellBorder, fontWeight: "bold", width: "30%" }}>EP</td>
              <td style={{ ...cellBorder, fontWeight: "bold" }}>
                {fmtPair(
                  showOD ? (progressive?.ecart_pupillaire_od ?? clientEpOd ?? null) : null,
                  showOG ? (progressive?.ecart_pupillaire_og ?? clientEpOg ?? null) : null,
                )}
              </td>
            </tr>
            <tr>
              <td style={{ ...cellBorder, fontWeight: "bold" }}>HP</td>
              <td style={{ ...cellBorder, fontWeight: "bold" }}>
                {fmtPair(
                  showOD ? progressive?.hauteur_pupillaire_od ?? null : null,
                  showOG ? progressive?.hauteur_pupillaire_og ?? null : null,
                )}
              </td>
            </tr>
          </tbody>
        </table>
      )}

      {/* PROGRESSIF (PRG uniquement) */}
      {isPRG && (
        <>
          <div
            style={{
              textAlign: "center",
              fontWeight: "bold",
              margin: "4px 0",
              background: "#ddd",
              padding: "1px",
            }}
          >
            PROGRESSIF
          </div>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              border: "1px solid #000",
            marginBottom: 5,
            }}
          >
            <tbody>
              <tr>
                <td style={{ ...cellBorder, fontWeight: "bold", width: "30%" }}>EP</td>
                <td style={{ ...cellBorder, fontWeight: "bold" }} colSpan={2}>
                  {fmtPair(
                    showOD ? progressive?.ecart_pupillaire_od ?? null : null,
                    showOG ? progressive?.ecart_pupillaire_og ?? null : null,
                  )}
                </td>
              </tr>
              <tr>
                <td style={{ ...cellBorder, fontWeight: "bold" }}>HP</td>
                <td style={{ ...cellBorder, fontWeight: "bold" }} colSpan={2}>
                  {fmtPair(
                    showOD ? progressive?.hauteur_pupillaire_od ?? null : null,
                    showOG ? progressive?.hauteur_pupillaire_og ?? null : null,
                  )}
                </td>
              </tr>
              <tr>
                <td style={{ ...cellBorder, fontWeight: "bold", textAlign: "center" }}>GD</td>
                <td style={{ ...cellBorder, fontWeight: "bold", textAlign: "center" }}>HC</td>
                <td style={{ ...cellBorder, fontWeight: "bold", textAlign: "center" }}>P</td>
              </tr>
              <tr>
                <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>{fmtNum(progressive?.grand_diametre ?? null)}</td>
                <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>{fmtNum(progressive?.hauteur_calibre ?? null)}</td>
                <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>{fmtNum(progressive?.pont ?? null)}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      {/* LENTILLES (titre) */}
      {isLentilles && (
        <div
          style={{
            textAlign: "center",
            fontWeight: "bold",
            margin: "4px 0",
            background: "#ddd",
            padding: "1px",
            fontSize: 13,
          }}
        >
          LENTILLES
        </div>
      )}

      {/* TYPE DE VERRE / MODELE */}
      <div style={{ fontWeight: "bold", marginBottom: 2, fontSize: 14 }}>
        {isLentilles ? "Modèle :" : "Type de verre"}
      </div>
      <div
        style={{
          border: "1px solid #000",
          padding: "1px 6px",
          marginBottom: 5,
          minHeight: 14,
          fontWeight: "bold",
          fontSize: 13,
        }}
      >
        {isLentilles ? modeleLentilles ?? "" : typeVerres ?? ""}
      </div>

      {/* NOTES */}
      {(cylindrePositif || (notes && notes.trim())) && (
        <div style={{ marginBottom: 5 }}>
          <div style={{ fontWeight: "bold", marginBottom: 1, fontSize: 13 }}>Notes</div>
          <div style={{ border: "1px solid #000", padding: "1px 6px", minHeight: 14, fontWeight: "bold", fontSize: 13 }}>
            {cylindrePositif && (
              <div style={{ fontWeight: "bold", fontSize: 13 }}>
                ⚠ CYLINDRE POSITIF ({cylindrePositifDetail})
              </div>
            )}
            {notes && notes.trim() ? notes.trim() : null}
          </div>
        </div>
      )}

      {/* INFOS CLIENT */}
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          border: "1px solid #000",
          marginBottom: 5,
        }}
      >
        <tbody>
          <tr>
            <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>MDC</td>
            <td style={{ ...cellBorder, fontWeight: "bold" }}>{mdc}</td>
            <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>AGE</td>
            <td style={{ ...cellBorder, fontWeight: "bold" }}>{age ?? ""}</td>
          </tr>
          <tr>
            <td style={{ ...cellBorder, fontWeight: "bold" }}>Tel</td>
            <td style={{ ...cellBorder, fontWeight: "bold" }} colSpan={3}>{formatPhoneDisplay(telephone)}</td>
          </tr>
          {!isLentilles && (
            <tr>
              <td style={{ ...cellBorder, fontWeight: "bold" }}>Monture</td>
              <td style={{ ...cellBorder, fontWeight: "bold" }} colSpan={3}>{montureLabel}</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* PAIEMENT */}
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          border: "1px solid #000",
          marginBottom: 5,
        }}
      >
        <tbody>
          <tr style={{ background: "#eee" }}>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>TOTAL</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>AVANCE</td>
            <td style={{ ...cellBorder, textAlign: "center", fontWeight: "bold" }}>RESTE</td>
          </tr>
          <tr>
            <td style={{ ...cellBorder, textAlign: "center", padding: "0px 3px", fontWeight: "bold" }}>
              <div>{fmtMoney(total)} DH</div>
              {totalModified && (
                <div style={{ fontSize: 9, color: "#dc2626", marginTop: 1, lineHeight: 1.1 }}>
                  Modifié: {totalModified}
                </div>
              )}
            </td>
            <td style={{ ...cellBorder, textAlign: "center", padding: "0px 3px", fontWeight: "bold" }}>
              <div>{fmtMoney(avance)} DH</div>
              {avanceModified && (
                <div style={{ fontSize: 9, color: "#dc2626", marginTop: 1, lineHeight: 1.1 }}>
                  Modifié: {avanceModified}
                </div>
              )}
            </td>
            <td style={{ ...cellBorder, textAlign: "center", padding: "0px 3px", fontWeight: "bold" }}>
              {reste <= 0 ? (
                <span
                  style={{
                    display: "inline-block",
                    transform: "rotate(-12deg)",
                    border: "2px solid #16a34a",
                    color: "#16a34a",
                    padding: "1px 8px",
                    borderRadius: 4,
                    fontWeight: "bold",
                    fontSize: 15,
                    letterSpacing: 1,
                    textTransform: "uppercase",
                  }}
                >
                  Payée
                </span>
              ) : (
                <>{fmtMoney(reste)} DH</>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/* DATES */}
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          border: "1px solid #000",
        }}
      >
        <tbody>
          <tr>
            <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>Commandé</td>
            <td style={{ ...cellBorder, fontWeight: "bold" }}>{fmtDate(verreCommandeLe)}</td>
          </tr>
          {verreCommandePar ? (
            <tr>
              <td style={{ ...cellBorder, fontWeight: "bold", whiteSpace: "nowrap" }}>par</td>
              <td style={{ ...cellBorder, fontWeight: "bold" }}>
                {verreCommandePar}
                {verreCommandeLe
                  ? ` à ${new Date(verreCommandeLe).toLocaleTimeString("fr-FR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`
                  : ""}
              </td>
            </tr>
          ) : null}
          <tr>
            <td style={{ ...cellBorder, fontWeight: "bold" }}>Livraison</td>
            <td style={{ ...cellBorder, fontWeight: "bold" }}>{fmtDate(dateLivraison)}</td>
          </tr>
        </tbody>
      </table>

      {urgent && (
        <div style={{ marginTop: 6, display: "flex", justifyContent: "center" }}>
          <span
            style={{
              display: "inline-block",
              transform: "rotate(-12deg)",
              border: "2px solid #dc2626",
              color: "#dc2626",
              padding: "1px 10px",
              borderRadius: 4,
              fontWeight: "bold",
              fontSize: 17,
              letterSpacing: 2,
              textTransform: "uppercase",
              WebkitPrintColorAdjust: "exact",
              printColorAdjust: "exact",
            }}
          >
            Urgent
          </span>
        </div>
      )}

      {qrEnabled && commandeId && (
        <div
          style={{
            marginTop: 6,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 2,
          }}
        >
          <ClientQRCode value={commandeId} size={90} />
          <span style={{ fontSize: 9, fontWeight: "bold" }}>
            Scan QR
          </span>
        </div>
      )}

      {createdByName && (
        <div
          style={{
            marginTop: 5,
            padding: "1px 6px",
            border: "1px solid #000",
            textAlign: "center",
            fontWeight: 900,
            fontSize: 13,
            background: "#f5f5f5",
            textTransform: "uppercase",
            letterSpacing: 0.5,
          }}
        >
          Créé par : {createdByName}
        </div>
      )}
    </div>
  );
}
