import type { z } from "zod";

const READ_ROLES = ["admin", "agent_vente"] as const;

export async function getRoles(supabase: any, userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { role: string }[]).map((r) => r.role);
}

export async function assertCampagnesAccess(supabase: any, userId: string) {
  const roles = await getRoles(supabase, userId);
  if (!roles.some((r) => (READ_ROLES as readonly string[]).includes(r))) {
    throw new Error("Forbidden: campagnes réservées à admin et agent_vente");
  }
  return roles;
}

export async function assertCampagnesAdmin(supabase: any, userId: string) {
  const roles = await getRoles(supabase, userId);
  if (!roles.includes("admin")) {
    throw new Error("Forbidden: action réservée à l'administrateur");
  }
}

export function parseOr<T extends z.ZodTypeAny>(schema: T, input: unknown) {
  const res = schema.safeParse(input);
  if (!res.success) {
    const first = res.error.issues[0];
    throw new Error(
      `${first?.path?.join(".") || "champ"}: ${first?.message || "Valeur invalide"}`,
    );
  }
  return res.data as z.infer<T>;
}

export function emptyToNull(v: unknown) {
  return v === "" || v == null ? null : v;
}
