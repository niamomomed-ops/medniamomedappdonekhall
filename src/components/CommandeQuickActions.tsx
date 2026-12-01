import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Phone, CheckCircle2, PackageCheck, AlertTriangle, ArrowRight, Search, Undo2 } from "lucide-react";
import { isValidPhone } from "@/lib/phone";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/lib/auth";
import {
  allowedNextStatuses,
  changeCommandeStatus,
  markMontureClientCalled,
  markMontureClientReceived,
  markReceptionClientCalled,
  requestMontureClient,
  deliverCommande,
  submitQualityCheck,
  markReclamationSent,
  markCasseSent,
  resolveReclamation,
  undoFinalisation,
  isCaisseOpen,
  type AppRole,
  type CommandeStatus,
  type PaymentMode,
} from "@/lib/commandes.functions";

import { STATUS_LABELS } from "@/lib/commande-labels";
import { CasseDialog, type CasseEye } from "@/components/CasseDialog";
import {
  MutuelleJustifsUploader,
  filesToBase64Payload,
} from "@/components/MutuelleJustifsUploader";
import { LivraisonDialog } from "@/components/LivraisonDialog";
import {
  QualityCheckDialog,
  type QualityCheckPayload,
} from "@/components/QualityCheckDialog";
import { useNavigate } from "@tanstack/react-router";
import { useAddon } from "@/hooks/useAddon";
import { useFrozen } from "@/hooks/useFrozen";


type Props = {
  commande: {
    id: string;
    client_id?: string | null;
    numero_commande: string | null;
    status: CommandeStatus;
    monture_source: string | null;
    monture_client_provided: boolean | null;
    monture_client_called_at: string | null;
    monture_client_received_at: string | null;
    monture_demande_at?: string | null;
    reception_client_called_at?: string | null;
    date_livraison?: string | null;
    type_verres?: string | null;

    eyes_ordered?: "od" | "og" | "both" | null;
    casse_eye?: string | null;
    casse_sent_at?: string | null;
	clients?: { nom_complet?: string | null; telephone?: string | null; whatsapp?: string | null } | null;
	reclamation_detail?: { od?: string | null; og?: string | null } | null;  // ← ajouter
	reclamation_resolved_at?: string | null;
	reclamation_sent_at?: string | null;
    type?: string | null;
    od_sphere?: number | null;
    od_cylinder?: number | null;
    od_axe?: number | null;
    od_addition?: number | null;
    og_sphere?: number | null;
    og_cylinder?: number | null;
    og_axe?: number | null;
    og_addition?: number | null;
    progressive?: {
      ecart_pupillaire_od: number | null;
      ecart_pupillaire_og: number | null;
      hauteur_pupillaire_od: number | null;
      hauteur_pupillaire_og: number | null;
      grand_diametre: number | null;
      hauteur_calibre: number | null;
      pont: number | null;
    } | null;
  };
  /** Si vrai et statut = en_reception, ouvre directement la pop-up de livraison (scan QR). */
  autoOpenLivraison?: boolean;
  /** Si vrai, la livraison encours provient d'un scan QR (marque la commande comme livrée via QR). */
  viaQr?: boolean;
  /** Callback pour effacer le drapeau (ex. nettoyer la query string). */
  onConsumeAutoOpen?: () => void;
  /** Mode consultation seule (ex. agent de vente non-propriétaire). */
  readOnly?: boolean;
};

type PendingAction =
  | { kind: "status"; status: CommandeStatus }
  | { kind: "casse" }
  | { kind: "livraison" }
  | { kind: "called" }
  | { kind: "received" }
  | { kind: "quality" };


