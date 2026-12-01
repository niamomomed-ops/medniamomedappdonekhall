// HTTP server exposing the endpoints the Lovable web app expects:
//   GET  /ping                → { ok: true }
//   GET  /printers            → string[]
//   GET  /config              → { thermalPrinter, a5Printer }
//   POST /config              → save { thermalPrinter, a5Printer }
//   POST /print/html          → render HTML to PDF and print
//
// Rendering uses Puppeteer driving the Electron-bundled Chromium (via
// puppeteer-core + the system Chrome/Edge fallback). Printing uses
// pdf-to-printer's SumatraPDF binary, which is bundled with the npm package.

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const puppeteer = require("puppeteer-core");
const pdfToPrinter = require("pdf-to-printer");

const PORT = 3210;

let USER_DATA_DIR = null;
let LOG_FILE = null;
let CONFIG_FILE = null;
let CONFIG = { thermalPrinter: null, a5Printer: null };

function log(level, msg) {
  const line = `${new Date().toISOString().slice(11, 19)} [${level}] ${msg}\n`;
  process.stdout.write(line);
  if (LOG_FILE) {
    try {
      fs.appendFileSync(LOG_FILE, line);
    } catch {
      /* ignore */
    }
  }
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_FILE, "utf8");
    const parsed = JSON.parse(raw);
    CONFIG = {
      thermalPrinter: parsed.thermalPrinter ?? null,
      a5Printer: parsed.a5Printer ?? null,
    };
  } catch {
    CONFIG = { thermalPrinter: null, a5Printer: null };
  }
}

function saveConfig() {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(CONFIG, null, 2), "utf8");
}

function getConfig() {
  return { ...CONFIG };
}

// Locate a Chromium-family browser on the machine. puppeteer-core does not
// download one, so we rely on Chrome/Edge being installed on the workstation
// (Windows has Edge pre-installed since Win10).
function findBrowser() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    localAppData ? path.join(localAppData, "Google/Chrome/Application/chrome.exe") : null,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    localAppData ? path.join(localAppData, "Microsoft/Edge/Application/msedge.exe") : null,
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      /* ignore */
    }
  }
  return null;
}

async function htmlToPdf({ html, widthMm, heightMm, marginMm }) {
  const executablePath = findBrowser();
  if (!executablePath) {
    throw new Error(
      "Aucun navigateur Chromium trouvé (Chrome ou Edge). Installez Google Chrome ou définissez CHROME_PATH.",
    );
  }
  log("INFO", `Navigateur utilisé pour le rendu PDF: ${executablePath}`);

  const browser = await puppeteer.launch({
    executablePath,
    // Legacy headless — compatible avec Chrome/Edge 109 (dernière version supportée sur Windows 7).
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--no-first-run",
      "--disable-extensions",
    ],
  });

  try {
    const page = await browser.newPage();
    // "load" est fiable sur les vieilles versions de Chrome; "networkidle0" peut
    // ne jamais se déclencher et déclencher un timeout de 30 s.
    await page.setContent(html, { waitUntil: "load", timeout: 30000 });

    const w = Number(widthMm) || 210;
    const m = Number(marginMm) || 0;
    const pdfOpts = {
      printBackground: true,
      preferCSSPageSize: true,
      width: `${w}mm`,
      margin: {
        top: `${m}mm`,
        bottom: `${m}mm`,
        left: `${m}mm`,
        right: `${m}mm`,
      },
    };
    if (heightMm) {
      pdfOpts.height = `${Number(heightMm)}mm`;
    } else if (w < 100) {
      // Ticket-style paper: let content decide the height by measuring the
      // rendered body, so nothing gets clipped.
      const bodyHeight = await page.evaluate(() => document.body.scrollHeight);
      const pxToMm = 25.4 / 96;
      pdfOpts.height = `${Math.max(50, Math.ceil(bodyHeight * pxToMm) + 5)}mm`;
    } else {
      pdfOpts.format = "A4";
      delete pdfOpts.width;
    }

    return await page.pdf(pdfOpts);
  } finally {
    await browser.close().catch(() => {});
  }
}

