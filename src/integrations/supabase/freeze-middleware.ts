import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "./auth-middleware";

// Middleware d'écriture: chaîne requireSupabaseAuth PUIS vérifie l'addon
// "mode_gele". Si activé, toute écriture est refusée (403) — y compris pour
// les admins. Voir hooks/useFrozen + addons "mode_gele".
let _cache: { at: number; frozen: boolean } = { at: 0, frozen: false };
const CACHE_MS = 3000;

export const requireNotFrozen = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    const now = Date.now();
    let frozen = _cache.frozen;
    if (now - _cache.at > CACHE_MS) {
      try {
        const { data } = await (context.supabase as any)
          .from("addons_settings")
          .select("enabled")
          .eq("addon_key", "mode_gele")
          .maybeSingle();
        frozen = Boolean(data?.enabled);
        _cache = { at: now, frozen };
      } catch {
        // en cas d'erreur (table absente…), on ne bloque pas
        frozen = false;
        _cache = { at: now, frozen: false };
      }
    }
    if (frozen) {
      const err: any = new Error(
        "Application en mode gelé — action non autorisée",
      );
      err.statusCode = 403;
      throw err;
    }
    return next();
  });
