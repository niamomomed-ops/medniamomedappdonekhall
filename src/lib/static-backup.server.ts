// Server-only : génère un ZIP contenant une version statique navigable
// (HTML + JSON + annexes) de l'application au moment de la génération.
// Ne jamais importer ce fichier depuis le code client.

import JSZip from "jszip";
import { generateBackup, selectAllChunked } from "./backup-runner.server";

type Sb = any;

// -------- Utilitaires --------

function esc(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtDate(v: unknown): string {
  if (!v) return "";
  try {
    const d = new Date(String(v));
    if (isNaN(d.getTime())) return String(v);
    return d.toLocaleDateString("fr-FR");
  } catch {
    return String(v);
  }
}

function fmtDateTime(v: unknown): string {
  if (!v) return "";
  try {
    const d = new Date(String(v));
    if (isNaN(d.getTime())) return String(v);
    return d.toLocaleString("fr-FR");
  } catch {
    return String(v);
  }
}

function fmtMoney(v: unknown): string {
  const n = Number(v);
  if (!isFinite(n)) return String(v ?? "");
  return n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " DH";
}

// -------- Style commun --------

const STYLES = `
:root { --primary: #1e40af; --bg: #f8fafc; --card: #fff; --border: #e2e8f0; --muted: #64748b; --text: #0f172a; }
* { box-sizing: border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; background: var(--bg); color: var(--text); }
header { background: var(--primary); color: #fff; padding: 16px 24px; box-shadow: 0 2px 4px rgba(0,0,0,.1); }
header h1 { margin: 0; font-size: 20px; }
header nav { margin-top: 8px; display: flex; gap: 16px; flex-wrap: wrap; }
header nav a { color: #dbeafe; text-decoration: none; font-size: 14px; }
header nav a:hover { color: #fff; text-decoration: underline; }
main { max-width: 1200px; margin: 0 auto; padding: 24px; }
.card { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 20px; margin-bottom: 16px; }
h2 { margin-top: 0; color: var(--primary); }
h3 { margin: 16px 0 8px; color: var(--text); font-size: 15px; }
table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 14px; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); }
th { background: #f1f5f9; font-weight: 600; font-size: 13px; }
tr:hover td { background: #f8fafc; }
a { color: var(--primary); }
.muted { color: var(--muted); font-size: 13px; }
.pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; background: #e0e7ff; color: var(--primary); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
.stat { padding: 12px; background: #f1f5f9; border-radius: 6px; }
.stat b { display: block; font-size: 24px; color: var(--primary); }
.stat span { font-size: 12px; color: var(--muted); }
input.search { width: 100%; padding: 10px 12px; border: 1px solid var(--border); border-radius: 6px; font-size: 14px; margin-bottom: 12px; }
@media print {
  header, nav, .no-print, input.search { display: none !important; }
  body { background: #fff; }
  main { padding: 0; max-width: none; }
  .card { border: none; box-shadow: none; padding: 0; page-break-inside: avoid; }
}
`;

const SEARCH_JS = `
function initSearch() {
  var input = document.querySelector('input.search');
  if (!input) return;
  input.addEventListener('input', function() {
    var q = input.value.toLowerCase().trim();
    var rows = document.querySelectorAll('tbody tr');
    rows.forEach(function(r) {
      r.style.display = r.textContent.toLowerCase().indexOf(q) === -1 ? 'none' : '';
    });
  });
}
document.addEventListener('DOMContentLoaded', initSearch);
`;

function layout(opts: {
  title: string;
  generatedAt: string;
  body: string;
  depth: number; // 0 = racine, 1 = sous-dossier
}): string {
  const p = "../".repeat(opts.depth);
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)} — Sauvegarde ${esc(opts.generatedAt)}</title>
<link rel="stylesheet" href="${p}assets/styles.css">
</head>
<body>
<header>
  <h1><a href="${p}index.html" style="color:#fff;text-decoration:none">📦 Sauvegarde statique</a></h1>
  <nav>
    <a href="${p}index.html">Accueil</a>
    <a href="${p}clients/index.html">Clients</a>
    <a href="${p}commandes/index.html">Commandes</a>
    <a href="${p}cartes/index.html">Cartes</a>
    <a href="${p}factures-mutuelle/index.html">Factures mutuelle</a>
  </nav>
