import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { resetAllFacturesDateVide } from "@/lib/factures-mutuelle.functions";

export const Route = createFileRoute("/medjabus")({
  component: MedjabusPage,
});

function MedjabusPage() {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [updated, setUpdated] = useState(0);
  const [error, setError] = useState("");

  const onRollback = async () => {
    setState("loading");
    try {
      const res = await resetAllFacturesDateVide();
      setUpdated(res.updated);
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState("error");
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-xl font-semibold">Rollback « date vide »</h1>
      <p className="text-sm text-muted-foreground">
        Annule le « date vide » sur toutes les factures.
      </p>
      <button
        type="button"
        onClick={onRollback}
        disabled={state === "loading" || state === "done"}
        className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
      >
        {state === "loading" ? "En cours…" : "Annuler le date vide partout"}
      </button>
      {state === "done" && (
        <p className="text-sm text-green-600">
          Terminé : {updated} facture(s) remise(s) à jour.
        </p>
      )}
      {state === "error" && <p className="text-sm text-red-600">Erreur : {error}</p>}
    </div>
  );
}
