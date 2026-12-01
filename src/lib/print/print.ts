// Unified print dispatcher. Routes a document to the correct local printer
// via QZ Tray when available; falls back to a normal browser print window.

import { printHtml, isQzAvailable } from "./qz-client";
import {
  DOC_TO_KIND,
  DOC_WIDTH_MM,
  getPrinterForDocument,
  type DocumentKind,
} from "./printer-config";
import { agentPrint, isAgentAvailable } from "./khallouqi-agent";
import { appendPrintLog } from "./print-log";

// Map the web app's DocumentKind to the exact string the local
// KhallouqiPrintAgent expects in the `kind` field of POST /print/html.
// The agent uses this to decide which physical printer receives the job.
const DOC_TO_AGENT_KIND: Record<DocumentKind, import("./khallouqi-agent").AgentPrintOptions["kind"]> = {
  facture: "facture",
  journal_caisse: "journal_caisse",
  fiche_monture: "fiche_monture",
  recu: "recu_paiement",
  carte_visite: "carte_visite",
};

export type PrintDocumentOptions = {
  kind: DocumentKind;
  html: string;
  /** Override the print window width used for the fallback browser print. */
  fallbackWindow?: { width?: number; height?: number };
};

export async function printDocument(opts: PrintDocumentOptions): Promise<{
  via: "agent" | "qz" | "browser";
  /** True when the browser fallback was needed but the popup was blocked. */
  blocked?: boolean;
}> {
  const kind = DOC_TO_KIND[opts.kind];
  const isThermal = kind === "thermal";

  // 1) Probe agent and QZ in parallel — both have short timeouts, so we don't
  // pay for two sequential misses when neither is installed (previously up to
  // ~20 s before the browser fallback opened).
  const [agentOk, qzOk] = await Promise.all([
    isAgentAvailable().catch(() => false),
    isQzAvailable().catch(() => false),
  ]);

  // 2) KhallouqiPrintAgent takes priority when reachable.
  try {
    if (agentOk) {
      await agentPrint({
        kind: DOC_TO_AGENT_KIND[opts.kind],
        html: opts.html,
        widthMm: DOC_WIDTH_MM[opts.kind],
        heightMm: isThermal ? null : undefined,
        marginMm: isThermal ? 0 : 5,
      });
      appendPrintLog({ kind: opts.kind, via: "agent", status: "success" });
      return { via: "agent" };
    }
  } catch (err) {
    console.warn("[print] KhallouqiPrintAgent print failed, trying QZ Tray:", err);
    appendPrintLog({
      kind: opts.kind,
      via: "agent",
      status: "error",
      message: (err as Error)?.message ?? String(err),
    });
  }

  // 3) Fallback to QZ Tray with the per-workstation printer selection.
  const printerName = getPrinterForDocument(opts.kind);

  if (printerName) {
    if (qzOk) {
      try {
        await printHtml({
          printer: printerName,
          html: opts.html,
          widthMm: DOC_WIDTH_MM[opts.kind],
          heightMm: isThermal ? null : undefined,
          marginMm: isThermal ? 0 : 5,
          rasterize: isThermal,
          density: isThermal ? 203 : undefined,
          scaleContent: false,
        });
        appendPrintLog({
          kind: opts.kind,
          via: "qz",
          status: "success",
          printer: printerName,
        });
        return { via: "qz" };
      } catch (err) {
        console.warn("[print] QZ Tray print failed, falling back to browser:", err);
        appendPrintLog({
          kind: opts.kind,
          via: "qz",
          status: "error",
          printer: printerName,
          message: (err as Error)?.message ?? String(err),
        });
        // fall through to browser
      }
    }
  }

  if (bulkIframeMode) {
    // Impression multiple : un iframe caché n'est jamais bloqué par le
    // bloqueur de popups et on attend la fermeture de la boîte d'impression
    // avant de passer à l'élément suivant.
    await printViaIframe(opts.html);
    appendPrintLog({ kind: opts.kind, via: "browser", status: "success" });
    return { via: "browser" };
  }

  const opened = openBrowserPrint(opts.html, opts.fallbackWindow);
  if (!opened) {
    // Popup blocked (bulk printing: only the first window.open carries the
    // user gesture). Report it so callers can ask the user to retry.
    appendPrintLog({ kind: opts.kind, via: "browser", status: "error", message: "popup_blocked" });
    return { via: "browser", blocked: true };
  }
  appendPrintLog({ kind: opts.kind, via: "browser", status: "success" });
  return { via: "browser" };
}

