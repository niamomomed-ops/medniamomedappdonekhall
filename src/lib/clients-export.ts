// Export de la liste des clients : CSV complet + fichier contacts pour téléphone.

export type ExportClient = {
  nom_complet: string;
  date_naissance?: string | null;
  email?: string | null;
  telephone?: string | null;
  adresse?: string | null;
  cin?: string | null;
  mutuelle?: string | null;
  mutuelle_autre?: string | null;
  created_at?: string | null;
};

function csvCell(v: string | number | null | undefined) {
  const s = String(v ?? "");
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function download(content: string, filename: string, mime: string) {
  const blob = new Blob(["\ufeff" + content], { type: `${mime};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const today = () => new Date().toISOString().slice(0, 10);

/** Normalise un numéro : garde chiffres et « + », garantit le préfixe « + ». */
function normalizePhone(tel: string | null | undefined) {
  const raw = String(tel ?? "").replace(/[^\d+]/g, "");
  if (!raw) return "";
  return raw.startsWith("+") ? raw : `+${raw}`;
}

/** Nom de contact : « Nom complet - client ». */
export function contactName(nomComplet: string | null | undefined) {
  return `${(nomComplet ?? "").trim()} - client`.trim();
}

/** Export CSV complet de tous les clients. */
export function exportClientsCsv(list: ExportClient[]) {
  const header = [
    "Nom complet",
    "Date de naissance",
    "Téléphone",
    "Email",
    "Adresse",
    "CIN",
    "Mutuelle",
    "Créé le",
  ];
  const lines = [header.join(";")];
  for (const c of list) {
    const mutuelle = c.mutuelle === "Autre" ? c.mutuelle_autre || "Autre" : c.mutuelle || "";
    lines.push(
      [
        c.nom_complet ?? "",
        c.date_naissance ?? "",
        c.telephone ? `="${normalizePhone(c.telephone)}"` : "",
        c.email ?? "",
        c.adresse ?? "",
        c.cin ?? "",
        mutuelle,
        c.created_at ? String(c.created_at).slice(0, 10) : "",
      ]
        .map(csvCell)
        .join(";"),
    );
  }
  download(lines.join("\n"), `clients-${today()}.csv`, "text/csv");
}

/**
 * Export contacts pour téléphone : CSV « Name, Phone » compatible
 * Google Contacts / import répertoire. Nom = « Nom complet - client ».
 */
export function exportClientsPhoneCsv(list: ExportClient[]) {
  const rows = list.filter((c) => (c.telephone ?? "").trim().length > 0);
  const lines = ["Name,Phone 1 - Type,Phone 1 - Value"];
  for (const c of rows) {
    lines.push(
      [contactName(c.nom_complet), "Mobile", normalizePhone(c.telephone)]
        .map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v))
        .join(","),
    );
  }
  download(lines.join("\n"), `contacts-clients-${today()}.csv`, "text/csv");
}

/** Export contacts au format vCard (.vcf) — importable directement sur mobile. */
export function exportClientsVcf(list: ExportClient[]) {
  const rows = list.filter((c) => (c.telephone ?? "").trim().length > 0);
  const cards = rows.map((c) => {
    const name = contactName(c.nom_complet);
    return [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `N:${name};;;;`,
      `FN:${name}`,
      `TEL;TYPE=CELL:${normalizePhone(c.telephone)}`,
      "END:VCARD",
    ].join("\r\n");
  });
  download(cards.join("\r\n") + "\r\n", `contacts-clients-${today()}.vcf`, "text/vcard");
}
