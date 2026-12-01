import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LogOut, MoreVertical, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CloseCaisseButton } from "@/components/CloseCaisseButton";
import { OpenCaisseButton } from "@/components/OpenCaisseButton";
import { MainNav } from "@/components/MainNav";
import { NotificationBell } from "@/components/NotificationBell";
import { QrScanButton } from "@/components/QrScanButton";
import { TransactionTicketButton } from "@/components/TransactionTicketButton";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { useT } from "@/lib/i18n";

import { CarteDeVisiteButton } from "@/components/CarteDeVisiteButton";
import { ColisRecuButton } from "@/components/ColisRecuButton";
import { BirthdayIndicator } from "@/components/BirthdayIndicator";
import { RdvIndicator } from "@/components/RdvIndicator";
import { SwitchAccountMenuButton } from "@/components/SwitchAccountDialog";
import { useAddon } from "@/hooks/useAddon";
import { PersonnelSwitchCombo } from "@/components/PersonnelSwitchCombo";
import { getSwitchInfo } from "@/lib/switch-session";


import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAuth, ROLE_LABELS, type AppRole } from "@/lib/auth";
import { getPublicAddons } from "@/lib/public-addons.functions";
import { getOpenCaisseSummary, getAllOpenCaissesSummary } from "@/lib/caisses.functions";
import { useCaisseHidden } from "@/hooks/useCaisseHidden";
import { useCaisseMasquee } from "@/hooks/useCaisseMasquee";


type Props = {
  role: AppRole;
  title: string;
  subtitle: string;
  accent: string; // tailwind bg classname for the role badge dot
  children: ReactNode;
};

// Background tints per role so each space is visually distinct
const ROLE_BG: Record<AppRole, string> = {
  admin: "bg-violet-50 dark:bg-violet-950/30",
  agent_vente: "bg-sky-50 dark:bg-sky-950/30",
  agent_montage: "bg-amber-50 dark:bg-amber-950/30",
  imprimeur: "bg-cyan-50 dark:bg-cyan-950/30",
};

const ROLE_USER_CHIP: Record<AppRole, string> = {
  admin: "bg-violet-500/15 text-violet-700 dark:text-violet-300 ring-violet-500/25",
  agent_vente: "bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-sky-500/25",
  agent_montage: "bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-500/25",
  imprimeur: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 ring-cyan-500/25",
};

