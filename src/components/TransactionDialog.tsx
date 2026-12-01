import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmCodeField } from "@/components/ConfirmCodeField";
import { cn } from "@/lib/utils";

export type TransactionSubmitInput = {
  type: "entree" | "sortie";
  amount: number;
  description?: string;
  target_agent_id?: string;
};

export function TransactionDialog({
  mode,
  initial,
  onSubmit,
  submitting,
  canSelectAgent,
  agents,
  title,
  lockType,
  amountPlaceholder,
}: {
  mode: "create" | "edit";
  initial?: { type: "entree" | "sortie"; amount: string; description: string };
  onSubmit: (input: TransactionSubmitInput) => Promise<void>;
  submitting: boolean;
  canSelectAgent: boolean;
  agents: { id: string; name: string; open_caisse_id: string | null }[];
  /** Titre personnalisé (ex. "Versement commande"). */
  title?: string;
  /** Force le type et masque le sélecteur Entrée/Sortie. */
  lockType?: "entree" | "sortie";
  amountPlaceholder?: string;
}) {
  const [type, setType] = useState<"entree" | "sortie" | null>(
    lockType ?? initial?.type ?? null,
  );
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [typeError, setTypeError] = useState(false);
  const [confirmValid, setConfirmValid] = useState(false);
  const [targetAgent, setTargetAgent] = useState<string>("");
  const [agentError, setAgentError] = useState(false);
  const amountNum = Number(amount);
  const amountValid = amount !== "" && Number.isFinite(amountNum) && amountNum > 0;
  const descValid = description.trim().length >= 3;
  const needsAgent = mode === "create" && canSelectAgent;
  const agentOk = !needsAgent || !!targetAgent;

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>
          {title ??
            (mode === "edit" ? "Modifier la transaction" : "Nouvelle transaction")}
        </DialogTitle>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!type) {
            setTypeError(true);
            return;
          }
          if (needsAgent && !targetAgent) {
            setAgentError(true);
            return;
          }
          const n = Number(amount);
          if (!Number.isFinite(n) || n <= 0) {
            toast.error("Montant invalide");
            return;
          }
          const trimmedDesc = description.trim();
          if (trimmedDesc.length < 3) {
            toast.error("La description est obligatoire (min. 3 caractères).");
            return;
          }
          await onSubmit({
            type,
            amount: n,
            description: trimmedDesc,
            target_agent_id: needsAgent ? targetAgent : undefined,
          });
          if (mode === "create") {
            setAmount("");
            setDescription("");
            setType(lockType ?? null);
            setTargetAgent("");
          }
        }}
      >
        {needsAgent && (
          <div className="space-y-2">
            <Label htmlFor="tx-agent">Agent de vente (caisse à créditer/débiter)</Label>
            <select
              id="tx-agent"
              value={targetAgent}
              onChange={(e) => {
                setTargetAgent(e.target.value);
                setAgentError(false);
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              required
            >
              <option value="" disabled>Sélectionner un agent…</option>
              {agents.map((a) => {
                const disabled = !a.open_caisse_id;
                return (
                  <option key={a.id} value={a.id} disabled={disabled}>
                    {a.name}
                    {disabled ? " — caisse fermée" : ""}
                  </option>
                );
              })}
            </select>
            {agentError && !targetAgent && (
              <p className="text-xs text-destructive">Veuillez sélectionner un agent.</p>
            )}
            {agents.length > 0 && !agents.some((a) => a.open_caisse_id) && (
              <p className="text-xs text-muted-foreground">
                Aucun agent n'a actuellement de caisse ouverte.
              </p>
            )}
          </div>
        )}
        {!lockType && (
          <div className="space-y-2">
            <Label>Type</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setType("entree");
                  setTypeError(false);
                }}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-md border-2 px-4 py-2.5 text-sm font-medium transition-colors",
                  type === "entree"
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400"
                    : "border-border bg-muted/40 text-muted-foreground hover:bg-muted",
                )}
              >
                <Plus className="h-4 w-4" /> Entrée
              </button>
              <button
                type="button"
                onClick={() => {
                  setType("sortie");
                  setTypeError(false);
                }}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-md border-2 px-4 py-2.5 text-sm font-medium transition-colors",
                  type === "sortie"
                    ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-400"
                    : "border-border bg-muted/40 text-muted-foreground hover:bg-muted",
                )}
              >
                <span className="text-base leading-none">−</span> Sortie
              </button>
            </div>
            {typeError && !type && (
              <p className="text-xs text-destructive">
                Veuillez sélectionner un type de transaction
              </p>
            )}
          </div>
        )}
        {type && (
          <>
            <div className="space-y-2">
              <Label htmlFor="tx-amount">Montant</Label>
              <Input
                id="tx-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                placeholder={amountPlaceholder ?? "0.00"}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tx-desc">
                Description <span className="text-destructive">*</span>
              </Label>
              <Input
                id="tx-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                minLength={3}
                maxLength={500}
                required
                placeholder="Motif de la transaction"
              />
            </div>
          </>
        )}
        {amountValid && (
          <ConfirmCodeField
            amount={amountNum}
            onValidChange={setConfirmValid}
            label={
              type === "sortie"
                ? "Sortie de caisse — recopiez le code pour confirmer le montant."
                : "Pour confirmer, veuillez ressaisir le code affiché ci-dessous."
            }
          />
        )}
        <DialogFooter>
          <Button
            type="submit"
            disabled={
              submitting || !amountValid || !confirmValid || !type || !agentOk || !descValid
            }
          >
            {submitting
              ? mode === "edit"
                ? "Mise à jour…"
                : "Enregistrement…"
              : mode === "edit"
                ? "Mettre à jour"
                : "Enregistrer"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
