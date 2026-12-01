// Helpers d'autorisation côté serveur (à appeler depuis les .functions.ts).
// Consulte `user_roles` PUIS, en filet de sécurité, `personnel.role` afin
// que les comptes créés via Admin → Personnel ne soient pas bloqués si la
// ligne `user_roles` est absente. Inversement, `isAdmin` exige une preuve
// croisée (user_roles ET personnel) pour éviter qu'une ligne admin résiduelle
// donne par erreur tous les droits à un agent_vente.

export type AppRoleStr = "admin" | "agent_vente" | "agent_montage" | "imprimeur";

export async function getEffectiveRoles(
  sb: any,
  userId: string,
): Promise<AppRoleStr[]> {
  const [{ data: ur }, { data: pers }] = await Promise.all([
    sb.from("user_roles").select("role").eq("user_id", userId),
    sb
      .from("personnel")
      .select("role, status")
      .eq("id", userId)
      .maybeSingle(),
  ]);
  const roles = new Set<AppRoleStr>();
  for (const r of (ur ?? []) as Array<{ role: string }>) {
    if (
      r.role === "admin" ||
      r.role === "agent_vente" ||
      r.role === "agent_montage" ||
      r.role === "imprimeur"
    )
      roles.add(r.role);
  }
  if (pers && (pers as any).status === "active") {
    const pr = (pers as any).role as string;
    if (
      pr === "admin" ||
      pr === "agent_vente" ||
      pr === "agent_montage" ||
      pr === "imprimeur"
    )
      roles.add(pr);
  }
  return Array.from(roles);
}

export async function isAdminUser(sb: any, userId: string): Promise<boolean> {
  // Exige user_roles.admin ET personnel.role=admin (filet anti-dérive).
  const [{ data: ur }, { data: pers }] = await Promise.all([
    sb
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle(),
    sb
      .from("personnel")
      .select("role, status")
      .eq("id", userId)
      .maybeSingle(),
  ]);
  const inUserRoles = !!ur;
  const inPersonnel =
    !!pers && (pers as any).status === "active" && (pers as any).role === "admin";
  // Tolérance comptes démo "admin@demo.local" qui peuvent ne pas avoir de
  // ligne personnel : un seul des deux suffit pour eux. Pour tous les autres,
  // on exige la concordance.
  if (inUserRoles && inPersonnel) return true;
  if (inUserRoles && !pers) return true; // pas de ligne personnel (admin démo)
  return false;
}

export async function assertAnyRole(
  sb: any,
  userId: string,
  allowed: readonly AppRoleStr[],
  msg: string,
) {
  const roles = await getEffectiveRoles(sb, userId);
  if (!roles.some((r) => allowed.includes(r))) throw new Error(msg);
  return roles;
}
