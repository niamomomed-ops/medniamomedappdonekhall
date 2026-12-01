import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import {
  listNotifications,
  markNotificationRead,
  type NotificationRow,
} from "@/lib/notifications.functions";
import { listCommandes, dismissCommandeFinalise } from "@/lib/commandes.functions";
import { playNotificationSound } from "@/lib/notification-sound";


const URGENT_TYPES = new Set([
  "casse_montage",
  "reclamation_en_cours",
  "mutuelle_demande",
  "mutuelle_remplie",
  "commande_supprimee",
  "monture_demande",
]);

export type BellExtraItem = {
  key: string;
  icon: string;
  message: string;
  onOpen: () => void;
  onDismiss: () => void;
};

/** Alertes autrefois affichées en bandeaux fixes, désormais listées dans la cloche. */
export function useUrgentBellItems(): BellExtraItem[] {
  const { role, user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fetchList = useServerFn(listNotifications);
  const markOne = useServerFn(markNotificationRead);
  const fetchCommandes = useServerFn(listCommandes);
  const dismissFinaliseFn = useServerFn(dismissCommandeFinalise);

  const isSales = role === "admin" || role === "agent_vente";
  const isMontage = role === "agent_montage";
  const enabled = isSales || isMontage;

  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => fetchList(),
    refetchInterval: 120_000,
    enabled: isSales,
  });

  const { data: commandes } = useQuery({
    queryKey: ["commandes-list"],
    queryFn: () => fetchCommandes(),
    refetchInterval: 120_000,
    enabled,
  });

  const ackMut = useMutation({
    mutationFn: (id: string) => markOne({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  // Dismissed locally (en plus du flag "read" serveur) — une fois fermé, ne revient plus.
  const DISMISS_NOTIF_KEY = "urgent-notif-dismissed-ids-v1";
  const DISMISS_MONTAGE_KEY = "urgent-montage-dismissed-ids-v1";
  const [dismissedNotifIds, setDismissedNotifIds] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const raw = window.localStorage.getItem(DISMISS_NOTIF_KEY);
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const [dismissedMontageIds, setDismissedMontageIds] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const raw = window.localStorage.getItem(DISMISS_MONTAGE_KEY);
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const persistSet = (key: string, s: Set<string>) => {
    try { window.localStorage.setItem(key, JSON.stringify([...s])); } catch { /* ignore */ }
  };

  // Effet "happiness" quand une commande passe en finalisé (nouveau) — hook doit rester avant tout early-return
  const seenFinalisesRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!isSales) return;
    const currentFinalises = ((commandes as any[] | undefined) ?? []).filter(
      (c) => c.status === "finalise" && !c.finalise_dismissed_at,
    );
    if (seenFinalisesRef.current === null) {
      seenFinalisesRef.current = new Set(currentFinalises.map((c) => c.id));
      return;
    }
    const seen = seenFinalisesRef.current;
    let hasNew = false;
    for (const c of currentFinalises) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        hasNew = true;
      }
    }
    if (hasNew) playNotificationSound("success");
  }, [commandes, isSales]);

  // Effet sonore "alarme" quand une nouvelle bannière rouge urgente apparaît
  const seenUrgentIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!isSales) return;
    const list = (data as NotificationRow[] | undefined) ?? [];
    const currentUrgentIds = list
      .filter((n) => URGENT_TYPES.has(n.type) && !n.read)
      .map((n) => n.id);
    if (seenUrgentIdsRef.current === null) {
      seenUrgentIdsRef.current = new Set(currentUrgentIds);
      return;
    }
    const seen = seenUrgentIdsRef.current;
    let hasNew = false;
    for (const id of currentUrgentIds) {
      if (!seen.has(id)) {
        seen.add(id);
        hasNew = true;
      }
    }
    if (hasNew) {
      try { playNotificationSound("alarm"); } catch {}
    }
  }, [data, isSales]);



  const list = (data as NotificationRow[] | undefined) ?? [];
  const allCmd = (commandes as any[] | undefined) ?? [];
  const cmdById = new Map<string, any>();
  for (const c of allCmd) cmdById.set(c.id, c);
  // Pour un agent de vente, listCommandes est déjà scopé à ses propres
  // commandes : on l'utilise comme garde-fou d'ownership pour éviter
  // qu'une casse / réclamation liée à la commande d'un autre agent lui soit
  // affichée par erreur.
  const isVenteOnly = role === "agent_vente";
  const urgents = isSales
    ? list.filter((n) => {
        if (!URGENT_TYPES.has(n.type) || n.read) return false;
        if (dismissedNotifIds.has(n.id)) return false;
        // Une nouvelle demande mutuelle ne doit alerter que l'admin
        if (n.type === "mutuelle_demande" && role !== "admin") return false;
        // Suppression de commande : uniquement l'admin reçoit l'alerte
        if (n.type === "commande_supprimee" && role !== "admin") return false;
        // Agent de vente : garde-fou — n'afficher les urgents liés à une
        // commande que si la commande fait partie des siennes.
        if (isVenteOnly && n.commande_id && !cmdById.has(n.commande_id)) {
          return false;
        }
        // Masquer les bannières devenues obsolètes lorsque la commande a évolué
        if (n.type === "reclamation_en_cours" && n.commande_id) {
          const c = cmdById.get(n.commande_id);
          if (!c) return false;
          if (
            !c.reclamation_detail ||
            c.reclamation_sent_at ||
            c.reclamation_resolved_at ||
            c.status !== "reclamation"
          ) {
            return false;
          }
        }
        if (n.type === "casse_montage" && n.commande_id) {
          const c = cmdById.get(n.commande_id);
          if (!c) return false;
          if (c.status !== "casse_montage") return false;
        }
        if (n.type === "monture_demande" && n.commande_id) {
          const c = cmdById.get(n.commande_id);
          if (!c) return false;
          if (c.monture_client_received_at) return false;
        }
        return true;
      })
    : [];

  // Agent de vente : ne voir QUE ses propres commandes finalisées.
  // (garde-fou explicite en plus du scoping serveur : si la liste contient
  // la commande d'un collègue — cache partagé, rôles multiples… — la
  // bannière "finalisée" ne doit pas s'afficher.)
  const finalises = isSales
    ? allCmd.filter(
        (c) =>
          c.status === "finalise" &&
          !c.finalise_dismissed_at &&
          (role === "admin" || (user?.id ? c.created_by === user.id : false)),
      )
    : [];


  const todayISO = (() => {
    const d = new Date();
    const tz = d.getTimezoneOffset();
    return new Date(d.getTime() - tz * 60000).toISOString().slice(0, 10);
  })();
  const montageToday = isMontage
    ? allCmd.filter(
        (c) =>
          [
            "verre_commande",
            "reception_partielle",
            "verre_recu",
            "en_montage",
            "casse_montage",
          ].includes(c.status) && c.date_livraison === todayISO
            && !dismissedMontageIds.has(c.id),
      )
    : [];





  if (!enabled) return [];
  void urgents; void ackMut; void setDismissedNotifIds;
  const items: BellExtraItem[] = [];
  if (finalises.length > 0) {
    items.push({
      key: "finalises",
      icon: "🟢",
      message:
        finalises.length === 1
          ? `${finalises[0].numero_commande ?? "—"} — ${finalises[0].clients?.nom_complet ?? "Client"} — ${
              finalises[0].type === "lentilles" ? "lentilles reçues" : "est prête"
            }. À récupérer et marquer « En réception ».`
          : `${finalises.length} commandes prêtes à récupérer — à marquer « En réception ».`,
      onOpen: () => {
        if (finalises.length === 1) {
          navigate({ to: "/dashboard/commandes/$id", params: { id: finalises[0].id } });
        } else {
          sessionStorage.setItem("commandes-filter-v2", "en_cours");
          sessionStorage.setItem("commandes-active-chips-v1", JSON.stringify(["finalise"]));
          navigate({ to: "/dashboard/commandes" });
        }
      },
      onDismiss: async () => {
        await Promise.all(
          finalises.map((c) => dismissFinaliseFn({ data: { id: c.id } }).catch(() => null)),
        );
        qc.invalidateQueries({ queryKey: ["commandes-list"] });
      },
    });
  }
  if (montageToday.length > 0) {
    items.push({
      key: "montage-today",
      icon: "⏰",
      message:
        montageToday.length === 1
          ? `${montageToday[0].numero_commande ?? "—"} — ${montageToday[0].clients?.nom_complet ?? "Client"} — est à finaliser aujourd'hui.`
          : `${montageToday.length} commandes à finaliser aujourd'hui.`,
      onOpen: () => {
        if (montageToday.length === 1) {
          navigate({ to: "/dashboard/commandes/$id", params: { id: montageToday[0].id } });
        } else {
          sessionStorage.setItem("commandes-filter-v2", "today");
          navigate({ to: "/dashboard/commandes" });
        }
      },
      onDismiss: () => {
        const next = new Set(dismissedMontageIds);
        for (const c of montageToday) next.add(c.id);
        setDismissedMontageIds(next);
        persistSet(DISMISS_MONTAGE_KEY, next);
      },
    });
  }
  return items;
}
