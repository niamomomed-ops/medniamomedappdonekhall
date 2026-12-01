// Server-only : génération + livraison des sauvegardes.
// Ne jamais importer ce fichier depuis le code client.

type Sb = any;

const CHUNK_SIZE = 1000;

/** Lit une table par tranches de 1000 lignes (évite les pics mémoire / CPU). */
export async function selectAllChunked(
  sb: Sb,
  table: string,
  select = "*",
): Promise<{ data: Record<string, unknown>[]; error: { message: string } | null }> {
  const out: Record<string, unknown>[] = [];
  let ordered = true;
  for (let from = 0; ; from += CHUNK_SIZE) {
    let q = sb.from(table).select(select).range(from, from + CHUNK_SIZE - 1);
    if (ordered) q = q.order("id", { ascending: true });
    let { data, error } = await q;
    if (error && ordered && from === 0) {
      // Table sans colonne "id" : on réessaie sans tri
      ordered = false;
      ({ data, error } = await sb.from(table).select(select).range(0, CHUNK_SIZE - 1));
    }
    if (error) return { data: out, error };
    const rows = (data ?? []) as Record<string, unknown>[];
    for (const r of rows) out.push(r);
    if (rows.length < CHUNK_SIZE) break;
  }
  return { data: out, error: null };
}

const STATIC_TABLES = [
  "entreprise",
  "entreprise_profils",
  "personnel",
  "clients",
  "client_felicitations",
  "client_versements",
  "fournisseurs",
  "caisses",
  "prescriptions",
  "correction_annexes",
  "commandes",
  "order_history",
  "versements",
  "transactions",
  "progressive_measurements",
  "factures",
  "demandes_mutuelles",
  "demande_mutuelle_history",
  "demande_mutuelle_commandes",
  "dettes",
  "notifications",
  "notification_reads",
  "backup_settings",
  "backup_runs",
] as const;

