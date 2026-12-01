import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listCaissesForDate } from "@/lib/commandes.functions";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  reste: number;
  defaultDate?: string | null; // YYYY-MM-DD
  isPending: boolean;
  onSubmit: (v: { caisse_id: string; amount: number; note: string | null }) => void;
};

const todayKey = () => new Date().toISOString().slice(0, 10);

export function CommandeCorrectionPaiementDialog({
  open,
  onOpenChange,
  reste,
  defaultDate,
  isPending,
  onSubmit,
}: Props) {
  const [date, setDate] = useState(defaultDate || todayKey());
  const [caisseId, setCaisseId] = useState<string>("");
  const [amount, setAmount] = useState(reste.toFixed(2));
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setDate(defaultDate || todayKey());
    setCaisseId("");
    setAmount(reste.toFixed(2));
    setNote("");
  }, [open, defaultDate, reste]);

  const fetchCaisses = useServerFn(listCaissesForDate);
  const { data: caisses = [], isLoading } = useQuery({
    queryKey: ["caisses-for-date", date],
    queryFn: () => fetchCaisses({ data: { date } }),
    enabled: open && /^\d{4}-\d{2}-\d{2}$/.test(date),
  });

  const amt = Number(amount);
  const amtValid = Number.isFinite(amt) && amt > 0 && amt <= reste + 0.001;
  const canSubmit = !!caisseId && amtValid && !isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Corriger le règlement</DialogTitle>
          <DialogDescription>
            Enregistre un règlement oublié lors de la récupération : il est
            encaissé dans la caisse choisie et la dette disparaît.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="corr-date">Journée de la caisse</Label>
            <Input
              id="corr-date"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setCaisseId("");
              }}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Caisse</Label>
            <Select value={caisseId} onValueChange={setCaisseId} disabled={isLoading}>
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    isLoading
                      ? "Chargement…"
                      : caisses.length === 0
                        ? "Aucune caisse ce jour-là"
                        : "Choisir la caisse…"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {caisses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {(c.agent_name ?? "—") + (c.label ? ` — ${c.label}` : "")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="corr-amount">Montant encaissé</Label>
            <Input
              id="corr-amount"
              type="number"
              step="0.01"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Reste à payer : {reste.toFixed(2)}
            </p>
            {!amtValid && (
              <p className="text-xs text-destructive">
                Saisissez un montant entre 0 et {reste.toFixed(2)}.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="corr-note">Note (optionnel)</Label>
            <Textarea
              id="corr-note"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Correction — règlement non saisi à la livraison"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            Annuler
          </Button>
          <Button
            disabled={!canSubmit}
            onClick={() =>
              canSubmit &&
              onSubmit({
                caisse_id: caisseId,
                amount: amt,
                note: note.trim() ? note.trim() : null,
              })
            }
          >
            {isPending ? "Enregistrement…" : "Enregistrer le règlement"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
