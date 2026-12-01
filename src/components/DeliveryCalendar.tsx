import { useMemo, useState, useEffect } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X, PartyPopper } from "lucide-react";

// Jours fériés Maroc (fixes + Islamiques approximés)
const MA_HOLIDAYS: Record<string, string> = {
  // Fêtes nationales fixes
  "01-01": "Jour de l'An",
  "01-11": "Manifeste de l'Indépendance",
  "05-01": "Fête du Travail",
  "07-30": "Fête du Trône",
  "08-14": "Récupération Oued Ed-Dahab",
  "08-20": "Révolution du Roi et du Peuple",
  "08-21": "Fête de la Jeunesse",
  "11-06": "Marche Verte",
  "11-18": "Fête de l'Indépendance",
  // Fêtes religieuses 2026 (approximatives, basées sur calendrier lunaire)
  "2026-03-20": "Aïd al-Fitr",
  "2026-03-21": "Aïd al-Fitr (2e jour)",
  "2026-05-27": "Aïd al-Adha",
  "2026-05-28": "Aïd al-Adha (2e jour)",
  "2026-06-17": "Premier Moharram",
  "2026-08-26": "Aïd al-Mawlid",
};

function holidayLabel(iso: string): string | null {
  return MA_HOLIDAYS[iso] ?? MA_HOLIDAYS[iso.slice(5)] ?? null;
}

type DayCount = { iso: string; count: number };

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];
const MONTHS_SHORT = [
  "janv.", "févr.", "mars", "avr.", "mai", "juin",
  "juil.", "août", "sept.", "oct.", "nov.", "déc.",
];

const pad = (n: number) => String(n).padStart(2, "0");
const toISO = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const todayISO = () => toISO(new Date());

// Monday of the week containing d
function startOfWeek(d: Date) {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (out.getDay() + 6) % 7;
  out.setDate(out.getDate() - offset);
  return out;
}

