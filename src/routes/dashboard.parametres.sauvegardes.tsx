import { createFileRoute } from "@tanstack/react-router";
import { BackupCard } from "@/components/parametres/BackupCard";
import { BackupScheduleCard } from "@/components/parametres/BackupScheduleCard";
import { PasswordGate } from "@/components/PasswordGate";

export const Route = createFileRoute("/dashboard/parametres/sauvegardes")({
  component: SauvegardesPage,
});

function SauvegardesPage() {
  return (
    <PasswordGate title="Sauvegardes">
      <div className="space-y-6">
        <BackupCard />
        <BackupScheduleCard />
      </div>
    </PasswordGate>
  );
}