export function CommandeQuickActions({
  commande,
  autoOpenLivraison = false,
  viaQr = false,
  onConsumeAutoOpen,
  readOnly = false,
}: Props) {

  const { role } = useAuth();
  const frozen = useFrozen();
  const qc = useQueryClient();
  const doChange = useServerFn(changeCommandeStatus);
  const doCalled = useServerFn(markMontureClientCalled);
  const doReceived = useServerFn(markMontureClientReceived);
  const doRequestMonture = useServerFn(requestMontureClient);
  const doReceptionCalled = useServerFn(markReceptionClientCalled);
  const doDeliver = useServerFn(deliverCommande);
  const doQuality = useServerFn(submitQualityCheck);
  const doReclamSent = useServerFn(markReclamationSent);
  const doCasseSent = useServerFn(markCasseSent);
  const doReclamResolve = useServerFn(resolveReclamation);
  const doUndoFinalise = useServerFn(undoFinalisation);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [commandePar, setCommandePar] = useState("");
  const [commandeJustifs, setCommandeJustifs] = useState<File[]>([]);
  const autoOpenedRef = useRef(false);

  // Une livraison encaisse en caisse : impossible sans caisse ouverte.
  const fetchCaisseOpen = useServerFn(isCaisseOpen);
  const { data: caisseOuverte, isLoading: caisseLoading } = useQuery({
    queryKey: ["caisse-open"],
    queryFn: () => fetchCaisseOpen(),
    staleTime: 30_000,
  });
  const caisseFermee = !caisseLoading && !caisseOuverte;

  // Le paramètre d'URL `via=qr` est effacé dès l'ouverture auto du dialogue :
  // on mémorise donc l'origine du scan pour la conserver jusqu'à la confirmation.
  const viaQrRef = useRef(viaQr);
  if (viaQr) viaQrRef.current = true;
  useEffect(() => {
    if (
      autoOpenLivraison &&
      !autoOpenedRef.current &&
      (commande.status === "en_reception" || commande.status === "finalise")
    ) {
      autoOpenedRef.current = true;
      viaQrRef.current = viaQrRef.current || viaQr;
      setPending({ kind: "livraison" });
      onConsumeAutoOpen?.();
    }
  }, [autoOpenLivraison, commande.status, onConsumeAutoOpen, viaQr]);


const reclamationDetail = commande.reclamation_detail ?? null;
const reclamationActive = reclamationDetail && !commande.reclamation_resolved_at;
const reclamationOD =
  reclamationActive && (reclamationDetail?.od === "manquant" || reclamationDetail?.od === "errone");
const reclamationOG =
  reclamationActive && (reclamationDetail?.og === "manquant" || reclamationDetail?.og === "errone");
const hasActiveReclamation = reclamationOD || reclamationOG;

const eyesToCheck: "od" | "og" | "both" = hasActiveReclamation
  ? reclamationOD && reclamationOG
    ? "both"
    : reclamationOD
    ? "od"
    : "og"
  : commande.casse_eye && commande.casse_eye !== "both"
  ? (commande.casse_eye as "od" | "og")
  : (commande.eyes_ordered ?? "both");

  const isClientFrame = commande.monture_source === "donnee";
  const clientProvided = commande.monture_client_provided === true;
  const needsClientFrame = isClientFrame && !clientProvided;
  const montureCalled = Boolean(commande.monture_client_called_at);
  const montureReceived = Boolean(commande.monture_client_received_at);
  const blockedEnMontage = needsClientFrame && !montureReceived;
  const isMontageRole = role === "agent_montage";
  // Flux simplifié agent_montage à "verre_commande" : on remplace l'action
  // "verre_recu" par un bouton "Réclamation" qui ouvre le même QualityCheckDialog.
  const showReclamationAction =
    isMontageRole &&
    commande.status === "verre_commande" &&
    !hasActiveReclamation &&
    !blockedEnMontage;

  const nextOptions = useMemo<CommandeStatus[]>(() => {
    if (!role) return [];
    let opts = allowedNextStatuses(role as AppRole, commande.status, (commande as any).type);
    // Le cas "Cassé au montage" utilise l'action dédiée "Marquer la casse envoyée"
    if (commande.status === "casse_montage") {
      opts = opts.filter((s) => s !== "verre_commande");
    }
    // Commande de type lentilles : l'agent de vente ne doit pas voir "Verre reçu"
    if (role === "agent_vente" && (commande as any).type === "lentilles") {
      opts = opts.filter((s) => s !== "verre_recu");
    }
    // Agent_montage : tant que la monture client n'est pas reçue, on masque toutes
    // les transitions — seule l'action "Monture reçue" est offerte.
    if (isMontageRole && blockedEnMontage) {
      return [];
    }
    return opts;
  }, [role, commande.status, (commande as any).type]);


  const montureDemande = Boolean(commande.monture_demande_at);
  const hasValidPhone =
    isValidPhone(commande.clients?.telephone ?? null) ||
    isValidPhone(commande.clients?.whatsapp ?? null);
  // L'agent de vente n'a plus d'action à faire côté "Marquer appelé" —
  // il est rappelé automatiquement par la pop-up MontureReminderModal
  // et dispose déjà des boutons d'appel / WhatsApp sur la ligne commande.
  const showCallAction = false;
  void montureCalled;
  void hasValidPhone;
  // Agent de montage : doit d'abord "Demander monture" (notifie l'agent de vente),
  // puis pourra cliquer "Monture reçue" quand le client l'apporte.
  const showRequestMontureAction =
    isMontageRole && needsClientFrame && !montureReceived && !montureDemande;
  const showReceivedAction = isMontageRole
    ? needsClientFrame && !montureReceived && montureDemande
    : needsClientFrame && !montureReceived && montureCalled;
  // Pour agent_montage : "Monture reçue" se valide sans popup (clic direct).
  const receivedActionDirect = isMontageRole;

  const { enabled: montageBoost } = useAddon("autoriser_agent_montage");
  const canManageReclam =
    role === "admin" ||
    role === "agent_vente" ||
    (role === "agent_montage" && montageBoost);
  const canResolveReclam = role === "admin" || role === "agent_montage";
  const reclamSent = Boolean(commande.reclamation_sent_at);
  const showReclamMarkSent = hasActiveReclamation && canManageReclam && !reclamSent;
  const showReclamResolve = hasActiveReclamation && canResolveReclam && reclamSent;
  const showCasseMarkSent =
    commande.status === "casse_montage" &&
    canManageReclam &&
    !commande.casse_sent_at;
  const showReceptionCallAction =
    (commande.status === "en_reception" || commande.status === "finalise") &&
    (role === "admin" || role === "agent_vente") &&
    !commande.reception_client_called_at &&
    hasValidPhone;
  // Annulation d'une finalisation faite par erreur (agent de montage uniquement).
  const showUndoFinalise =
    isMontageRole &&
    commande.status === "finalise" &&
    !hasActiveReclamation;



  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["commandes-list"] });
    qc.invalidateQueries({ queryKey: ["commande", commande.id] });
  };

  const reclamSentMut = useMutation({
    mutationFn: () => doReclamSent({ data: { id: commande.id } }),
    onSuccess: () => { toast.success("Réclamation marquée comme envoyée"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const casseSentMut = useMutation({
    mutationFn: () => doCasseSent({ data: { id: commande.id } }),
    onSuccess: () => { toast.success("Casse marquée comme envoyée"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const reclamResolveMut = useMutation({
    mutationFn: () => doReclamResolve({ data: { id: commande.id } }),
    onSuccess: () => { toast.success("Réclamation résolue — Verre totalement reçu"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const undoFinaliseMut = useMutation({
    mutationFn: () => doUndoFinalise({ data: { id: commande.id } }),
    onSuccess: () => { toast.success("Finalisation annulée"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const receivedDirectMut = useMutation({
    mutationFn: () => doReceived({ data: { id: commande.id } }),
    onSuccess: () => { toast.success("Monture client reçue"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const requestMontureMut = useMutation({
    mutationFn: () => doRequestMonture({ data: { id: commande.id } }),
    onSuccess: () => { toast.success("Demande envoyée à l'agent de vente"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const receptionCalledMut = useMutation({
    mutationFn: () => doReceptionCalled({ data: { id: commande.id } }),
    onSuccess: () => { toast.success("Client marqué comme appelé"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });


  const mutation = useMutation({
    mutationFn: async (
      casse?: { casse_eye: CasseEye; casse_note: string | null; justif?: File | null },
    ) => {
      if (!pending) return null;
      if (pending.kind === "status") {
        let statusJustifs:
          | { name: string; type: string; size: number; base64: string }[]
          | undefined;
        if (pending.status === "verre_commande" && commandeJustifs.length > 0) {
          statusJustifs = await filesToBase64Payload(commandeJustifs);
        }
        return doChange({
          data: {
            id: commande.id,
            new_status: pending.status,
            ...(pending.status === "verre_commande"
              ? { commande_par: commandePar.trim(), justifs: statusJustifs }
              : {}),
          },
        });
      }

      if (pending.kind === "casse") {
        if (!casse) return null;
        let justif:
          | { name: string; type: string; size: number; base64: string }
          | undefined;
        if (casse.justif) {
          const file = casse.justif;
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const result = reader.result as string;
              resolve(result.split(",")[1] ?? "");
            };
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
          justif = { name: file.name, type: file.type, size: file.size, base64 };
        }
        return doChange({
          data: {
            id: commande.id,
            new_status: "casse_montage",
            casse_eye: casse.casse_eye,
            casse_note: casse.casse_note,
            justif,
          },
        });
      }
      if (pending.kind === "called") {
        return doCalled({ data: { id: commande.id } });
      }
      return doReceived({ data: { id: commande.id } });
    },
    onSuccess: () => {
      if (!pending) return;
      if (pending.kind === "status") {
        toast.success(`Statut → ${STATUS_LABELS[pending.status]}`);
      } else if (pending.kind === "casse") {
        toast.success("Casse déclarée");
      } else if (pending.kind === "called") {
        toast.success("Appel client enregistré");
      } else {
        toast.success("Monture client reçue");
      }
      setPending(null);
      invalidate();
    },
    onError: (e: Error) => {
      toast.error(e.message);
      setPending(null);
    },
  });

  const noActions =
    nextOptions.length === 0 &&
    !showCallAction &&
    !showReceivedAction &&
    !showRequestMontureAction &&
    !showReclamMarkSent &&
    !showReclamResolve &&
    !showCasseMarkSent &&
    !showReclamationAction &&
    !showReceptionCallAction &&
    !showUndoFinalise;



  const isLentilles = (commande as any).type === "lentilles";
  const statusLabel = (s: CommandeStatus) =>
    isLentilles && s === "finalise" ? "Lentilles reçues" : STATUS_LABELS[s];

  const confirmLabel =
    pending?.kind === "status"
      ? isLentilles && pending.status === "finalise"
        ? "Marquer les lentilles comme reçues ?"
        : `Passer au statut « ${STATUS_LABELS[pending.status]} » ?`
      : pending?.kind === "called"
      ? "Marquer le client comme appelé pour sa monture ?"
      : pending?.kind === "received"
      ? "Confirmer la réception de la monture client ?"
      : "";

  const isCassePending = pending?.kind === "casse";
  const isLivraisonPending = pending?.kind === "livraison";
  const isQualityPending = pending?.kind === "quality";
  const isStandardPending =
    pending !== null &&
    !isCassePending &&
    !isLivraisonPending &&
    !isQualityPending;

  const qualityMutation = useMutation({
    mutationFn: async (payload: QualityCheckPayload) => {
      let justif: { name: string; type: string; size: number; base64: string } | undefined;
      if (payload.justif) {
        const file = payload.justif;
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = reader.result as string;
            resolve(result.split(",")[1] ?? "");
          };
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        justif = { name: file.name, type: file.type, size: file.size, base64 };
      }
      const { justif: _drop, ...checks } = payload;
      return doQuality({ data: { id: commande.id, checks, justif } });
    },
    onSuccess: (res: any) => {
      const declared = res?.reclamation_detail != null;
      toast.success(
        declared
          ? "Réclamation déclarée"
          : isMontageRole
          ? "Contrôle OK"
          : "Verre reçu — contrôle OK",
      );
      setPending(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const navigate = useNavigate();
  const { enabled: gestionCarteOn } = useAddon("gestion_carte");
  const [proposeCarteOpen, setProposeCarteOpen] = useState(false);

  const deliverMutation = useMutation({
    mutationFn: (payload: {
      amount: number;
      payment_mode: PaymentMode;
      note: string | null;
      livrer_mutuelle_demande_id?: string | null;
    }) => doDeliver({ data: { id: commande.id, via_qr: viaQrRef.current, ...payload } }),
    onSuccess: () => {
      toast.success("Livraison confirmée");
      setPending(null);
      invalidate();
      if (gestionCarteOn && commande.client_id) {
        setProposeCarteOpen(true);
      }
    },
    onError: (e: Error) => {
      toast.error(e.message);
    },
  });

  const blockedByReclam = hasActiveReclamation && role === "agent_montage" && !showReclamResolve;

  if (frozen) return null;
  if (readOnly)
    return (
      <p className="text-sm italic text-muted-foreground">
        Consultation seule — actions réservées à l'agent créateur ou à un administrateur.
      </p>
    );

  return (

    <>
      <div
        className="flex flex-wrap items-center gap-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        {noActions && blockedByReclam && (
          <span className="text-xs italic text-muted-foreground">
            Réclamation en cours — en attente de l'agent de vente
          </span>
        )}

        {nextOptions.map((s) => {
          const isCasse = s === "casse_montage";
          const isFinalise = s === "finalise";
          const isReclamation = s === "reclamation";
          const isLivree = s === "livree";
          const blockedByCaisse = isLivree && caisseFermee;
          const disabled =
            (s === "en_montage" && blockedEnMontage) ||
            (s === "finalise" && isMontageRole && blockedEnMontage) ||
            blockedByCaisse;
          const variant: ChipVariant = isCasse
            ? "destructive"
            : isFinalise || isLivree
            ? "success"
            : isReclamation
            ? "warning"
            : "primary";
          return (
            <ChipButton
              key={s}
              variant={variant}
              disabled={disabled}
              title={
                blockedByCaisse
                  ? "Impossible de livrer une commande sans caisse ouverte"
                  : disabled
                    ? "Monture client requise"
                    : undefined
              }
              onClick={() => {
                if (disabled) return;
                setPending(
                  isCasse
                    ? { kind: "casse" }
                    : s === "livree"
                    ? { kind: "livraison" }
                    : s === "verre_recu"
                    ? { kind: "quality" }
                    : { kind: "status", status: s },
                );
              }}
            >
              {isCasse ? (
                <AlertTriangle className="h-3.5 w-3.5" />
              ) : (
                <ArrowRight className="h-3.5 w-3.5" />
              )}
              {statusLabel(s)}
            </ChipButton>
          );
        })}


        {showCallAction && (
          <ChipButton variant="primary" onClick={() => setPending({ kind: "called" })}>
            <Phone className="h-3.5 w-3.5" /> Marquer appelé
          </ChipButton>
        )}
        {showReceptionCallAction && (
          <ChipButton
            variant="primary"
            disabled={receptionCalledMut.isPending}
            onClick={() => receptionCalledMut.mutate()}
          >
            <Phone className="h-3.5 w-3.5" /> Marquer appelé
          </ChipButton>
        )}

        {showRequestMontureAction && (
          <ChipButton
            variant="primary"
            disabled={requestMontureMut.isPending}
            onClick={() => requestMontureMut.mutate()}
          >
            <Phone className="h-3.5 w-3.5" /> Demander monture
          </ChipButton>
        )}

        {showReceivedAction && (
          <ChipButton
            variant="primary"
            disabled={receivedActionDirect ? receivedDirectMut.isPending : false}
            onClick={() => {
              if (receivedActionDirect) {
                receivedDirectMut.mutate();
              } else {
                setPending({ kind: "received" });
              }
            }}
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Monture reçue
          </ChipButton>
        )}

        {showReclamationAction && (
          <ChipButton
            variant="warning"
            onClick={() => setPending({ kind: "quality" })}
          >
            <Search className="h-3.5 w-3.5" /> Réclamation
          </ChipButton>
        )}


        {showReclamMarkSent && (
          <ChipButton
            variant="neutral"
            disabled={reclamSentMut.isPending}
            onClick={() => reclamSentMut.mutate()}
          >
            <PackageCheck className="h-3.5 w-3.5" /> Marquer la réclamation envoyée
          </ChipButton>
        )}
        {showCasseMarkSent && (
          <ChipButton
            variant="destructive"
            disabled={casseSentMut.isPending}
            onClick={() => casseSentMut.mutate()}
          >
            <PackageCheck className="h-3.5 w-3.5" /> Marquer la casse envoyée
          </ChipButton>
        )}
        {showReclamResolve && (
          <ChipButton
            variant="primary"
            disabled={reclamResolveMut.isPending}
            onClick={() => reclamResolveMut.mutate()}
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Verre totalement reçu
          </ChipButton>
        )}
        {showUndoFinalise && (
          <ChipButton
            variant="destructive"
            disabled={undoFinaliseMut.isPending}
            title="Annuler la finalisation — retour au statut « Commandé »"
            onClick={() => undoFinaliseMut.mutate()}
          >
            <Undo2 className="h-3.5 w-3.5" /> Annuler
          </ChipButton>
        )}
      </div>


      <AlertDialog
        open={isStandardPending}
        onOpenChange={(o) => {
          if (!o) {
            setPending(null);
            setCommandePar("");
            setCommandeJustifs([]);
          }
        }}
      >
        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmer l'action</AlertDialogTitle>
            <AlertDialogDescription>
              {commande.numero_commande ? `${commande.numero_commande} — ` : ""}
              {confirmLabel}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pending?.kind === "status" && pending.status === "verre_commande" && (
            <div className="space-y-1.5 mb-4">
              <label htmlFor="commande-par" className="text-sm font-medium">
                Commandé par
              </label>
              <input
                id="commande-par"
                autoFocus
                value={commandePar}
                onChange={(e) => setCommandePar(e.target.value)}
                placeholder="Nom de la personne qui a commandé le verre"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
          )}
          {pending?.kind === "status" && pending.status === "verre_commande" && (
            <div className="mb-4 space-y-1.5">
              <p className="text-sm font-medium">Photos justificatives (optionnel)</p>
              <p className="text-xs text-muted-foreground">
                Optionnel — les photos seront attachées à l'action « Commandé » dans l'historique.
              </p>
              <MutuelleJustifsUploader
                value={commandeJustifs}
                onChange={setCommandeJustifs}
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mutation.isPending}>
              Annuler
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={
                mutation.isPending ||
                (pending?.kind === "status" &&
                  pending.status === "verre_commande" &&
                  commandePar.trim().length === 0)
              }
              onClick={(e) => {
                e.preventDefault();
                mutation.mutate(undefined);
              }}
            >
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>


      <CasseDialog
        open={isCassePending}
        onOpenChange={(o) => {
          if (!o) setPending(null);
        }}
        numeroCommande={commande.numero_commande}
        eyesOrdered={commande.eyes_ordered ?? null}
        isPending={mutation.isPending}
        onConfirm={(payload) => mutation.mutate(payload)}
      />

      <LivraisonDialog
        commandeId={isLivraisonPending ? commande.id : null}
        open={isLivraisonPending}
        onOpenChange={(o) => {
          if (!o) setPending(null);
        }}
        isPending={deliverMutation.isPending}
        onConfirm={(payload) => deliverMutation.mutate(payload)}
      />

      <QualityCheckDialog
        open={isQualityPending}
        onOpenChange={(o) => {
          if (!o) setPending(null);
        }}
        numeroCommande={commande.numero_commande}
        eyesToCheck={eyesToCheck}
        isPending={qualityMutation.isPending}
        onConfirm={(payload) => qualityMutation.mutate(payload)}
        od={{
          sphere: commande.od_sphere ?? null,
          cylinder: commande.od_cylinder ?? null,
          axe: commande.od_axe ?? null,
          addition: commande.od_addition ?? null,
        }}
        og={{
          sphere: commande.og_sphere ?? null,
          cylinder: commande.og_cylinder ?? null,
          axe: commande.og_axe ?? null,
          addition: commande.og_addition ?? null,
        }}
        showAddition={commande.type !== "lentilles"}
        isProgressif={commande.type === "progressif"}
        progressive={commande.progressive ?? null}
      />

      <AlertDialog open={proposeCarteOpen} onOpenChange={setProposeCarteOpen}>
        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Carte d'authenticité</AlertDialogTitle>
            <AlertDialogDescription>
              Souhaitez-vous générer maintenant la carte d'authenticité pour cette commande ?
              Vous pourrez aussi la générer plus tard depuis la fiche commande.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Plus tard</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                setProposeCarteOpen(false);
                navigate({
                  to: "/dashboard/commandes/carte/$id",
                  params: { id: commande.id },
                });
              }}
            >
              Générer maintenant
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

type ChipVariant = "primary" | "destructive" | "neutral" | "warning" | "success";

function ChipButton({
  variant,
  disabled,
  onClick,
  title,
  children,
}: {
  variant: ChipVariant;
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  const palette =
    variant === "destructive"
      ? { border: "#F7C1C1", bg: "#FCEBEB", color: "#791F1F", hover: "#F7C1C1" }
      : variant === "primary"
      ? { border: "#B5D4F4", bg: "#E6F1FB", color: "#0C447C", hover: "#B5D4F4" }
      : variant === "warning"
      ? { border: "#F4D7A7", bg: "#FEF3C7", color: "#92400E", hover: "#FCD34D" }
      : variant === "success"
      ? { border: "#A7F3D0", bg: "#D1FAE5", color: "#065F46", hover: "#6EE7B7" }
      : null;


  const baseClass =
    "inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-35 disabled:cursor-not-allowed";

  if (!palette) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) onClick?.();
        }}
        title={title}
        className={`${baseClass} border-border bg-transparent text-foreground hover:bg-muted`}
      >
        {children}
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onClick?.();
      }}
      title={title}
      className={baseClass}
      style={{
        borderColor: palette.border,
        background: palette.bg,
        color: palette.color,
        borderWidth: 0.5,
      }}
      onMouseEnter={(e) => {
        if (!disabled) (e.currentTarget as HTMLButtonElement).style.background = palette.hover;
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = palette.bg;
      }}
    >
      {children}
    </button>
  );
}


