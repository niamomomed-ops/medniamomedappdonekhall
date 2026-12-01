import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Printer } from "lucide-react";
import { PrintWorkSheetDirect } from "@/components/PrintWorkSheetDirect";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import { ProfilSocieteSelector } from "@/components/ProfilSocieteSelector";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getCommandeCaissePosition } from "@/lib/caisses.functions";
import { listCommandeVersements } from "@/lib/commandes.functions";
import { sameDayCaisseVersements } from "@/lib/compta-advance";
import { printDocument } from "@/lib/print/print";
import { useEntrepriseProfils } from "@/hooks/useEntrepriseProfils";

export type BulkPrintMode = "fiche" | "recu" | "recu_compta" | "compta";

export type BulkPrintItem = {
  id: string;
  numero_commande: string | null;
  client_nom: string | null;
  telephone: string | null;
  montant: number;
  verse: number;
  avance: number;
  reste: number;
  type: string | null;
  monture_source: "boutique" | "donnee" | null;
  created_at: string | null;
  date_livraison: string | null;
  deleted: boolean;
  caisse_id?: string | null;
  sales_agent_name?: string | null;
};

/** Fusionne plusieurs documents HTML en un seul (une page par élément). */
function mergeHtml(htmls: string[]): string {
  const clean = (h: string) => h.replace(/<script[\s\S]*?<\/script>/gi, "");
  const first = clean(htmls[0]);
  const bodyIdx = first.search(/<body[^>]*>/i);
  const head = bodyIdx >= 0 ? first.slice(0, bodyIdx) : "<!DOCTYPE html><html><head></head>";
  const bodies = htmls.map((h) => {
    const c = clean(h);
    const m = /<body[^>]*>([\s\S]*)<\/body>/i.exec(c);
    return m ? m[1] : c;
  });
  return `${head}<body>${bodies
    .map(
      (b, i) =>
        `<div style="position:relative;${i < bodies.length - 1 ? "page-break-after:always;break-after:page;" : ""}">${b}</div>`,
    )
    .join("\n")}</body></html>`;
}

/**
 * Impression multiple : prépare tous les documents puis ouvre UNE seule
 * fenêtre d'impression contenant tous les éléments sélectionnés.
 */
export function BulkPrintRunner({
  items,
  mode,
  onDone,
}: {
  items: BulkPrintItem[];
  mode: BulkPrintMode;
  onDone: () => void;
}) {
  const { data: profils = [], isLoading: profilsLoading } = useEntrepriseProfils();
  const needsProfil = mode === "recu" || mode === "recu_compta";
  const [profilId, setProfilId] = useState<string | null>(null);
  const [profilConfirmed, setProfilConfirmed] = useState(false);
  const [idx, setIdx] = useState(0);
  const htmls = useRef<string[]>([]);
  const finished = useRef(false);

  const askProfil = needsProfil && profils.length > 1 && !profilConfirmed;
  const collecting = !profilsLoading && !askProfil;

  const collect = useCallback((html: string) => {
    htmls.current.push(html);
  }, []);
  const next = useCallback(() => setTimeout(() => setIdx((i) => i + 1), 50), []);

  useEffect(() => {
    if (!collecting || idx < items.length || finished.current) return;
    finished.current = true;
    if (htmls.current.length === 0) {
      onDone();
      return;
    }
    void printDocument({
      kind: mode === "fiche" ? "fiche_monture" : "recu",
      html: mergeHtml(htmls.current),
      fallbackWindow: { width: 600, height: 900 },
    }).finally(onDone);
  }, [collecting, idx, items.length, mode, onDone]);

  if (profilsLoading) return null;

  if (askProfil) {
    return (
      <Dialog open onOpenChange={(o) => !o && onDone()}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Profil société</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Ce profil sera appliqué aux {items.length} reçu(s) sélectionné(s).
          </p>
          <ProfilSocieteSelector selectedId={profilId} onChange={setProfilId} />
          <DialogFooter>
            <Button variant="ghost" onClick={onDone}>
              Annuler
            </Button>
            <Button disabled={!profilId} onClick={() => setProfilConfirmed(true)}>
              <Printer className="mr-1.5 h-4 w-4" /> Imprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  const current = items[idx];
  return (
    <>
      <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40">
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-4 text-sm shadow-xl">
          <Loader2 className="h-4 w-4 animate-spin" />
          Préparation de l'impression ({Math.min(idx + 1, items.length)}/{items.length})…
        </div>
      </div>
      {current &&
        (mode === "fiche" ? (
          <PrintWorkSheetDirect
            key={current.id}
            commandeId={current.id}
            onClose={next}
            onCollectHtml={collect}
          />
        ) : (
          <ReceiptJob
            key={current.id}
            item={current}
            withCompta={mode === "recu_compta"}
            comptaOnly={mode === "compta"}
            profilId={profilId}
            onCollect={collect}
            onDone={next}
          />
        ))}
    </>
  );
}

function ReceiptJob({
  item,
  withCompta,
  comptaOnly,
  profilId,
  onCollect,
  onDone,
}: {
  item: BulkPrintItem;
  withCompta: boolean;
  comptaOnly: boolean;
  profilId: string | null;
  onCollect: (html: string) => void;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(true);
  const fetchPos = useServerFn(getCommandeCaissePosition);
  const { data: pos, isFetched } = useQuery({
    queryKey: ["commande-caisse-position", item.id],
    queryFn: () => fetchPos({ data: { commandeId: item.id } }),
    enabled: withCompta || comptaOnly,
  });
  const fetchVers = useServerFn(listCommandeVersements);
  const { data: versements = [], isFetched: versFetched } = useQuery({
    queryKey: ["commande-versements", item.id],
    queryFn: () => fetchVers({ data: { id: item.id } }),
    enabled: true,
  });
  if (((withCompta || comptaOnly) && !isFetched) || !versFetched) return null;
  const comptaAvance =
    item.avance +
    sameDayCaisseVersements(versements as any, item.caisse_id ?? null, item.created_at);
  const close = (o: boolean) => {
    if (!o && open) {
      setOpen(false);
      onDone();
    }
  };
  if (comptaOnly) {
    return (
      <ReceiptDialog
        open={open}
        onOpenChange={close}
        autoPrint
        accountingOnly
        title="Reçu comptabilité"
        commandeId={item.id}
        numeroCommande={item.numero_commande}
        clientName={item.client_nom}
        telephone={null}
        total={0}
        verse={comptaAvance}
        reste={0}
        type={item.type}
        dateCreation={item.created_at}
        caissePosition={(pos as any) ?? null}
        accountingAdvance={comptaAvance}
        salesAgentName={item.sales_agent_name ?? null}
        deleted={item.deleted}
        onCollectHtml={onCollect}
      />
    );
  }
  return (
    <ReceiptDialog
      open={open}
      onOpenChange={close}
      autoPrint
      includeAccounting={withCompta}
      commandeId={item.id}
      numeroCommande={item.numero_commande}
      clientName={item.client_nom}
      telephone={item.telephone}
      total={item.montant}
      verse={item.verse}
      reste={item.reste}
      type={item.type}
      montureSource={item.monture_source}
      dateCreation={item.created_at}
      dateLivraison={item.date_livraison}
      caissePosition={(pos as any) ?? null}
      accountingAdvance={comptaAvance}
      salesAgentName={item.sales_agent_name ?? null}
      deleted={item.deleted}
      profilId={profilId}
      onCollectHtml={onCollect}
    />
  );
}
