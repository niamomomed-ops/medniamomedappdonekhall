import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEntrepriseProfils } from "@/hooks/useEntrepriseProfils";
import { Building2 } from "lucide-react";

interface ProfilSocieteSelectorProps {
  selectedId: string | null;
  onChange: (profilId: string) => void;
  className?: string;
  label?: string;
}

/**
 * Sélecteur de profil société. Masqué automatiquement s'il n'y a
 * pas (ou un seul) profil enregistré.
 */
export function ProfilSocieteSelector({
  selectedId,
  onChange,
  className,
  label = "Profil société",
}: ProfilSocieteSelectorProps) {
  const { data: profils = [] } = useEntrepriseProfils();
  if (profils.length <= 1) return null;
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <Label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Building2 className="h-3.5 w-3.5" /> {label}
      </Label>
      <Select value={selectedId ?? undefined} onValueChange={onChange}>
        <SelectTrigger className="h-9">
          <SelectValue placeholder="Sélectionner un profil…" />
        </SelectTrigger>
        <SelectContent>
          {profils.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.nom}
              {p.is_default ? " · par défaut" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}