// Route a job kind to the right printer when the caller didn't pick one.
const KIND_TO_TARGET = {
  facture: "a5",
  journal_caisse: "a5",
  fiche_mutuelle: "a5",
  fiche_monture: "thermal",
  recu_paiement: "thermal",
  carte_visite: "thermal",
};

function pickPrinter(kind, explicit) {
  if (explicit) return explicit;
  const target = KIND_TO_TARGET[kind];
  if (target === "a5") return CONFIG.a5Printer;
  if (target === "thermal") return CONFIG.thermalPrinter;
  return null;
}

async function startServer({ userDataDir }) {
  USER_DATA_DIR = userDataDir || path.join(os.homedir(), ".khallouqi-agent");
  fs.mkdirSync(USER_DATA_DIR, { recursive: true });
  fs.mkdirSync(path.join(USER_DATA_DIR, "logs"), { recursive: true });
  LOG_FILE = path.join(USER_DATA_DIR, "logs", "agent.log");
  CONFIG_FILE = path.join(USER_DATA_DIR, "config.json");
  loadConfig();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "20mb" }));

  app.get("/ping", (_req, res) => {
    log("INFO", "Ping reçu");
    res.json({ ok: true, version: "1.0.0" });
  });

  app.get("/printers", async (_req, res) => {
    try {
      const list = await pdfToPrinter.getPrinters();
      const names = list.map((p) => (typeof p === "string" ? p : p.name));
      log("INFO", `Imprimantes listées: ${names.join(", ")}`);
      res.json({ printers: names });
    } catch (err) {
      log("ERROR", `getPrinters: ${err?.message ?? err}`);
      res.status(500).json({ error: String(err?.message ?? err) });
    }
  });

  app.get("/config", (_req, res) => {
    res.json(getConfig());
  });

  app.post("/config", (req, res) => {
    const body = req.body ?? {};
    CONFIG = {
      thermalPrinter: body.thermalPrinter ?? null,
      a5Printer: body.a5Printer ?? null,
    };
    try {
      saveConfig();
      log(
        "INFO",
        `Config sauvegardée: thermal=${CONFIG.thermalPrinter ?? "—"} a5=${CONFIG.a5Printer ?? "—"}`,
      );
      res.json({ ok: true, config: getConfig() });
    } catch (err) {
      log("ERROR", `saveConfig: ${err?.message ?? err}`);
      res.status(500).json({ error: String(err?.message ?? err) });
    }
  });

  app.post("/print/html", async (req, res) => {
    const started = Date.now();
    const { kind, html, widthMm, heightMm, marginMm, printer } = req.body ?? {};

    if (!html || typeof html !== "string") {
      return res.status(400).json({ error: "html requis" });
    }

    const target = pickPrinter(kind, printer);
    if (!target) {
      log("ERROR", `Aucune imprimante configurée pour kind=${kind}`);
      return res
        .status(400)
        .json({ error: `Aucune imprimante configurée pour ${kind}` });
    }

    const tmpFile = path.join(
      os.tmpdir(),
      `khallouqi-${crypto.randomUUID()}.pdf`,
    );

    try {
      log("INFO", `Impression ${kind} → ${target} (rendu HTML → PDF)…`);
      const pdf = await htmlToPdf({ html, widthMm, heightMm, marginMm });
      fs.writeFileSync(tmpFile, pdf);

      await pdfToPrinter.print(tmpFile, { printer: target });
      log(
        "INFO",
        `Impression ${kind} envoyée à ${target} en ${Date.now() - started}ms`,
      );
      res.json({ ok: true, printer: target });
    } catch (err) {
      const msg = err?.message ?? String(err);
      const stack = err?.stack ?? "";
      log("ERROR", `Impression ${kind} échouée: ${msg}\n${stack}`);
      res.status(500).json({ error: msg, stack });
    } finally {
      setTimeout(() => {
        fs.promises.unlink(tmpFile).catch(() => {});
      }, 30000);
    }
  });

  await new Promise((resolve, reject) => {
    const server = app.listen(PORT, "127.0.0.1", () => {
      log("INFO", `Agent démarré sur http://localhost:${PORT}`);
      resolve(server);
    });
    server.on("error", reject);
  });

  return { port: PORT };
}

module.exports = { startServer, getConfig };
