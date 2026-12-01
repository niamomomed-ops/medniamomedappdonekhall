import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DateField } from "@/components/ui/date-field";
import { CorrectionInput } from "@/components/CorrectionInput";
import { CorrectionAnnexesUploader } from "@/components/CorrectionAnnexesUploader";
import { CorrectionAnnexesList } from "@/components/CorrectionAnnexesList";
import { sanitizeNameInput } from "@/lib/name";
import { cn } from "@/lib/utils";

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

export type PrescriptionInitial = {
  type?: "interne" | "externe";
  date_prescription?: string;
  correction_par?: string | null;
  od_sphere?: number;
  od_cylinder?: number;
  od_axe?: number;
  od_addition?: number;
  og_sphere?: number;
  og_cylinder?: number;
  og_axe?: number;
  og_addition?: number;
  note?: string | null;
};

export function PrescriptionFormBody({
  submitLabel,
  submitting,
  initial,
  withAnnexes = true,
  prescriptionId,
  canDeleteAnnexes = false,
  stickyFooter = false,
  onSubmit,
  onCancel,
}: {
  submitLabel: string;
  submitting: boolean;
  initial?: PrescriptionInitial;
  withAnnexes?: boolean;
  prescriptionId?: string;
  canDeleteAnnexes?: boolean;
  stickyFooter?: boolean;
  onSubmit: (v: PrescriptionFormValues) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [type, setType] = useState<"interne" | "externe" | "">(
    initial?.type ?? "",
  );
  const [date, setDate] = useState(initial?.date_prescription ?? "");
  
  const [correctionPar, setCorrectionPar] = useState(
    initial?.correction_par ?? "",
  );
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
    od_addition: initStr(initial?.od_addition, 2, true),
    og_sphere: initStr(initial?.og_sphere, 2, true),
    og_cylinder: initStr(initial?.og_cylinder, 2, true),
    og_axe: initStr(initial?.og_axe, 0),
    og_addition: initStr(initial?.og_addition, 2, true),
  });
  const [annexes, setAnnexes] = useState<File[]>([]);
  const [note, setNote] = useState<string>(initial?.note ?? "");
  const [zeroAddAck, setZeroAddAck] = useState(false);

  // Toggle "OD + OG (même addition)" — ON par défaut, OFF si les additions initiales diffèrent.
  const initOdAdd = Number(initial?.od_addition ?? 0);
  const initOgAdd = Number(initial?.og_addition ?? 0);
  const [singleAddOn, setSingleAddOn] = useState<boolean>(
    Math.abs(initOdAdd - initOgAdd) < 0.001,
  );
  const [singleAddition, setSingleAddition] = useState<string>(
    Math.abs(initOdAdd - initOgAdd) < 0.001 ? initStr(initOdAdd, 2, true) : "",
  );

  // Quand le toggle est ON, on synchronise l'addition unique vers OD et OG.
  useEffect(() => {
    if (!singleAddOn) return;
    setVals((s) => ({ ...s, od_addition: singleAddition, og_addition: singleAddition }));
  }, [singleAddOn, singleAddition]);

  const setVal = (k: keyof typeof vals, v: string) =>
    setVals((s) => ({ ...s, [k]: v }));

  const parseNum = (v: string): number => {
    if (v === "" || v === "-" || v === "." || v === "-.") return 0;
    const n = Number(v.replace(/^\+/, ""));
    return Number.isNaN(n) ? 0 : n;
  };
  const odCylZero = parseNum(vals.od_cylinder) === 0;
  const ogCylZero = parseNum(vals.og_cylinder) === 0;
  const numVals = {
    od_sphere: parseNum(vals.od_sphere),
    od_cylinder: parseNum(vals.od_cylinder),
    od_axe: odCylZero ? 0 : parseNum(vals.od_axe),
    od_addition: parseNum(vals.od_addition),
    og_sphere: parseNum(vals.og_sphere),
    og_cylinder: parseNum(vals.og_cylinder),
    og_axe: ogCylZero ? 0 : parseNum(vals.og_axe),
    og_addition: parseNum(vals.og_addition),
  };

  // Bouton grisé tant qu'une addition à 0 n'est pas explicitement confirmée.
  const additionBlocked = singleAddOn
    ? parseNum(singleAddition) === 0 && !zeroAddAck
    : (numVals.od_addition === 0 || numVals.og_addition === 0) && !zeroAddAck;



  return (
    <form
      className={cn("space-y-4", stickyFooter && "flex h-full flex-col space-y-0")}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!type) {
          toast.error("Le champ 'Type' est obligatoire");
          return;
        }
        if (!date) {
          toast.error("La date est obligatoire");
          return;
        }
        if (type === "interne" && !correctionPar.trim()) {
          toast.error("Le champ 'Correction effectuée par' est obligatoire");
          return;
        }
        if (singleAddOn) {
          if (numVals.od_addition === 0 && !zeroAddAck) {
            toast.error("Veuillez confirmer que l'addition est 0");
            return;
          }
        } else {
          if ((numVals.od_addition === 0 || numVals.og_addition === 0) && !zeroAddAck) {
            toast.error("Veuillez confirmer que l'addition est 0");
            return;
          }
        }
        await onSubmit({
          type: type as "interne" | "externe",
          date_prescription: date,
          correction_par: type === "interne" ? correctionPar.trim() : null,
          ...numVals,
          note: note.trim() ? note.trim() : null,
          annexes,
        });
      }}
    >
      <div className={cn("space-y-4", stickyFooter && "flex-1 overflow-y-auto pr-1")}>
        <div className="animate-blink-green-red rounded-lg border-2 px-3 py-2 text-center text-sm font-bold">
        <div>Ceci est la correction pour vision de loin</div>
        <div dir="rtl" lang="ar">هذا قياس(عبار) البعد</div>
      </div>

      {(["od", "og"] as const).map((eye) => (
        <div key={eye} className="rounded-lg border border-border p-3">
          <div className="mb-2 text-sm font-medium">
            {eye === "od" ? "Œil droit (OD)" : "Œil gauche (OG)"}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            {(["sphere", "cylinder", "axe", "addition"] as const).map((f) => {
              const key = `${eye}_${f}` as keyof typeof vals;
              const isAxe = f === "axe";
              const isAdd = f === "addition";
              const isSigned = f === "sphere" || f === "cylinder" || f === "addition";
              const numVal = numVals[key];
              const axeInvalid =
                isAxe && (numVal < 0 || numVal > 180 || !Number.isInteger(numVal));
              const axeDisabled =
                isAxe && numVals[`${eye}_cylinder` as keyof typeof vals] === 0;
              if (isAdd && singleAddOn) return null;
              return (
                <div key={f} className="space-y-1">
                  <Label className="text-xs capitalize">{f}</Label>
                  <CorrectionInput
                    value={vals[key]}
                    onChange={(v) => {
                      setVal(key, v);
                      if (isAdd) setZeroAddAck(false);
                    }}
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

      <div className="rounded-lg border border-border bg-muted/30 p-3">
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">Addition — OD + OG (même valeur)</span>
          <Switch checked={singleAddOn} onCheckedChange={setSingleAddOn} />
        </label>
        {singleAddOn && (
          <div className="mt-3 max-w-xs">
            <Label className="text-xs">Addition</Label>
            <CorrectionInput
              value={singleAddition}
              onChange={(v) => { setSingleAddition(v); setZeroAddAck(false); }}
              step={0.25}
              decimals={2}
              min={0}
              allowNegative={false}
              showPositiveSign
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Appliquée aux deux yeux.
            </p>
          </div>
        )}
        {((singleAddOn && parseNum(singleAddition) === 0) ||
          (!singleAddOn && (numVals.od_addition === 0 || numVals.og_addition === 0))) && (
          <label className="mt-3 flex items-start gap-2 rounded-md border border-amber-400 bg-amber-50 p-2 text-xs font-medium text-amber-900">
            <Checkbox
              checked={zeroAddAck}
              onCheckedChange={(v) => setZeroAddAck(v === true)}
              className="mt-0.5"
            />
            <span>Confirmer que l'addition est 0</span>
          </label>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Source <span dir="rtl" lang="ar">مصدر العبار</span> *</Label>
          <Select value={type} onValueChange={(v) => setType(v as "interne" | "externe")}>
            <SelectTrigger>
              <SelectValue placeholder="Sélectionner..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="interne">
                Interne - العبار من عندنا
              </SelectItem>
              <SelectItem value="externe">
                Externe - العبار من عند الطبيب
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Date *</Label>
          <DateField value={date} onChange={setDate} max={new Date().toISOString().slice(0, 10)} />
          {type === "externe" && (
            <p className="animate-blink-green-red rounded-md border px-2 py-1 text-center text-xs font-bold">
              Merci de saisir la date de la prescription du médecin
              <br />
              <span dir="rtl" lang="ar">المرجو إدخال التاريخ المسجل على ورقة الطبيب</span>
            </p>
          )}
        </div>
      </div>

      {type === "interne" && (
        <div className="space-y-2">
          <Label htmlFor="p-cor-par">Correction effectuée par *</Label>
          <Input
            id="p-cor-par"
            value={correctionPar}
            onChange={(e) => setCorrectionPar(sanitizeNameInput(e.target.value))}
            placeholder="Nom de la personne"
            maxLength={150}
            required
          />
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="p-note">Note</Label>
        <Textarea
          id="p-note"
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
      </div>

      <div className={cn(
        "flex flex-wrap justify-end gap-2 pt-2",
        stickyFooter && "sticky bottom-0 border-t border-border bg-background py-3"
      )}>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Annuler
          </Button>
        )}
        <Button
          type="submit"
          disabled={
            submitting ||
            additionBlocked ||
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
