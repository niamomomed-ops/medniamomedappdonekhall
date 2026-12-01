// Server-only helpers for the "Se connecter en tant que" addon.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type SwitchTarget = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export async function assertIsAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Accès refusé : rôle administrateur requis");
}

export async function assertAddonEnabled() {
  const { data, error } = await (supabaseAdmin as any)
    .from("addons_settings")
    .select("enabled")
    .eq("addon_key", "switch_account")
    .maybeSingle();
  if (error && (error as any).code !== "42P01") throw new Error(error.message);
  if (!data?.enabled) throw new Error("L'addon « Se connecter en tant que » est désactivé");
}

export async function fetchSwitchTargets(): Promise<SwitchTarget[]> {
  const { data, error } = await (supabaseAdmin as any)
    .from("personnel")
    .select("id, name, email, role, status")
    .eq("status", "active")
    .neq("role", "admin")
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return ((data ?? []) as any[]).map((p) => ({
    id: p.id,
    name: p.name,
    email: p.email,
    role: p.role,
  }));
}

export async function generateMemberSession(targetId: string, adminEmail?: string | null) {
  const { data: member, error } = await (supabaseAdmin as any)
    .from("personnel")
    .select("id, name, email, role, status")
    .eq("id", targetId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!member) throw new Error("Membre introuvable");
  if (member.role === "admin") {
    throw new Error("Impossible de basculer vers un autre administrateur");
  }
  if (member.status !== "active") throw new Error("Ce membre est suspendu");

  const { data: link, error: linkErr } = await (supabaseAdmin as any).auth.admin.generateLink({
    type: "magiclink",
    email: member.email,
  });
  if (linkErr) throw new Error(linkErr.message);
  const tokenHash = link?.properties?.hashed_token as string | undefined;
  if (!tokenHash) throw new Error("Impossible de générer la session du membre");

  // Jeton de retour pour l'administrateur : permet de revenir à son compte
  // même si la session admin sauvegardée côté navigateur n'est plus valide.
  let adminTokenHash: string | null = null;
  if (!adminEmail) adminEmail = null;
  if (adminEmail) {
    const { data: adminLink } = await (supabaseAdmin as any).auth.admin.generateLink({
      type: "magiclink",
      email: adminEmail,
    });
    adminTokenHash = (adminLink?.properties?.hashed_token as string | undefined) ?? null;
  }

  return {
    token_hash: tokenHash,
    admin_token_hash: adminTokenHash,
    member: {
      id: member.id as string,
      name: member.name as string,
      email: member.email as string,
      role: member.role as string,
    },
  };
}
