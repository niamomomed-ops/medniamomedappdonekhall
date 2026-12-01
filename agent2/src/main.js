// Electron entry point. Runs the print agent HTTP server in the background,
// exposes a system-tray icon (right-click → Quitter), and auto-starts with
// Windows so the operator never has to launch it manually.

const { app, Tray, Menu, nativeImage, shell, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const { startServer, getConfig } = require("./server");

// Prevent multiple instances — the HTTP server binds to a fixed port, so a
// second copy would crash on startup.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

// No visible window: the agent is tray-only.
app.on("window-all-closed", (e) => {
  e.preventDefault();
});

let tray = null;

function trayIcon() {
  const iconPath = path.join(__dirname, "..", "assets", "tray.png");
  if (fs.existsSync(iconPath)) {
    return nativeImage.createFromPath(iconPath);
  }
  // Fallback: 16x16 transparent placeholder so Electron still shows the tray.
  return nativeImage.createEmpty();
}

function buildMenu(port) {
  const cfg = getConfig();
  return Menu.buildFromTemplate([
    { label: `Khallouqi Print Agent — port ${port}`, enabled: false },
    { type: "separator" },
    {
      label: `Imprimante thermique : ${cfg.thermalPrinter ?? "— non définie —"}`,
      enabled: false,
    },
    {
      label: `Imprimante A5 : ${cfg.a5Printer ?? "— non définie —"}`,
      enabled: false,
    },
    { type: "separator" },
    {
      label: "Ouvrir le dossier de logs",
      click: () => shell.openPath(path.join(app.getPath("userData"), "logs")),
    },
    {
      label: "Ouvrir le fichier de configuration",
      click: () =>
        shell.openPath(path.join(app.getPath("userData"), "config.json")),
    },
    { type: "separator" },
    {
      label: "Quitter",
      click: () => {
        app.quit();
      },
    },
  ]);
}

app.whenReady().then(async () => {
  // Auto-launch at Windows login.
  if (process.platform === "win32") {
    app.setLoginItemSettings({
      openAtLogin: true,
      path: process.execPath,
      args: [],
    });
  }

  const userData = app.getPath("userData");
  fs.mkdirSync(path.join(userData, "logs"), { recursive: true });

  try {
    const { port } = await startServer({ userDataDir: userData });
    tray = new Tray(trayIcon());
    tray.setToolTip(`Khallouqi Print Agent (localhost:${port})`);
    tray.setContextMenu(buildMenu(port));
    tray.on("click", () => tray.popUpContextMenu());

    // Rebuild the menu every 5s so the printer selection stays fresh.
    setInterval(() => {
      if (tray && !tray.isDestroyed()) tray.setContextMenu(buildMenu(port));
    }, 5000);
  } catch (err) {
    dialog.showErrorBox(
      "Khallouqi Print Agent",
      `Impossible de démarrer l'agent :\n\n${err?.message ?? err}`,
    );
    app.quit();
  }
});
