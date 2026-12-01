import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CorrectionInput } from "@/components/CorrectionInput";
import { CorrectionAnnexesUploader } from "@/components/CorrectionAnnexesUploader";
import { CorrectionAnnexesList } from "@/components/CorrectionAnnexesList";
import { sanitizeNameInput } from "@/lib/name";

export type PrescriptionInitial = {
  type?: string | null;
  date_prescription?: string;
  correction_par?: string | null;
  od_sphere?: number | null;
  od_cylinder?: number | null;
  od_axe?: number | null;
  od_addition?: number | null;
  og_sphere?: number | null;
  og_cylinder?: number | null;
  og_axe?: number | null;
  og_addition?: number | null;
  note?: string | null;
};

export type PrescriptionFormValues = {
  type: "interne" | "externe";
  date_prescription: string;
  correction_par: string | null;
  od_sphere: number;
  od_cylinder: number;
  od_axe: number;
  od_addition: number;
  og_sphere: number;
  og_cylinder: number;
  og_axe: number;
  og_addition: number;
  note: string | null;
  annexes: File[];
};

export function PrescriptionForm({
  initial,
  submitLabel,
  submitting,
  withAnnexes = true,
  prescriptionId,
  canDeleteAnnexes = false,
  onSubmit,
  onCancel,
}: {
  initial?: PrescriptionInitial;
  submitLabel: string;
  submitting: boolean;
  withAnnexes?: boolean;
  prescriptionId?: string;
  canDeleteAnnexes?: boolean;
  onSubmit: (v: PrescriptionFormValues) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [type, setType] = useState<"interne" | "externe">(
    (initial?.type as "interne" | "externe") ?? "interne",
  );
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(initial?.date_prescription ?? today);
  const [correctionPar, setCorrectionPar] = useState(initial?.correction_par ?? "");
  const initStr = (v: number | null | undefined, decimals = 2, signed = false): string => {
    if (v === null || v === undefined) return "";
    const n = Number(v);
    const s = decimals > 0 ? n.toFixed(decimals) : String(Math.round(n));
    return signed && n > 0 ? `+${s}` : s;
  };
  const [vals, setVals] = useState({
    od_sphere: initStr(initial?.od_sphere, 2, true),
    od_cylinder: initStr(initial?.od_cylinder, 2, true),
    od_axe: initStr(initial?.od_axe, 0),
    od_addition: initStr(initial?.od_addition),
    og_sphere: initStr(initial?.og_sphere, 2, true),
    og_cylinder: initStr(initial?.og_cylinder, 2, true),
    og_axe: initStr(initial?.og_axe, 0),
    og_addition: initStr(initial?.og_addition),
  });
  const [annexes, setAnnexes] = useState<File[]>([]);
  const [note, setNote] = useState<string>(initial?.note ?? "");

  const setVal = (k: keyof typeof vals, v: string) =>
    setVals((s) => {
      const next = { ...s, [k]: v };
      if (k === "od_cylinder" && parseNum(v) === 0) next.od_axe = "";
      if (k === "og_cylinder" && parseNum(v) === 0) next.og_axe = "";
      return next;
    });

  const parseNum = (v: string): number => {
    if (v === "" || v === "-" || v === "." || v === "-.") return 0;
    const n = Number(v.replace(/^\+/, ""));
    return Number.isNaN(n) ? 0 : n;
  };
  const numVals = {
    od_sphere: parseNum(vals.od_sphere),
    od_cylinder: parseNum(vals.od_cylinder),
    od_axe: parseNum(vals.od_axe),
    od_addition: parseNum(vals.od_addition),
    og_sphere: parseNum(vals.og_sphere),
    og_cylinder: parseNum(vals.og_cylinder),
    og_axe: parseNum(vals.og_axe),
    og_addition: parseNum(vals.og_addition),
  };

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (type === "interne" && !correctionPar.trim()) {
          toast.error("Le champ 'Correction effectuée par' est obligatoire");
          return;
        }
        await onSubmit({
          type,
          date_prescription: date,
          correction_par: type === "interne" ? correctionPar.trim() : null,
          ...numVals,
          note: note.trim() ? note.trim() : null,
          annexes,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Type</Label>
          <Select value={type} onValueChange={(v) => setType(v as "interne" | "externe")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="interne">Interne</SelectItem>
              <SelectItem value="externe">Externe</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="pf-date">Date</Label>
          <DateField
            id="pf-date"
            value={date}
            onChange={setDate}
            required
            allowClear={false}
            max={new Date().toLocaleDateString("sv-SE")}
          />
        </div>
      </div>

      {type === "interne" && (
        <div className="space-y-2">
          <Label htmlFor="pf-cor-par">Correction effectuée par *</Label>
          <Input
            id="pf-cor-par"
            value={correctionPar}
            onChange={(e) => setCorrectionPar(sanitizeNameInput(e.target.value))}
            placeholder="Nom de la personne"
            maxLength={150}
            required
          />
        </div>
      )}

      {(["od", "og"] as const).map((eye) => (
        <div key={eye} className="rounded-lg border border-border p-3">
          <div className="mb-2 text-sm font-medium">
            {eye === "od" ? "Œil droit (OD)" : "Œil gauche (OG)"}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(["sphere", "cylinder", "axe", "addition"] as const).map((f) => {
              const key = `${eye}_${f}` as keyof typeof vals;
              const isAxe = f === "axe";
              const isAdd = f === "addition";
              const isSigned = f === "sphere" || f === "cylinder";
              const numVal = numVals[key];
              const axeInvalid =
                isAxe && (numVal < 0 || numVal > 180 || !Number.isInteger(numVal));
              const axeDisabled =
                isAxe && numVals[`${eye}_cylinder` as keyof typeof vals] === 0;
              return (
                <div key={f} className="space-y-1">
                  <Label className="text-xs capitalize">{f}</Label>
                  <CorrectionInput
                    value={vals[key]}
                    onChange={(v) => setVal(key, v)}
                    step={isAxe ? 1 : 0.25}
                    decimals={isAxe ? 0 : 2}
                    min={isAxe || isAdd ? 0 : undefined}
                    max={isAxe ? 180 : undefined}
                    allowNegative={!isAxe && !isAdd}
                    showPositiveSign={!isAxe}
                    invalid={axeInvalid}
                    disabled={axeDisabled}
                  />
                  {axeInvalid && !axeDisabled && (
                    <p className="text-xs font-medium text-destructive">
                      L'axe doit être compris entre 0 et 180°
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <div className="space-y-2">
        <Label htmlFor="pf-note">Note</Label>
        <Textarea
          id="pf-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Observations, remarques..."
          maxLength={2000}
          rows={3}
        />
      </div>

      {withAnnexes && (
        <div className="space-y-3">
          {prescriptionId && (
            <CorrectionAnnexesList
              prescriptionId={prescriptionId}
              canDelete={canDeleteAnnexes}
              mode="client"
            />
          )}
          <CorrectionAnnexesUploader value={annexes} onChange={setAnnexes} />
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Annuler
          </Button>
        )}
        <Button
          type="submit"
          disabled={
            submitting ||
            numVals.od_axe < 0 ||
            numVals.od_axe > 180 ||
            numVals.og_axe < 0 ||
            numVals.og_axe > 180 ||
            !Number.isInteger(numVals.od_axe) ||
            !Number.isInteger(numVals.og_axe)
          }
        >
          {submitting ? "Enregistrement…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
