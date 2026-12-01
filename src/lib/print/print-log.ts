// Simple localStorage-based print activity log. Records each print attempt
// with the document kind, target route (agent / QZ / browser fallback),
// timestamp and outcome. Used by the print settings page.

const KEY = "print.log.v1";
const MAX = 200;

export type PrintLogEntry = {
  id: string;
  ts: number;
  kind: string;
  via: "agent" | "qz" | "browser";
  status: "success" | "error";
  printer?: string | null;
  message?: string | null;
};

function read(): PrintLogEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as PrintLogEntry[]) : [];
  } catch {
    return [];
  }
}

function write(entries: PrintLogEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(entries.slice(0, MAX)));
    window.dispatchEvent(new CustomEvent("print-log:changed"));
  } catch {
    /* noop */
  }
}

export function getPrintLog(): PrintLogEntry[] {
  return read();
}

export function appendPrintLog(entry: Omit<PrintLogEntry, "id" | "ts">): void {
  const list = read();
  list.unshift({
    ...entry,
    id: Math.random().toString(36).slice(2) + Date.now().toString(36),
    ts: Date.now(),
  });
  write(list);
}

export function clearPrintLog(): void {
  write([]);
}

export function subscribePrintLog(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb();
  window.addEventListener("print-log:changed", handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener("print-log:changed", handler);
    window.removeEventListener("storage", handler);
  };
}