import { useEffect, useMemo, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Download, MessageCircle, Save, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CartePreview, type CartePreviewData } from "@/components/CartePreview";
import carteBgUrl from "@/assets/carte-bg.webp";
import {
  CARTE_TYPE_VERRE_LABELS,
  computeExpiration,
  getCarteByCommande,
  markCarteEnvoyee,
  upsertCarte,
  type CarteTypeVerre,
} from "@/lib/cartes.functions";
import { CarteWhatsappDialog } from "@/components/CarteWhatsappDialog";
import { ClientPhoneMissingChip } from "@/components/ClientPhoneMissingChip";
import { isValidPhone } from "@/lib/phone";
import { CorrectionInput } from "@/components/CorrectionInput";
import { useNavigate } from "@tanstack/react-router";


const INDICE_OPTIONS = ["1.50", "1.56", "1.59", "1.60", "1.67", "1.74"];
const VERRE_TYPE_OPTIONS = ["Organique", "Minérale", "Progressif"];
const TRAITEMENT_OPTIONS = [
  "Blanc",
  "Anti-reflet",
  "Photochromique brun",
  "Photochromique gris",
  "Anti lumière bleue",
  "Anti lumière bleue anti UV",
];

export type CommandeForCarte = {
  id: string;
  client_id: string;
  type: string | null;
  type_verres: string | null;
  date_livraison: string | null;
  od_sphere: number | null;
  od_cylinder: number | null;
  od_axe: number | null;
  od_addition: number | null;
  og_sphere: number | null;
  og_cylinder: number | null;
  og_axe: number | null;
  og_addition: number | null;
  clients?: {
    nom_complet: string | null;
    telephone?: string | null;
    whatsapp?: string | null;
    ep_od?: number | null;
    ep_og?: number | null;
  } | null;
};

function commandeTypeToVerre(t: string | null | undefined): CarteTypeVerre {
  if (t === "progressif") return "progressif";
  if (t === "double_foyer") return "double_foyer";
  return "monofocal";
}

