import { useT } from "@/lib/i18n";

/**
 * Localized "Imprimer" / "طباعة" label used across the app so translation
 * stays consistent everywhere a Print button shows visible text.
 */
export function PrintLabel() {
  const t = useT();
  return <>{t("btn.print")}</>;
}