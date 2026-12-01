// Browser-only helpers around the QZ Tray client library.
// All exported functions are safe to import in a component file, but MUST be
// called from an event handler or effect — never at module scope.

import { getQzCert, signQzRequest } from "./qz.functions";

let qzModulePromise: Promise<any> | null = null;
let configured = false;
let connecting: Promise<void> | null = null;
// Session-level cache of the QZ availability probe. When QZ Tray is not
// installed on the workstation, connecting takes 15–20 s because the client
// scans multiple ports in both wss and ws. We probe once, remember the
// answer for the session, and short-circuit subsequent calls.
let availabilityCache: boolean | null = null;
const AVAILABILITY_TIMEOUT_MS = 1500;

async function loadQz(): Promise<any> {
  if (typeof window === "undefined") throw new Error("QZ Tray is browser-only");
  if (!qzModulePromise) {
    qzModulePromise = import("qz-tray").then((m: any) => m.default ?? m);
  }
  return qzModulePromise;
}

async function configureSecurity(qz: any) {
  if (configured) return;
  configured = true;

  qz.security.setCertificatePromise((resolve: any, reject: any) => {
    getQzCert()
      .then((r: any) => {
        if (r?.cert) resolve(r.cert);
        else reject(new Error("QZ certificate not configured"));
      })
      .catch(reject);
  });

  qz.security.setSignatureAlgorithm("SHA512");
  qz.security.setSignaturePromise((toSign: string) => (resolve: any, reject: any) => {
    signQzRequest({ data: { request: toSign } })
      .then((r: any) => {
        if (r?.signature) resolve(r.signature);
        else reject(new Error("QZ signing not configured"));
      })
      .catch(reject);
  });
}

export async function connectQz(): Promise<void> {
  const qz = await loadQz();
  await configureSecurity(qz);
  if (qz.websocket.isActive()) return;
  if (connecting) return connecting;
  connecting = (async () => {
    try {
      await qz.websocket.connect({ retries: 1, delay: 1 });
    } finally {
      connecting = null;
    }
  })();
  return connecting;
}

export async function isQzAvailable(): Promise<boolean> {
  if (availabilityCache !== null) return availabilityCache;
  try {
    await Promise.race([
      connectQz(),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("QZ probe timeout")),
          AVAILABILITY_TIMEOUT_MS,
        ),
      ),
    ]);
    availabilityCache = true;
  } catch {
    availabilityCache = false;
  }
  return availabilityCache;
}

/** Force the next isQzAvailable() call to re-probe (used by settings page). */
export function resetQzAvailabilityCache(): void {
  availabilityCache = null;
}

export async function listPrinters(): Promise<string[]> {
  const qz = await loadQz();
  await connectQz();
  const printers = await qz.printers.find();
  return Array.isArray(printers) ? printers : [printers];
}

export async function getDefaultPrinter(): Promise<string | null> {
  const qz = await loadQz();
  await connectQz();
  try {
    const p = await qz.printers.getDefault();
    return p ?? null;
  } catch {
    return null;
  }
}

export type PrintHtmlOptions = {
  printer: string;
  html: string;
  /** Page width in millimeters. Height is auto. */
  widthMm: number;
  /** Page height in millimeters. Omit for auto (thermal). */
  heightMm?: number | null;
  /** Margins in millimeters (all sides). */
  marginMm?: number;
  /** DPI target for pixel rendering — leave undefined to let QZ pick. */
  density?: number;
  /** Rasterize HTML → image before sending (needed for thermal printers). */
  rasterize?: boolean;
  /** Scale the HTML to the paper size. */
  scaleContent?: boolean;
};

export async function printHtml(opts: PrintHtmlOptions): Promise<void> {
  const qz = await loadQz();
  await connectQz();
  const config = qz.configs.create(opts.printer, {
    size: { width: opts.widthMm, height: opts.heightMm ?? null },
    units: "mm",
    margins: opts.marginMm ?? 0,
    ...(opts.density ? { density: opts.density } : {}),
    scaleContent: opts.scaleContent ?? false,
    rasterize: opts.rasterize ?? false,
    orientation: "portrait",
  });
  // Hide preview-only toolbars from the printed output. QZ Tray renders the
  // HTML as-is (no @media print), so any toolbar or [data-no-print] element
  // would otherwise appear on paper.
  const hideCss =
    "<style>.toolbar,.no-print,[data-no-print]{display:none !important;}</style>";
  const html = /<\/head>/i.test(opts.html)
    ? opts.html.replace(/<\/head>/i, `${hideCss}</head>`)
    : hideCss + opts.html;
  await qz.print(config, [
    { type: "pixel", format: "html", flavor: "plain", data: html },
  ]);
}

export type PrintPdfOptions = {
  printer: string;
  /** Base64-encoded PDF payload (no data: prefix). */
  pdfBase64: string;
  widthMm: number;
  heightMm?: number | null;
  marginMm?: number;
};

export async function printPdfBase64(opts: PrintPdfOptions): Promise<void> {
  const qz = await loadQz();
  await connectQz();
  const config = qz.configs.create(opts.printer, {
    size: { width: opts.widthMm, height: opts.heightMm ?? null },
    units: "mm",
    margins: opts.marginMm ?? 5,
    scaleContent: true,
  });
  await qz.print(config, [
    { type: "pixel", format: "pdf", flavor: "base64", data: opts.pdfBase64 },
  ]);
}

export async function disconnectQz(): Promise<void> {
  try {
    const qz = await loadQz();
    if (qz.websocket.isActive()) await qz.websocket.disconnect();
  } catch {
    /* noop */
  }
}