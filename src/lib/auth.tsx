import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearSwitchState } from "@/lib/switch-session";

export type AppRole = "admin" | "agent_vente" | "agent_montage" | "imprimeur";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Administrateur",
  agent_vente: "Agent de vente",
  agent_montage: "Agent de montage",
  imprimeur: "Imprimeur",
};

export const ROLE_HOME: Record<AppRole, string> = {
  admin: "/dashboard/admin",
  agent_vente: "/dashboard/agent-vente",
  agent_montage: "/dashboard/agent-montage",
  imprimeur: "/dashboard/commandes",
};

type AuthContextValue = {
  user: User | null;
  session: Session | null;
  role: AppRole | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshRole: (userId?: string) => Promise<AppRole | null>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function fetchRole(userId: string): Promise<AppRole | null> {
  // 1) Source canonique pour les RLS : user_roles (peuplé par createPersonnel)
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .limit(1);
  if (!error && data && data.length > 0) {
    return (data[0]?.role as AppRole | undefined) ?? null;
  }
  if (error) console.warn("[auth] fetchRole user_roles", error.message);

  // 2) Fallback portable : lit le rôle depuis `personnel` (par id puis par email).
  //    Permet au login de fonctionner sans dépendre du SERVICE_ROLE_KEY pour
  //    synchroniser user_roles (les comptes démo fixes, ou rangs hérités, etc).
  const { data: byId } = await supabase
    .from("personnel")
    .select("role, status")
    .eq("id", userId)
    .maybeSingle();
  if (byId && (byId as any).status === "active") {
    return ((byId as any).role as AppRole) ?? null;
  }
  const { data: sess } = await supabase.auth.getUser();
  const email = sess.user?.email?.toLowerCase();
  if (email) {
    const { data: byEmail } = await supabase
      .from("personnel")
      .select("role, status")
      .ilike("email", email)
      .maybeSingle();
    if (byEmail && (byEmail as any).status === "active") {
      return ((byEmail as any).role as AppRole) ?? null;
    }
  }
  return null;
}


export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: string, s: Session | null) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) {
        setTimeout(() => {
          fetchRole(s.user.id).then(setRole);
        }, 0);
      } else {
        setRole(null);
      }
    });

    supabase.auth
      .getSession()
      .then(async ({ data: { session: s } }: { data: { session: Session | null } }) => {
        setSession(s);
        setUser(s?.user ?? null);
        if (s?.user) setRole(await fetchRole(s.user.id));
        setLoading(false);
      });

    // Heartbeat: proactively refresh the Supabase session every 30 minutes
    // so users stay signed in for well over 120 minutes of active use,
    // even if the tab has been idle. Silently no-ops without a session.
    const refreshInterval = setInterval(
      () => {
        supabase.auth
          .getSession()
          .then(({ data: { session: s } }) => {
            if (s) supabase.auth.refreshSession().catch(() => {});
          })
          .catch(() => {});
      },
      30 * 60 * 1000,
    );

    return () => {
      subscription.unsubscribe();
      clearInterval(refreshInterval);
    };
  }, []);

  const value: AuthContextValue = {
    user,
    session,
    role,
    loading,
    signOut: async () => {
      clearSwitchState();
      await supabase.auth.signOut();
    },
    refreshRole: async (userId?: string) => {
      const targetUserId = userId ?? user?.id;
      if (!targetUserId) return null;
      const nextRole = await fetchRole(targetUserId);
      setRole(nextRole);
      return nextRole;
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
