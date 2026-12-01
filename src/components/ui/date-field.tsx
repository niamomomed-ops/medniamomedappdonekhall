import * as React from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { CalendarIcon, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { isNonWorkingDay } from "@/lib/delivery-date";

/**
 * Champ date unifié pour toute l'application.
 * - Valeur en `YYYY-MM-DD` (compatible avec les champs date natifs et les colonnes DB).
 * - Saisie manuelle possible au format JJ/MM/AAAA (ou JJ-MM-AAAA, JJMMAAAA).
 * - Bouton calendrier pour ouvrir le popover.
 */
export interface DateFieldProps {
  value?: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  buttonClassName?: string;
  id?: string;
  /** Bornes inclusives au format YYYY-MM-DD */
  min?: string;
  max?: string;
  allowClear?: boolean;
  "aria-invalid"?: boolean;
  align?: "start" | "center" | "end";
  /** Année de départ pour la navigation par dropdown (utile pour les dates de naissance) */
  fromYear?: number;
  toYear?: number;
  captionLayout?: "label" | "dropdown" | "dropdown-months" | "dropdown-years";
  /** Grise les dimanches et jours fériés marocains */
  disableNonWorking?: boolean;
}

function parseIso(value?: string | null): Date | undefined {
  if (!value) return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? undefined : d;
}

function toIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Tente de parser une saisie manuelle en JJ/MM/AAAA (séparateurs / - . espace, ou compact JJMMAAAA). */
function parseTyped(input: string): Date | undefined {
  const raw = input.trim();
  if (!raw) return undefined;
  let d: number | undefined, m: number | undefined, y: number | undefined;
  const parts = raw.split(/[\/\-.\s]+/).filter(Boolean);
  if (parts.length === 3) {
    d = Number(parts[0]);
    m = Number(parts[1]);
    y = Number(parts[2]);
  } else if (/^\d{8}$/.test(raw)) {
    d = Number(raw.slice(0, 2));
    m = Number(raw.slice(2, 4));
    y = Number(raw.slice(4, 8));
  } else if (/^\d{6}$/.test(raw)) {
    d = Number(raw.slice(0, 2));
    m = Number(raw.slice(2, 4));
    y = 2000 + Number(raw.slice(4, 6));
  } else {
    return undefined;
  }
  if (!d || !m || !y) return undefined;
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const date = new Date(y, m - 1, d);
  if (
    isNaN(date.getTime()) ||
    date.getFullYear() !== y ||
    date.getMonth() !== m - 1 ||
    date.getDate() !== d
  )
    return undefined;
  return date;
}

function formatTyped(date: Date): string {
  return format(date, "dd/MM/yyyy");
}

export function DateField({
  value,
  onChange,
  placeholder = "JJ/MM/AAAA",
  disabled,
  required,
  className,
  buttonClassName,
  id,
  min,
  max,
  allowClear = true,
  align = "start",
  fromYear,
  toYear,
  captionLayout,
  disableNonWorking,
  ...rest
}: DateFieldProps) {
  const [open, setOpen] = React.useState(false);
  const selected = parseIso(value ?? undefined);
  const minDate = parseIso(min);
  const maxDate = parseIso(max);

  const [text, setText] = React.useState<string>(selected ? formatTyped(selected) : "");
  const [invalid, setInvalid] = React.useState(false);

  // Sync text when external value changes
  React.useEffect(() => {
    setText(selected ? formatTyped(selected) : "");
    setInvalid(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const currentYear = new Date().getFullYear();
  const effectiveFromYear = fromYear ?? 1900;
  const effectiveToYear = toYear ?? currentYear + 10;
  const effectiveCaptionFinal = captionLayout ?? "dropdown";

  const commitTyped = () => {
    if (!text.trim()) {
      if (value) onChange("");
      setInvalid(false);
      return;
    }
    const d = parseTyped(text);
    if (!d) {
      setInvalid(true);
      return;
    }
    if (minDate && d < minDate) {
      setInvalid(true);
      return;
    }
    if (maxDate && d > maxDate) {
      setInvalid(true);
      return;
    }
    if (disableNonWorking && isNonWorkingDay(d)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setText(formatTyped(d));
    onChange(toIso(d));
  };

  const ariaInvalid = rest["aria-invalid"] || invalid;

  return (
    <div className={cn("relative w-full", className)}>
      <div className="relative flex w-full items-center">
        <CalendarIcon className="pointer-events-none absolute left-3 h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={text}
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          aria-invalid={ariaInvalid}
          onChange={(e) => {
            setText(e.target.value);
            if (invalid) setInvalid(false);
          }}
          onBlur={commitTyped}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitTyped();
            }
          }}
          className={cn(
            "flex h-10 w-full rounded-md border border-input bg-background pl-9 pr-16 py-2 text-sm ring-offset-background",
            "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            "disabled:cursor-not-allowed disabled:opacity-50",
            invalid && "border-destructive focus-visible:ring-destructive",
            buttonClassName,
          )}
        />
        <div className="absolute right-1 flex items-center gap-0.5">
          {allowClear && (selected || text) && !disabled && (
            <button
              type="button"
              aria-label="Effacer la date"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setText("");
                setInvalid(false);
                onChange("");
              }}
              className="rounded-sm p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={disabled}
                aria-label="Ouvrir le calendrier"
                className="h-8 w-8"
              >
                <CalendarIcon className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align={align}>
              <Calendar
                mode="single"
                locale={fr}
                selected={selected}
                defaultMonth={selected}
                onSelect={(d) => {
                  if (!d) {
                    setText("");
                    setInvalid(false);
                    onChange("");
                  } else {
                    setText(formatTyped(d));
                    setInvalid(false);
                    onChange(toIso(d));
                  }
                  setOpen(false);
                }}
                disabled={(d) => {
                  if (minDate && d < minDate) return true;
                  if (maxDate && d > maxDate) return true;
                  if (disableNonWorking && isNonWorkingDay(d)) return true;
                  return false;
                }}
                captionLayout={effectiveCaptionFinal}
                startMonth={new Date(effectiveFromYear, 0, 1)}
                endMonth={new Date(effectiveToYear, 11, 31)}
                initialFocus
                className={cn("p-3 pointer-events-auto")}
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </div>
  );
}

export default DateField;