</header>
<main>${opts.body}</main>
<script src="${p}assets/app.js"></script>
</body>
</html>`;
}

// -------- Templates --------

function renderHome(data: {
  generatedAt: string;
  counts: { clients: number; commandes: number; cartes: number; factures: number };
}): string {
  const body = `
<div class="card">
  <h2>Version statique de l'application</h2>
  <p class="muted">Sauvegarde figée au <b>${esc(data.generatedAt)}</b>. Toutes les données ci-dessous sont locales — aucune connexion réseau n'est nécessaire.</p>
  <div class="grid" style="margin-top:16px">
    <a class="stat" href="clients/index.html" style="text-decoration:none"><b>${data.counts.clients}</b><span>Clients</span></a>
    <a class="stat" href="commandes/index.html" style="text-decoration:none"><b>${data.counts.commandes}</b><span>Commandes</span></a>
    <a class="stat" href="cartes/index.html" style="text-decoration:none"><b>${data.counts.cartes}</b><span>Cartes d'authenticité</span></a>
    <a class="stat" href="factures-mutuelle/index.html" style="text-decoration:none"><b>${data.counts.factures}</b><span>Factures mutuelle</span></a>
  </div>
</div>
<div class="card">
  <h3>Données brutes</h3>
  <p class="muted">Fichiers JSON complets dans le dossier <code>data/</code>.</p>
  <ul>
    <li><a href="data/clients.json">clients.json</a></li>
    <li><a href="data/commandes.json">commandes.json</a></li>
    <li><a href="data/cartes.json">cartes.json</a></li>
    <li><a href="data/factures-mutuelle.json">factures-mutuelle.json</a></li>
    <li><a href="data/full-backup.json">full-backup.json</a> — export complet toutes tables</li>
  </ul>
</div>`;
  return layout({ title: "Accueil", generatedAt: data.generatedAt, body, depth: 0 });
}

function renderList(opts: {
  title: string;
  generatedAt: string;
  columns: string[];
  rows: Array<{ href: string; cells: string[] }>;
  depth: number;
}): string {
  const body = `
