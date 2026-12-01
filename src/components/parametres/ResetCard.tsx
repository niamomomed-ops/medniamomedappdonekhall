import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Trash2, AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  RESET_ORDER,
  FULL_RESET_TABLES,
  SELECTIVE_TABLES,
  deleteAnnexesWithStorage,
  type AnyResetKey,
} from "./shared";

export function ResetCard() {
  const [fullOpen, setFullOpen] = useState(false);
  const [fullConfirm, setFullConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [selOpen, setSelOpen] = useState(false);
  const [selConfirm, setSelConfirm] = useState("");
  const [picked, setPicked] = useState<Set<AnyResetKey>>(new Set());

  const { finalSet, autoCount } = useMemo(() => {
    const s = new Set<AnyResetKey>(picked);
    let added = 0;
    const initialSize = s.size;
    for (const item of SELECTIVE_TABLES) {
      if (s.has(item.key) && item.deps) {
        for (const d of item.deps) {
          if (!s.has(d)) {
            s.add(d);
            added += 1;
          }
        }
      }
    }
    return { finalSet: s, autoCount: added, manualCount: initialSize };
  }, [picked]);

  const togglePick = (t: AnyResetKey, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(t);
    else next.delete(t);
    setPicked(next);
  };

  const runReset = async (tables: AnyResetKey[]) => {
    setBusy(true);
    try {
      const tableSet = new Set(tables);
      const all = RESET_ORDER.filter((t) => tableSet.has(t));
      for (const t of all) {
        if (t === "correction_annexes") {
          await deleteAnnexesWithStorage();
          continue;
        }
        const col = t === "demande_mutuelle_commandes" ? "demande_id" : "id";
        const { error } = await supabase
          .from(t as any)
          .delete()
          .neq(col, "00000000-0000-0000-0000-000000000000");
        if (error) throw new Error(`${t} : ${error.message}`);
      }
      return true;
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur lors du reset");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const runFull = async () => {
    const ok = await runReset(FULL_RESET_TABLES);
    if (ok) {
      toast.success("✅ Reset complet effectué (user_roles, entreprise, personnel conservés)");
      setFullOpen(false);
      setFullConfirm("");
    }
  };

  const runSelective = async () => {
    const ok = await runReset(Array.from(finalSet));
    if (ok) {
      toast.success(`✅ Reset effectué — ${finalSet.size} tables vidées`);
      setSelOpen(false);
      setSelConfirm("");
      setPicked(new Set());
    }
  };

  return (
    <Card className="border-destructive/50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-destructive">
          <AlertTriangle className="h-5 w-5" /> Réinitialiser les données
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          🔴 DANGER — Cette action supprime définitivement des données. Elle ne peut pas être annulée.
          Assurez-vous d'avoir un backup.
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Reset complet</h3>
          <p className="text-xs text-muted-foreground">
            Supprime toutes les données métier. Les utilisateurs et rôles sont conservés.
          </p>
          <Button variant="destructive" onClick={() => setFullOpen(true)} disabled={busy}>
            <Trash2 className="mr-2 h-4 w-4" /> Reset complet
          </Button>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Reset sélectif</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SELECTIVE_TABLES.map((it) => {
              const isAuto = finalSet.has(it.key) && !picked.has(it.key);
              return (
                <label
                  key={it.key}
                  className={`flex items-start gap-2 rounded-md border p-2 text-sm ${
                    isAuto ? "bg-muted/50" : ""
                  }`}
                >
                  <Checkbox
                    checked={finalSet.has(it.key)}
                    disabled={isAuto || busy}
                    onCheckedChange={(c) => togglePick(it.key, Boolean(c))}
                  />
                  <div>
                    <div className="font-medium">
                      {it.label}
                      {isAuto && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          (dépendance auto)
                        </span>
                      )}
                    </div>
                    {it.description ? (
                      <div className="text-xs text-muted-foreground">
                        {it.description}
                      </div>
                    ) : it.deps ? (
                      <div className="text-xs text-muted-foreground">
                        Supprime aussi : {it.deps.join(", ")}
                      </div>
                    ) : null}
                  </div>
                </label>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            {picked.size} tables sélectionnées — {autoCount} ajoutées automatiquement (dépendances)
          </p>
          <Button
            variant="destructive"
            disabled={finalSet.size === 0 || busy}
            onClick={() => setSelOpen(true)}
          >
            <Trash2 className="mr-2 h-4 w-4" /> Supprimer la sélection
          </Button>
        </div>
      </CardContent>

      <ConfirmResetDialog
        open={fullOpen}
        onOpenChange={(o) => {
          setFullOpen(o);
          if (!o) setFullConfirm("");
        }}
        title="Reset complet de la base"
        description="Êtes-vous sûr de vouloir supprimer TOUTES les données ? Cette action est irréversible."
        confirmWord="RESET"
        value={fullConfirm}
        onValue={setFullConfirm}
        busy={busy}
        onConfirm={runFull}
      />

      <ConfirmResetDialog
        open={selOpen}
        onOpenChange={(o) => {
          setSelOpen(o);
          if (!o) setSelConfirm("");
        }}
        title={`Supprimer ${finalSet.size} tables`}
        description={`Tables : ${Array.from(finalSet).join(", ")}. Cette action est irréversible.`}
        confirmWord="SUPPRIMER"
        value={selConfirm}
        onValue={setSelConfirm}
        busy={busy}
        onConfirm={runSelective}
      />
    </Card>
  );
}

function ConfirmResetDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmWord,
  value,
  onValue,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  confirmWord: string;
  value: string;
  onValue: (s: string) => void;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const handleOpen = (o: boolean) => {
    if (!o) setStep(1);
    onOpenChange(o);
  };
  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-destructive">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {step === 2 && (
          <div className="space-y-2">
            <Label>Tapez « {confirmWord} » pour confirmer</Label>
            <Input
              value={value}
              onChange={(e) => onValue(e.target.value)}
              autoFocus
              placeholder={confirmWord}
            />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpen(false)} disabled={busy}>
            Annuler
          </Button>
          {step === 1 ? (
            <Button variant="destructive" onClick={() => setStep(2)}>
              Continuer →
            </Button>
          ) : (
            <Button
              variant="destructive"
              disabled={value !== confirmWord || busy}
              onClick={onConfirm}
            >
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmer la suppression
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
