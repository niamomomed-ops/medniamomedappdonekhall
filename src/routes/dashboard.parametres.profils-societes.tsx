import { createFileRoute } from "@tanstack/react-router";
import { ProfilSocietesManager } from "@/components/ProfilSocietesManager";

export const Route = createFileRoute("/dashboard/parametres/profils-societes")({
  component: () => <ProfilSocietesManager />,
});
