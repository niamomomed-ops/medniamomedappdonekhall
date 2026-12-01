import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { DICT, type TKey } from "./i18n-dict";

export type Lang = "fr" | "ar";

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: TKey, fallback?: string) => string;
  addonEnabled: boolean;
};

const LanguageContext = createContext<Ctx | null>(null);
const STORAGE_KEY = "app.lang";

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("fr");

  // Read persisted lang after hydration to avoid SSR mismatch.
  useEffect(() => {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      if (v === "ar" || v === "fr") setLangState(v);
    } catch {}
  }, []);

  // Addon gate: if the "traductions" addon is disabled, always fall back to fr.
  // The query is silent-tolerant: on unauth pages it simply returns null → disabled.
  const { data: addon } = useQuery({
    queryKey: ["addon", "traductions"],
    queryFn: async () => {
      try {
        const { getAddon } = await import("./addons.functions");
        return await getAddon("traductions");
      } catch {
        return null;
      }
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
  });
  const addonEnabled = Boolean(addon?.enabled);

  const effectiveLang: Lang = addonEnabled ? lang : "fr";

  useEffect(() => {
    if (typeof document === "undefined") return;
    // No RTL — keep LTR layout even in Arabic.
    document.documentElement.dir = "ltr";
    document.documentElement.lang = effectiveLang;
  }, [effectiveLang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {}
  }, []);

  const t = useCallback(
    (key: TKey, fallback?: string) => {
      const entry = DICT[key];
      if (!entry) return fallback ?? key;
      return entry[effectiveLang] ?? entry.fr ?? fallback ?? key;
    },
    [effectiveLang],
  );

  const value = useMemo(
    () => ({ lang: effectiveLang, setLang, t, addonEnabled }),
    [effectiveLang, setLang, t, addonEnabled],
  );
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    // Safe fallback for SSR / places not wrapped: return french passthrough.
    return {
      lang: "fr" as Lang,
      setLang: (_: Lang) => {},
      t: (key: TKey, fallback?: string) => DICT[key]?.fr ?? fallback ?? key,
      addonEnabled: false,
    };
  }
  return ctx;
}

export function useT() {
  return useLanguage().t;
}
