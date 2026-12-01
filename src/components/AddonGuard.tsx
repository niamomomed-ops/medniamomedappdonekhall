import type { ReactNode } from "react";
import { Navigate } from "@tanstack/react-router";
import { useAddon } from "@/hooks/useAddon";
import type { AddonKey } from "@/lib/addons.functions";

export function AddonGuard({
  addon,
  fallback = "/dashboard",
  children,
}: {
  addon: AddonKey;
  fallback?: string;
  children: ReactNode;
}) {
  const { enabled, isLoading } = useAddon(addon);
  if (isLoading) return <div className="p-8 text-sm text-muted-foreground">Chargement…</div>;
  if (!enabled) return <Navigate to={fallback as never} />;
  return <>{children}</>;
}
