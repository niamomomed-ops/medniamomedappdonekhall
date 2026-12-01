import { useEffect, useState } from "react";
import { PartyPopper, X } from "lucide-react";
import { toast } from "sonner";
import { holidayLabelFor } from "@/lib/delivery-date";

const DISMISS_KEY = "holiday-banner-dismissed";
const TOAST_KEY = "holiday-toast-shown";

function todayISO() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Bandeau sticky global : affiché toute la journée quand aujourd'hui est un
 * jour férié marocain (ou un dimanche). Affiche aussi une notification toast
 * une seule fois par jour.
 */
export function HolidayBanner() {
  const [label, setLabel] = useState<string | null>(null);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const iso = todayISO();
    const holiday = holidayLabelFor();
    const sunday = new Date().getDay() === 0;
    const today = holiday ?? (sunday ? "Dimanche — jour de repos" : null);

    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowHoliday = holidayLabelFor(tomorrowDate);
    const tomorrowSunday = tomorrowDate.getDay() === 0;
    const tomorrow =
      tomorrowHoliday ?? (tomorrowSunday ? "Dimanche — jour de repos" : null);

    const text = today
      ? `Aujourd'hui est férié : ${today}`
      : tomorrow
        ? `Demain est férié : ${tomorrow}`
        : null;
    if (!text) return;
    setLabel(text);
    setHidden(localStorage.getItem(DISMISS_KEY) === iso);
    if (localStorage.getItem(TOAST_KEY) !== iso) {
      localStorage.setItem(TOAST_KEY, iso);
      toast(text, {
        description: today
          ? "Jour non ouvrable — عطلة اليوم"
          : "Jour non ouvrable demain — عطلة غدا",
        duration: 8000,
      });
    }
  }, []);

  if (!label || hidden) return null;

  return (
    <div className="flex items-center justify-center gap-2 border-b border-amber-300 bg-amber-100 px-4 py-1.5 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
      <PartyPopper className="h-4 w-4 shrink-0" />
      <span className="truncate">{label} — عطلة</span>
      <button
        type="button"
        aria-label="Masquer"
        className="ml-1 rounded p-0.5 hover:bg-amber-200 dark:hover:bg-amber-900"
        onClick={() => {
          localStorage.setItem(DISMISS_KEY, todayISO());
          setHidden(true);
        }}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** Version cloche : renvoie l'alerte férié du jour (ou null si masquée). */
export function useHolidayBellItem() {
  const [label, setLabel] = useState<string | null>(null);
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const today = holidayLabelFor() ?? (new Date().getDay() === 0 ? "Dimanche — jour de repos" : null);
    const t = new Date();
    t.setDate(t.getDate() + 1);
    const tomorrow = holidayLabelFor(t) ?? (t.getDay() === 0 ? "Dimanche — jour de repos" : null);
    const text = today ? `Aujourd'hui est férié : ${today}` : tomorrow ? `Demain est férié : ${tomorrow}` : null;
    if (!text) return;
    setLabel(text);
    setHidden(localStorage.getItem(DISMISS_KEY) === todayISO());
  }, []);
  if (!label || hidden) return null;
  return {
    key: "holiday",
    icon: "🎉",
    message: `${label} — عطلة`,
    onOpen: () => {},
    onDismiss: () => {
      localStorage.setItem(DISMISS_KEY, todayISO());
      setHidden(true);
    },
  };
}
