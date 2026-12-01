import { createFileRoute } from "@tanstack/react-router";
import { ImportCard } from "@/components/parametres/ImportCard";
import { PasswordGate } from "@/components/PasswordGate";

export const Route = createFileRoute("/dashboard/parametres/restaurer")({
  component: () => (
    <PasswordGate title="Restaurer">
      <ImportCard />
    </PasswordGate>
  ),
});
