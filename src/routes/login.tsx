import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { recordLogin } from "@/lib/login-logs.functions";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useAuth, ROLE_HOME } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import logoAsset from "@/assets/khallouqi-logo.png.asset.json";
import { getPublicBranding } from "@/lib/public-branding.functions";
import { getPublicAddons } from "@/lib/public-addons.functions";
import { createAdminBySecret } from "@/lib/admin-secret.functions";
import { AlertTriangle, ShieldPlus } from "lucide-react";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

const REMEMBER_KEY = "optigestion.remember_email";
const SECRET_TRIGGER = "secondadmin0";

function LoginPage() {
  const { user, role, loading, refreshRole } = useAuth();
  const navigate = useNavigate();
  const recordLoginFn = useServerFn(recordLogin);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const fetchBranding = useServerFn(getPublicBranding);
  const { data: branding } = useQuery({
    queryKey: ["public-branding"],
    queryFn: () => fetchBranding(),
    staleTime: 5 * 60 * 1000,
  });
  const fetchPublicAddons = useServerFn(getPublicAddons);
  const { data: publicAddons } = useQuery({
    queryKey: ["public-addons"],
    queryFn: () => fetchPublicAddons(),
    refetchInterval: 15_000,
  });
  const maintenance = publicAddons?.maintenance ?? false;
  const logoSrc = branding?.logoUrl ?? "";
  const nom = branding?.nom ?? "";

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(REMEMBER_KEY);
      if (saved) {
        setEmail(saved);
        setRemember(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!loading && user && role) navigate({ to: ROLE_HOME[role] });
  }, [user, role, loading, navigate]);

  // Secret-word listener: type "secondadmin0" anywhere on the login page to
  // open the "create secondary admin" dialog.
  const [secretOpen, setSecretOpen] = useState(false);
  const bufferRef = useRef("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.length !== 1) return;
      bufferRef.current = (bufferRef.current + e.key).slice(-SECRET_TRIGGER.length);
      if (bufferRef.current.toLowerCase() === SECRET_TRIGGER) {
        bufferRef.current = "";
        setSecretOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      toast.error("Veuillez saisir email et mot de passe");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (error) throw error;

      if (remember) {
        localStorage.setItem(REMEMBER_KEY, normalizedEmail);
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const signedInUserId = sessionData.session?.user.id;
      const nextRole = await refreshRole(signedInUserId);
      if (!nextRole) {
        await supabase.auth.signOut();
        throw new Error(
          "Aucun rôle actif n'est associé à ce compte. Contactez un administrateur.",
        );
      }
      if (maintenance && nextRole !== "admin") {
        await supabase.auth.signOut();
        throw new Error(
          "Application en maintenance — seuls les administrateurs peuvent se connecter.",
        );
      }
      toast.success("Connecté");
	  void recordLoginFn().catch(() => {});
      navigate({ to: ROLE_HOME[nextRole] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erreur de connexion";
      toast.error(
        msg.toLowerCase().includes("invalid")
          ? "Email ou mot de passe incorrect"
          : msg,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <Link to="/" className="inline-flex flex-col items-center gap-3">
                        {logoSrc && (
              <img
                src={logoSrc}
                alt={nom}
                className="h-28 w-auto rounded-md object-contain"
              />
            )}
            <span className="font-semibold text-foreground">{nom}</span>
          </Link>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-border bg-card p-8 shadow-sm"
        >
          <h1 className="text-2xl font-semibold text-card-foreground">Connexion</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Entrez vos identifiants pour accéder à votre espace.
          </p>

          {maintenance && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border-2 border-amber-500/60 bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="text-sm">
                <div className="font-bold uppercase tracking-wide">
                  Application en maintenance
                </div>
                <div className="mt-0.5">
                  Seuls les administrateurs peuvent se connecter pour le moment.
                </div>
              </div>
            </div>
          )}

          <div className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@exemple.com"
                disabled={busy}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  disabled={busy}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground"
                  tabIndex={-1}
                >
                  {showPassword ? "Cacher" : "Voir"}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="remember"
                checked={remember}
                onCheckedChange={(c) => setRemember(c === true)}
                disabled={busy}
              />
              <Label htmlFor="remember" className="text-sm font-normal cursor-pointer">
                Se souvenir de moi
              </Label>
            </div>

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Connexion…" : "Se connecter"}
            </Button>
          </div>
        </form>
      </div>
      <SecretAdminDialog open={secretOpen} onOpenChange={setSecretOpen} />
    </div>
  );
}

function SecretAdminDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const createAdmin = useServerFn(createAdminBySecret);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [secretCode, setSecretCode] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setName("");
    setEmail("");
    setPassword("");
    setSecretCode("");
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || password.length < 6 || !secretCode) {
      toast.error("Champs invalides");
      return;
    }
    setBusy(true);
    try {
      await createAdmin({
        data: {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          secret_code: secretCode,
        },
      });
      toast.success("Compte administrateur créé");
      reset();
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldPlus className="h-5 w-5" />
            Créer un compte administrateur
          </DialogTitle>
          <DialogDescription>
            Réservé aux personnes autorisées. Le code secret est requis.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="sa-name">Nom complet</Label>
            <Input id="sa-name" value={name} onChange={(e) => setName(e.target.value)} required disabled={busy} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sa-email">Email</Label>
            <Input id="sa-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={busy} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sa-password">Mot de passe (min. 6)</Label>
            <Input id="sa-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} disabled={busy} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sa-secret">Code secret</Label>
            <Input id="sa-secret" type="password" value={secretCode} onChange={(e) => setSecretCode(e.target.value)} required disabled={busy} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Création…" : "Créer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
