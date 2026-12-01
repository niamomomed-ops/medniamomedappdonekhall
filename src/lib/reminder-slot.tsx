import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

/**
 * Global single-slot lock for reminder popups.
 * Ensures only ONE reminder dialog is visible at a time across all
 * global reminder modals (fournisseur, monture, notifications, ...).
 *
 * Usage:
 *   const slot = useReminderSlot();
 *   if (!slot.acquire(myId)) return; // another reminder is showing
 *   ...on close/dismiss/action: slot.release(myId);
 */

type Ctx = {
  activeId: string | null;
  acquire: (id: string) => boolean;
  release: (id: string) => void;
  isHeldByOther: (id: string) => boolean;
};

const ReminderSlotContext = createContext<Ctx | null>(null);

export function ReminderSlotProvider({ children }: { children: ReactNode }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const ref = useRef<string | null>(null);

  const acquire = useCallback((id: string) => {
    if (ref.current && ref.current !== id) return false;
    ref.current = id;
    setActiveId(id);
    return true;
  }, []);

  const release = useCallback((id: string) => {
    if (ref.current !== id) return;
    ref.current = null;
    setActiveId(null);
  }, []);

  const isHeldByOther = useCallback(
    (id: string) => Boolean(ref.current && ref.current !== id),
    [],
  );

  return (
    <ReminderSlotContext.Provider value={{ activeId, acquire, release, isHeldByOther }}>
      {children}
    </ReminderSlotContext.Provider>
  );
}

export function useReminderSlot(): Ctx {
  const ctx = useContext(ReminderSlotContext);
  if (!ctx) {
    // Safe no-op fallback if provider isn't mounted (e.g. tests).
    return {
      activeId: null,
      acquire: () => true,
      release: () => {},
      isHeldByOther: () => false,
    };
  }
  return ctx;
}
