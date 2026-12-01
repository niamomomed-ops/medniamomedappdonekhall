// Client for the local KhallouqiPrintAgent daemon running on
// http://localhost:3210. When the agent is reachable, it takes priority
// over QZ Tray for printing.
//
// V2: PDF is generated client-side (jsPDF) and sent as base64 to the agent.
// No Chrome/Edge required on the workstation — SumatraPDF handles spooling.

import jsPDF from "jspdf";

const AGENT_URL = "http://localhost:3210";

export type AgentConfig = {
  thermalPrinter?: string | null;
  a5Printer?: string | null;
};

async function req<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 2500,
): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${AGENT_URL}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) throw new Error(`Agent HTTP ${res.status}`);
    const ct = res.headers.get("content-type") ?? "";
    return (ct.includes("application/json")
      ? await res.json()
      : ((await res.text()) as unknown)) as T;
  } finally {
    clearTimeout(t);
  }
}

export async function isAgentAvailable(): Promise<boolean> {
  try {
    await req<unknown>("/ping", { method: "GET" }, 1500);
    return true;
  } catch {
    return false;
  }
}

export async function listAgentPrinters(): Promise<string[]> {
  const data = await req<any>("/printers", { method: "GET" });
  if (Array.isArray(data)) {
    return data
      .map((p) => (typeof p === "string" ? p : p?.name ?? p?.printer ?? ""))
      .filter(Boolean);
  }
  if (Array.isArray(data?.printers)) {
    return data.printers
      .map((p: any) =>
        typeof p === "string" ? p : p?.name ?? p?.printer ?? ""
      )
      .filter(Boolean);
  }
  return [];
}

export async function getAgentConfig(): Promise<AgentConfig> {
  try {
    const data = await req<AgentConfig>("/config", { method: "GET" });
    return {
      thermalPrinter: data?.thermalPrinter ?? null,
      a5Printer: data?.a5Printer ?? null,
    };
  } catch {
    return { thermalPrinter: null, a5Printer: null };
  }
}

export async function saveAgentConfig(cfg: AgentConfig): Promise<void> {
  await req<unknown>("/config", {
    method: "POST",
    body: JSON.stringify({
      thermalPrinter: cfg.thermalPrinter ?? null,
      a5Printer: cfg.a5Printer ?? null,
    }),
  });
}

export type AgentPrintOptions = {
  kind:
    | "fiche_monture"
    | "recu_paiement"
    | "carte_visite"
    | "fiche_mutuelle"
    | "facture"
    | "journal_caisse";
  html: string;
  widthMm: number;
  heightMm?: number | null;
  marginMm?: number;
  printer?: string | null;
};

/**
 * Strip unsupported CSS color functions so jsPDF doesn't choke.
 * jsPDF / html2canvas comprennent uniquement rgb(), rgba(), hex et noms
 * standards. Toute autre notation (lab, oklch, lch, oklab, hwb, color-mix,
 * color(display-p3 …), var(--…)) fait planter la génération PDF avec :
 *   « Attempting to parse an unsupported color function "lab" »
 *
 * On applique la passe sur la chaîne HTML brute — le sanitizer DOM plus bas
 * s'occupe des attributs style/classes qui pourraient survivre.
 */
function sanitizeHtmlForPdf(html: string): string {
  return html
    .replace(/\b(?:lab|oklch|lch|oklab|hwb)\(\s*[^)]*\)/gi, "#000")
    .replace(/color-mix\(\s*[^)]*\)/gi, "#000")
    .replace(/\bcolor\(\s*[a-z0-9\- ]+\s+[^)]*\)/gi, "#000")
    .replace(/var\(\s*--[^),]*(?:,[^)]*)?\)/g, "inherit");
}

/** Regex de test pour détecter une valeur de couleur incompatible. */
const UNSAFE_COLOR_RE =
  /(?:\b(?:lab|oklch|lch|oklab|hwb)\(|color-mix\(|\bcolor\(\s*[a-z0-9\-]+\s+|var\(\s*--)/i;

/**
 * Purge la moindre valeur de couleur exotique qui aurait survécu à la passe
 * texte : attributs `style="…"` restants, éventuelles feuilles inline, etc.
 * En parallèle on supprime toutes les `class=""` (les feuilles de style
 * Tailwind ne sont pas chargées dans l'iframe et ces classes ne servent qu'à
 * introduire des couleurs `oklch()` via `getComputedStyle`).
 */
function scrubDomForPdf(doc: Document): void {
  const override = doc.createElement("style");
  override.textContent = `
    * { color: #000 !important; background-color: transparent !important;
        border-color: #000 !important; outline-color: #000 !important;
        text-decoration-color: #000 !important; fill: #000 !important;
        stroke: #000 !important; }
    body { background: #fff !important; }
  `;
  doc.head.appendChild(override);

  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
  let node: Node | null = walker.currentNode;
  while (node) {
    const el = node as Element;
    if (el.hasAttribute("class")) el.removeAttribute("class");
    const style = el.getAttribute("style");
    if (style && UNSAFE_COLOR_RE.test(style)) {
      el.setAttribute(
        "style",
        style.replace(/[a-z-]+\s*:\s*[^;]*(?:;|$)/gi, (decl) =>
          UNSAFE_COLOR_RE.test(decl) ? "" : decl,
        ),
      );
    }
    node = walker.nextNode();
  }
}

/**
 * Convert an HTML string to a base64 PDF using jsPDF,
 * then POST it to the agent's /print/pdf endpoint.
 * No Chrome/Edge required on the workstation.
 */
async function htmlToPdfBase64(opts: {
  html: string;
  widthMm: number;
  heightMm?: number | null;
  marginMm?: number;
}): Promise<string> {
  const { widthMm, heightMm, marginMm = 0, html } = opts;

  const sanitizedHtml = sanitizeHtmlForPdf(html);

  // Create a hidden iframe to render the HTML and measure its height
  const iframe = document.createElement("iframe");
  iframe.style.cssText =
    "position:fixed;left:-9999px;top:-9999px;width:" +
    widthMm +
    "mm;height:1px;border:none;visibility:hidden;";
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument!;
    doc.open();
    doc.write(sanitizedHtml);
    doc.close();

    // Deuxième passe : purge des couleurs incompatibles au niveau DOM.
    scrubDomForPdf(doc);

    // Wait for rendering
    await new Promise((r) => setTimeout(r, 400));

    const bodyH = doc.body.scrollHeight;
    const pxToMm = 25.4 / 96;
    const computedHeightMm =
      heightMm ?? Math.max(50, Math.ceil(bodyH * pxToMm) + 5);

    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: [widthMm, computedHeightMm],
    });

    await pdf.html(doc.body, {
      x: marginMm,
      y: marginMm,
      width: widthMm - marginMm * 2,
      windowWidth: iframe.contentWindow!.document.body.scrollWidth,
      autoPaging: "text",
    });

    // Return base64 string (no data: prefix)
    return pdf.output("datauristring").split(",")[1];
  } finally {
    document.body.removeChild(iframe);
  }
}

export async function agentPrint(opts: AgentPrintOptions): Promise<void> {
  const pdfBase64 = await htmlToPdfBase64({
    html: opts.html,
    widthMm: opts.widthMm,
    heightMm: opts.heightMm,
    marginMm: opts.marginMm,
  });

  await req<unknown>(
    "/print/pdf",
    {
      method: "POST",
      body: JSON.stringify({
        kind: opts.kind,
        printer: opts.printer ?? null,
        pdfBase64,
      }),
    },
    60000,
  );
}
