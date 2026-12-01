import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type SortDir = "asc" | "desc";
export type ColumnSort<K extends string = string> = { key: K; dir: SortDir } | null;

export function toggleColumnSort<K extends string>(
  current: ColumnSort<K>,
  key: K,
): ColumnSort<K> {
  if (!current || current.key !== key) return { key, dir: "asc" };
  if (current.dir === "asc") return { key, dir: "desc" };
  return null;
}

export function compareValues(a: unknown, b: unknown): number {
  const aNil = a === null || a === undefined || a === "";
  const bNil = b === null || b === undefined || b === "";
  if (aNil && bNil) return 0;
  if (aNil) return 1;
  if (bNil) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  const as = String(a);
  const bs = String(b);
  const an = Number(as);
  const bn = Number(bs);
  if (!Number.isNaN(an) && !Number.isNaN(bn) && as !== "" && bs !== "") {
    return an - bn;
  }
  return as.localeCompare(bs, "fr", { sensitivity: "base", numeric: true });
}

export function sortByColumn<T, K extends string>(
  rows: T[],
  sort: ColumnSort<K>,
  getValue: (row: T, key: K) => unknown,
): T[] {
  if (!sort) return rows;
  const dirMul = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => dirMul * compareValues(getValue(a, sort.key), getValue(b, sort.key)));
}

export function SortableTableHead<K extends string>({
  sortKey,
  currentSort,
  onSortChange,
  align = "left",
  className,
  children,
}: {
  sortKey: K;
  currentSort: ColumnSort<K>;
  onSortChange: (next: ColumnSort<K>) => void;
  align?: "left" | "right";
  className?: string;
  children: React.ReactNode;
}) {
  const active = currentSort?.key === sortKey;
  const dir = active ? currentSort!.dir : null;
  return (
    <TableHead
      className={cn(align === "right" && "text-right", "select-none", className)}
    >
      <button
        type="button"
        onClick={() => onSortChange(toggleColumnSort(currentSort, sortKey))}
        className={cn(
          "inline-flex items-center gap-1 rounded hover:text-foreground",
          active ? "text-foreground" : "text-muted-foreground",
          align === "right" && "ml-auto",
        )}
        title="Trier"
      >
        <span>{children}</span>
        {dir === "asc" ? (
          <ArrowUp className="h-3.5 w-3.5" />
        ) : dir === "desc" ? (
          <ArrowDown className="h-3.5 w-3.5" />
        ) : (
          <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />
        )}
      </button>
    </TableHead>
  );
}