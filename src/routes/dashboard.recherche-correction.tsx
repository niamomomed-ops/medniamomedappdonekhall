import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { Search, ArrowLeftRight } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { AddonGuard } from "@/components/AddonGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CorrectionInput } from "@/components/CorrectionInput";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { searchCommandesByCorrection } from "@/lib/commandes.functions";
import { STATUS_LABELS, STATUS_COLORS, TYPE_LABELS } from "@/lib/commande-labels";
import { useAuth, type AppRole } from "@/lib/auth";

export const Route = createFileRoute("/dashboard/recherche-correction")({
  component: () => (
    <RoleGuard allow={["admin", "agent_vente", "agent_montage"]}>
      <AddonGuard addon="recherche_correction">
        <RechercheCorrectionPage />
      </AddonGuard>
    </RoleGuard>
  ),
});

type Result = {
  id: string;
  numero_commande: string | null;
  status: keyof typeof STATUS_LABELS | string;
  type: string;
  type_verres: string | null;
  montant: number;
  created_at: string;
  date_livraison: string | null;
  client_id: string;
  monture_marque: string | null;
  monture_modele: string | null;
  od_sphere: number | null;
  od_cylinder: number | null;
  og_sphere: number | null;
  og_cylinder: number | null;
  clients: { id: string; nom_complet: string | null; telephone: string | null } | null;
};

function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const v = Number(n);
  return (v > 0 ? "+" : "") + v.toFixed(2);
}