export function CarteEditor({
  commande,
  clientNom,
  onSaved,
}: {
  commande: CommandeForCarte;
  clientNom: string | null;
  onSaved?: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const previewRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  const existingQ = useQuery({
    queryKey: ["carte", commande.id],
    queryFn: () => getCarteByCommande(commande.id),
  });
  const existing = existingQ.data ?? null;

  const initialIssue = useMemo(
    () => commande.date_livraison?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
    [commande.date_livraison],
  );

  const [dateIssue, setDateIssue] = useState(initialIssue);
  const [typeVerre, setTypeVerre] = useState<CarteTypeVerre>("monofocal");
  const [typeVerreDetail, setTypeVerreDetail] = useState<string>("");
  const [verreType, setVerreType] = useState<string>("");
  const [verreTraitement, setVerreTraitement] = useState<string>("");
  const [verreIndice, setVerreIndice] = useState<string>("");
  const [dpMm, setDpMm] = useState<string>("");
  const [sphereOd, setSphereOd] = useState<string>("");
  const [cylindreOd, setCylindreOd] = useState<string>("");
  const [axeOd, setAxeOd] = useState<string>("");
  const [addOd, setAddOd] = useState<string>("");
  const [sphereOg, setSphereOg] = useState<string>("");
  const [cylindreOg, setCylindreOg] = useState<string>("");
  const [axeOg, setAxeOg] = useState<string>("");
  const [addOg, setAddOg] = useState<string>("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (hydrated || existingQ.isLoading) return;
    if (existing) {
      setDateIssue(existing.date_issue);
      setTypeVerre(existing.type_verre);
      setTypeVerreDetail(existing.type_verre_detail ?? "");
      setDpMm(existing.dp_mm ? existing.dp_mm.toString() : "");
      setSphereOd(existing.sphere_od?.toString() ?? "");
      setCylindreOd(existing.cylindre_od?.toString() ?? "");
      setAxeOd(existing.axe_od?.toString() ?? "");
      setAddOd(existing.add_od?.toString() ?? "");
      setSphereOg(existing.sphere_og?.toString() ?? "");
      setCylindreOg(existing.cylindre_og?.toString() ?? "");
      setAxeOg(existing.axe_og?.toString() ?? "");
      setAddOg(existing.add_og?.toString() ?? "");
    } else {
      setDateIssue(initialIssue);
      setTypeVerre(commandeTypeToVerre(commande.type));
      setTypeVerreDetail(commande.type_verres ?? "");
      // Prefill DP from client's EP OD + EP OG when available
      const epOd = commande.clients?.ep_od;
      const epOg = commande.clients?.ep_og;
      if (epOd != null && epOg != null) {
        setDpMm(String(Number(epOd) + Number(epOg)));
      } else if (epOd != null) {
        setDpMm(String(Number(epOd)));
      } else if (epOg != null) {
        setDpMm(String(Number(epOg)));
      }
      setSphereOd(commande.od_sphere?.toString() ?? "");
      setCylindreOd(commande.od_cylinder?.toString() ?? "");
      setAxeOd(commande.od_axe?.toString() ?? "");
      setAddOd(commande.od_addition?.toString() ?? "");
      setSphereOg(commande.og_sphere?.toString() ?? "");
      setCylindreOg(commande.og_cylinder?.toString() ?? "");
      setAxeOg(commande.og_axe?.toString() ?? "");
      setAddOg(commande.og_addition?.toString() ?? "");
    }
    setHydrated(true);
  }, [existing, existingQ.isLoading, commande, initialIssue, hydrated]);

  // Hydrate verre dropdowns from existing typeVerreDetail (best-effort parse)
  useEffect(() => {
    if (!hydrated) return;
    const segments = typeVerreDetail.split(/\s+[—–]\s+/).map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      const im = /^Indice\s+([\d.]+)$/i.exec(seg);
      if (im && !verreIndice) { setVerreIndice(im[1]); continue; }
      if (VERRE_TYPE_OPTIONS.includes(seg) && !verreType) { setVerreType(seg); continue; }
      if (TRAITEMENT_OPTIONS.includes(seg) && !verreTraitement) { setVerreTraitement(seg); continue; }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Rebuild typeVerreDetail from dropdowns
  useEffect(() => {
    if (!verreType && !verreTraitement && !verreIndice) return;
    const parts: string[] = [];
    if (verreType) parts.push(verreType);
    if (verreTraitement) parts.push(verreTraitement);
    if (verreIndice) parts.push(`Indice ${verreIndice}`);
    setTypeVerreDetail(parts.join(" — "));
  }, [verreType, verreTraitement, verreIndice]);

  const dateExpiration = useMemo(() => computeExpiration(dateIssue), [dateIssue]);
  const forceShowAdd = commande.type === "vision_pres";
  const showAdd = typeVerre !== "monofocal" || forceShowAdd;

  const num = (v: string): number | null => {
    const t = v.trim();
    if (!t) return null;
    const n = Number(t.replace(",", "."));
    return Number.isNaN(n) ? null : n;
  };

  const previewData: CartePreviewData = {
    clientNom: clientNom ?? "",
    dateIssue,
    dateExpiration,
    typeVerre,
    typeVerreDetail: typeVerreDetail || null,
    dpMm: num(dpMm),
    sphereOd: num(sphereOd),
    cylindreOd: num(cylindreOd),
    axeOd: num(axeOd),
    addOd: showAdd ? num(addOd) : null,
    sphereOg: num(sphereOg),
    cylindreOg: num(cylindreOg),
    axeOg: num(axeOg),
    addOg: showAdd ? num(addOg) : null,
    forceShowAdd,
  };


  const saveMut = useMutation({
    mutationFn: () =>
      upsertCarte({
        id: existing?.id,
        commande_id: commande.id,
        client_id: commande.client_id,
        date_issue: dateIssue,
        date_expiration: dateExpiration,
        type_verre: typeVerre,
        type_verre_detail: typeVerreDetail || null,
        dp_mm: num(dpMm),
        sphere_od: num(sphereOd),
        cylindre_od: num(cylindreOd),
        axe_od: num(axeOd),
        add_od: showAdd ? num(addOd) : null,
        sphere_og: num(sphereOg),
        cylindre_og: num(cylindreOg),
        axe_og: num(axeOg),
        add_og: showAdd ? num(addOg) : null,
      }),
    onSuccess: () => {
      toast.success(existing ? "Carte mise à jour" : "Carte créée");
      qc.invalidateQueries({ queryKey: ["carte"] });
      qc.invalidateQueries({ queryKey: ["cartes"] });
      onSaved?.();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const markEnvoyeeMut = useMutation({
    mutationFn: () => markCarteEnvoyee(existing!.id),
    onSuccess: () => {
      toast.success("Carte marquée comme envoyée");
      qc.invalidateQueries({ queryKey: ["carte"] });
      qc.invalidateQueries({ queryKey: ["cartes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [waOpen, setWaOpen] = useState(false);
  const hasPhone =
    isValidPhone(commande.clients?.whatsapp) ||
    isValidPhone(commande.clients?.telephone);
  const isEnvoyee = existing?.statut_envoi === "envoyee";

  // Pre-fetch the background image and cache it as a data URL so html-to-image
  // can inline it synchronously during export — fixes iOS Safari producing a
  // tiny/empty PNG without the background.
  const [bgDataUrl, setBgDataUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(carteBgUrl);
        const blob = await res.blob();
        const dataUrl: string = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result as string);
          r.onerror = reject;
          r.readAsDataURL(blob);
        });
        if (!cancelled) setBgDataUrl(dataUrl);
      } catch {
        /* fall back to bundled URL */
      }
    })();
    return () => { cancelled = true; };
  }, []);


  const downloadPng = async () => {
    // Always capture the hidden fixed-width (1260px) instance so the output
    // is identical on mobile, tablet and desktop (CartePreview uses cqw units).
    const target = exportRef.current ?? previewRef.current;
    if (!target) return;
    try {
      const opts = {
        pixelRatio: 2,
        cacheBust: true,
        skipFonts: true,
        backgroundColor: "#ffffff",
        width: target.offsetWidth,
        height: target.offsetHeight,
        // Skip <style>/<link> nodes — avoids html-to-image crash parsing
        // Tailwind v4 oklch() values & cross-origin stylesheets.
        filter: (node: HTMLElement) => {
          const tag = (node as HTMLElement).tagName;
          return tag !== "STYLE" && tag !== "LINK";
        },
      };
      // iOS Safari frequently returns a blank/tiny PNG on the first 1-2 calls
      // to html-to-image (foreignObject not fully painted yet). Call repeatedly
      // and keep the largest result. https://github.com/bubkoo/html-to-image/issues/361
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
      let url = await toPng(target, opts);
      if (isIOS) {
        for (let i = 0; i < 3; i++) {
          const next = await toPng(target, opts);
          if (next.length > url.length) url = next;
        }
      }
      const a = document.createElement("a");
      a.href = url;
      a.download = `carte-${(clientNom ?? "client").replace(/\s+/g, "_")}.png`;
      a.click();
    } catch (e: any) {
      toast.error(`Échec génération image : ${e?.message ?? e}`);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2 sm:items-end">
          <div className="space-y-1.5">
            <Label>Nom complet</Label>
            <Input value={clientNom ?? ""} readOnly disabled />
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() =>
                navigate({ to: "/dashboard/clients/$id", params: { id: commande.client_id } })
              }
            >
              <User className="mr-1.5 h-4 w-4" /> Voir fiche client
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Date d'issue</Label>
            <DateField value={dateIssue} onChange={setDateIssue} />
          </div>
          <div className="space-y-1.5">
            <Label>Date d'expiration</Label>
            <Input value={dateExpiration} readOnly disabled />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Catégorie de verre</Label>
          <Select value={typeVerre} onValueChange={(v) => setTypeVerre(v as CarteTypeVerre)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(CARTE_TYPE_VERRE_LABELS) as CarteTypeVerre[]).map((k) => (
                <SelectItem key={k} value={k}>{CARTE_TYPE_VERRE_LABELS[k]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2 rounded-md border p-3">
          <Label className="text-xs font-semibold">Verre</Label>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">Type</Label>
              <Select value={verreType} onValueChange={setVerreType}>
                <SelectTrigger><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                <SelectContent>
                  {VERRE_TYPE_OPTIONS.map((v) => (<SelectItem key={v} value={v}>{v}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Traitement</Label>
              <Select value={verreTraitement} onValueChange={setVerreTraitement}>
                <SelectTrigger><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                <SelectContent>
                  {TRAITEMENT_OPTIONS.map((v) => (<SelectItem key={v} value={v}>{v}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Indice</Label>
              <Select value={verreIndice} onValueChange={setVerreIndice}>
                <SelectTrigger><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                <SelectContent>
                  {INDICE_OPTIONS.map((v) => (<SelectItem key={v} value={v}>{v}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Description finale (auto, modifiable)</Label>
            <Input
              value={typeVerreDetail}
              onChange={(e) => setTypeVerreDetail(e.target.value)}
              placeholder="ex: Organique — Anti-reflet — Indice 1.56"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>DP (mm)</Label>
          <Input type="number" step="0.5" value={dpMm} onChange={(e) => setDpMm(e.target.value)} />
        </div>

        {(["od", "og"] as const).map((eye) => {
          const fields = [
            { key: "sphere", label: "sphere" },
            { key: "cylinder", label: "cylinder" },
            { key: "axe", label: "axe" },
            ...(showAdd ? [{ key: "addition", label: "addition" }] : []),
          ] as const;
          const getVal = (f: string): string =>
            eye === "od"
              ? f === "sphere" ? sphereOd : f === "cylinder" ? cylindreOd : f === "axe" ? axeOd : addOd
              : f === "sphere" ? sphereOg : f === "cylinder" ? cylindreOg : f === "axe" ? axeOg : addOg;
          const setVal = (f: string, v: string) => {
            if (eye === "od") {
              if (f === "sphere") setSphereOd(v);
              else if (f === "cylinder") { setCylindreOd(v); if (num(v) === 0) setAxeOd(""); }
              else if (f === "axe") setAxeOd(v);
              else setAddOd(v);
            } else {
              if (f === "sphere") setSphereOg(v);
              else if (f === "cylinder") { setCylindreOg(v); if (num(v) === 0) setAxeOg(""); }
              else if (f === "axe") setAxeOg(v);
              else setAddOg(v);
            }
          };
          return (
            <div key={eye} className="rounded-lg border border-border p-3">
              <div className="mb-2 text-sm font-medium">
                {eye === "od" ? "Œil droit (OD)" : "Œil gauche (OG)"}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {fields.map((f) => {
                  const isAxe = f.key === "axe";
                  const isAdd = f.key === "addition";
                  const raw = getVal(f.key);
                  const n = num(raw) ?? 0;
                  const axeInvalid = isAxe && (n < 0 || n > 180 || !Number.isInteger(n));
                  const cylVal = num(eye === "od" ? cylindreOd : cylindreOg) ?? 0;
                  const axeDisabled = isAxe && cylVal === 0;
                  return (
                    <div key={f.key} className="space-y-1">
                      <Label className="text-xs capitalize">{f.label}</Label>
                      <CorrectionInput
                        value={raw}
                        onChange={(v) => setVal(f.key, v)}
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
          );
        })}


        <div className="flex flex-wrap gap-2 pt-2">
          <Button variant="secondary" onClick={downloadPng}>
            <Download className="mr-1 h-4 w-4" /> Générer image
          </Button>
          <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
            <Save className="mr-1 h-4 w-4" />
            {existing ? "Mettre à jour" : "Enregistrer"}
          </Button>
        </div>
      </div>

      <div className="space-y-3 lg:sticky lg:top-4 self-start">
        <div data-carte-preview className="rounded-md border bg-muted/30 p-2">
          <CartePreview ref={previewRef} data={previewData} bgUrl={bgDataUrl ?? undefined} />
        </div>

        {/* Hidden fixed-width clone used exclusively for PNG export so the
            generated card is identical on mobile, tablet & desktop. */}
        <div
          aria-hidden
          style={{
            position: "fixed",
            left: "-10000px",
            top: 0,
            width: "1260px",
            pointerEvents: "none",
            opacity: 0,
          }}
        >
          <div data-carte-preview style={{ width: "1260px" }}>
            <CartePreview ref={exportRef} data={previewData} bgUrl={bgDataUrl ?? undefined} />
          </div>
        </div>

        {existing && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-card p-3">
            <span className="text-xs font-medium text-muted-foreground mr-1">Statut :</span>
            {isEnvoyee ? (
              <Badge
                variant="outline"
                className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              >
                Envoyée
              </Badge>
            ) : (
              <Badge variant="outline">Non envoyée</Badge>
            )}
            <div className="ml-auto flex flex-wrap gap-2">
              {hasPhone ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setWaOpen(true)}
                >
                  <MessageCircle className="mr-1 h-4 w-4" /> WhatsApp
                </Button>
              ) : (
                <ClientPhoneMissingChip
                  clientId={commande.client_id}
                  telephone={commande.clients?.telephone ?? null}
                  whatsapp={commande.clients?.whatsapp ?? null}
                  showChip={false}
                />
              )}
              {!isEnvoyee && (
                <Button
                  size="sm"
                  onClick={() => markEnvoyeeMut.mutate()}
                  disabled={markEnvoyeeMut.isPending}
                >
                  <CheckCircle2 className="mr-1 h-4 w-4" /> Marquer envoyée
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      <CarteWhatsappDialog
        open={waOpen}
        onOpenChange={setWaOpen}
        clientNom={clientNom ?? null}
        telephone={commande.clients?.telephone ?? null}
        whatsapp={commande.clients?.whatsapp ?? null}
      />
    </div>
  );
}
