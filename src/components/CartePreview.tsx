import { forwardRef } from "react";
import carteBgUrl from "@/assets/carte-bg.webp";
import { CARTE_TYPE_VERRE_LABELS, type CarteTypeVerre } from "@/lib/cartes.functions";

export type CartePreviewData = {
  clientNom: string;
  dateIssue: string;        // ISO date yyyy-mm-dd
  dateExpiration: string;   // ISO date yyyy-mm-dd
  typeVerre: CarteTypeVerre;
  typeVerreDetail: string | null;
  dpMm: number | null;
  sphereOd: number | null;
  cylindreOd: number | null;
  axeOd: number | null;
  addOd: number | null;
  sphereOg: number | null;
  cylindreOg: number | null;
  axeOg: number | null;
  addOg: number | null;
  forceShowAdd?: boolean;
};


function fmtDate(iso: string): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function fmtNum(n: number | null, opts: { sign?: boolean; suffix?: string; decimals?: number } = {}): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const dec = opts.decimals ?? 2;
  const s = Math.abs(n).toFixed(dec);
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  const withSign = opts.sign ? `${sign}${s}` : `${n < 0 ? "-" : ""}${s}`;
  return opts.suffix ? `${withSign}${opts.suffix}` : withSign;
}

function fmtAxe(n: number | null): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `${Math.round(n)}°`;
}

type Props = { data: CartePreviewData; className?: string; bgUrl?: string };

export const CartePreview = forwardRef<HTMLDivElement, Props>(function CartePreview(
  { data, className, bgUrl },
  ref,
) {
  const showAdd = true;
  const verreLabel = CARTE_TYPE_VERRE_LABELS[data.typeVerre];
  const verreLong = data.typeVerreDetail?.trim() || `Verre ${verreLabel}`;
  const bg = bgUrl ?? carteBgUrl;

  return (
    <div
      ref={ref}
      className={className}
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "1260 / 815",
        color: "#000",
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      {/* Background rendered as an <img> so html-to-image inlines it reliably
          on iOS Safari (CSS background-image often produces an empty/corrupted
          export on iOS). */}
      <img
        src={bg}
        alt=""
        aria-hidden
        crossOrigin="anonymous"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "fill",
          pointerEvents: "none",
          userSelect: "none",
        }}
      />
      {/* Content overlay — coordinates expressed in % of the card to scale */}
      <div
        style={{
          position: "absolute",
          left: "8%",
          right: "8%",
          top: "37%",
          bottom: "8%",
          display: "flex",
          flexDirection: "column",
          gap: "1.2%",
        }}
      >
        <div style={{ fontSize: "3.6cqw", fontWeight: 700, lineHeight: 1.1 }}>
          Nom complet: {data.clientNom || "—"}
        </div>

        <table
          style={{
            width: "80%",
            margin: "0 auto",
            borderCollapse: "collapse",
            fontSize: "2.8cqw",
            color: "#000",
          }}
        >
          <thead>
            <tr>
              {["Œil", "Sphère", "Cylindre", "Axe", ...(showAdd ? ["Add"] : [])].map((h) => (
                <th
                  key={h}
                  style={{
                    border: "1px solid #555",
                    padding: "0.2% 0.6%",
                    textAlign: "left",
                    fontWeight: 600,
                    background: "rgba(255,255,255,0.15)",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={cell()}>OD</td>
              <td style={cell()}>{fmtNum(data.sphereOd, { sign: true })}</td>
              <td style={cell()}>{fmtNum(data.cylindreOd, { sign: true })}</td>
              <td style={cell()}>{fmtAxe(data.axeOd)}</td>
              {showAdd && <td style={cell()}>{fmtNum(data.addOd, { sign: true })}</td>}
            </tr>
            <tr>
              <td style={cell()}>OG</td>
              <td style={cell()}>{fmtNum(data.sphereOg, { sign: true })}</td>
              <td style={cell()}>{fmtNum(data.cylindreOg, { sign: true })}</td>
              <td style={cell()}>{fmtAxe(data.axeOg)}</td>
              {showAdd && <td style={cell()}>{fmtNum(data.addOg, { sign: true })}</td>}
            </tr>
          </tbody>
        </table>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "3cqw" }}>
          <span>Date d'issue: {fmtDate(data.dateIssue)}</span>
          <span>Date d'expiration: {fmtDate(data.dateExpiration)}</span>
        </div>

        <div style={{ display: "flex", gap: "3%", alignItems: "flex-start" }}>
          <div style={{ flex: 1, fontSize: "2.2cqw", fontWeight: 700, lineHeight: 1.15, minWidth: 0 }}>
            Type de verre:
            <div style={{ fontWeight: 700, wordBreak: "break-word", fontSize: "2cqw" }}>[{verreLong}]</div>
          </div>
          <table
            style={{
              borderCollapse: "collapse",
              fontSize: "2.6cqw",
              minWidth: "38%",
            }}
          >

            <thead>
              <tr>
                <th style={{ ...cell(), fontWeight: 600 }}>DP</th>
                <th style={{ ...cell(), fontWeight: 600 }}>Verre</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={cell()}>
                  {data.dpMm != null && Number(data.dpMm) !== 0
                    ? `${data.dpMm} mm`
                    : ""}
                </td>
                <td style={cell()}>{verreLabel}</td>
              </tr>
            </tbody>


          </table>
        </div>
      </div>

      <style>{`
        :where([data-carte-preview]) { container-type: inline-size; }
      `}</style>
    </div>
  );
});

function cell(): React.CSSProperties {
  return {
    border: "1px solid #555",
    padding: "0.2% 0.6%",
    textAlign: "left",
    background: "rgba(255,255,255,0.08)",
    fontWeight: 700,
  };
}
