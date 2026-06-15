import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { PackageCheck, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth";
import { listMontageAgents, type MontageAgent } from "@/lib/personnel.functions";
import { useEntreprise } from "@/hooks/useEntreprise";

function normalizePhone(raw: string): string {
  return raw.replace(/[^\d+]/g, "").replace(/^\+/, "");
}

function buildMessage(magasin?: string | null): string {
  const intro = magasin
    ? `Bonjour, ici ${magasin}.`
    : "Bonjour,";
  return [
    intro,
    "Le colis des verres vient d'arriver de chez le fournisseur.",
    "Merci de passer au magasin pour vérifier la livraison et commencer le montage.",
  ].join("\n");
}

export function ColisRecuButton() {
  const { role, session, loading } = useAuth();
  const fetchAgents = useServerFn(listMontageAgents);
  const { entreprise } = useEntreprise();

  const canSee = role === "admin" || role === "agent_vente";
  const authReady = !loading && !!session && canSee;

  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>("");
  const [message, setMessage] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["montage-agents"],
    queryFn: () => fetchAgents() as Promise<MontageAgent[]>,
    enabled: authReady && open,
  });

  const agents = (data ?? []) as MontageAgent[];

  useEffect(() => {
    if (open) {
      setMessage(buildMessage(entreprise?.nom ?? null));
      if (agents.length === 1) setSelectedId(agents[0].id);
      else if (agents.length === 0) setSelectedId("");
    } else {
      setSelectedId("");
      setMessage("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, agents.length, entreprise?.nom]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedId) ?? null,
    [agents, selectedId],
  );

  if (!authReady) return null;

  const handleSend = () => {
    if (!selectedAgent) return;
    const phone = normalizePhone(selectedAgent.whatsapp);
    if (!phone) return;
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        variant="outline"
        size="sm"
        className="border-amber-500/50 text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
        onClick={() => setOpen(true)}
      >
        <PackageCheck className="mr-2 h-4 w-4" />
        Colis reçu
      </Button>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Colis reçu — Prévenir l'agent de montage</DialogTitle>
          <DialogDescription>
            Envoyer un message WhatsApp à l'agent de montage pour l'informer
            que le colis des verres est arrivé.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <p className="py-6 text-sm text-muted-foreground">Chargement…</p>
        ) : agents.length === 0 ? (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            Aucun agent de montage avec un numéro WhatsApp configuré.
            Allez dans <strong>Personnel</strong> pour ajouter un numéro.
          </p>
        ) : (
          <div className="space-y-3">
            {agents.length > 1 && (
              <div className="space-y-2">
                <Label>Agent de montage</Label>
                <Select value={selectedId} onValueChange={setSelectedId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choisir un agent…" />
                  </SelectTrigger>
                  <SelectContent>
                    {agents.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {agents.length === 1 && (
              <p className="text-sm text-muted-foreground">
                Destinataire : <strong>{agents[0].name}</strong>
              </p>
            )}
            <div className="space-y-2">
              <Label>Message</Label>
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={6}
                className="font-mono text-sm"
                dir="auto"
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Annuler
          </Button>
          <Button
            disabled={!selectedAgent || !message.trim()}
            onClick={handleSend}
            className="bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <MessageCircle className="mr-1.5 h-4 w-4" />
            Envoyer sur WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
