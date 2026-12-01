import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/parametres/")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/parametres/entreprise" });
  },
});
