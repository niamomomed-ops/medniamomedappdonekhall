import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { dispatchListReset } from "@/lib/list-reset";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  Home,
  ShoppingCart,
  Users,
  Wallet,
  HandCoins,
  Truck,
  BarChart3,
  Settings,
  HeartHandshake,
  ChevronDown,
  Building2,
  Users2,
  Download,
  Upload,
  AlertTriangle,
  Menu,
  Search,
  CreditCard,
  ToggleRight,
  ArrowLeftRight,
  CalendarClock,

} from "lucide-react";
import { useAddon } from "@/hooks/useAddon";
import { useCaisseMasquee } from "@/hooks/useCaisseMasquee";
import { cn } from "@/lib/utils";
import { useAuth, ROLE_HOME, type AppRole } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import type { TKey } from "@/lib/i18n-dict";
import { getMutuellesBadgeCount } from "@/lib/mutuelles.functions";
import { getDettesClientsCount } from "@/lib/dettes.functions";
import { countCartesNonEnvoyees } from "@/lib/cartes.functions";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type SubItem = { to: string; label: string; labelKey?: TKey; icon: typeof Home };

type NavItem = {
  to: string;
  label: string;
  labelKey?: TKey;
  icon: typeof Home;
  roles: AppRole[];
  exact?: boolean;
  children?: SubItem[];
};

const PARAMETRES_CHILDREN_BASE: SubItem[] = [
  { to: "/dashboard/parametres/entreprise", label: "Entreprise", labelKey: "nav.entreprise", icon: Building2 },
  { to: "/dashboard/parametres/profils-societes", label: "Profils sociétés", labelKey: "nav.profils_societes", icon: Users2 },
  { to: "/dashboard/parametres/sauvegardes", label: "Sauvegardes", labelKey: "nav.sauvegardes", icon: Download },
  { to: "/dashboard/parametres/restaurer", label: "Restaurer", labelKey: "nav.restaurer", icon: Upload },
  { to: "/dashboard/parametres/reinitialiser", label: "Réinitialiser", labelKey: "nav.reinitialiser", icon: AlertTriangle },
  { to: "/dashboard/parametres/addons", label: "Addons", labelKey: "nav.addons", icon: ToggleRight },
];

const BASE_ITEMS: NavItem[] = [
  { to: "__home__", label: "Tableau de bord", labelKey: "nav.dashboard", icon: Home, roles: ["admin", "agent_vente", "agent_montage"], exact: true },
  { to: "/dashboard/commandes", label: "Commandes", labelKey: "nav.commandes", icon: ShoppingCart, roles: ["admin", "agent_vente", "agent_montage"] },
  { to: "/dashboard/recherche-correction", label: "Recherche correction", labelKey: "nav.recherche_correction", icon: Search, roles: ["admin", "agent_vente", "agent_montage"] },
  { to: "/dashboard/mes-stats", label: "Mes Stats", labelKey: "nav.mes_stats", icon: BarChart3, roles: ["agent_montage"] },
  { to: "/dashboard/clients", label: "Clients", labelKey: "nav.clients", icon: Users, roles: ["admin", "agent_vente"] },
  { to: "/dashboard/caisses", label: "Caisses", labelKey: "nav.caisses", icon: Wallet, roles: ["admin", "agent_vente"] },
  { to: "/dashboard/dettes", label: "Dettes", labelKey: "nav.dettes", icon: HandCoins, roles: ["admin", "agent_vente"] },
  { to: "/dashboard/transactions", label: "Transactions", labelKey: "nav.transactions", icon: ArrowLeftRight, roles: ["agent_montage"] },
  { to: "/dashboard/fournisseurs", label: "Fournisseurs", labelKey: "nav.fournisseurs", icon: Truck, roles: ["admin"] },
  { to: "/dashboard/mutuelles", label: "Mutuelles", labelKey: "nav.mutuelles", icon: HeartHandshake, roles: ["admin", "agent_vente"] },
  { to: "/dashboard/parametres", label: "Paramètres", labelKey: "nav.parametres", icon: Settings, roles: ["admin"], children: PARAMETRES_CHILDREN_BASE },
];


