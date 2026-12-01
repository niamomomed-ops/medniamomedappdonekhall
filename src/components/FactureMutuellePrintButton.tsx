import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Receipt, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useEntrepriseProfils } from "@/hooks/useEntrepriseProfils";
import { extractLogoPath } from "@/hooks/useLogoUrl";
import { getFactureByMutuelle } from "@/lib/factures-mutuelle.functions";
import { montantEnLettres } from "@/lib/number-to-french";
import {
  buildFactureMutuelleHtml,
  openFactureMutuellePrint,
  pickTemplate,
  stripCivility,
  type FactureMutuellePrintData,
} from "@/lib/facture-mutuelle-print";

type Props = {
  demandeId: string;
  className?: string;
  variant?: "icon" | "labeled";
};

/**
 * Bouton "Imprimer facture" autonome : récupère la facture liée à la demande
 * mutuelle, résout le profil société + logo, puis ouvre la même fenêtre
 * d'impression que le bouton dans la fiche admin — sans navigation.
 */
export function FactureMutuellePrintButton({ demandeId, className, variant = "icon" }: Props) {
  const fetchFacture = useServerFn(getFactureByMutuelle);
  const { data: profils = [] } = useEntrepriseProfils();
  const [busy, setBusy] = useState(false);

  async function handleClick(e: React.MouseEvent) {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      const fac = await fetchFacture({ data: { demande_mutuelle_id: demandeId } });
      if (!fac) {
        toast.error("Facture introuvable");
        return;
      }
      const html = await buildFactureHtmlFor(fac, profils);
      if (!html) return;
      openFactureMutuellePrint(html);
    } catch (err: any) {
      toast.error(err?.message ?? "Erreur lors de l'impression");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      size="sm"
      variant="outline"
      className={
        className ??
        "border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10"
      }
      title="Imprimer la facture"
      onClick={handleClick}
      disabled={busy}
    >
      {busy ? (
        <Loader2 className={`h-3.5 w-3.5 animate-spin ${variant === "labeled" ? "mr-1.5" : ""}`} />
      ) : (
        <Receipt className={`h-3.5 w-3.5 ${variant === "labeled" ? "mr-1.5" : ""}`} />
      )}
      {variant === "labeled" && "Facture"}
    </Button>
  );
}

/** Construit le HTML d'impression d'une facture (null + toast si profil introuvable). */
export async function buildFactureHtmlFor(fac: any, profils: any[]): Promise<string | null> {
      const profil = profils.find((p) => p.id === fac.profil_id) ?? null;
      if (!profil) {
        toast.error("Profil société introuvable");
        return null;
      }

      let logoUrl: string | null = null;
      const path = extractLogoPath(profil.logo_url);
      if (path) {
        const { data } = await supabase.storage
          .from("entreprise-assets")
          .createSignedUrl(path, 315360000);
        logoUrl = data?.signedUrl ?? null;
      }

      const total = Number(fac.prix_monture ?? 0) + Number(fac.prix_verre ?? 0);
      const print: FactureMutuellePrintData = {
        numero_facture: fac.numero_facture,
        date_facture: fac.date_vide ? "" : fac.date_facture,
        nom_facture: stripCivility(fac.nom_facture),
        beneficiaire_nom: stripCivility(fac.beneficiaire_nom) || null,
        verre_description: fac.verre_description,
        od_sphere: fac.od_sphere,
        od_cylindre: fac.od_cylindre,
        od_axe: fac.od_axe,
        od_addition: fac.od_addition,
        og_sphere: fac.og_sphere,
        og_cylindre: fac.og_cylindre,
        og_axe: fac.og_axe,
        og_addition: fac.og_addition,
        lentilles: fac.lentilles,
        prix_monture: Number(fac.prix_monture ?? 0),
        prix_verre: Number(fac.prix_verre ?? 0),
        total: Number(fac.total ?? total),
        montant_lettres: fac.montant_lettres ?? montantEnLettres(Number(fac.total ?? total)),
        payee_espece: !!fac.payee_espece,
        show_code_inpe: true,
        profil: {
          nom: profil.nom ?? null,
          slogan: profil.slogan ?? null,
          adresse: profil.adresse ?? null,
          telephone: profil.telephone ?? null,
          whatsapp: profil.whatsapp ?? null,
          email: profil.email ?? null,
          site_web: profil.site_web ?? null,
          ice: profil.ice ?? null,
          rc: profil.rc ?? null,
          if_fiscal: profil.if_fiscal ?? null,
          ip: profil.ip ?? null,
          cnss: profil.cnss ?? null,
          patente: profil.patente ?? null,
          code_inpe: profil.code_inpe ?? null,
          couleur_principale: profil.couleur_principale ?? null,
          logo_url: profil.logo_url ?? null,
        },
        template: pickTemplate(profil.nom),
      };

  return buildFactureMutuelleHtml(print, logoUrl);
}

/** Imprime plusieurs factures dans un seul document, une par page. */
export async function printFacturesBulk(htmls: string[]) {
  if (htmls.length === 0) return;
  const head = htmls[0].slice(0, htmls[0].indexOf("<body>"));
  const bodies = htmls.map((h) => {
    const b = h.slice(h.indexOf("<body>") + 6, h.lastIndexOf("</body>"));
    return b.replace(/<div class="toolbar">[\s\S]*?<\/div>\s*/, "");
  });
  const html = `${head}<body>
<div class="toolbar">
  <button onclick="window.print()">🖨️ Imprimer</button>
  <button onclick="window.close()">Fermer</button>
</div>
${bodies.map((b, i) => `<div style="${i < bodies.length - 1 ? "page-break-after:always;break-after:page;" : ""}">${b}</div>`).join("\n")}
</body></html>`;
  openFactureMutuellePrint(html);
}
