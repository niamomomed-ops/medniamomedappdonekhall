import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Entrée EP/HP (mm) — nombre positif avec 1 décimale max (0-100).
 * Accepte "." ou "," comme séparateur décimal.
 */
export function EpHpInput({
  value,
  onChange,
  invalid,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const pattern = /^\d{0,3}(?:[.,]\d{0,1})?$/;

  const handleChange = (raw: string) => {
    let v = raw.replace(",", ".").trim();
    if (v === "") return onChange("");
    if (v === ".") return onChange("0.");
    if (!pattern.test(v.replace(".", "."))) {
      // rebuild pattern allowing only digits + one decimal
      if (!/^\d{0,3}(?:\.\d{0,1})?$/.test(v)) return;
    }
    // clamp to 100
    const n = parseFloat(v);
    if (!Number.isNaN(n) && n > 100) {
      onChange("100");
      return;
    }
    onChange(v);
  };

  const handleBlur = () => {
    if (value === "" || value === ".") return onChange("");
    const n = parseFloat(value.replace(",", "."));
    if (Number.isNaN(n)) return onChange("");
    let clamped = n;
    if (clamped < 0) clamped = 0;
    if (clamped > 100) clamped = 100;
    // Round to 1 decimal, drop trailing .0 for integers
    const rounded = Math.round(clamped * 10) / 10;
    onChange(Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1));
  };

  return (
    <Input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      disabled={disabled}
      value={value}
      onChange={(e) => handleChange(e.target.value)}
      onFocus={(e) => {
        const n = parseFloat(value.replace(",", "."));
        if (!Number.isNaN(n) && n === 0) {
          onChange("");
        } else {
          e.currentTarget.select?.();
        }
      }}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (
          e.key.length === 1 &&
          !/[0-9.,]/.test(e.key) &&
          !e.ctrlKey &&
          !e.metaKey
        ) {
          e.preventDefault();
        }
      }}

      onPaste={(e) => {
        const text = e.clipboardData.getData("text").trim().replace(",", ".");
        if (!/^\d{1,3}(?:\.\d{0,1})?$/.test(text)) {
          e.preventDefault();
        }
      }}
      placeholder="0"
      aria-invalid={invalid || undefined}
      className={cn(
        "text-center tabular-nums",
        invalid && "border-destructive focus-visible:ring-destructive",
      )}
    />
  );
}