export function MainNav() {
  const { role } = useAuth();
  const t = useT();
  const label = (it: { label: string; labelKey?: TKey }) => (it.labelKey ? t(it.labelKey) : it.label);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const fetchMutuelleBadge = useServerFn(getMutuellesBadgeCount);
  const { data: mutBadge } = useQuery({
    queryKey: ["mutuelles-badge", role],
    queryFn: () => fetchMutuelleBadge(),
    refetchInterval: 30_000,
    enabled: role === "admin" || role === "agent_vente",
  });
  const mutCount = (mutBadge as { count: number } | undefined)?.count ?? 0;
  const fetchDettesCount = useServerFn(getDettesClientsCount);
  const { data: dettesCountData } = useQuery({
    queryKey: ["dettes-clients-count", role],
    queryFn: () => fetchDettesCount(),
    refetchInterval: 60_000,
    enabled: role === "admin" || role === "agent_vente",
  });
  const dettesCount = (dettesCountData as number | undefined) ?? 0;
  const { data: cartesCountData } = useQuery({
    queryKey: ["cartes-non-envoyees-count", role],
    queryFn: () => countCartesNonEnvoyees(),
    refetchInterval: 60_000,
    enabled: role === "admin" || role === "agent_vente",
  });
  const cartesCount = (cartesCountData as number | undefined) ?? 0;
  const [open, setOpen] = useState(false);
  const [paramOpen, setParamOpen] = useState(
    pathname.startsWith("/dashboard/parametres"),
  );

  const { enabled: gestionCarteOn } = useAddon("gestion_carte");
  const { enabled: rechercheCorrectionOn } = useAddon("recherche_correction");
  const { enabled: rdvOn } = useAddon("rendez_vous" as any);
  const caisseMasquee = useCaisseMasquee();
  if (!role) return null;

  const home = ROLE_HOME[role];
  const ITEMS: NavItem[] = [
    ...BASE_ITEMS.slice(0, 2), // home, commandes
    ...(rechercheCorrectionOn ? [BASE_ITEMS[2]] : []), // recherche-correction
    ...BASE_ITEMS.slice(3, 5), // mes-stats, clients
    ...(gestionCarteOn
      ? [{ to: "/dashboard/cartes", label: "Cartes", labelKey: "nav.cartes" as TKey, icon: CreditCard, roles: ["admin", "agent_vente"] as AppRole[] }]
      : []),
    ...(rdvOn
      ? [{ to: "/dashboard/rendez-vous", label: "Rendez-vous", icon: CalendarClock, roles: ["admin", "agent_vente"] as AppRole[] }]
      : []),
    ...BASE_ITEMS.slice(5),
  ];
  const items = ITEMS.filter((i) => i.roles.includes(role))
    .filter((i) => !(caisseMasquee && i.to === "/dashboard/caisses"))
    .map((i) =>
    i.to === "__home__" ? { ...i, to: home } : i,
  );

  const isItemActive = (item: NavItem | SubItem, exact?: boolean) =>
    exact
      ? pathname === item.to
      : pathname === item.to || pathname.startsWith(item.to + "/");

  const renderItem = (
    item: (typeof items)[number],
    variant: "horizontal" | "drawer",
  ) => {
    const isActive = isItemActive(item, item.exact);
    const Icon = item.icon;
    const showMutBadge = item.to === "/dashboard/mutuelles" && mutCount > 0;
    const showDettesBadge = item.to === "/dashboard/dettes" && dettesCount > 0;
    const showCartesBadge = item.to === "/dashboard/cartes" && cartesCount > 0;
    const hasChildren = item.children && item.children.length > 0;

    if (variant === "drawer") {
      if (hasChildren) {
        const groupOpen = paramOpen || isActive;
        return (
          <div key={item.to} className="flex flex-col">
            <button
              type="button"
              onClick={() => setParamOpen((v) => !v)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/10 text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="flex-1 text-left">{label(item)}</span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform",
                  groupOpen ? "rotate-180" : "",
                )}
              />
            </button>
            {groupOpen && (
              <div className="ml-6 mt-1 flex flex-col gap-0.5 border-l border-border pl-2">
                {item.children!.map((sub) => {
                  const subActive = isItemActive(sub);
                  const SubIcon = sub.icon;
                  return (
                    <Link
                      key={sub.to}
                      to={sub.to as never}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors",
                        subActive
                          ? "bg-primary/10 text-foreground font-medium"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      <SubIcon className="h-4 w-4 shrink-0" />
                      <span>{label(sub)}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      }
      return (
        <Link
          key={item.to}
          to={item.to as never}
          onClick={() => {
            dispatchListReset();
            setOpen(false);
          }}
          className={cn(
            "flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-colors",
            isActive
              ? "bg-primary/10 text-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <Icon className="h-5 w-5 shrink-0" />
          <span className="flex-1">{label(item)}</span>
          {showMutBadge && (
            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
              {mutCount > 99 ? "99+" : mutCount}
            </span>
          )}
          {showDettesBadge && (
            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
              {dettesCount > 99 ? "99+" : dettesCount}
            </span>
          )}
          {showCartesBadge && (
            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
              {cartesCount > 99 ? "99+" : cartesCount}
            </span>
          )}
        </Link>
      );
    }

    if (hasChildren) {
      return (
        <DropdownMenu key={item.to}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={cn(
                "relative inline-flex items-center gap-2 whitespace-nowrap px-4 py-3 text-sm font-medium transition-colors",
                isActive
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{label(item)}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              {isActive && (
                <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" />
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            {item.children!.map((sub) => {
              const SubIcon = sub.icon;
              const subActive = isItemActive(sub);
              return (
                <DropdownMenuItem key={sub.to} asChild>
                  <Link
                    to={sub.to as never}
                    onClick={() => dispatchListReset()}
                    className={cn(
                      "flex items-center gap-2",
                      subActive && "bg-muted font-medium",
                    )}
                  >
                    <SubIcon className="h-4 w-4" />
                    <span>{label(sub)}</span>
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }

    return (
      <Link
        key={item.to}
        to={item.to as never}
        onClick={() => dispatchListReset()}

        className={cn(
          "relative inline-flex items-center gap-2 whitespace-nowrap px-4 py-3 text-sm font-medium transition-colors",
          isActive
            ? "text-foreground"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Icon className="h-4 w-4" />
        <span className="relative">
          {label(item)}
          {showMutBadge && (
            <span className="absolute -right-3 -top-2 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {mutCount > 99 ? "99+" : mutCount}
            </span>
          )}
          {showDettesBadge && (
            <span className="absolute -right-3 -top-2 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {dettesCount > 99 ? "99+" : dettesCount}
            </span>
          )}
          {showCartesBadge && (
            <span className="absolute -right-3 -top-2 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {cartesCount > 99 ? "99+" : cartesCount}
            </span>
          )}
        </span>
        {isActive && (
          <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" />
        )}
      </Link>
    );
  };

  return (
    <nav className="border-b border-border bg-card">
      {/* Desktop horizontal nav */}
      <div className="mx-auto hidden max-w-7xl items-center gap-1 overflow-x-auto px-6 no-scrollbar lg:flex">
        {items.map((item) => renderItem(item, "horizontal"))}
      </div>

      {/* Mobile / tablet hamburger + quick nav */}
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-2 py-2 lg:hidden">
        {role !== "agent_montage" && (
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="sm" className="shrink-0 gap-2">
                <Menu className="h-5 w-5" />
                <span className="sr-only sm:not-sr-only sm:text-sm sm:font-medium">{t("header.menu")}</span>
                {mutCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
                    {mutCount > 99 ? "99+" : mutCount}
                  </span>
                )}
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[280px] p-0 sm:w-[320px]">
              <SheetHeader className="border-b border-border px-4 py-4 text-left">
                <SheetTitle>{t("nav.navigation")}</SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-1 p-3">
                {items.map((item) => renderItem(item, "drawer"))}
              </div>
            </SheetContent>
          </Sheet>
        )}

        {/* Quick horizontal nav (mobile/tablet) */}
        <div className="flex flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
          {items
            .filter((i) => {
              const quickPaths =
                role === "agent_montage"
                  ? [home, "/dashboard/commandes", "/dashboard/recherche-correction", "/dashboard/mes-stats", "/dashboard/transactions"]
                  : [home, "/dashboard/commandes", "/dashboard/clients", "/dashboard/mutuelles", "/dashboard/caisses"];
              return quickPaths.includes(i.to);
            })
            .sort((a, b) => {
              const order =
                role === "agent_montage"
                  ? [home, "/dashboard/commandes", "/dashboard/recherche-correction", "/dashboard/mes-stats", "/dashboard/transactions"]
                  : [home, "/dashboard/commandes", "/dashboard/clients", "/dashboard/mutuelles", "/dashboard/caisses"];
              return order.indexOf(a.to) - order.indexOf(b.to);
            })
            .map((item) => {
              const Icon = item.icon;
              const isActive = isItemActive(item, item.exact);
              const showMutBadge = item.to === "/dashboard/mutuelles" && mutCount > 0;
              const isHome = item.to === home;
              const hideLabel = isHome;
              return (
                <Link
                  key={item.to}
                  to={item.to as never}
                  className={cn(
                    "relative inline-flex shrink-0 flex-col items-center gap-0.5 rounded-md px-3 py-1.5 text-[11px] font-medium transition-colors",
                    isActive
                      ? "bg-primary/10 text-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                  aria-label={label(item)}
                >
                  <Icon className="h-5 w-5" />
                  {!hideLabel && <span className="max-w-[80px] truncate">{label(item)}</span>}
                  {showMutBadge && (
                    <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
                      {mutCount > 99 ? "99+" : mutCount}
                    </span>
                  )}
                </Link>
              );
            })}
        </div>
      </div>
    </nav>
  );
}
