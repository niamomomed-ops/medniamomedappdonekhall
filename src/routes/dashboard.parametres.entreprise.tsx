import { createFileRoute } from "@tanstack/react-router";
import { EntrepriseProfileCard } from "@/components/EntrepriseProfileCard";

export const Route = createFileRoute("/dashboard/parametres/entreprise")({
  component: () => <EntrepriseProfileCard />,
});
