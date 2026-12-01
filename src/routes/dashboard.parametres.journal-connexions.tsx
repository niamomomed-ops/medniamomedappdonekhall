import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { listLoginLogs } from "@/lib/login-logs.functions";
import { PasswordGate, getSectionPassword } from "@/components/PasswordGate";
export const Route = createFileRoute("/dashboard/parametres/journal-connexions")({
  component: JournalConnexionsPage,
});

function JournalConnexionsPage() {
  return (
    <PasswordGate title="Journal des connexions">
      <JournalConnexions />
    </PasswordGate>
  );
}
type Filters = {
  email: string;
  name: string;
  ip: string;
  place: string;
  from: string;
  to: string;
};
const EMPTY: Filters = { email: "", name: "", ip: "", place: "", from: "", to: "" };
const PAGE_SIZE = 50;

function JournalConnexions() {
  const { role } = useAuth();
  const fetchLogs = useServerFn(listLoginLogs);
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useQuery({
    queryKey: ["login-logs", applied, page],
    enabled: role === "admin",
    queryFn: () =>
      fetchLogs({
        data: {
          email: applied.email || undefined,
          name: applied.name || undefined,
          ip: applied.ip || undefined,
          place: applied.place || undefined,
          from: applied.from || undefined,
          to: applied.to || undefined,
		  password: getSectionPassword() ?? "",
          page,
          pageSize: PAGE_SIZE,
        },
      }),
  });

  if (role && role !== "admin") {
    return <div className="p-6 text-sm text-muted-foreground">Accès refusé.</div>;
  }

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => ({ ...d, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(draft);
  };
  const reset = () => {
    setDraft(EMPTY);
    setApplied(EMPTY);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Journal des connexions</h1>

      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="f-email">Email</Label>
          <Input id="f-email" value={draft.email} onChange={set("email")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-name">Nom</Label>
          <Input id="f-name" value={draft.name} onChange={set("name")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-ip">Adresse IP</Label>
          <Input id="f-ip" value={draft.ip} onChange={set("ip")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-place">Lieu (pays, région, ville)</Label>
          <Input id="f-place" value={draft.place} onChange={set("place")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-from">Du</Label>
          <Input id="f-from" type="date" value={draft.from} onChange={set("from")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-to">Au</Label>
          <Input id="f-to" type="date" value={draft.to} onChange={set("to")} />
        </div>
        <div className="flex items-end gap-2">
          <Button type="submit">Filtrer</Button>
          <Button type="button" variant="outline" onClick={reset}>
            Réinitialiser
          </Button>
        </div>
      </form>

      {error ? (
        <p className="text-sm text-destructive">{(error as Error).message}</p>
      ) : null}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Nom</th>
              <th className="px-3 py-2">IP</th>
              <th className="px-3 py-2">Lieu</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-muted-foreground">
                  Chargement…
                </td>
              </tr>
            ) : (data?.rows ?? []).length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-muted-foreground">
                  Aucune connexion.
                </td>
              </tr>
            ) : (
              (data?.rows ?? []).map((r: any) => (
                <tr key={r.id} className="border-t">
                  <td className="whitespace-nowrap px-3 py-2">
                    {new Date(r.created_at).toLocaleString("fr-FR")}
                  </td>
                  <td className="px-3 py-2">{r.email ?? "—"}</td>
                  <td className="px-3 py-2">{r.name ?? "—"}</td>
                  <td className="px-3 py-2">{r.ip ?? "—"}</td>
                  <td className="px-3 py-2">
                    {[r.city, r.region, r.country].filter(Boolean).join(", ") || "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span>
          {total} connexion{total > 1 ? "s" : ""} — page {page} / {pages}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Précédent
          </Button>
          <Button
            variant="outline"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Suivant
          </Button>
        </div>
      </div>
    </div>
  );
}