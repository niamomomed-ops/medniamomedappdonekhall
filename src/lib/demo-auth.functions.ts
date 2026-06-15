import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

type DemoRole = "admin" | "agent_vente" | "agent_montage";

const DEMO: Record<string, { role: DemoRole; name: string }> = {
  "admin@demo.local": { role: "admin", name: "Administrateur" },
  "vente@demo.local": { role: "agent_vente", name: "Agent Vente" },
  "montage@demo.local": { role: "agent_montage", name: "Agent Montage" },
};

export const assignDemoRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { claims } = context;
    const email = (claims as { email?: string }).email;
    if (!email) throw new Error("No email on session");
    const meta = DEMO[email];
    if (!meta) throw new Error("Not a demo account");

    const userId = claims.sub as string;

    const { error } = await supabaseAdmin
      .from("user_roles")
      .upsert(
        { user_id: userId, role: meta.role },
        { onConflict: "user_id,role" },
      );
    if (error) throw new Error(error.message);

    // Ensure a personnel row exists for demo accounts so features like the
    // "Colis reçu" agent selector and admin Personnel page work out of the box.
    // We do NOT overwrite telephone/whatsapp if they were already set by the admin.
    const { data: existing } = await supabaseAdmin
      .from("personnel")
      .select("id")
      .eq("id", userId)
      .maybeSingle();

    if (!existing) {
      await supabaseAdmin.from("personnel").insert({
        id: userId,
        name: meta.name,
        email,
        role: meta.role,
        status: "active",
      } as any);
    } else {
      await supabaseAdmin
        .from("personnel")
        .update({ role: meta.role, status: "active" })
        .eq("id", userId);
    }

    return { ok: true };
  });