const EXCLUDED_TABLES = new Set<string>([
  // jamais sauvegardés
  "schema_migrations",
  "addon_schedule_logs",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function inferType(values: unknown[]): string {
  let sawInt = false;
  let sawFloat = false;
  let candidate: string | null = null;
  for (const v of values) {
    if (v === null || v === undefined) continue;
    if (typeof v === "boolean") return "boolean";
    if (typeof v === "number") {
      if (Number.isInteger(v)) sawInt = true;
      else sawFloat = true;
      continue;
    }
    if (typeof v === "object") return "jsonb";
    if (typeof v === "string") {
      let t: string;
      if (UUID_RE.test(v)) t = "uuid";
      else if (ISO_TS_RE.test(v)) t = "timestamptz";
      else if (ISO_DATE_RE.test(v)) t = "date";
      else t = "text";
      if (candidate === null) candidate = t;
      else if (candidate !== t) candidate = "text";
    }
  }
  if (sawFloat) return "numeric";
  if (sawInt) return "bigint";
  return candidate ?? "text";
}

function sqlLiteral(v: unknown, type: string): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return String(v);
  if (typeof v === "object") {
    return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
  }
  const s = String(v).replace(/'/g, "''");
  if (type === "uuid") return `'${s}'::uuid`;
  if (type === "timestamptz") return `'${s}'::timestamptz`;
  if (type === "date") return `'${s}'::date`;
  if (type === "jsonb") return `'${s}'::jsonb`;
  return `'${s}'`;
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export async function getTableList(sb: Sb): Promise<string[]> {
  try {
    const { data, error } = await sb.rpc("list_public_tables");
    if (!error && Array.isArray(data) && data.length > 0) {
      const names = (data as any[])
        .map((r) => (typeof r === "string" ? r : r?.list_public_tables ?? r?.tablename))
        .filter((n: any): n is string => typeof n === "string" && !EXCLUDED_TABLES.has(n));
      if (names.length > 0) return names;
    }
  } catch {
    // ignore
  }
  return [...STATIC_TABLES];
}

export type BackupOutput = {
  jsonContent: string;
  sqlContent: string;
  totalRows: number;
  errors: string[];
};

function buildTableSql(table: string, rows: Record<string, unknown>[]): string {
  const colSet = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) colSet.add(k);
  const cols = Array.from(colSet);
  if (cols.length === 0) return `-- Table ${table} : vide\n\n`;

  const types: Record<string, string> = {};
  for (const c of cols) types[c] = inferType(rows.map((r) => r[c]));

  const hasId = cols.includes("id");
  const colDefs = cols.map((c) => {
    const t = types[c];
    const def = `${quoteIdent(c)} ${t}`;
    if (c === "id") {
      if (t === "uuid") return `${def} PRIMARY KEY DEFAULT gen_random_uuid()`;
      return `${def} PRIMARY KEY`;
    }
    return def;
  });

  let out = `-- Table: ${table} (${rows.length} lignes)\n`;
  out += `CREATE TABLE IF NOT EXISTS ${quoteIdent(table)} (\n  ${colDefs.join(",\n  ")}\n);\n`;

  const colList = cols.map(quoteIdent).join(", ");
  const conflict = hasId ? ` ON CONFLICT (id) DO NOTHING` : ``;
  const parts: string[] = [];
  for (const row of rows) {
    const vals = cols.map((c) => sqlLiteral(row[c], types[c])).join(", ");
    parts.push(`INSERT INTO ${quoteIdent(table)} (${colList}) VALUES (${vals})${conflict};\n`);
  }
  return out + parts.join("") + "\n";
}

export async function generateBackup(
  sb: Sb,
  formats: string[] = ["json", "sql"],
): Promise<BackupOutput> {
  const wantJson = formats.includes("json");
  const wantSql = formats.includes("sql");
  const tables = await getTableList(sb);
  const errors: string[] = [];
  let totalRows = 0;
  const exportedAt = new Date().toISOString();

  const jsonParts: string[] = [];
  const sqlParts: string[] = [
    [
      `-- OptiGestion SQL Backup`,
      `-- Généré le ${exportedAt}`,
      `--`,
      `CREATE EXTENSION IF NOT EXISTS pgcrypto;`,
      ``,
      `BEGIN;`,
      ``,
    ].join("\n") + "\n",
  ];

  for (const table of tables) {
    const { data, error } = await selectAllChunked(sb, table);
    if (error) {
      errors.push(`${table}: ${error.message}`);
      if (wantJson) jsonParts.push(`${JSON.stringify(table)}:[]`);
      if (wantSql) sqlParts.push(`-- Table ${table} : erreur de lecture (${error.message})\n\n`);
      continue;
    }
    totalRows += data.length;
    if (wantJson) jsonParts.push(`${JSON.stringify(table)}:${JSON.stringify(data)}`);
    if (wantSql) sqlParts.push(buildTableSql(table, data));
  }

  sqlParts.push(`COMMIT;\n`);
  if (errors.length) {
    sqlParts.push(`\n-- Erreurs :\n` + errors.map((e) => `-- ${e}`).join("\n") + `\n`);
  }

  const jsonContent = wantJson
    ? `{"export_version":"1.0","exported_at":${JSON.stringify(exportedAt)},"tables":{${jsonParts.join(",")}}}`
    : "";
  const sqlContent = wantSql ? sqlParts.join("") : "";

  return { jsonContent, sqlContent, totalRows, errors };
}

// ------- Livraison -------

type Attachment = { filename: string; content: string; mime: string };

function toBase64(s: string): string {
  // Node + Workers : Buffer disponible via nodejs_compat
  return Buffer.from(s, "utf8").toString("base64");
}

async function sendEmailResend(
  recipients: string[],
  baseName: string,
  attachments: Attachment[],
  opts: { apiKey?: string | null; from?: string | null },
) {
  // Priorité 1 : clé Resend configurée dans les réglages → appel direct api.resend.com (pas de gateway Lovable)
  const directKey = opts.apiKey?.trim();
  const from =
    opts.from?.trim() ||
    process.env.BACKUP_EMAIL_FROM ||
    "OptiGestion <onboarding@resend.dev>";
  const body = {
    from,
    to: recipients,
    subject: `Sauvegarde OptiGestion — ${baseName}`,
    html: `<p>Sauvegarde automatique OptiGestion (${baseName}).</p><p>Voir pièces jointes.</p>`,
    attachments: attachments.map((a) => ({
      filename: a.filename,
      content: toBase64(a.content),
    })),
  };

  if (directKey) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${directKey}`,
      },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
    return;
  }

  // Repli : gateway Lovable (connecteur Resend lié au projet)
  const lov = process.env.LOVABLE_API_KEY;
  const key = process.env.RESEND_API_KEY;
  if (!lov || !key) {
    throw new Error(
      "Aucune clé Resend configurée (renseignez-la dans Sauvegardes, ou liez le connecteur Resend).",
    );
  }
  const r = await fetch("https://connector-gateway.lovable.dev/resend/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${lov}`,
      "X-Connection-Api-Key": key,
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
}

async function uploadToDrive(folderId: string, attachments: Attachment[]) {
  const lov = process.env.LOVABLE_API_KEY;
  const key = process.env.GOOGLE_DRIVE_API_KEY;
  if (!lov || !key) {
    throw new Error("Connecteur Google Drive non lié (GOOGLE_DRIVE_API_KEY manquant)");
  }
  for (const a of attachments) {
    const boundary = "----optigestion" + Math.random().toString(36).slice(2);
    const meta = { name: a.filename, parents: [folderId] };
    const body =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      JSON.stringify(meta) +
      `\r\n--${boundary}\r\n` +
      `Content-Type: ${a.mime}\r\n\r\n` +
      a.content +
      `\r\n--${boundary}--\r\n`;
    const r = await fetch(
      "https://connector-gateway.lovable.dev/google_drive/upload/drive/v3/files?uploadType=multipart",
      {
        method: "POST",
        headers: {
          "Content-Type": `multipart/related; boundary=${boundary}`,
          Authorization: `Bearer ${lov}`,
          "X-Connection-Api-Key": key,
        },
        body,
      },
    );
    if (!r.ok) {
      throw new Error(`Drive ${r.status}: ${await r.text()}`);
    }
  }
}

export async function runBackup(
  sb: Sb,
  params: { trigger: string },
): Promise<{
  ok: boolean;
  status: "success" | "partial" | "failed";
  totalRows: number;
  error: string | null;
  runId: string | null;
}> {
  // Charge config
  const { data: settings } = await sb
    .from("backup_settings")
    .select("*")
    .eq("id", "singleton")
    .maybeSingle();

  // Vérifie si le déclencheur est activé (sauf "manual" qui est toujours autorisé)
  const triggerEnabled =
    params.trigger === "manual" ||
    (params.trigger === "daily" && !!settings?.daily_enabled) ||
    (params.trigger === "weekly" && !!settings?.weekly_enabled) ||
    (params.trigger === "monthly" && !!settings?.monthly_enabled) ||
    (params.trigger === "caisse_close" && !!settings?.on_caisse_close) ||
    (params.trigger === "caisse_open" && !!settings?.on_caisse_open);

  if (!triggerEnabled) {
    return { ok: true, status: "success" as const, totalRows: 0, error: "disabled", runId: null };
  }

  // Ouverture de caisse : une seule sauvegarde automatique par journée
  // (heure Maroc = UTC). L'envoi manuel ("manual") n'est pas limité.
  if (params.trigger === "caisse_open") {
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const { data: already } = await sb
      .from("backup_runs")
      .select("id")
      .eq("trigger", "caisse_open")
      .gte("started_at", dayStart.toISOString())
      .limit(1);
    if ((already ?? []).length > 0) {
      return { ok: true, status: "success" as const, totalRows: 0, error: "already_today", runId: null };
    }
  }

  const formats: string[] =
    Array.isArray(settings?.formats) && settings.formats.length > 0
      ? settings.formats
      : ["json", "sql"];

  const destinations: string[] = [];
  if (settings?.email_enabled && Array.isArray(settings?.email_recipients) && settings.email_recipients.length > 0) {
    destinations.push("email");
  }
  if (settings?.drive_enabled && settings?.drive_folder_id) {
    destinations.push("drive");
  }

  const { data: run } = await sb
    .from("backup_runs")
    .insert({
      trigger: params.trigger,
      destinations,
      formats,
      status: "running",
    })
    .select("id")
    .single();

  let status: "success" | "partial" | "failed" = "success";
  let totalRows = 0;
  let error: string | null = null;

  try {
    const out = await generateBackup(sb, formats);
    totalRows = out.totalRows;

    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const baseName = `optigestion_${ts}`;
    const attachments: Attachment[] = [];
    if (formats.includes("json")) {
      attachments.push({ filename: `${baseName}.json`, content: out.jsonContent, mime: "application/json" });
    }
    if (formats.includes("sql")) {
      attachments.push({ filename: `${baseName}.sql`, content: out.sqlContent, mime: "application/sql" });
    }

    const errs: string[] = [];

    if (destinations.includes("email")) {
      try {
        await sendEmailResend(
          settings.email_recipients as string[],
          baseName,
          attachments,
          {
            apiKey: (settings as any)?.resend_api_key ?? null,
            from: (settings as any)?.resend_from ?? null,
          },
        );
      } catch (e: any) {
        errs.push(`email: ${e?.message ?? e}`);
      }
    }
    if (destinations.includes("drive")) {
      try {
        await uploadToDrive(settings.drive_folder_id as string, attachments);
      } catch (e: any) {
        errs.push(`drive: ${e?.message ?? e}`);
      }
    }

    if (errs.length > 0) {
      status = destinations.length > errs.length ? "partial" : "failed";
      error = errs.join(" | ");
    }
    if (out.errors.length > 0) {
      const tablesErr = `tables: ${out.errors.join("; ")}`;
      error = error ? `${error} | ${tablesErr}` : tablesErr;
      if (status === "success") status = "partial";
    }
  } catch (e: any) {
    status = "failed";
    error = e?.message ?? String(e);
  }

  if (run?.id) {
    await sb
      .from("backup_runs")
      .update({
        status,
        total_rows: totalRows,
        error,
        ended_at: new Date().toISOString(),
      })
      .eq("id", run.id);
  }

  return { ok: status !== "failed", status, totalRows, error, runId: run?.id ?? null };
}
