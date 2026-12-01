import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function computeConfirmCode(amount: number | null | undefined): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "0000";
  return String(Math.round(Math.abs(n))).padStart(4, "0").slice(-4);
}

/** Generate a stable random 4-digit code (for non-monetary actions). */
export function randomConfirmCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

type Props = {
  /** Numeric amount used to derive the code. Ignored if `code` is provided. */
  amount?: number | null;
  /** Explicit 4-digit code to require (used for non-monetary actions). */
  code?: string;
  onValidChange: (valid: boolean) => void;
  label?: string;
  /** Compact inline layout: code and input side-by-side. */
  compact?: boolean;
};

export function ConfirmCodeField({
  amount,
  code: codeProp,
  onValidChange,
  label,
  compact = false,
}: Props) {
  const code = useMemo(() => {
    if (codeProp && /^\d{4}$/.test(codeProp)) return codeProp;
    return computeConfirmCode(amount ?? 0);
  }, [codeProp, amount]);

  const [value, setValue] = useState("");

  useEffect(() => {
    setValue("");
  }, [code]);

  const valid = value === code;
  useEffect(() => {
    onValidChange(valid);
  }, [valid, onValidChange]);

  const showError = value.length === 4 && !valid;
  const block = (e: React.SyntheticEvent) => e.preventDefault();

  return (
    <div className={cn(
      "rounded-lg border-2 border-dashed border-primary/40 bg-accent/30",
      compact ? "p-3" : "p-4 space-y-3"
    )}>
      {label ? <p className="text-sm text-foreground">{label}</p> : null}
      <div className={compact ? "flex items-center gap-3" : "space-y-3"}>
        <div
          className={cn(
            "select-none font-mono font-bold text-foreground",
            compact
              ? "text-2xl tracking-[0.3em] py-1"
              : "text-center text-4xl tracking-[0.5em] py-2"
          )}
          aria-label="Code à recopier"
          onCopy={block}
        >
          {code}
        </div>
        <Input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={4}
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 4))}
          onPaste={block}
          onCopy={block}
          onCut={block}
          onDrop={block}
          placeholder=""
          className={cn(
            "text-center font-mono border-2 border-red-500 focus-visible:ring-red-500",
            compact ? "flex-1 text-lg tracking-[0.3em]" : "text-xl tracking-[0.5em]"
          )}
        />
      </div>
      {showError && (
        <p className="text-xs text-destructive">
          Code incorrect — veuillez réessayer.
        </p>
      )}
    </div>
  );
}
