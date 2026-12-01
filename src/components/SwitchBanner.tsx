import { useEffect, useState } from "react";
import { AlertTriangle, Undo2 } from "lucide-react";
import { useAddon } from "@/hooks/useAddon";
import { ROLE_LABELS, useAuth, type AppRole } from "@/lib/auth";
import {
  clearSwitchState,
  getSwitchInfo,
  restoreAdminSession,
  type SwitchInfo,
} from "@/lib/switch-session";

/**
 * Sticky, non-dismissible banner shown while an admin browses with a member
 * session. Renders a spacer so page content is pushed down.
 */
export function SwitchBanner() {
  const [info, setInfo] = useState<SwitchInfo | null>(null);
  const { enabled, isLoading } = useAddon("switch_account");
  const { user, loading: authLoading } = useAuth();

  useEffect(() => {
    setInfo(getSwitchInfo());
  }, []);

  useEffect(() => {
    if (!isLoading && !enabled && info) {
      clearSwitchState();
      setInfo(null);
    }
  }, [enabled, isLoading, info]);

  // Déconnexion → plus de session : on efface l'état de switch et la bannière.
  useEffect(() => {
    if (!authLoading && !user && info) {
      clearSwitchState();
      setInfo(null);
    }
  }, [authLoading, user, info]);

  if (!info || !enabled || !user) return null;

  const role = ROLE_LABELS[info.role as AppRole] ?? info.role;

  return (
    <>
      <div className="h-11" aria-hidden />
      <div className="fixed inset-x-0 top-0 z-[100] flex h-11 items-center justify-center gap-3 bg-amber-500 px-3 text-sm font-bold text-white shadow-md">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span className="truncate">
          Vous êtes connecté en tant que : {info.name} ({role})
        </span>
        <button
          type="button"
          onClick={() => void restoreAdminSession()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-white/20 px-2.5 py-1 text-xs font-bold transition-colors hover:bg-white/30"
        >
          <Undo2 className="h-3.5 w-3.5" />
          Revenir à admin
        </button>
      </div>
    </>
  );
}
