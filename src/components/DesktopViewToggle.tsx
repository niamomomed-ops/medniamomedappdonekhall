import { LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";

export type DesktopView = "list" | "grid";

export function DesktopViewToggle({ value, onChange, breakpoint = "lg" }: { value: DesktopView; onChange: (value: DesktopView) => void; breakpoint?: "md" | "lg" }) {
  return (
    <div className={`hidden items-center justify-end gap-1 print:hidden ${breakpoint === "md" ? "md:flex" : "lg:flex"}`} role="group" aria-label="Mode d'affichage">
      <Button type="button" size="sm" variant={value === "list" ? "secondary" : "ghost"} aria-label="Afficher en liste" aria-pressed={value === "list"} title="Liste" onClick={() => onChange("list")}>
        <List className="h-4 w-4" /><span>Liste</span>
      </Button>
      <Button type="button" size="sm" variant={value === "grid" ? "secondary" : "ghost"} aria-label="Afficher en grille" aria-pressed={value === "grid"} title="Grille" onClick={() => onChange("grid")}>
        <LayoutGrid className="h-4 w-4" /><span>Grille</span>
      </Button>
    </div>
  );
}