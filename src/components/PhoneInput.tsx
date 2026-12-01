import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  COUNTRY_CODES,
  DEFAULT_DIAL_CODE,
  composePhoneStored,
  digitsOnly,
  parsePhoneStored,
} from "@/lib/phone";

type Props = {
  /** Stored format: e.g. "212623125487" (no "+", no leading 0). */
  value: string;
  /** Emits the stored format. */
  onChange: (stored: string) => void;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  invalid?: boolean;
  className?: string;
  autoFocus?: boolean;
};

/**
 * Phone input with a country-dial-code dropdown and a local number field
 * that the user types starting with "0" (e.g. 0623125487).
 * The onChange callback always emits the storage format
 * (dialCode + local without leading 0), e.g. "212623125487".
 */
export function PhoneInput({
  value,
  onChange,
  id,
  required,
  disabled,
  placeholder = "0XXXXXXXXX",
  invalid,
  className,
  autoFocus,
}: Props) {
  const parsed = useMemo(() => parsePhoneStored(value), [value]);
  // Keep the selected dial code in local state so the country picker
  // persists even when the user hasn't typed a local number yet
  // (composePhoneStored("212","") returns "" and would otherwise snap
  // the selection back to the default country on the next render).
  const [dialCode, setDialCode] = useState<string>(
    parsed.dialCode || DEFAULT_DIAL_CODE,
  );
  useEffect(() => {
    if (parsed.local && parsed.dialCode && parsed.dialCode !== dialCode) {
      setDialCode(parsed.dialCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed.dialCode, parsed.local]);
  const local = parsed.local;
  const country =
    COUNTRY_CODES.find((c) => c.code === dialCode) ?? COUNTRY_CODES[0];

  const setDial = (dc: string) => {
    setDialCode(dc);
    onChange(composePhoneStored(dc, local));
  };
  const setLocal = (raw: string) => {
    // Accept any length; keep only digits. Leading "0" is silently stripped
    // by composePhoneStored before storage.
    const cleaned = digitsOnly(raw);
    onChange(composePhoneStored(dialCode, cleaned));
  };

  return (
    <div className={cn("flex gap-2", className)}>
      <Select value={dialCode} onValueChange={setDial} disabled={disabled}>
        <SelectTrigger className="w-[130px] shrink-0">
          <SelectValue>
            <span className="inline-flex items-center gap-1.5">
              <span>{country.flag}</span>
              <span className="font-mono text-sm">+{dialCode}</span>
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {COUNTRY_CODES.map((c) => (
            <SelectItem key={c.code} value={c.code}>
              <span className="inline-flex items-center gap-2">
                <span>{c.flag}</span>
                <span className="font-mono">+{c.code}</span>
                <span className="text-muted-foreground text-xs">
                  {c.name}
                </span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete="nope"
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-invalid={invalid || undefined}
        className={cn(
          "flex-1",
          invalid && "border-destructive focus-visible:ring-destructive",
        )}
      />
    </div>
  );
}
