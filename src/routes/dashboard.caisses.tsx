import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { useCaisseMasqueeState } from "@/hooks/useCaisseMasquee";

export const Route = createFileRoute("/dashboard/caisses")({
  component: CaissesLayout,
});

function CaissesLayout() {
  const { masquee, isLoading } = useCaisseMasqueeState();
  if (isLoading) return <div className="p-8 text-sm text-muted-foreground">Chargement…</div>;
  if (masquee) return <Navigate to="/dashboard/agent-vente" />;
  return <Outlet />;
}
