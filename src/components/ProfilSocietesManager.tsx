import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Save,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhoneInput } from "@/components/PhoneInput";
import { formatPhoneDisplay } from "@/lib/phone";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import {
  useEntrepriseProfils,
  type EntrepriseProfil,
} from "@/hooks/useEntrepriseProfils";
import { useLogoUrl } from "@/hooks/useLogoUrl";

type FormState = {
  nom: string;
  slogan: string;
  logo_url: string;
  telephone: string;
  whatsapp: string;
  telephone_magasin: string;
  whatsapp_magasin: string;
  email: string;
  site_web: string;
  adresse: string;
  couleur_principale: string;
  ice: string;
  rc: string;
  if_fiscal: string;
  ip: string;
  cnss: string;
  patente: string;
  code_inpe: string;
  dernier_num_facture: string;
};

const EMPTY: FormState = {
  nom: "",
  slogan: "",
  logo_url: "",
  telephone: "",
  whatsapp: "",
  telephone_magasin: "",
  whatsapp_magasin: "",
  email: "",
  site_web: "",
  adresse: "",
  couleur_principale: "#2563EB",
  ice: "",
  rc: "",
  if_fiscal: "",
  ip: "",
  cnss: "",
  patente: "",
  code_inpe: "",
  dernier_num_facture: "0",
};

function toForm(p: EntrepriseProfil): FormState {
  return {
    nom: p.nom ?? "",
    slogan: p.slogan ?? "",
    logo_url: p.logo_url ?? "",
    telephone: p.telephone ?? "",
    whatsapp: p.whatsapp ?? "",
    telephone_magasin: p.telephone_magasin ?? "",
    whatsapp_magasin: p.whatsapp_magasin ?? "",
    email: p.email ?? "",
    site_web: p.site_web ?? "",
    adresse: p.adresse ?? "",
    couleur_principale: p.couleur_principale ?? "#2563EB",
    ice: p.ice ?? "",
    rc: p.rc ?? "",
    if_fiscal: p.if_fiscal ?? "",
    ip: p.ip ?? "",
    cnss: p.cnss ?? "",
    patente: p.patente ?? "",
    code_inpe: p.code_inpe ?? "",
    dernier_num_facture: String(p.dernier_num_facture ?? 0),
  };
}

function validateFiscal(f: FormState): string | null {
  const maxDigits = (s: string, max: number, label: string) => {
    if (!s) return null;
    if (!/^\d+$/.test(s)) return `${label} doit contenir uniquement des chiffres`;
    if (s.length > max) return `${label} ne doit pas dépasser ${max} chiffres`;
    return null;
  };
  return (
    maxDigits(f.ice, 14, "ICE") ||
    (f.rc && !/^[A-Za-z0-9]{1,20}$/.test(f.rc) ? "RC : 20 caractères max (lettres/chiffres)" : null) ||
    maxDigits(f.if_fiscal, 12, "IF") ||
    maxDigits(f.ip, 12, "IP") ||
    maxDigits(f.cnss, 10, "CNSS")
  );
}

export function ProfilSocietesManager() {
  const { data: profils = [], isLoading, error } = useEntrepriseProfils();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<EntrepriseProfil | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["entreprise_profils"] });

  const handleSetDefault = async (profilId: string) => {
    setBusyId(profilId);
    try {
      const { error: e1 } = await (supabase as any)
        .from("entreprise_profils")
        .update({ is_default: false })
        .neq("id", profilId);
      if (e1) throw e1;
      const { error: e2 } = await (supabase as any)
        .from("entreprise_profils")
        .update({ is_default: true })
        .eq("id", profilId);
      if (e2) throw e2;
      toast.success("Profil défini par défaut");
      refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (p: EntrepriseProfil) => {
    if (p.is_default) {
      toast.error("Le profil par défaut ne peut pas être supprimé.");
      return;
    }
    if (!confirm(`Supprimer le profil "${p.nom}" ?`)) return;
    setBusyId(p.id);
    try {
      const { error: e } = await (supabase as any)
        .from("entreprise_profils")
        .delete()
        .eq("id", p.id);
      if (e) throw e;
      toast.success("Profil supprimé");
      refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur");
    } finally {
      setBusyId(null);
    }
  };

  const tableMissing = Boolean(
    error && /relation .* does not exist|42P01/i.test((error as Error).message),
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <Building2 className="h-5 w-5" /> Profils société
        </CardTitle>
        <Button size="sm" onClick={() => setCreating(true)} disabled={tableMissing}>
          <Plus className="mr-1.5 h-4 w-4" /> Ajouter un profil
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Gérez plusieurs profils société (enseignes, filiales…). Le profil
          « par défaut » est pré-sélectionné lors de l'impression d'un reçu ou
          d'une facture.
        </p>

        {tableMissing && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            La table <code>entreprise_profils</code> n'existe pas encore. Exécutez
            la migration SQL fournie dans le SQL Editor pour activer cette section.
          </div>
        )}

        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
          </div>
        )}

        {!isLoading && !tableMissing && profils.length === 0 && (
          <p className="rounded-md border border-dashed border-border bg-muted/30 p-4 text-center text-sm text-muted-foreground">
            Aucun profil société. Cliquez sur « Ajouter un profil » pour commencer.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {profils.map((p) => (
            <ProfilCard
              key={p.id}
              profil={p}
              busy={busyId === p.id}
              onEdit={() => setEditing(p)}
              onDelete={() => handleDelete(p)}
              onSetDefault={() => handleSetDefault(p.id)}
            />
          ))}
        </div>
      </CardContent>

      {(creating || editing) && (
        <ProfilFormDialog
          profil={editing}
          open
          onOpenChange={(o) => {
            if (!o) {
              setCreating(false);
              setEditing(null);
            }
          }}
          onSaved={() => {
            setCreating(false);
            setEditing(null);
            refresh();
          }}
          isFirst={profils.length === 0}
        />
      )}
    </Card>
  );
}

