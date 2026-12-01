import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { AuthProvider } from "@/lib/auth";
import { Toaster } from "@/components/ui/sonner";
import { FaviconApplier } from "@/components/FaviconApplier";
import { SwitchBanner } from "@/components/SwitchBanner";
import { FreezeSearchLock } from "@/components/FreezeSearchLock";
import { LanguageProvider } from "@/lib/i18n";
import { installNotificationSounds } from "@/lib/notification-sound";
import { FournisseurReminderModal } from "@/components/FournisseurReminderModal";
import { MontureReminderModal } from "@/components/MontureReminderModal";
import { NotificationReminders } from "@/components/NotificationReminders";
import { CommandeModifieeReminder } from "@/components/CommandeModifieeReminder";
import { GratuiteReminderModal } from "@/components/GratuiteReminderModal";
import { DeletedCommandeReminderModal } from "@/components/DeletedCommandeReminderModal";
import { ReminderSlotProvider } from "@/lib/reminder-slot";


function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page introuvable</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Cette page n'existe pas ou a été déplacée.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Retour à l'accueil
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: import("@tanstack/react-router").ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  // Stale dynamic-import chunks after a redeploy: auto-reload once so the
  // user doesn't have to manually refresh the page.
  useEffect(() => {
    const msg = String((error as any)?.message ?? error ?? "");
    const isChunkError =
      /dynamically imported module|Loading chunk|Failed to fetch dynamically imported module|ChunkLoadError|Importing a module script failed/i.test(
        msg,
      );
    if (!isChunkError) return;
    if (typeof window === "undefined") return;
    const key = "__chunk_reload_at";
    const last = Number(sessionStorage.getItem(key) ?? "0");
    if (Date.now() - last < 10_000) return; // avoid reload loops
    sessionStorage.setItem(key, String(Date.now()));
    window.location.reload();
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Une erreur est survenue
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Veuillez réessayer ou revenir à l'accueil.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Réessayer
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Accueil
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "KhallApp: App de Gestion Sur mesure, créée par JABBOUR" },
      { name: "description", content: "KhallApp: App de Gestion Sur mesure, créée par JABBOUR" },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    installNotificationSounds();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <AuthProvider>
          <FaviconApplier />
          <SwitchBanner />
          <FreezeSearchLock />
          <div className="mx-auto w-full max-w-[1440px]">
            <Outlet />
          </div>
          <ReminderSlotProvider>
            <FournisseurReminderModal />
            <MontureReminderModal />
            <NotificationReminders />
            <CommandeModifieeReminder />
            <GratuiteReminderModal />
            <DeletedCommandeReminderModal />
          </ReminderSlotProvider>
          <Toaster />
        </AuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}
