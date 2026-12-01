/**
 * Force-download a remote file (e.g. Supabase signed URL) as a blob.
 * The HTML `download` attribute is ignored for cross-origin URLs, so we
 * fetch the content and trigger an anchor click on a blob: URL instead.
 */
export async function downloadUrlAsFile(url: string, filename?: string) {
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) throw new Error(`Téléchargement échoué (${res.status})`);
  const blob = await res.blob();
  const name = filename || inferFilenameFromUrl(url) || "justificatif";
  const objUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
  }
}

function inferFilenameFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").filter(Boolean).pop();
    return last ? decodeURIComponent(last) : null;
  } catch {
    return null;
  }
}
