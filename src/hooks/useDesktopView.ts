import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import type { DesktopView } from "@/components/DesktopViewToggle";

export function useDesktopView(list: string, defaultView: DesktopView = "list") {
  const { user } = useAuth();
  const [view, setView] = useState<DesktopView>(defaultView);
  const key = user?.id ? `desktop-view:${user.id}:${list}` : null;

  useEffect(() => {
    if (!key) {
      setView(defaultView);
      return;
    }
    const saved = window.localStorage.getItem(key);
    setView(saved === "list" || saved === "grid" ? saved : defaultView);
  }, [key, defaultView]);

  const changeView = (next: DesktopView) => {
    setView(next);
    if (key) window.localStorage.setItem(key, next);
  };
  return [view, changeView] as const;
}