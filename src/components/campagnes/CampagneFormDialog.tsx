import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DateField } from "@/components/ui/date-field";
import { campagneStatuts, type CampagneStatut } from "@/lib/campagnes.schemas";

export type CampagneFormValues = {
  nom: string;
  date_campagne: string;
  medecin: string;
  lieu: string;
  prix_consultation: number;
  statut: CampagneStatut;
  notes: string;
};

const STATUT_LABEL: Record<CampagneStatut, string> = {
  active: "Active",
  planifiee: "Planifiée",
  cloturee: "Clôturée",
};

export function CampagneFormDialog({
  open,
  onOpenChange,
  initial,
  submitting,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial?: Partial<CampagneFormValues> | undefined;
  submitting: boolean;
  onSubmit: (v: CampagneFormValues) => void;
}) {
  const [nom, setNom] = useState("");
  const [date, setDate] = useState("");
  const [medecin, setMedecin] = useState("");
  const [lieu, setLieu] = useState("");
  const [prix, setPrix] = useState("0");
  const [statut, setStatut] = useState<CampagneStatut>("active");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setNom(initial?.nom ?? "");
    setDate(initial?.date_campagne ?? "");
    setMedecin(initial?.medecin ?? "");
    setLieu(initial?.lieu ?? "");
    setPrix(
      initial?.prix_consultation != null ? String(initial.prix_consultation) : "0",
    );
    setStatut(initial?.statut ?? "active");
    setNotes(initial?.notes ?? "");
  }, [open, initial]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {initial?.nom ? "Modifier la campagne" : "Nouvelle campagne"}
          </DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const p = parseFloat(prix.replace(",", "."));
            onSubmit({
              nom: nom.trim(),
              date_campagne: date,
              medecin: medecin.trim(),
              lieu: lieu.trim(),
              prix_consultation: Number.isFinite(p) ? p : 0,
              statut,
              notes: notes.trim(),
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="camp-nom">Nom *</Label>
            <Input
              id="camp-nom"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              required
              maxLength={150}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="camp-date">Date</Label>
              <DateField value={date} onChange={setDate} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-prix">Prix consultation *</Label>
              <Input
                id="camp-prix"
                inputMode="decimal"
                value={prix}
                onFocus={() => {
                  if (parseFloat(prix.replace(",", ".")) === 0) setPrix("");
                }}
                onBlur={() => {
                  const p = parseFloat(prix.replace(",", "."));
                  setPrix(Number.isFinite(p) && p > 0 ? String(p) : "0");
                }}
                onChange={(e) => setPrix(e.target.value.replace(/[^\d.,]/g, ""))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-medecin">Médecin</Label>
              <Input
                id="camp-medecin"
                value={medecin}
                onChange={(e) => setMedecin(e.target.value)}
                maxLength={150}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-lieu">Lieu</Label>
              <Input
                id="camp-lieu"
                value={lieu}
                onChange={(e) => setLieu(e.target.value)}
                maxLength={200}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Statut</Label>
            <div className="flex flex-wrap gap-2">
              {campagneStatuts.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatut(s)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    statut === s
                      ? "bg-primary text-primary-foreground"
                      : "border border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {STATUT_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camp-notes">Notes</Label>
            <Textarea
              id="camp-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={2000}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={submitting || !nom.trim()}>
              {submitting ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
