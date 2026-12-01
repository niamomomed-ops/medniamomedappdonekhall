import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const SLOW_MS = 1500;

const errorMiddleware = createMiddleware().server(async ({ next, request }) => {
  const t0 = Date.now();
  const path = (() => {
    try {
      const u = new URL(request.url);
      if (u.pathname.startsWith("/_serverFn/")) {
        // Décode l'identifiant pour afficher le nom lisible de la fonction
        try {
          const id = u.pathname.slice("/_serverFn/".length).replace(/-/g, "+").replace(/_/g, "/");
          const info = JSON.parse(atob(id));
          const file = String(info.file ?? "").split("/").pop()?.split("?")[0];
          const name = String(info.export ?? "").replace(/_createServerFn_handler$/, "");
          return `fn ${file}#${name}`;
        } catch {
          return u.pathname;
        }
      }
      return u.pathname + u.search;
    } catch {
      return "?";
    }
  })();
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  } finally {
    const ms = Date.now() - t0;
    if (ms >= SLOW_MS) console.warn(`[slow] ${request?.method} ${path} ${ms}ms`);
  }
});

export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware],
  functionMiddleware: [attachSupabaseAuth],
}));