export function DeliveryCalendar({
  items,
  onPick,
  excludeStatuses = ["livree"],
  defaultOpen = false,
  embedded = false,
  weeks = 1,
  title = "Calendrier livraisons",
  shortTitle = "Livraisons",
  storageKey = "delivery-cal-open",
  countsMap,
  allowPastPick = false,
  countLabel = "commande(s) à livrer",
}: {
  items?: { date_livraison: string | null; status: string }[];
  onPick: (iso: string) => void;
  excludeStatuses?: string[];
  defaultOpen?: boolean;
  embedded?: boolean;
  weeks?: 1 | 2;
  title?: string;
  shortTitle?: string;
  storageKey?: string;
  countsMap?: Record<string, number> | Map<string, number>;
  allowPastPick?: boolean;
  countLabel?: string;
}) {
  const [open, setOpen] = useState(defaultOpen || embedded);
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeek(new Date()));

  useEffect(() => {
    if (embedded) return;
    if (typeof window === "undefined") return;
    const v = sessionStorage.getItem(storageKey);
    if (v != null) setOpen(v === "1");
  }, [embedded, storageKey]);
  useEffect(() => {
    if (embedded) return;
    if (typeof window !== "undefined")
      sessionStorage.setItem(storageKey, open ? "1" : "0");
  }, [open, embedded, storageKey]);

  const today = todayISO();
  const todayHoliday = holidayLabel(today);
  const tomorrowISO = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toISO(d);
  })();
  const tomorrowHoliday = holidayLabel(tomorrowISO);
  const noticeLabel = todayHoliday
    ? `Aujourd'hui férié : ${todayHoliday}`
    : tomorrowHoliday
      ? `Demain férié : ${tomorrowHoliday}`
      : null;
  const daysCount = weeks * 7;

  const counts = useMemo(() => {
    if (countsMap) {
      if (countsMap instanceof Map) return countsMap;
      const m = new Map<string, number>();
      for (const [k, v] of Object.entries(countsMap)) m.set(k, v);
      return m;
    }
    const map = new Map<string, number>();
    const exclude = new Set(excludeStatuses);
    for (const c of items ?? []) {
      if (!c.date_livraison) continue;
      if (exclude.has(c.status)) continue;
      const key = c.date_livraison.slice(0, 10);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [items, excludeStatuses, countsMap]);

  const totalUpcoming = useMemo(() => {
    let n = 0;
    counts.forEach((v, k) => {
      if (k >= today) n += v;
    });
    return n;
  }, [counts, today]);

  const days = useMemo<DayCount[]>(() => {
    const cells: DayCount[] = [];
    for (let i = 0; i < daysCount; i++) {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      const iso = toISO(d);
      cells.push({ iso, count: counts.get(iso) ?? 0 });
    }
    return cells;
  }, [weekStart, counts, daysCount]);

  const prevWeek = () => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() - daysCount);
    setWeekStart(d);
  };
  const nextWeek = () => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + daysCount);
    setWeekStart(d);
  };
  const goToday = () => setWeekStart(startOfWeek(new Date()));

  const weekLabel = (() => {
    const end = new Date(weekStart);
    end.setDate(end.getDate() + daysCount - 1);
    const sameMonth = weekStart.getMonth() === end.getMonth();
    if (sameMonth) {
      return `${weekStart.getDate()} – ${end.getDate()} ${MONTHS_SHORT[end.getMonth()]} ${end.getFullYear()}`;
    }
    return `${weekStart.getDate()} ${MONTHS_SHORT[weekStart.getMonth()]} – ${end.getDate()} ${MONTHS_SHORT[end.getMonth()]} ${end.getFullYear()}`;
  })();

  if (!open) {
    return (
      <div className="flex w-full min-w-0 flex-col items-end gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex max-w-full min-w-0 items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-xs font-medium shadow-lg hover:bg-muted"
        >
          <CalendarDays className="h-4 w-4 text-primary" />
          <span className="min-w-0 truncate">{shortTitle}</span>
          {totalUpcoming > 0 && (
            <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground tabular-nums">
              {totalUpcoming}
            </span>
          )}
        </button>
        {noticeLabel && (
          <div
            className="inline-flex max-w-full min-w-0 items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 shadow-sm dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
            title={`Jour férié au Maroc : ${todayHoliday ?? tomorrowHoliday}`}
          >
            <PartyPopper className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 break-words">{noticeLabel}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`${weeks === 2 ? "sm:max-w-[340px]" : "sm:max-w-[300px]"} w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-card shadow-2xl`}>
      {noticeLabel && (
        <div className="flex min-w-0 items-start gap-1.5 border-b border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-medium text-amber-800 sm:px-3 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <PartyPopper className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{noticeLabel}</span>
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate">{title}</span>
        </div>
        {!embedded && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Réduire"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-2 py-2 sm:px-3">
        <button
          type="button"
          onClick={prevWeek}
          className="rounded p-1 hover:bg-muted"
          aria-label="Semaine précédente"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={goToday}
          className="min-w-0 truncate px-1 text-xs font-semibold capitalize hover:underline"
          title="Revenir à la semaine courante"
        >
          {weekLabel}
        </button>
        <button
          type="button"
          onClick={nextWeek}
          className="rounded p-1 hover:bg-muted"
          aria-label="Semaine suivante"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 px-2 pb-1 text-center text-[10px] font-medium uppercase text-muted-foreground sm:gap-1 sm:px-3">
        {WEEKDAYS.map((d, i) => (
          <div key={i}>{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5 px-2 pb-3 sm:gap-1 sm:px-3">
        {days.map((cell, i) => {
          const isPast = cell.iso < today;
          const isToday = cell.iso === today;
          const hasCount = cell.count > 0;
          const clickable = allowPastPick || !isPast;

          const base =
            "relative flex h-10 min-w-0 w-full flex-col items-center justify-center overflow-hidden rounded-md text-xs transition-colors";
          let cls = "text-muted-foreground";
          if (isToday) cls = "ring-2 ring-primary text-foreground font-semibold";
          else if (!isPast) cls = "text-foreground";
          if (clickable) cls += " hover:bg-primary/10 cursor-pointer";
          else cls += " cursor-not-allowed opacity-70";
          if (hasCount && !isPast) cls += " bg-primary/5";
          if (hasCount && isPast) cls += " bg-muted/40";

          return (
            <button
              key={i}
              type="button"
              disabled={!clickable}
              onClick={() => clickable && onPick(cell.iso)}
              className={`${base} ${cls}`}
              title={
                clickable
                  ? `${cell.count} ${countLabel}`
                  : `Jour passé — ${cell.count} ${countLabel}`
              }
            >
              <span className="leading-none">{Number(cell.iso.slice(8))}</span>
              {hasCount && (
                <span
                  className={`mt-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
                    isPast
                      ? "bg-muted-foreground/30 text-foreground"
                      : "bg-primary text-primary-foreground"
                  }`}
                >
                  {cell.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