export function DashboardShell({ role, title, subtitle, accent, children }: Props) {
  const t = useT();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const isAdmin = role === "admin";
  const isImprimeur = role === "imprimeur";
  const { data: frozenData } = useQuery({
    queryKey: ["addon", "mode_gele"],
    queryFn: async () => (await import("@/lib/addons.functions")).getAddon("mode_gele"),
    staleTime: 15_000,
    refetchInterval: 15_000,
  });
  const frozen = Boolean(frozenData?.enabled);
  const { enabled: switchAccountOn } = useAddon("switch_account");
  const canSwitch = isAdmin && switchAccountOn;

  const handleLogout = async () => {
    await signOut();
    navigate({ to: "/login" });
  };

  // Maintenance mode: auto-logout non-admin users
  const fetchPublicAddons = useServerFn(getPublicAddons);
  const { data: publicAddons } = useQuery({
    queryKey: ["public-addons"],
    queryFn: () => fetchPublicAddons(),
    refetchInterval: 15_000,
  });
  useEffect(() => {
    if (publicAddons?.maintenance && role !== "admin") {
      toast.error("Application en maintenance — déconnexion automatique.");
      (async () => {
        await signOut();
        navigate({ to: "/login" });
      })();
    }
  }, [publicAddons?.maintenance, role, signOut, navigate]);

  const [switched, setSwitched] = useState(true);
  useEffect(() => {
    setSwitched(Boolean(getSwitchInfo()));
  }, []);

  const [moreOpen, setMoreOpen] = useState(false);
  const [personnelName, setPersonnelName] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!user?.id) {
      setPersonnelName(null);
      return;
    }
    (async () => {
      const { data } = await supabase
        .from("personnel")
        .select("name")
        .eq("id", user.id)
        .maybeSingle();
      if (!cancelled) setPersonnelName((data as any)?.name ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  const displayName =
    personnelName ||
    (user?.user_metadata as any)?.name ||
    (user?.email ? user.email.split("@")[0] : "Utilisateur");

  const fetchCaisseSummary = useServerFn(getOpenCaisseSummary);
  const fetchAllCaissesSummary = useServerFn(getAllOpenCaissesSummary);
  const { data: caisseSummary } = useQuery({
    queryKey: ["open-caisse-summary"],
    queryFn: () => fetchCaisseSummary(),
    enabled: role === "agent_vente" && !frozen && !!user?.id,
    refetchOnWindowFocus: false,
    refetchInterval: 30_000,
  });
  const { data: allCaissesSummary } = useQuery({
    queryKey: ["all-open-caisses-summary"],
    queryFn: () => fetchAllCaissesSummary(),
    enabled: isAdmin && !!user?.id,
    refetchOnWindowFocus: false,
    refetchInterval: 30_000,
  });
  const caisseBalance =
    role === "agent_vente" &&
    caisseSummary &&
    typeof (caisseSummary as any).expected_balance === "number"
      ? ((caisseSummary as any).expected_balance as number)
      : isAdmin && allCaissesSummary && (allCaissesSummary as any).count > 0
                ? ((allCaissesSummary as any).expected_balance as number)
        : null;
    const caisseChipLabel = isAdmin ? "Solde (toutes caisses)" : "Caisse";
  const caisseChipTitle = isAdmin
        ? "Solde attendu cumulé de toutes les caisses ouvertes — cliquez pour voir les journaux"
    : "Solde attendu de votre caisse ouverte — cliquez pour voir le journal";
  const openCaisseId =
    role === "agent_vente" && caisseSummary
      ? ((caisseSummary as any).id as string | undefined)
      : undefined;
  const autoCloseAt =
    role === "agent_vente" && caisseSummary
      ? ((caisseSummary as any).auto_close_at as string | null | undefined) ?? null
      : null;
  const caisseChipClasses =
    "inline-flex flex-col items-start rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold tabular-nums text-emerald-700 ring-1 ring-inset ring-emerald-500/25 dark:text-emerald-300 hover:bg-emerald-500/25 transition-colors leading-tight";
  const [caisseHidden] = useCaisseHidden();
  const caisseMasquee = useCaisseMasquee();
  const caisseChipMain =
    caisseBalance != null
      ? caisseHidden || caisseMasquee
        ? `${caisseChipLabel} : ***** DH`
        : `${caisseChipLabel} : ${caisseBalance.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DH`
      : null;
  const caisseChipInner = caisseChipMain == null ? null : (
    <>
      <span>{caisseChipMain}</span>
      {autoCloseAt && <CaisseCountdown target={autoCloseAt} />}
    </>
  );
  const caisseChip =
    caisseChipInner == null ? null : caisseMasquee ? (
      <span className={caisseChipClasses}>{caisseChipInner}</span>
    ) : role === "agent_vente" && openCaisseId ? (
      <Link
        to="/dashboard/caisses/$id"
        params={{ id: openCaisseId }}
        title={caisseChipTitle}
        className={caisseChipClasses}
      >
        {caisseChipInner}
      </Link>
    ) : isAdmin ? (
      <Link
        to="/dashboard/caisses"
        title={caisseChipTitle}
        className={caisseChipClasses}
      >
        {caisseChipInner}
      </Link>
    ) : (
      <span title={caisseChipTitle} className={caisseChipClasses}>
        {caisseChipInner}
      </span>
    );


  return (
    <div className={`min-h-screen ${ROLE_BG[role]}`}>
      {isImprimeur ? (
        <header className="sticky top-0 z-40 border-b border-border bg-card">
          
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 px-4 py-3 md:px-6 md:py-4">
            <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-sm font-semibold ring-1 ring-inset ${ROLE_USER_CHIP[role]}`}>
              {displayName}
            </span>
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              {t("header.deconnexion")}
            </Button>
          </div>
        </header>
      ) : (
      <header className="sticky top-0 z-40 border-b border-border bg-card">
        

        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 px-4 py-3 md:px-6 md:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${accent}`} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-sm font-semibold ring-1 ring-inset ${ROLE_USER_CHIP[role]}`}>
                  {displayName}
                </span>
                {caisseChip}
              </div>
              <h1 className="truncate text-sm font-semibold text-foreground md:text-base">
                {title}
              </h1>
            </div>
          </div>

          {/* Desktop: all actions inline */}
          <div className="hidden items-center gap-3 lg:flex">
            <div className="hidden flex-col items-end gap-1 xl:flex">
              <span className="text-sm text-muted-foreground">{user?.email}</span>
              <LanguageSwitch />
            </div>
            <NotificationBell />
            <TransactionTicketButton />
            <RdvIndicator />
            <BirthdayIndicator />

            <CarteDeVisiteButton />
            <ColisRecuButton />
            {!isAdmin && !frozen && <OpenCaisseButton />}
            {!isAdmin && !frozen && <CloseCaisseButton />}
            {canSwitch && <SwitchAccountMenuButton />}
            <Button variant="outline" size="sm" asChild>
              <Link to="/dashboard/mon-compte">
                <UserCog className="mr-2 h-4 w-4" />
                {t("header.mon_compte")}
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              {t("header.deconnexion")}
            </Button>
          </div>

          {/* Mobile / tablet: bell visible + overflow menu */}
          <div className="flex items-center gap-1 lg:hidden">
            <NotificationBell />
            <TransactionTicketButton />
            <RdvIndicator />
            <QrScanButton />

            <Popover open={moreOpen} onOpenChange={setMoreOpen}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t("header.more_actions")}>
                  <MoreVertical className="h-5 w-5" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-3">
                {user?.email && (
                  <div className="mb-3 border-b border-border pb-2">
                    <p className="mb-2 truncate text-xs text-muted-foreground">
                      {user.email}
                    </p>
                    <LanguageSwitch />
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <BirthdayIndicator />
                  {role !== "agent_montage" && <CarteDeVisiteButton />}
                  <ColisRecuButton />
                  {!isAdmin && !frozen && <OpenCaisseButton />}
                  {!isAdmin && !frozen && <CloseCaisseButton />}
                </div>
                {canSwitch && (
                  <SwitchAccountMenuButton
                    className="mt-3 w-full"
                    onOpen={() => setMoreOpen(false)}
                  />
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full"
                  asChild
                >
                  <Link
                    to="/dashboard/mon-compte"
                    onClick={() => setMoreOpen(false)}
                  >
                    <UserCog className="mr-2 h-4 w-4" />
                    {t("header.mon_compte")}
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 w-full"
                  onClick={() => {
                    setMoreOpen(false);
                    void handleLogout();
                  }}
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  {t("header.deconnexion")}
                </Button>
              </PopoverContent>
            </Popover>
          </div>
        </div>
        <MainNav />
        {isAdmin && !switched && (
          <div className="border-t border-border bg-card/95 px-4 py-2 backdrop-blur md:px-6">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-foreground">
                Se connecter en tant que
              </span>
              <PersonnelSwitchCombo />
            </div>
          </div>
        )}
      </header>
      )}

      <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-6 md:py-10 2xl:px-10">
        {children}
      </main>
    </div>
  );
}

function CaisseCountdown({ target }: { target: string }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const targetMs = new Date(target).getTime();
  const diffSec = Math.max(0, Math.floor((targetMs - now) / 1000));
  const hh = String(Math.floor(diffSec / 3600)).padStart(2, "0");
  const mm = String(Math.floor((diffSec % 3600) / 60)).padStart(2, "0");
  const ss = String(diffSec % 60).padStart(2, "0");
  return (
    <span className="mt-0.5 text-[10px] font-medium opacity-90">
      {t("caisse.cloture_dans")}&nbsp;: {hh}:{mm}:{ss}
    </span>
  );
}