export function openBrowserPrint(
  html: string,
  win?: { width?: number; height?: number },
): boolean {
  const targetW = Math.min(win?.width ?? 900, window.screen?.availWidth ?? 1200);
  const targetH = Math.min(win?.height ?? 1000, window.screen?.availHeight ?? 900);
  const left = Math.max(0, Math.floor(((window.screen?.availWidth ?? targetW) - targetW) / 2));
  const top = Math.max(0, Math.floor(((window.screen?.availHeight ?? targetH) - targetH) / 2));
  // Chrome only honors width/height/left/top when the window opens as a
  // popup. That requires `popup=yes` (or menubar/toolbar/location=no) plus
  // explicit dimensions — otherwise Chrome opens a full-size tab and
  // resizeTo/moveTo are ignored, so the print preview ends up compact.
  const features = [
    `width=${targetW}`,
    `height=${targetH}`,
    `left=${left}`,
    `top=${top}`,
    "popup=yes",
    "menubar=no",
    "toolbar=no",
    "location=no",
    "status=no",
    "resizable=yes",
    "scrollbars=yes",
  ].join(",");
  const w = window.open("", "_blank", features);
  if (!w) return false;
  try { w.resizeTo(targetW, targetH); w.moveTo(left, top); } catch {}
  // Inject an auto-close script so the preview window closes right after
  // the print dialog is dismissed (confirmed or cancelled). Otherwise the
  // rendered document lingers in a separate window.
  const autoClose = `<script>(function(){
    var closed = false;
    var printed = false;
    function done(){ if(closed) return; closed = true; setTimeout(function(){ try { window.close(); } catch(e){} }, 200); }
    window.addEventListener('afterprint', done);
    function go(){ if(printed) return; printed = true; try { window.focus(); window.print(); } catch(e){} setTimeout(done, 8000); }
    if (document.readyState === 'complete') setTimeout(go, 350);
    else window.addEventListener('load', function(){ setTimeout(go, 350); });
  })();<\/script>`;
  const injected = /<\/body>/i.test(html)
    ? html.replace(/<\/body>/i, `${autoClose}</body>`)
    : html + autoClose;
  w.document.open();
  w.document.write(injected);
  w.document.close();
  return true;
}
let bulkIframeMode = false;
/** Active l'impression via iframe caché (utilisé par l'impression multiple). */
export function setBulkPrintMode(on: boolean) {
  bulkIframeMode = on;
}

function printViaIframe(html: string): Promise<void> {
  return new Promise((resolve) => {
    const clean = html.replace(/<script[\s\S]*?<\/script>/gi, "");
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText =
      "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    document.body.appendChild(iframe);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      setTimeout(() => {
        iframe.remove();
        resolve();
      }, 300);
    };
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      finish();
      return;
    }
    doc.open();
    doc.write(clean);
    doc.close();
    const go = () => {
      const w = iframe.contentWindow;
      if (!w) return finish();
      w.addEventListener("afterprint", finish);
      try {
        w.focus();
        w.print(); // bloquant jusqu'à la fermeture de la boîte d'impression
      } catch {}
      // Sécurité si "afterprint" ne se déclenche pas.
      setTimeout(finish, 1500);
    };
    const imgs = Array.from(doc.images ?? []);
    Promise.all(
      imgs.map((img) =>
        img.complete
          ? null
          : new Promise((r) => {
              img.onload = img.onerror = () => r(null);
            }),
      ),
    ).then(() => setTimeout(go, 350));
  });
}