<div class="card">
  <h2>${esc(opts.title)} <span class="pill">${opts.rows.length}</span></h2>
  <input class="search no-print" placeholder="Rechercher…" type="search">
  <table>
    <thead><tr>${opts.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
    <tbody>
      ${opts.rows
        .map(
          (r) =>
            `<tr>${r.cells
              .map(
                (c, i) =>
                  `<td>${i === 0 ? `<a href="${esc(r.href)}">${esc(c)}</a>` : esc(c)}</td>`,
              )
              .join("")}</tr>`,
        )
        .join("")}
    </tbody>
  </table>
</div>`;
  return layout({ title: opts.title, generatedAt: opts.generatedAt, body, depth: opts.depth });
}

function renderClientDetail(
  client: any,
  commandes: any[],
  cartes: any[],
  generatedAt: string,
): string {
  const body = `
<div class="card">
  <h2>${esc(client.nom_complet ?? "Client")}</h2>
  <table>
    <tr><th style="width:200px">Téléphone</th><td>${esc(client.telephone ?? "—")}</td></tr>
    <tr><th>WhatsApp</th><td>${esc(client.whatsapp ?? "—")}</td></tr>
    <tr><th>Adresse</th><td>${esc(client.adresse ?? "—")}</td></tr>
    <tr><th>Date naissance</th><td>${fmtDate(client.date_naissance)}</td></tr>
    <tr><th>Créé le</th><td>${fmtDateTime(client.created_at)}</td></tr>
  </table>

  <h3>Commandes (${commandes.length})</h3>
  <table>
    <thead><tr><th>N°</th><th>Type</th><th>Date</th><th>Total</th></tr></thead>
    <tbody>
    ${
      commandes.length === 0
        ? '<tr><td colspan="4" class="muted">Aucune commande.</td></tr>'
        : commandes
            .map(
              (c) =>
                `<tr><td><a href="../commandes/${esc(c.id)}.html">${esc(c.numero_commande ?? c.id)}</a></td><td>${esc(c.type ?? "")}</td><td>${fmtDate(c.created_at)}</td><td>${fmtMoney(c.total ?? c.prix_total)}</td></tr>`,
            )
            .join("")
    }
    </tbody>
  </table>

  <h3>Cartes d'authenticité (${cartes.length})</h3>
  <table>
    <thead><tr><th>ID</th><th>Type verre</th><th>Émission</th><th>Expiration</th></tr></thead>
    <tbody>
    ${
      cartes.length === 0
        ? '<tr><td colspan="4" class="muted">Aucune carte.</td></tr>'
        : cartes
            .map(
              (c) =>
                `<tr><td><a href="../cartes/${esc(c.id)}.html">${esc(String(c.id).slice(0, 8))}…</a></td><td>${esc(c.type_verre ?? "")}</td><td>${fmtDate(c.date_issue)}</td><td>${fmtDate(c.date_expiration)}</td></tr>`,
            )
            .join("")
    }
    </tbody>
  </table>
</div>`;
  return layout({
    title: `Client — ${client.nom_complet ?? ""}`,
    generatedAt,
    body,
    depth: 1,
  });
}

function renderCommandeDetail(
  commande: any,
  client: any | null,
  generatedAt: string,
): string {
  const body = `
<div class="card">
  <h2>Commande ${esc(commande.numero_commande ?? commande.id)}</h2>
  <table>
    <tr><th style="width:200px">Client</th><td>${client ? `<a href="../clients/${esc(client.id)}.html">${esc(client.nom_complet)}</a>` : "—"}</td></tr>
    <tr><th>Type</th><td>${esc(commande.type ?? "")}</td></tr>
    <tr><th>Date</th><td>${fmtDateTime(commande.created_at)}</td></tr>
    <tr><th>Statut</th><td>${esc(commande.statut ?? "")}</td></tr>
    <tr><th>Total</th><td>${fmtMoney(commande.total ?? commande.prix_total)}</td></tr>
    <tr><th>Avance</th><td>${fmtMoney(commande.avance)}</td></tr>
    <tr><th>Reste</th><td>${fmtMoney(commande.reste)}</td></tr>
    <tr><th>Monture</th><td>${esc(commande.monture_reference ?? commande.monture ?? "—")}</td></tr>
    <tr><th>Verre</th><td>${esc(commande.verre_reference ?? commande.verre ?? "—")}</td></tr>
    <tr><th>Notes</th><td>${esc(commande.notes ?? "—")}</td></tr>
  </table>
  <h3>Données complètes (JSON)</h3>
  <pre style="background:#f1f5f9;padding:12px;border-radius:6px;overflow:auto;font-size:12px">${esc(JSON.stringify(commande, null, 2))}</pre>
</div>`;
  return layout({
    title: `Commande ${commande.numero_commande ?? ""}`,
    generatedAt,
    body,
    depth: 1,
  });
}

function renderCarteDetail(
  carte: any,
  client: any | null,
  commande: any | null,
  generatedAt: string,
): string {
  const body = `
<div class="card">
  <h2>Carte d'authenticité</h2>
  <table>
    <tr><th style="width:200px">Client</th><td>${client ? `<a href="../clients/${esc(client.id)}.html">${esc(client.nom_complet)}</a>` : "—"}</td></tr>
    <tr><th>Commande</th><td>${commande ? `<a href="../commandes/${esc(commande.id)}.html">${esc(commande.numero_commande ?? commande.id)}</a>` : "—"}</td></tr>
    <tr><th>Type verre</th><td>${esc(carte.type_verre ?? "")} ${carte.type_verre_detail ? `— ${esc(carte.type_verre_detail)}` : ""}</td></tr>
    <tr><th>Date émission</th><td>${fmtDate(carte.date_issue)}</td></tr>
    <tr><th>Date expiration</th><td>${fmtDate(carte.date_expiration)}</td></tr>
    <tr><th>DP (mm)</th><td>${esc(carte.dp_mm ?? "—")}</td></tr>
  </table>
  <h3>Correction</h3>
  <table>
    <thead><tr><th>Œil</th><th>Sphère</th><th>Cylindre</th><th>Axe</th><th>Add.</th></tr></thead>
    <tbody>
      <tr><td>OD</td><td>${esc(carte.sphere_od ?? "—")}</td><td>${esc(carte.cylindre_od ?? "—")}</td><td>${esc(carte.axe_od ?? "—")}</td><td>${esc(carte.add_od ?? "—")}</td></tr>
      <tr><td>OG</td><td>${esc(carte.sphere_og ?? "—")}</td><td>${esc(carte.cylindre_og ?? "—")}</td><td>${esc(carte.axe_og ?? "—")}</td><td>${esc(carte.add_og ?? "—")}</td></tr>
    </tbody>
  </table>
</div>`;
  return layout({ title: `Carte`, generatedAt, body, depth: 1 });
}

function renderFactureDetail(
  facture: any,
  client: any | null,
  generatedAt: string,
): string {
  const body = `
<div class="card">
  <h2>Facture mutuelle ${esc(facture.numero ?? facture.id)}</h2>
  <table>
    <tr><th style="width:200px">Client</th><td>${client ? `<a href="../clients/${esc(client.id)}.html">${esc(client.nom_complet)}</a>` : "—"}</td></tr>
    <tr><th>Mutuelle</th><td>${esc(facture.mutuelle_nom ?? facture.mutuelle_id ?? "—")}</td></tr>
    <tr><th>Date</th><td>${fmtDate(facture.date_facture ?? facture.created_at)}</td></tr>
    <tr><th>Statut</th><td>${esc(facture.statut ?? "")}</td></tr>
    <tr><th>Montant total</th><td>${fmtMoney(facture.montant_total ?? facture.total)}</td></tr>
    <tr><th>Montant mutuelle</th><td>${fmtMoney(facture.montant_mutuelle)}</td></tr>
    <tr><th>Reste client</th><td>${fmtMoney(facture.montant_client)}</td></tr>
  </table>
  <h3>Données complètes (JSON)</h3>
  <pre style="background:#f1f5f9;padding:12px;border-radius:6px;overflow:auto;font-size:12px">${esc(JSON.stringify(facture, null, 2))}</pre>
</div>`;
  return layout({
    title: `Facture ${facture.numero ?? ""}`,
    generatedAt,
    body,
    depth: 1,
  });
}

// -------- Générateur principal --------

export type StaticBackupResult = {
  filename: string;
  base64: string;
  sizeBytes: number;
  counts: { clients: number; commandes: number; cartes: number; factures: number };
};

async function safeSelect(sb: Sb, table: string, select = "*"): Promise<any[]> {
  const { data, error } = await selectAllChunked(sb, table, select);
  if (error) return [];
  return data as any[];
}

export async function buildStaticBackup(sb: Sb): Promise<StaticBackupResult> {
  const zip = new JSZip();
  const now = new Date();
  const generatedAt = now.toLocaleString("fr-FR");
  const ts = now.toISOString().replace(/[:.]/g, "-").slice(0, 16);

  // 1. Charge les entités principales en parallèle
  // Séquentiel (et par tranches) pour limiter le pic mémoire
  const clients = await safeSelect(sb, "clients");
  const commandes = await safeSelect(sb, "commandes");
  const cartes = await safeSelect(sb, "cartes");
  const factures = await safeSelect(sb, "demandes_mutuelles");

  const counts = {
    clients: clients.length,
    commandes: commandes.length,
    cartes: cartes.length,
    factures: factures.length,
  };

  const clientById = new Map(clients.map((c) => [c.id, c]));
  const commandeById = new Map(commandes.map((c) => [c.id, c]));

  const commandesByClient = new Map<string, any[]>();
  for (const c of commandes) {
    const arr = commandesByClient.get(c.client_id) ?? [];
    arr.push(c);
    commandesByClient.set(c.client_id, arr);
  }
  const cartesByClient = new Map<string, any[]>();
  for (const c of cartes) {
    const arr = cartesByClient.get(c.client_id) ?? [];
    arr.push(c);
    cartesByClient.set(c.client_id, arr);
  }

  // 2. Assets
  zip.file("assets/styles.css", STYLES);
  zip.file("assets/app.js", SEARCH_JS);

  // 3. Index
  zip.file("index.html", renderHome({ generatedAt, counts }));

  // 4. Data JSON dumps
  zip.file("data/clients.json", JSON.stringify(clients, null, 2));
  zip.file("data/commandes.json", JSON.stringify(commandes, null, 2));
  zip.file("data/cartes.json", JSON.stringify(cartes, null, 2));
  zip.file("data/factures-mutuelle.json", JSON.stringify(factures, null, 2));

  // Export complet toutes tables (réutilise le générateur existant)
  try {
    const full = await generateBackup(sb);
    zip.file("data/full-backup.json", full.jsonContent);
    zip.file("data/full-backup.sql", full.sqlContent);
  } catch {
    // silencieux — les JSON spécifiques suffisent
  }

  // 5. Clients
  zip.file(
    "clients/index.html",
    renderList({
      title: "Clients",
      generatedAt,
      depth: 1,
      columns: ["Nom", "Téléphone", "Commandes", "Cartes"],
      rows: clients.map((c) => ({
        href: `${c.id}.html`,
        cells: [
          c.nom_complet ?? "—",
          c.telephone ?? "—",
          String((commandesByClient.get(c.id) ?? []).length),
          String((cartesByClient.get(c.id) ?? []).length),
        ],
      })),
    }),
  );
  for (const c of clients) {
    zip.file(
      `clients/${c.id}.html`,
      renderClientDetail(
        c,
        commandesByClient.get(c.id) ?? [],
        cartesByClient.get(c.id) ?? [],
        generatedAt,
      ),
    );
  }

  // 6. Commandes
  zip.file(
    "commandes/index.html",
    renderList({
      title: "Commandes",
      generatedAt,
      depth: 1,
      columns: ["N°", "Client", "Type", "Date", "Total"],
      rows: commandes.map((c) => ({
        href: `${c.id}.html`,
        cells: [
          c.numero_commande ?? String(c.id).slice(0, 8),
          clientById.get(c.client_id)?.nom_complet ?? "—",
          c.type ?? "",
          fmtDate(c.created_at),
          fmtMoney(c.total ?? c.prix_total),
        ],
      })),
    }),
  );
  for (const c of commandes) {
    zip.file(
      `commandes/${c.id}.html`,
      renderCommandeDetail(c, clientById.get(c.client_id) ?? null, generatedAt),
    );
  }

  // 7. Cartes
  zip.file(
    "cartes/index.html",
    renderList({
      title: "Cartes d'authenticité",
      generatedAt,
      depth: 1,
      columns: ["ID", "Client", "Type", "Émission", "Expiration"],
      rows: cartes.map((c) => ({
        href: `${c.id}.html`,
        cells: [
          String(c.id).slice(0, 8) + "…",
          clientById.get(c.client_id)?.nom_complet ?? "—",
          c.type_verre ?? "",
          fmtDate(c.date_issue),
          fmtDate(c.date_expiration),
        ],
      })),
    }),
  );
  for (const c of cartes) {
    zip.file(
      `cartes/${c.id}.html`,
      renderCarteDetail(
        c,
        clientById.get(c.client_id) ?? null,
        commandeById.get(c.commande_id) ?? null,
        generatedAt,
      ),
    );
  }

  // 8. Factures mutuelle
  zip.file(
    "factures-mutuelle/index.html",
    renderList({
      title: "Factures mutuelle",
      generatedAt,
      depth: 1,
      columns: ["N°", "Client", "Date", "Statut", "Total"],
      rows: factures.map((f) => ({
        href: `${f.id}.html`,
        cells: [
          f.numero ?? String(f.id).slice(0, 8),
          clientById.get(f.client_id)?.nom_complet ?? "—",
          fmtDate(f.date_facture ?? f.created_at),
          f.statut ?? "",
          fmtMoney(f.montant_total ?? f.total),
        ],
      })),
    }),
  );
  for (const f of factures) {
    zip.file(
      `factures-mutuelle/${f.id}.html`,
      renderFactureDetail(f, clientById.get(f.client_id) ?? null, generatedAt),
    );
  }

  // 9. README
  zip.file(
    "README.txt",
    `Sauvegarde statique OptiGestion
Générée le : ${generatedAt}

Ce dossier contient une version statique navigable de l'application.
Ouvrez index.html dans n'importe quel navigateur (double-clic).
Toutes les données sont locales — aucune connexion réseau requise.

Contenu :
- index.html        Accueil
- assets/           Styles et script de recherche
- data/             JSON complets (clients, commandes, cartes, factures + backup)
- clients/          Fiches clients
- commandes/        Détails de chaque commande
- cartes/           Cartes d'authenticité
- factures-mutuelle/ Factures mutuelle

Statistiques :
- ${counts.clients} clients
- ${counts.commandes} commandes
- ${counts.cartes} cartes
- ${counts.factures} factures mutuelle
`,
  );

  // 10. Compression
  const blob = await zip.generateAsync({
    type: "base64",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const sizeBytes = Math.floor((blob.length * 3) / 4);
  const filename = `version-statique-${ts}.zip`;

  return { filename, base64: blob, sizeBytes, counts };
}
