import { useNavigate } from "@tanstack/react-router";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFrozen } from "@/hooks/useFrozen";
import { useActiveCampagne } from "@/hooks/useActiveCampagne";
import { useCampagneEnrollment } from "@/hooks/useCampagneEnrollment";

/**
 * Bouton « Inscrire à la campagne » : visible seulement si l'addon campagnes
 * est actif et qu'une campagne est en cours.
 */
export function InscrireCampagneButton({
  clientId,
  compact = false,
}: {
  clientId: string;
  compact?: boolean;
}) {
  const navigate = useNavigate();
  const frozen = useFrozen();
  const { campagne } = useActiveCampagne();
  const { isEnrolled } = useCampagneEnrollment();

  if (frozen || !campagne || isEnrolled(clientId)) return null;

  const go = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigate({
      to: "/dashboard/campagnes/nouveau-patient/$id",
      params: { id: campagne.id },
      search: { client: clientId },
    });
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={go}
        title={`Inscrire à « ${campagne.nom} »`}
        className="inline-flex items-center gap-1 rounded-full bg-cyan-600 px-2 py-0.5 text-[10px] font-medium text-white hover:opacity-85"
      >
        <UserPlus className="h-3 w-3" /> Inscrire à la campagne
      </button>
    );
  }

  return (
    <Button size="sm" variant="outline" onClick={go}>
      <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Inscrire à la campagne
    </Button>
  );
}
