import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CreditCard } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { AddonGuard } from "@/components/AddonGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { CarteEditor } from "@/components/CarteEditor";
import { useAuth } from "@/lib/auth";
import { getCommande } from "@/lib/commandes.functions";
import { carteCorrectionValues } from "@/lib/carte-correction";
import { ClientPhoneMissingChip } from "@/components/ClientPhoneMissingChip";
import { TYPE_COLORS, TYPE_LABELS } from "@/lib/commande-labels";


export const Route = createFileRoute("/dashboard/commandes/carte/$id")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente"]}>
      <AddonGuard addon="gestion_carte">
        <CarteCommandePage />
      </AddonGuard>
    </RoleGuard>
  ),
});

function CarteCommandePage() {
  const { id } = Route.useParams();
  const { role } = useAuth();
  const navigate = useNavigate();
  const fetchOne = useServerFn(getCommande);

  const { data, isLoading } = useQuery({
    queryKey: ["commande", id],
    queryFn: () => fetchOne({ data: { id } }),
  });

  const cmd = data as any;

  if (!role) return null;

  return (
    <DashboardShell
      role={role}
      title="Carte d'authenticité"
      subtitle={cmd?.clients?.nom_complet ?? ""}
      accent="bg-primary"
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => navigate({ to: "/dashboard/commandes/$id", params: { id } })}
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Retour à la commande
          </Button>
          <div className="flex flex-col items-start gap-1.5 text-muted-foreground sm:flex-row sm:items-center sm:gap-2">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4" />
              <span className="text-sm">
                Commande {cmd?.numero_commande ?? ""}
              </span>
            </div>
            {cmd?.type && (
              <span
                className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                  TYPE_COLORS[cmd.type] ?? "bg-violet-500 text-white"
                }`}
              >
                {TYPE_LABELS[cmd.type] ?? cmd.type}
              </span>
            )}
          </div>
        </div>

        {cmd?.client_id && (
          <ClientPhoneMissingChip
            clientId={cmd.client_id}
            telephone={cmd.clients?.telephone ?? null}
            whatsapp={cmd.clients?.whatsapp ?? null}
          />
        )}


        {isLoading && (
          <div className="rounded-md border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
            Chargement…
          </div>
        )}

        {!isLoading && cmd && (() => {
          const corr = carteCorrectionValues(cmd.type ?? null, cmd, cmd.prescriptions ?? null);
          return (
          <CarteEditor
            commande={{
              id: cmd.id,
              client_id: cmd.client_id,
              type: cmd.type ?? null,
              type_verres: cmd.type_verres ?? null,
              date_livraison: cmd.date_livraison ?? null,
              od_sphere: corr.od_sphere,
              od_cylinder: corr.od_cylinder,
              od_axe: corr.od_axe,
              od_addition: corr.od_addition,
              og_sphere: corr.og_sphere,
              og_cylinder: corr.og_cylinder,
              og_axe: corr.og_axe,
              og_addition: corr.og_addition,
              clients: {
                nom_complet: cmd.clients?.nom_complet ?? null,
                telephone: cmd.clients?.telephone ?? null,
                whatsapp: cmd.clients?.whatsapp ?? null,
                ep_od: cmd.clients?.ep_od ?? null,
                ep_og: cmd.clients?.ep_og ?? null,
              },

            }}
            clientNom={cmd.clients?.nom_complet ?? null}
          />
          );
        })()}

      </div>
    </DashboardShell>
  );
}
