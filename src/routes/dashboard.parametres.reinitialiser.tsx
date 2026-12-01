import { createFileRoute } from "@tanstack/react-router";
import { ResetCard } from "@/components/parametres/ResetCard";
import { PasswordGate } from "@/components/PasswordGate";

export const Route = createFileRoute("/dashboard/parametres/reinitialiser")({
  component: () => (
    <PasswordGate title="Réinitialiser">
      <ResetCard />
    </PasswordGate>
  ),
});
