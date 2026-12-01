import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";



const CreateInput = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(72),
  secret_code: z.string().min(1),
});

export const createAdminBySecret = createServerFn({ method: "POST" })
  .inputValidator((input) => CreateInput.parse(input))
  .handler(async ({ data }) => {
    const expected = process.env.ADMIN_SECRET_CODE;
    if (!expected || data.secret_code !== expected) {
      throw new Error("Code secret invalide");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adminClient = supabaseAdmin as any;

    const { data: created, error: createErr } =
      await adminClient.auth.admin.createUser({
        email: data.email,
        password: data.password,
        email_confirm: true,
        user_metadata: { name: data.name },
      });
    if (createErr || !created?.user) {
      throw new Error(createErr?.message ?? "Impossible de créer l'utilisateur");
    }
    const newId = created.user.id as string;

    const { error: roleErr } = await adminClient
      .from("user_roles")
      .insert({ user_id: newId, role: "admin" });
    if (roleErr) {
      await adminClient.auth.admin.deleteUser(newId);
      throw new Error(roleErr.message);
    }

    const { error: persErr } = await adminClient.from("personnel").insert({
      id: newId,
      name: data.name,
      email: data.email,
      role: "admin",
      status: "active",
    } as any);
    if (persErr) {
      // Non-fatal: user + role created; personnel row may already exist or fail.
      // Log server-side; do not throw.
      console.error("personnel insert failed", persErr.message);
    }

    return { id: newId };
  });
