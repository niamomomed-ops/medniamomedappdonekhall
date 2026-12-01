// Client-side state for the "Se connecter en tant que" addon.
import { supabase } from "@/integrations/supabase/client";

const BACKUP_KEY = "switch_account_admin_backup";
const INFO_KEY = "switch_account_active";

export type SwitchInfo = {
  id: string;
  name: string;
  email: string;
  role: string;
};

type AdminBackup = {
  access_token: string;
  refresh_token: string;
  /** Jeton magiclink de secours pour revenir au compte admin. */
  token_hash?: string | null;
};

export function getSwitchInfo(): SwitchInfo | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(INFO_KEY);
    return raw ? (JSON.parse(raw) as SwitchInfo) : null;
  } catch {
    return null;
  }
}

export function clearSwitchState() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(INFO_KEY);
  window.localStorage.removeItem(BACKUP_KEY);
}

/** Saves the current (admin) session, then activates the member session. */
export async function activateSwitch(
  tokenHash: string,
  member: SwitchInfo,
  adminTokenHash?: string | null,
) {
  const { data } = await supabase.auth.getSession();
  const current = data.session;
  if (!current) throw new Error("Session administrateur introuvable");
  const backup: AdminBackup = {
    access_token: current.access_token,
    refresh_token: current.refresh_token,
    token_hash: adminTokenHash ?? null,
  };
  window.localStorage.setItem(BACKUP_KEY, JSON.stringify(backup));
  window.localStorage.setItem(INFO_KEY, JSON.stringify(member));

  const { error } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: tokenHash,
  });
  if (error) {
    clearSwitchState();
    throw new Error(error.message);
  }
  window.location.href = "/";
}

/** Restores the saved admin session and reloads the app. */
export async function restoreAdminSession() {
  const raw = window.localStorage.getItem(BACKUP_KEY);
  if (!raw) {
    clearSwitchState();
    await supabase.auth.signOut();
    window.location.href = "/login";
    return;
  }
  const backup = JSON.parse(raw) as AdminBackup;

  // 1) On tente de restaurer la session admin sauvegardée.
  let ok = false;
  try {
    const { error } = await supabase.auth.setSession({
      access_token: backup.access_token,
      refresh_token: backup.refresh_token,
    });
    ok = !error;
  } catch {
    ok = false;
  }

  // 2) Si le jeton de rafraîchissement n'est plus valide, on utilise le jeton
  //    de retour généré au moment du switch : l'admin reste connecté.
  if (!ok && backup.token_hash) {
    try {
      const { error } = await supabase.auth.verifyOtp({
        type: "magiclink",
        token_hash: backup.token_hash,
      });
      ok = !error;
    } catch {
      ok = false;
    }
  }

  clearSwitchState();
  if (!ok) {
    await supabase.auth.signOut();
    window.location.href = "/login";
    return;
  }
  window.location.href = "/";
}
