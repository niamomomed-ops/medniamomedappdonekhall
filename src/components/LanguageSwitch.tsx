import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLanguage } from "@/lib/i18n";

export function LanguageSwitch({ className }: { className?: string }) {
  const { lang, setLang, addonEnabled } = useLanguage();
  if (!addonEnabled) return null;
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={lang}
      onValueChange={(v) => {
        if (v === "fr" || v === "ar") setLang(v);
      }}
      className={className}
      aria-label="Langue / اللغة"
    >
      <ToggleGroupItem value="fr" aria-label="Français">
        FR
      </ToggleGroupItem>
      <ToggleGroupItem value="ar" aria-label="العربية">
        ع
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