function RechercheCorrectionPage() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const [sphere, setSphere] = useState("");
  const [cylinder, setCylinder] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [searched, setSearched] = useState<{ s: number; c: number } | null>(null);

  const fetchSearch = useServerFn(searchCommandesByCorrection);
  const searchMut = useMutation({
    mutationFn: (vars: { sphere: number; cylinder: number }) =>
      fetchSearch({ data: vars }) as Promise<Result[]>,
    onSuccess: (rows, vars) => {
      setResults(rows);
      setSearched({ s: vars.sphere, c: vars.cylinder });
    },
  });

  const parseNum = (v: string) => {
    if (v === "" || v === "-" || v === "." || v === "-.") return 0;
    const n = Number(v);
    return Number.isNaN(n) ? 0 : n;
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const s = parseNum(sphere);
    const c = parseNum(cylinder);
    searchMut.mutate({ sphere: s, cylinder: c });
  };

  const transposed =
    searched != null
      ? { s: searched.s + searched.c, c: -searched.c }
      : null;

  return (
    <DashboardShell
      role={(role ?? "admin") as AppRole}
      title="Recherche par correction"
      subtitle="Trouvez les commandes correspondant à une correction (sphère + cylindre)."
      accent="bg-primary"
    >
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Search className="h-6 w-6" />
          <h1 className="text-2xl font-bold">Recherche par correction</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Saisissez une sphère et un cylindre. La recherche trouve aussi les
          corrections équivalentes en cylindre opposé (transposition automatique).
        </p>

        <form
          onSubmit={onSubmit}
          className="rounded-xl border border-border bg-card p-4 sm:p-6"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div className="space-y-1">
              <Label className="text-xs">Sphère</Label>
              <CorrectionInput
                value={sphere}
                onChange={setSphere}
                step={0.25}
                decimals={2}
                allowNegative
                showPositiveSign
                ariaLabel="Sphère"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Cylindre</Label>
              <CorrectionInput
                value={cylinder}
                onChange={setCylinder}
                step={0.25}
                decimals={2}
                allowNegative
                showPositiveSign
                ariaLabel="Cylindre"
              />
            </div>
            <Button type="submit" disabled={searchMut.isPending} className="sm:w-auto">
              <Search className="mr-2 h-4 w-4" />
              {searchMut.isPending ? "Recherche…" : "Rechercher"}
            </Button>
          </div>
        </form>

        {searched && transposed && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Recherche :</span>
            <span className="rounded-md border border-border bg-muted/40 px-2 py-1 font-mono">
              Sph {fmt(searched.s)} / Cyl {fmt(searched.c)}
            </span>
            <ArrowLeftRight className="h-4 w-4 text-muted-foreground" />
            <span className="rounded-md border border-border bg-muted/40 px-2 py-1 font-mono">
              Sph {fmt(transposed.s)} / Cyl {fmt(transposed.c)}
            </span>
            {results && (
              <span className="ml-auto text-muted-foreground">
                {results.length} résultat{results.length > 1 ? "s" : ""}
              </span>
            )}
          </div>
        )}

        {results && (
          <>
            <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>N° Commande</TableHead>
                    <TableHead>Client</TableHead>
                    <TableHead>OD (Sph / Cyl)</TableHead>
                    <TableHead>OG (Sph / Cyl)</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Type de verre</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Monture</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center text-muted-foreground">
                        Aucune commande trouvée pour cette correction.
                      </TableCell>
                    </TableRow>
                  )}
                  {results.map((c) => (
                    <TableRow
                      key={c.id}
                      onClick={() =>
                        navigate({ to: "/dashboard/commandes/$id", params: { id: c.id } })
                      }
                      className="cursor-pointer hover:bg-muted/50"
                    >
                      <TableCell className="font-mono text-xs">
                        {c.numero_commande ?? "—"}
                      </TableCell>
                      <TableCell>{c.clients?.nom_complet ?? "—"}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {fmt(c.od_sphere)} / {fmt(c.od_cylinder)}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {fmt(c.og_sphere)} / {fmt(c.og_cylinder)}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {TYPE_LABELS[c.type] ?? c.type}
                      </TableCell>
                      <TableCell className="text-sm">
                        {c.type === "lentilles"
                          ? "—"
                          : c.type_verres?.trim() || "—"}
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex w-fit rounded-full border px-2 py-0.5 text-xs font-medium ${
                            STATUS_COLORS[c.status as keyof typeof STATUS_COLORS] ?? ""
                          }`}
                        >
                          {STATUS_LABELS[c.status as keyof typeof STATUS_LABELS] ?? c.status}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm">
                        {c.monture_marque || "—"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(c.created_at).toLocaleDateString("fr-FR")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-3 md:hidden">
              {results.length === 0 && (
                <p className="rounded-xl border border-border bg-card p-4 text-center text-muted-foreground">
                  Aucune commande trouvée pour cette correction.
                </p>
              )}
              {results.map((c) => (
                <div
                  key={c.id}
                  onClick={() =>
                    navigate({ to: "/dashboard/commandes/$id", params: { id: c.id } })
                  }
                  className="cursor-pointer rounded-xl border border-border bg-card p-4 shadow-sm active:bg-muted/50"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs">{c.numero_commande ?? "—"}</span>
                    <span
                      className={`inline-flex w-fit rounded-full border px-2 py-0.5 text-xs font-medium ${
                        STATUS_COLORS[c.status as keyof typeof STATUS_COLORS] ?? ""
                      }`}
                    >
                      {STATUS_LABELS[c.status as keyof typeof STATUS_LABELS] ?? c.status}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">Client</span>
                      <span className="text-right font-medium">{c.clients?.nom_complet ?? "—"}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">OD</span>
                      <span className="font-mono text-xs">
                        {fmt(c.od_sphere)} / {fmt(c.od_cylinder)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">OG</span>
                      <span className="font-mono text-xs">
                        {fmt(c.og_sphere)} / {fmt(c.og_cylinder)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">Type</span>
                      <span>{TYPE_LABELS[c.type] ?? c.type}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">Type de verre</span>
                      <span className="text-right">
                        {c.type === "lentilles"
                          ? "—"
                          : c.type_verres?.trim() || "—"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">Monture</span>
                      <span>{c.monture_marque || "—"}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">Date</span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(c.created_at).toLocaleDateString("fr-FR")}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
