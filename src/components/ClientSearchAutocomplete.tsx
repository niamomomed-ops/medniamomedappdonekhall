import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type ClientSuggestion = { label: string; sub?: string | null };

function normalize(s: string): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Champ de recherche client réutilisable avec autocomplétion.
 * Les suggestions sont construites à partir des données déjà chargées par la page.
 */
export function ClientSearchAutocomplete({
  value,
  onChange,
  suggestions,
  placeholder = "Rechercher un client…",
  className,
  inputClassName,
  showIcon = true,
  maxItems = 8,
}: {
  value: string;
  onChange: (v: string) => void;
  suggestions: ClientSuggestion[];
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  showIcon?: boolean;
  maxItems?: number;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const matches = useMemo(() => {
    const q = normalize(value.trim());
    if (q.length < 1) return [];
    const seen = new Set<string>();
    const out: ClientSuggestion[] = [];
    for (const s of suggestions) {
      const label = (s.label ?? "").trim();
      if (!label || label === "—") continue;
      const key = normalize(label) + "|" + normalize(s.sub ?? "");
      if (seen.has(key)) continue;
      if (!normalize(label).includes(q) && !normalize(s.sub ?? "").includes(q)) continue;
      seen.add(key);
      out.push({ label, sub: s.sub ?? null });
      if (out.length >= maxItems) break;
    }
    return out;
  }, [suggestions, value, maxItems]);

  useEffect(() => setActive(0), [value]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const pick = (s: ClientSuggestion) => {
    onChange(s.label);
    setOpen(false);
  };

  const visible = open && matches.length > 0;

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      {showIcon && (
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      )}
      <Input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!visible) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % matches.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i - 1 + matches.length) % matches.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            const s = matches[active];
            if (s) pick(s);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        className={cn(
          "bg-white dark:bg-white",
          showIcon && "pl-9",
          value && "pr-8",
          inputClassName,
        )}
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange("");
            setOpen(false);
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"
          aria-label="Effacer"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {visible && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-auto rounded-md border border-border bg-popover p-1 shadow-lg">
          {matches.map((s, i) => (
            <button
              key={`${s.label}-${s.sub ?? ""}-${i}`}
              type="button"
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(s)}
              className={cn(
                "flex w-full items-center justify-between gap-3 rounded-sm px-2 py-2 text-left text-sm",
                i === active ? "bg-accent text-accent-foreground" : "hover:bg-muted",
              )}
            >
              <span className="truncate font-medium">{s.label}</span>
              {s.sub && (
                <span className="shrink-0 text-xs text-muted-foreground">{s.sub}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
