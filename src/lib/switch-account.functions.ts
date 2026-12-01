import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const listSwitchTargets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertIsAdmin, assertAddonEnabled, fetchSwitchTargets } = await import(
      "@/lib/switch-account.server"
    );
    await assertIsAdmin(context.supabase, context.userId);
    await assertAddonEnabled();
    return await fetchSwitchTargets();
  });

export const createSwitchSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ target_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertIsAdmin, assertAddonEnabled, generateMemberSession } = await import(
      "@/lib/switch-account.server"
    );
    await assertIsAdmin(context.supabase, context.userId);
    await assertAddonEnabled();
    if (data.target_id === context.userId) {
      throw new Error("Vous êtes déjà connecté avec ce compte");
    }
    const adminEmail =
      ((context as any).claims?.email as string | undefined) ?? null;
    return await generateMemberSession(data.target_id, adminEmail);
  });
