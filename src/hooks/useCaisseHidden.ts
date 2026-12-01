import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getSwitchInfo } from "@/lib/switch-session";

const KEY_PREFIX = "caisse_balance_hidden";
const EVENT = "caisse-balance-visibility-changed";

let currentUserId: string | null = null;
let resolved = false;
let pendingWrite: boolean | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((cb) => cb());
}

function storageKey(): string {
  return currentUserId ? `${KEY_PREFIX}:${currentUserId}` : KEY_PREFIX;
}

function readKey(): boolean {
  if (typeof window === "undefined") return false;
  const v = window.localStorage.getItem(storageKey());
  // Fallback lecture ancienne clé globale (migration douce)
  if (v === null && currentUserId) {
    const legacy = window.localStorage.getItem(KEY_PREFIX);
    if (legacy !== null) {
      window.localStorage.setItem(storageKey(), legacy);
      return legacy === "1";
    }
  }
  return v === "1";
}

// Résout l'utilisateur courant une fois, puis suit les changements de session
// pour que le réglage reste propre à chaque compte sur le même navigateur.
if (typeof window !== "undefined") {
  const apply = (id: string | null) => {
    const changed = id !== currentUserId || !resolved;
    currentUserId = id;
    resolved = true;
    if (pendingWrite !== null) {
      window.localStorage.setItem(storageKey(), pendingWrite ? "1" : "0");
      pendingWrite = null;
    }
    if (changed) notify();
  };
  supabase.auth.getUser().then(({ data }) => apply(data.user?.id ?? null));
  supabase.auth.onAuthStateChange((_event, session) =>
    apply(session?.user?.id ?? null),
  );
}

export function getCaisseHidden(): boolean {
  // Admin connecté « en tant que » un agent : la caisse est toujours visible.
  if (typeof window !== "undefined" && getSwitchInfo()) return false;
  // Tant que l'utilisateur n'est pas identifié, on ne lit pas une clé erronée :
  // on garde la dernière valeur demandée (ou false) pour éviter un reset visuel.
  if (!resolved) return pendingWrite ?? false;
  return readKey();
}

export function setCaisseHidden(hidden: boolean) {
  if (typeof window === "undefined") return;
  if (!resolved) {
    pendingWrite = hidden;
    notify();
    return;
  }
  window.localStorage.setItem(storageKey(), hidden ? "1" : "0");
  notify();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}


/** true = montant de caisse masqué (affiché en *****) — réglage par utilisateur */
export function useCaisseHidden(): [boolean, (hidden: boolean) => void] {
  const hidden = useSyncExternalStore(subscribe, getCaisseHidden, () => false);
  return [hidden, setCaisseHidden];
}
