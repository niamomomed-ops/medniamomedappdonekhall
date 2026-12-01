import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
type Database = any;

export const Route = createFileRoute("/api/backup/static")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
          return new Response("Supabase non configuré", { status: 500 });
        }

        const authHeader = request.headers.get("authorization");
        if (!authHeader?.startsWith("Bearer ")) {
          return new Response("Unauthorized", { status: 401 });
        }
        const token = authHeader.slice("Bearer ".length).trim();
        if (!token) return new Response("Unauthorized", { status: 401 });

        const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
        });

        const { data: claims, error: claimsErr } = await supabase.auth.getClaims(token);
        if (claimsErr || !claims?.claims?.sub) {
          return new Response("Unauthorized", { status: 401 });
        }
        const userId = claims.claims.sub;

        const { data: roleRow, error: roleErr } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", userId)
          .eq("role", "admin")
          .maybeSingle();
        if (roleErr || !roleRow) {
          return new Response("Forbidden", { status: 403 });
        }

        try {
          const { buildStaticBackup } = await import("@/lib/static-backup.server");
          const result = await buildStaticBackup(supabase as any);

          // Décodage base64 -> Uint8Array pour renvoyer le ZIP en binaire
          const bin = atob(result.base64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

          return new Response(bytes, {
            status: 200,
            headers: {
              "Content-Type": "application/zip",
              "Content-Disposition": `attachment; filename="${result.filename}"`,
              "X-Backup-Filename": result.filename,
              "X-Backup-Size": String(result.sizeBytes),
              "X-Backup-Counts": JSON.stringify(result.counts),
            },
          });
        } catch (e) {
          return new Response((e as Error).message ?? "Erreur", { status: 500 });
        }
      },
    },
  },
});
