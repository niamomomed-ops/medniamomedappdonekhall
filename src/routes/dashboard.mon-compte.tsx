import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { KeyRound, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, ROLE_LABELS } from "@/lib/auth";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useCaisseHidden } from "@/hooks/useCaisseHidden";
import { useCaisseMasquee } from "@/hooks/useCaisseMasquee";

export const Route = createFileRoute("/dashboard/mon-compte")({
  component: MonComptePage,
});

const ROLE_ACCENT = {
  admin: "bg-violet-500",
  agent_vente: "bg-sky-500",
  agent_montage: "bg-amber-500",
  imprimeur: "bg-slate-500",
} as const;

function MonComptePage() {
  const { user, role } = useAuth();
  const [caisseHidden, setCaisseHidden] = useCaisseHidden();
  const caisseMasquee = useCaisseMasquee();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  if (!role) return null;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast.error("Le mot de passe doit contenir au moins 6 caractères.");
      return;
    }
    if (password !== confirm) {
      toast.error("Les mots de passe ne correspondent pas.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) {
      toast.error(error.message || "Erreur lors du changement de mot de passe.");
      return;
    }
    setPassword("");
    setConfirm("");
    toast.success("Mot de passe mis à jour avec succès.");
  };

  return (
    <DashboardShell
      role={role}
      title="Mon compte"
      subtitle="Paramètres personnels"
      accent={ROLE_ACCENT[role]}
    >
      <div className="mx-auto max-w-xl space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Informations</CardTitle>
            <CardDescription>Votre identité sur l'application</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Email</span>
              <span className="font-medium">{user?.email ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Rôle</span>
              <span className="font-medium">{ROLE_LABELS[role]}</span>
            </div>
          </CardContent>
        </Card>

        {role === "agent_vente" && !caisseMasquee && (
          <Card>
            <CardHeader>
              <CardTitle>État de caisse</CardTitle>
              <CardDescription>
                Afficher ou masquer le montant de votre caisse à côté de votre nom
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <Label htmlFor="caisse-visibility" className="cursor-pointer">
                  Afficher le montant de la caisse
                </Label>
                <Switch
                  id="caisse-visibility"
                  checked={!caisseHidden}
                  onCheckedChange={(checked) => setCaisseHidden(!checked)}
                />
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" />
              Changer mon mot de passe
            </CardTitle>
            <CardDescription>
              Le nouveau mot de passe doit contenir au moins 6 caractères.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="password">Nouveau mot de passe</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm">Confirmer le mot de passe</Label>
                <Input
                  id="confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  minLength={6}
                />
              </div>
              <Button type="submit" disabled={loading} className="w-full">
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Mettre à jour
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