function ProfilCard({
  profil,
  busy,
  onEdit,
  onDelete,
  onSetDefault,
}: {
  profil: EntrepriseProfil;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onSetDefault: () => void;
}) {
  const { data: logoUrl } = useLogoUrl(profil.logo_url);
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="flex items-start gap-3">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40">
          {logoUrl ? (
            <img src={logoUrl} alt={profil.nom} className="max-h-full max-w-full object-contain" />
          ) : (
            <Building2 className="h-5 w-5 text-muted-foreground" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-medium">{profil.nom}</span>
            {profil.is_default && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                <CheckCircle2 className="h-3 w-3" /> Par défaut
              </span>
            )}
          </div>
          {profil.slogan && (
            <p className="truncate text-xs text-muted-foreground">{profil.slogan}</p>
          )}
          {profil.telephone && (
            <p className="truncate text-xs text-muted-foreground">📞 {formatPhoneDisplay(profil.telephone)}</p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5">
        {!profil.is_default && (
          <Button size="sm" variant="ghost" onClick={onSetDefault} disabled={busy}>
            <Star className="mr-1 h-3.5 w-3.5" /> Par défaut
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={onEdit} disabled={busy}>
          <Pencil className="mr-1 h-3.5 w-3.5" /> Modifier
        </Button>
        {!profil.is_default && (
          <Button
            size="sm"
            variant="outline"
            className="text-destructive hover:text-destructive"
            onClick={onDelete}
            disabled={busy}
          >
            <Trash2 className="mr-1 h-3.5 w-3.5" /> Supprimer
          </Button>
        )}
      </div>
    </div>
  );
}

function ProfilFormDialog({
  profil,
  open,
  onOpenChange,
  onSaved,
  isFirst,
}: {
  profil: EntrepriseProfil | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSaved: () => void;
  isFirst: boolean;
}) {
  const { user } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<FormState>(() => (profil ? toForm(profil) : EMPTY));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { data: logoPreviewUrl } = useLogoUrl(form.logo_url);

  useEffect(() => {
    setForm(profil ? toForm(profil) : EMPTY);
  }, [profil]);

  const update = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const handleLogo = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo trop volumineux (max 2 Mo)");
      return;
    }
    const ext = file.name.split(".").pop() || "png";
    const path = `profil-${Date.now()}.${ext}`;
    setUploading(true);
    try {
      const { error } = await supabase.storage
        .from("entreprise-assets")
        .upload(path, file, { upsert: true, cacheControl: "3600" });
      if (error) throw error;
      update("logo_url", path);
      toast.success("Logo téléversé");
    } catch (e: any) {
      toast.error(e?.message ?? "Échec du téléversement");
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!form.nom.trim()) {
      toast.error("Le nom est requis");
      return;
    }
    const fiscalErr = validateFiscal(form);
    if (fiscalErr) {
      toast.error(fiscalErr);
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        nom: form.nom.trim(),
        slogan: form.slogan.trim() || null,
        logo_url: form.logo_url.trim() || null,
        telephone: form.telephone.trim() || null,
        whatsapp: form.whatsapp.trim() || null,
        telephone_magasin: form.telephone_magasin.trim() || null,
        whatsapp_magasin: form.whatsapp_magasin.trim() || null,
        email: form.email.trim() || null,
        site_web: form.site_web.trim() || null,
        adresse: form.adresse.trim() || null,
        couleur_principale: form.couleur_principale || null,
        ice: form.ice.trim() || null,
        rc: form.rc.trim() || null,
        if_fiscal: form.if_fiscal.trim() || null,
        ip: form.ip.trim() || null,
        cnss: form.cnss.trim() || null,
        patente: form.patente.trim() || null,
        code_inpe: form.code_inpe.trim() || null,
        dernier_num_facture: Math.max(0, Math.floor(Number(form.dernier_num_facture) || 0)),
        updated_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      };
      if (profil) {
        const { error } = await (supabase as any)
          .from("entreprise_profils")
          .update(payload)
          .eq("id", profil.id);
        if (error) throw error;
        toast.success("Profil mis à jour");
      } else {
        // Premier profil créé → marqué par défaut automatiquement
        payload.is_default = isFirst;
        const { error } = await (supabase as any)
          .from("entreprise_profils")
          .insert(payload);
        if (error) throw error;
        toast.success("Profil créé");
      }
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur lors de la sauvegarde");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {profil ? `Modifier — ${profil.nom}` : "Nouveau profil société"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* Identité */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Identité</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldText label="Nom *" value={form.nom} onChange={(v) => update("nom", v)} />
              <FieldText label="Slogan" value={form.slogan} onChange={(v) => update("slogan", v)} />
              <div className="space-y-1.5">
                <Label>Couleur principale</Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="color"
                    value={form.couleur_principale}
                    onChange={(e) => update("couleur_principale", e.target.value)}
                    className="h-10 w-16 cursor-pointer p-1"
                  />
                  <Input
                    value={form.couleur_principale}
                    onChange={(e) => update("couleur_principale", e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Logo */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Logo</h3>
            <div className="flex flex-wrap items-start gap-4">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-md border bg-muted/40">
                {form.logo_url && logoPreviewUrl ? (
                  <img
                    src={logoPreviewUrl}
                    alt="Logo"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <ImagePlus className="h-7 w-7 text-muted-foreground" />
                )}
              </div>
              <div className="space-y-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLogo(f);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <ImagePlus className="mr-1.5 h-4 w-4" />
                  )}
                  Téléverser un logo
                </Button>
                {form.logo_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => update("logo_url", "")}
                  >
                    <Trash2 className="mr-1.5 h-4 w-4" /> Retirer
                  </Button>
                )}
              </div>
            </div>
          </section>

          {/* Contact */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Contact</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Téléphone</Label>
                <PhoneInput value={form.telephone} onChange={(v) => update("telephone", v)} />
              </div>
              <div className="space-y-1.5">
                <Label>WhatsApp</Label>
                <PhoneInput value={form.whatsapp} onChange={(v) => update("whatsapp", v)} />
              </div>
              <div className="space-y-1.5">
                <Label>Téléphone magasin</Label>
                <PhoneInput value={form.telephone_magasin} onChange={(v) => update("telephone_magasin", v)} />
              </div>
              <div className="space-y-1.5">
                <Label>WhatsApp magasin</Label>
                <PhoneInput value={form.whatsapp_magasin} onChange={(v) => update("whatsapp_magasin", v)} />
              </div>
              <FieldText label="Email" value={form.email} onChange={(v) => update("email", v)} />
              <FieldText label="Site web" value={form.site_web} onChange={(v) => update("site_web", v)} />
              <div className="sm:col-span-2">
                <FieldText label="Adresse" value={form.adresse} onChange={(v) => update("adresse", v)} />
              </div>
            </div>
          </section>

          {/* Fiscal */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Informations fiscales</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <FieldText label="ICE" value={form.ice} onChange={(v) => update("ice", v)} />
              <FieldText label="RC" value={form.rc} onChange={(v) => update("rc", v)} />
              <FieldText label="IF" value={form.if_fiscal} onChange={(v) => update("if_fiscal", v)} />
              <FieldText label="IP" value={form.ip} onChange={(v) => update("ip", v)} />
              <FieldText label="CNSS" value={form.cnss} onChange={(v) => update("cnss", v)} />
              <FieldText label="N° Patente" value={form.patente} onChange={(v) => update("patente", v)} />
              <FieldText label="Code INPE" value={form.code_inpe} onChange={(v) => update("code_inpe", v)} />
            </div>
          </section>

          {/* Numérotation facture */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Numérotation facture</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Dernier n° facture émis</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={form.dernier_num_facture}
                  onChange={(e) => update("dernier_num_facture", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  La prochaine facture sera numérotée à partir de cette valeur + 1.
                </p>
              </div>
            </div>
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            <X className="mr-1.5 h-4 w-4" /> Annuler
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-1.5 h-4 w-4" />
            )}
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FieldText({
  label,
  value,
  onChange,
  type = "text",
  inputMode,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  inputMode?: "numeric" | "text" | "tel" | "email" | "url" | "decimal" | "search" | "none";
  maxLength?: number;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input type={type} inputMode={inputMode} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}