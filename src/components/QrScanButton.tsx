import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Scanner, type IDetectedBarcode } from "@yudiel/react-qr-scanner";
import { QrCode, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAddon } from "@/hooks/useAddon";
import { useAuth } from "@/lib/auth";
import { resolveScannedCommande, resolveScannedGroup } from "@/lib/commandes.functions";
import { resolveScannedMutuelle } from "@/lib/mutuelles.functions";

const UUID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function extractScanned(
  raw: string | null | undefined,
):
  | { kind: "mutuelle" | "commande"; id: string }
  | { kind: "group"; ids: string[] }
  | { kind: "transaction" }
  | null {
  if (!raw) return null;
  const str = String(raw);
  // Ticket transaction : URL .../dashboard/transactions?nouvelle=1
  if (/\/dashboard\/transactions/i.test(str)) return { kind: "transaction" };
  // Reçu groupé : URL .../dashboard/commandes/group?ids=uuid1,uuid2,...
  if (/\/commandes\/group/i.test(str)) {
    const m = str.match(/[?&]ids=([^&#]+)/i);
    if (m) {
      const ids = decodeURIComponent(m[1])
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => UUID_RE.test(s));
      if (ids.length > 0) return { kind: "group", ids };
    }
  }
  const m = str.match(UUID_RE);
  if (!m) return null;
  const id = m[0].toLowerCase();
  // Détection mutuelle : le QR de la fiche mutuelle contient l'URL
  // .../dashboard/mutuelles/<uuid>?livraison=scan
  if (/\/mutuelles\//i.test(str) || /livraison=scan/i.test(str)) {
    return { kind: "mutuelle", id };
  }
  return { kind: "commande", id };
}

function ownerMessage(name?: string | null): string {
  return name
    ? `Cette action doit être effectuée par l'agent ${name}.`
    : "Cette action doit être effectuée par l'agent concerné.";
}

/**
 * Bouton scanner QR — visible uniquement quand l'addon "qr_scan" est actif
 * ET sur viewport mobile / tablette (caché en desktop via `lg:hidden`).
 */
export function QrScanButton() {
  const { enabled } = useAddon("qr_scan");
  const { enabled: txTicket } = useAddon("imprimer_recu_transaction");
  const { role } = useAuth();
  const navigate = useNavigate();
  const resolveFn = useServerFn(resolveScannedCommande);
  const resolveGroupFn = useServerFn(resolveScannedGroup);
  const resolveMutuelleFn = useServerFn(resolveScannedMutuelle);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState<string | null>(null);

  const montageOnlyTx = role === "agent_montage";
  if (!enabled && !txTicket) return null;
  if (montageOnlyTx && !enabled && !txTicket) return null;

  const handleDecoded = async (codes: IDetectedBarcode[]) => {
    if (busy || !codes.length) return;
    const scanned = extractScanned(codes[0]?.rawValue);
    if (!scanned) {
      toast.error("QR code invalide");
      return;
    }
    setBusy(true);
    try {
      if (scanned.kind === "transaction") {
        setOpen(false);
        navigate({
          to: "/dashboard/transactions",
          search: { nouvelle: 1 } as never,
        });
        return;
      }
      if (!enabled) {
        setDenied("QR code non autorisé");
        return;
      }
      if (scanned.kind === "group") {
        const g = await resolveGroupFn({ data: { ids: scanned.ids } });
        if (!g.found) {
          toast.error("Commandes introuvables");
          return;
        }
        if (!g.authorized) {
          setDenied(ownerMessage(g.owner_name));
          return;
        }
        setOpen(false);
        navigate({
          to: "/dashboard/commandes/group",
          search: { ids: scanned.ids.join(",") } as never,
        });
        return;
      }
      if (scanned.kind === "mutuelle") {
        const m = await resolveMutuelleFn({ data: { id: scanned.id } });
        if (!m.found) {
          toast.error("Demande mutuelle introuvable");
          return;
        }
        // Une demande mutuelle est scannable par tout utilisateur interne.
        setOpen(false);
        navigate({
          to: "/dashboard/mutuelles/$id",
          params: { id: scanned.id },
          search: { livraison: "scan" } as never,
        });
        return;
      }
      const res = await resolveFn({ data: { id: scanned.id } });
      if (!res.found) {
        toast.error("Commande introuvable");
        return;
      }
      if (!res.authorized) {
        setDenied(ownerMessage(res.owner_name));
        return;
      }
      setOpen(false);
      if (role === "agent_montage") {
        // Agent de montage (mobile) : snapshot d'une seule ligne commande.
        navigate({
          to: "/dashboard/commandes",
          search: { snap: res.id } as never,
        });
      } else if (res.status === "finalise") {
        navigate({
          to: "/dashboard/commandes/$id",
          params: { id: res.id },
          search: { livraison: 1, via: "qr" } as never,
        });
      } else {
        navigate({
          to: "/dashboard/commandes/$id",
          params: { id: res.id },
        });
      }

    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur de lecture");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Scanner un QR code"
        onClick={() => {
          setDenied(null);
          setOpen(true);
        }}
        className="lg:hidden"
      >
        <QrCode className="h-5 w-5" />
      </Button>

      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setDenied(null);
        }}
      >
        <DialogContent className="max-w-md p-0 gap-0 overflow-hidden">
          <DialogHeader className="border-b px-4 py-3">
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5" />
              Scanner un QR code
            </DialogTitle>
          </DialogHeader>
          <div className="relative aspect-square w-full bg-black">
            {open && (
              <Scanner
                onScan={handleDecoded}
                onError={(err) =>
                  toast.error(
                    err instanceof Error
                      ? err.message
                      : "Caméra inaccessible — vérifiez les autorisations",
                  )
                }
                constraints={{ facingMode: "environment" }}
                styles={{ container: { width: "100%", height: "100%" } }}
                components={{ finder: true, torch: true }}
              />
            )}
          </div>
          {denied && (
            <div className="border-t bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
              {denied}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 border-t px-4 py-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
            >
              <X className="mr-1.5 h-4 w-4" /> Fermer
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}