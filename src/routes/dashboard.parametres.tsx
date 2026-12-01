import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  Settings as SettingsIcon,
  Building2,
  Users2,
  Download,
  Upload,
  AlertTriangle,
  ToggleRight,
  Printer,
  ScrollText,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { useFrozen } from "@/hooks/useFrozen";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/parametres")({
  component: ParametresLayout,
});

const TABS = [
  { to: "/dashboard/parametres/entreprise", label: "Entreprise", icon: Building2 },
  { to: "/dashboard/parametres/profils-societes", label: "Profils sociétés", icon: Users2 },
  { to: "/dashboard/parametres/impression", label: "Impression", icon: Printer },
  { to: "/dashboard/parametres/sauvegardes", label: "Sauvegardes", icon: Download },
  { to: "/dashboard/parametres/restaurer", label: "Restaurer", icon: Upload },
  { to: "/dashboard/parametres/reinitialiser", label: "Réinitialiser", icon: AlertTriangle },
  { to: "/dashboard/parametres/addons", label: "Addons", icon: ToggleRight },
  { to: "/dashboard/parametres/journal-connexions", label: "Journal connexions", icon: ScrollText },
] as const;

function ParametresLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const frozen = useFrozen();
  const tabs = TABS.filter((t) => !(frozen && t.to === "/dashboard/parametres/impression"));

  return (
    <RoleGuard allow="admin">
      <DashboardShell
        role="admin"
        title="Paramètres"
        subtitle="Configuration générale et maintenance"
        accent="bg-primary"
      >
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <SettingsIcon className="h-6 w-6" />
            <div>
              <h2 className="text-2xl font-bold">Paramètres</h2>
              <p className="text-sm text-muted-foreground">
                Accès réservé à l'administrateur
              </p>
            </div>
          </div>

          <div className="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1">
            {tabs.map((t) => {
              const active =
                pathname === t.to || pathname.startsWith(t.to + "/");
              const Icon = t.icon;
              return (
                <Link
                  key={t.to}
                  to={t.to}
                  className={cn(
                    "relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                  {active && (
                    <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" />
                  )}
                </Link>
              );
            })}
          </div>

          <Outlet />
        </div>
      </DashboardShell>
    </RoleGuard>
  );
}
