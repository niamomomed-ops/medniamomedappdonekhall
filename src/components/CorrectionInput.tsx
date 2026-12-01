import * as React from "react";
import { Minus, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface CorrectionInputProps {
  value: string;
  onChange: (v: string) => void;
  step?: number;
  decimals?: number;
  min?: number;
  max?: number;
  allowNegative?: boolean;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  inputClassName?: string;
  ariaLabel?: string;
  /** Hide +/- stepper buttons (e.g. for total/montant fields). */
  noStepper?: boolean;
  /** Format positive values with a leading "+" and allow typing it. */
  showPositiveSign?: boolean;
}

/**
 * Correction numeric field.
 * - Desktop (>= lg): native <input type="number"> with step/min/max (browser arrows).
 * - Mobile/tablet (< lg): text input with inputMode=decimal + ± stepper buttons.
 * Both views share the same value/onChange so behaviour stays consistent.
 */
export function CorrectionInput({
  value,
  onChange,
  step = 0.25,
  decimals = 2,
  min,
  max,
  allowNegative = true,
  placeholder = "",
  disabled,
  invalid,
  className,
  inputClassName,
  ariaLabel,
  noStepper,
  showPositiveSign,
}: CorrectionInputProps) {
  const pattern = React.useMemo(() => {
    const sign = allowNegative ? "[+-]?" : showPositiveSign ? "\\+?" : "";
    if (decimals <= 0) return new RegExp(`^${sign}\\d*$`);
    return new RegExp(`^${sign}\\d*(?:\\.\\d{0,${decimals}})?$`);
  }, [allowNegative, decimals, showPositiveSign]);

  const clamp = (n: number) => {
    let r = n;
    if (typeof min === "number" && r < min) r = min;
    if (typeof max === "number" && r > max) r = max;
    if (!allowNegative && r < 0) r = 0;
    return r;
  };

  const formatNum = (n: number): string => {
    const aligned = Math.round(n / step) * step;
    const abs = decimals > 0 ? aligned.toFixed(decimals) : String(Math.round(aligned));
    if (showPositiveSign && aligned > 0) return `+${abs}`;
    return abs;
  };

  // --- Mobile/tablet handlers (text input) ---
  const handleChangeText = (raw: string) => {
    let v = raw.replace(",", ".").trim();
    if (v === "" || v === "-" || v === "+" || v === "." || v === "-." || v === "+.") {
      if (v === "-" && !allowNegative) return onChange("");
      if (v === "+" && !allowNegative && !showPositiveSign) return onChange("");
      onChange(v);
      return;
    }
    if (!pattern.test(v)) return;
    onChange(v);
  };

  const bump = (dir: 1 | -1) => {
    const base =
      value === "" || value === "-" || value === "+" || value === "." || value === "-." || value === "+."
        ? 0
        : parseFloat(value);
    const safe = Number.isNaN(base) ? 0 : base;
    const aligned = Math.round(safe / step) * step;
    const next = clamp(aligned + dir * step);
    onChange(formatNum(next));
  };

  const handleBlurText = () => {
    if (value === "" || value === "-" || value === "+" || value === "." || value === "-." || value === "+.") {
      if (value !== "") onChange("");
      return;
    }
    const n = parseFloat(value.replace(/^\+/, ""));
    if (Number.isNaN(n)) {
      onChange("");
      return;
    }
    const c = clamp(n);
    onChange(formatNum(c));
  };

  // --- Desktop handler (native number input) ---
  const handleChangeNumber = (raw: string) => {
    // Native number inputs already restrict input; just forward.
    onChange(raw);
  };

  const handleBlurNumber = () => {
    if (value === "") return;
    const n = parseFloat(value.replace(",", ".").replace(/^\+/, ""));
    if (Number.isNaN(n)) {
      onChange("");
      return;
    }
    const c = clamp(n);
    onChange(formatNum(c));
  };

  const commonInvalidCls = invalid && "border-destructive focus-visible:ring-destructive";

  return (
    <div className={cn("contents", className)}>
      {/* Desktop: native number input with arrows (disabled when showPositiveSign, since <input type=number> strips "+") */}
      <div className={cn(showPositiveSign ? "hidden" : "hidden lg:flex", "min-w-0 items-stretch", className)}>
        <Input
          type="number"
          step={step}
          min={min}
          max={max}
          inputMode={decimals > 0 ? "decimal" : "numeric"}
          autoComplete="off"
          lang="en"
          value={value}
          onChange={(e) => handleChangeNumber(e.target.value)}
          onFocus={(e) => {
            const n = parseFloat(value.replace(",", "."));
            if (!Number.isNaN(n) && n === 0) {
              onChange("");
            } else {
              e.currentTarget.select?.();
            }
          }}
          onBlur={handleBlurNumber}
          placeholder={placeholder || (decimals > 0 ? (0).toFixed(decimals) : "0")}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          className={cn("tabular-nums", commonInvalidCls, inputClassName)}
        />

      </div>

      {/* Mobile / tablet (and desktop when showPositiveSign): text input + ± buttons */}
      <div className={cn(showPositiveSign ? "flex" : "flex lg:hidden", "min-w-0 items-stretch gap-1", className)}>
        {!noStepper && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={disabled}
            onClick={() => bump(-1)}
            aria-label="Diminuer"
            className="h-10 w-10 shrink-0"
            tabIndex={-1}
          >
            <Minus className="h-4 w-4" />
          </Button>
        )}

        <Input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          lang="en"
          value={value}
          onChange={(e) => handleChangeText(e.target.value)}
          onFocus={(e) => {
            const n = parseFloat(value.replace(",", ".").replace(/^\+/, ""));
            if (!Number.isNaN(n) && n === 0) {
              onChange("");
            } else {
              e.currentTarget.select?.();
            }
          }}

          onBlur={handleBlurText}
          placeholder={placeholder || (decimals > 0 ? (0).toFixed(decimals) : "0")}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          className={cn("min-w-0 text-center tabular-nums", commonInvalidCls, inputClassName)}
        />
        {!noStepper && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={disabled}
            onClick={() => bump(1)}
            aria-label="Augmenter"
            className="h-10 w-10 shrink-0"
            tabIndex={-1}
          >
            <Plus className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
