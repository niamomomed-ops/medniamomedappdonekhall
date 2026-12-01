import { useState } from "react";

import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, UserPlus, Pencil, Ban, CheckCircle2, Repeat } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { DesktopViewToggle } from "@/components/DesktopViewToggle";
import { useDesktopView } from "@/hooks/useDesktopView";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { PhoneInput } from "@/components/PhoneInput";
import { sanitizeNameInput } from "@/lib/name";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS, type AppRole } from "@/lib/auth";
import { useAddon } from "@/hooks/useAddon";
import { SwitchConfirmDialog } from "@/components/SwitchAccountDialog";
import type { SwitchInfo } from "@/lib/switch-session";
import {
  listPersonnel,
  createPersonnel,
  updatePersonnel,
  setPersonnelStatus,
  getActiveCommandesCounts,
} from "@/lib/personnel.functions";


export const Route = createFileRoute("/dashboard/admin/personnel")({
  component: () => (
    <RoleGuard allow="admin">
      <PersonnelPage />
    </RoleGuard>
  ),
});

type Personnel = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  role: AppRole;
  status: "active" | "suspended";
  telephone: string | null;
  whatsapp: string | null;
  source_agent_id: string | null;
  created_at: string;
};

type FormValues = {
  name: string;
  email: string;
  username: string;
  password: string;
  role: AppRole;
  telephone: string;
  whatsapp: string;
  source_agent_id: string | null;
};

function PersonnelPage() {
  const [desktopView, setDesktopView] = useDesktopView("personnel");
  const qc = useQueryClient();
  const { enabled: switchAccountOn } = useAddon("switch_account");
  const [switchTarget, setSwitchTarget] = useState<SwitchInfo | null>(null);
  
  const fetchList = useServerFn(listPersonnel);
  const fetchActiveCounts = useServerFn(getActiveCommandesCounts);
  const doCreate = useServerFn(createPersonnel);
  const doUpdate = useServerFn(updatePersonnel);
  const doSetStatus = useServerFn(setPersonnelStatus);

  const { data, isLoading } = useQuery({
    queryKey: ["personnel"],
    queryFn: () => fetchList(),
  });

  const { data: activeCounts } = useQuery({
    queryKey: ["personnel-active-counts"],
    queryFn: () => fetchActiveCounts(),
  });
  const countsMap = (activeCounts as Record<string, number> | undefined) ?? {};

  const refresh = () => qc.invalidateQueries({ queryKey: ["personnel"] });


  const createMut = useMutation({
    mutationFn: (input: FormValues) => {
      const tel = input.telephone ? input.telephone : undefined;
      const wa = input.whatsapp ? input.whatsapp : undefined;
      return doCreate({
        data: {
          name: input.name,
          email: input.email,
          username: input.username || undefined,
          password: input.password,
          role: input.role,
          telephone: tel,
          whatsapp: wa,
          source_agent_id: input.role === "imprimeur" ? input.source_agent_id : null,
        },
      });
    },
    onSuccess: () => {
      toast.success("Membre ajouté");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMut = useMutation({
    mutationFn: (input: {
      id: string;
      name: string;
      email: string;
      username: string;
      password: string;
      role: AppRole;
      telephone: string;
      whatsapp: string;
      source_agent_id: string | null;
    }) =>
      {
      const tel = input.telephone ? input.telephone : undefined;
      const wa = input.whatsapp ? input.whatsapp : undefined;
      return doUpdate({
        data: {
          id: input.id,
          name: input.name,
          email: input.email || undefined,
          username: input.username || undefined,
          password: input.password || undefined,
          role: input.role,
          telephone: tel,
          whatsapp: wa,
          source_agent_id: input.role === "imprimeur" ? input.source_agent_id : null,
        },
      });
      },
    onSuccess: () => {
      toast.success("Membre mis à jour");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const statusMut = useMutation({
    mutationFn: (input: { id: string; status: "active" | "suspended" }) =>
      doSetStatus({ data: input }),
    onSuccess: () => {
      toast.success("Statut mis à jour");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<Personnel | null>(null);

  const agentsVente = ((data as Personnel[] | undefined) ?? []).filter(
    (p) => p.role === "agent_vente" && p.status === "active",
  );

  return (
    <RoleGuard allow="admin">
      <DashboardShell
        role="admin"
        title="Gestion du personnel"
        subtitle="Ajoutez, modifiez ou suspendez les membres de l'équipe."
        accent="bg-primary"
      >
        <div className="mb-4 flex items-center justify-between">
          <Link
            to="/dashboard/admin"
            className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="mr-1 h-4 w-4" /> Retour
          </Link>
          <Dialog open={addOpen} onOpenChange={setAddOpen}>
            <DialogTrigger asChild>
              <Button>
                <UserPlus className="mr-2 h-4 w-4" /> Ajouter un membre
              </Button>
            </DialogTrigger>
            <AddDialog
              agentsVente={agentsVente}
              onSubmit={async (v) => {
                await createMut.mutateAsync(v);
                setAddOpen(false);
              }}
              submitting={createMut.isPending}
            />
          </Dialog>
        </div>

        <DesktopViewToggle value={desktopView} onChange={setDesktopView} />
        {/* Mobile : cartes */}
        <div className={`space-y-3 ${desktopView === "grid" ? "md:hidden lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:space-y-0" : "md:hidden"}`}>
          {isLoading && (
            <p className="py-6 text-center text-sm text-muted-foreground">Chargement…</p>
          )}
          {!isLoading &&
            ((data as Personnel[] | undefined) ?? []).filter((p) => p.role !== "admin").length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">Aucun membre.</p>
            )}
          {((data as Personnel[] | undefined) ?? [])
            .filter((p) => p.role !== "admin")
            .map((p) => (
              <div key={p.id} className="rounded-xl border border-border bg-card p-4 shadow-sm">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{p.email}</p>
                  </div>
                  {p.status === "active" ? (
                    <Badge variant="secondary" className="shrink-0">Actif</Badge>
                  ) : (
                    <Badge variant="destructive" className="shrink-0">Suspendu</Badge>
                  )}
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Rôle</dt>
                    <dd className="truncate">{ROLE_LABELS[p.role]}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Cmds actives</dt>
                    <dd className="tabular-nums">
                      {p.role === "agent_vente" ? (countsMap[p.id] ?? 0) : "—"}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Téléphone</dt>
                    <dd className="truncate">{p.telephone ?? "—"}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">WhatsApp</dt>
                    <dd className="truncate">{p.whatsapp ?? "—"}</dd>
                  </div>
                </dl>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setEditing(p)}>

                    <Pencil className="mr-1 h-3.5 w-3.5" /> Modifier
                  </Button>
                  {switchAccountOn && p.role !== "admin" && p.status === "active" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setSwitchTarget({ id: p.id, name: p.name, email: p.email, role: p.role })
                      }
                    >
                      <Repeat className="mr-1 h-3.5 w-3.5" /> Switcher
                    </Button>
                  )}
                  {p.status === "active" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={statusMut.isPending}
                      onClick={() => statusMut.mutate({ id: p.id, status: "suspended" })}
                    >
                      <Ban className="mr-1 h-3.5 w-3.5" /> Suspendre
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={statusMut.isPending}
                      onClick={() => statusMut.mutate({ id: p.id, status: "active" })}
                    >
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Réactiver
                    </Button>
                  )}
                </div>
              </div>
            ))}
        </div>

        <div className={`hidden rounded-xl border border-border bg-card ${desktopView === "list" ? "md:block" : "md:block lg:hidden"}`}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nom</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Rôle</TableHead>
                <TableHead>Téléphone</TableHead>
                <TableHead>WhatsApp</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Cmds actives</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground">
                    Chargement…
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && (data?.length ?? 0) === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground">
                    Aucun membre.
                  </TableCell>
                </TableRow>
              )}
              {((data as Personnel[] | undefined) ?? []).filter((p) => p.role !== "admin").map((p) => (

                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="text-muted-foreground">{p.email}</TableCell>
                  <TableCell>{ROLE_LABELS[p.role]}</TableCell>
                  <TableCell className="text-muted-foreground">{p.telephone ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{p.whatsapp ?? "—"}</TableCell>
                  <TableCell>
                    {p.status === "active" ? (
                      <Badge variant="secondary">Actif</Badge>
                    ) : (
                      <Badge variant="destructive">Suspendu</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {p.role === "agent_vente" ? (countsMap[p.id] ?? 0) : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing(p)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>

                      {switchAccountOn && p.role !== "admin" && p.status === "active" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setSwitchTarget({
                              id: p.id,
                              name: p.name,
                              email: p.email,
                              role: p.role,
                            })
                          }
                        >
                          <Repeat className="mr-1 h-3.5 w-3.5" /> Switcher
                        </Button>
                      )}
                      {p.status === "active" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={statusMut.isPending}
                          onClick={() =>
                            statusMut.mutate({ id: p.id, status: "suspended" })
                          }
                        >
                          <Ban className="mr-1 h-3.5 w-3.5" /> Suspendre
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={statusMut.isPending}
                          onClick={() =>
                            statusMut.mutate({ id: p.id, status: "active" })
                          }
                        >
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Réactiver
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <SwitchConfirmDialog
          target={switchTarget}
          open={Boolean(switchTarget)}
          onOpenChange={(v) => !v && setSwitchTarget(null)}
        />

        <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
          {editing && (
            <EditDialog
              person={editing}
              agentsVente={agentsVente}
              submitting={updateMut.isPending}
              onSubmit={async (v) => {
                await updateMut.mutateAsync({ id: editing.id, ...v });
                setEditing(null);
              }}
            />
          )}
        </Dialog>
      </DashboardShell>
    </RoleGuard>
  );
}

function PhoneFields({
  telephone,
  whatsapp,
  sameAsTel,
  onTelephoneChange,
  onWhatsappChange,
  onSameChange,
}: {
  telephone: string;
  whatsapp: string;
  sameAsTel: boolean;
  onTelephoneChange: (v: string) => void;
  onWhatsappChange: (v: string) => void;
  onSameChange: (v: boolean) => void;
}) {
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="ph-tel">Téléphone</Label>
        <PhoneInput
          id="ph-tel"
          value={telephone}
          onChange={(v) => {
            onTelephoneChange(v);
            if (sameAsTel) onWhatsappChange(v);
          }}
        />
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <Checkbox
          checked={sameAsTel}
          onCheckedChange={(c) => {
            const v = c === true;
            onSameChange(v);
            if (v) onWhatsappChange(telephone);
          }}
        />
        WhatsApp identique au téléphone
      </label>
      {!sameAsTel && (
        <div className="space-y-2">
          <Label htmlFor="ph-wa">Numéro WhatsApp</Label>
          <PhoneInput
            id="ph-wa"
            value={whatsapp}
            onChange={onWhatsappChange}
          />
        </div>
      )}
    </>
  );
}

function AddDialog({
  onSubmit,
  submitting,
  agentsVente,
}: {
  onSubmit: (v: FormValues) => Promise<void>;
  submitting: boolean;
  agentsVente: Personnel[];
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AppRole>("agent_vente");
  const [telephone, setTelephone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [sameAsTel, setSameAsTel] = useState(true);
  const [sourceAgentId, setSourceAgentId] = useState<string>("");

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Ajouter un membre</DialogTitle>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (role === "imprimeur" && !sourceAgentId) {
            toast.error("Sélectionnez l'agent de vente source pour l'imprimeur.");
            return;
          }
          const wa = sameAsTel ? telephone : whatsapp;
          await onSubmit({
            name,
            email,
            username,
            password,
            role,
            telephone,
            whatsapp: wa,
            source_agent_id: role === "imprimeur" ? sourceAgentId : null,
          });
          setName("");
          setEmail("");
          setUsername("");
          setPassword("");
          setRole("agent_vente");
          setTelephone("");
          setWhatsapp("");
          setSameAsTel(true);
          setSourceAgentId("");
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="np-name">Nom complet</Label>
          <Input id="np-name" value={name} onChange={(e) => setName(sanitizeNameInput(e.target.value))} required maxLength={100} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="np-email">Email</Label>
          <Input id="np-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="np-username">Username (identifiant de connexion)</Label>
          <Input
            id="np-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ex: jean.dupont"
            pattern="[a-zA-Z0-9._\-]+"
            minLength={2}
            maxLength={50}
          />
          <p className="text-xs text-muted-foreground">
            Lettres, chiffres, . _ - uniquement. Utilisé pour la connexion.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="np-password">Mot de passe</Label>
          <Input id="np-password" type="text" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
        </div>
        <div className="space-y-2">
          <Label>Rôle</Label>
          <Select value={role} onValueChange={(v) => setRole(v as AppRole)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="agent_vente">Agent de vente</SelectItem>
              <SelectItem value="agent_montage">Agent de montage</SelectItem>
              <SelectItem value="imprimeur">Imprimeur</SelectItem>
            </SelectContent>

          </Select>
        </div>
        {role === "imprimeur" && (
          <div className="space-y-2">
            <Label>Source (agent de vente)</Label>
            <Select value={sourceAgentId} onValueChange={setSourceAgentId}>
              <SelectTrigger>
                <SelectValue placeholder="Choisir l'agent de vente…" />
              </SelectTrigger>
              <SelectContent>
                {agentsVente.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              L'imprimeur ne verra que les commandes de cet agent.
            </p>
          </div>
        )}
        <PhoneFields
          telephone={telephone}
          whatsapp={whatsapp}
          sameAsTel={sameAsTel}
          onTelephoneChange={setTelephone}
          onWhatsappChange={setWhatsapp}
          onSameChange={setSameAsTel}
        />
        <DialogFooter>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Création…" : "Créer"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function EditDialog({
  person,
  onSubmit,
  submitting,
  agentsVente,
}: {
  person: Personnel;
  onSubmit: (v: {
    name: string;
    email: string;
    username: string;
    password: string;
    role: AppRole;
    telephone: string;
    whatsapp: string;
    source_agent_id: string | null;
  }) => Promise<void>;
  submitting: boolean;
  agentsVente: Personnel[];
}) {
  const [name, setName] = useState(person.name);
  const [email, setEmail] = useState(person.email);
  const [username, setUsername] = useState(person.username ?? "");
  const [usernameError, setUsernameError] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AppRole>(person.role);
  const [telephone, setTelephone] = useState(person.telephone ?? "");
  const [whatsapp, setWhatsapp] = useState(person.whatsapp ?? "");
  const [sameAsTel, setSameAsTel] = useState(
    !person.whatsapp || person.whatsapp === person.telephone,
  );
  const [sourceAgentId, setSourceAgentId] = useState<string>(person.source_agent_id ?? "");

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Modifier {person.name}</DialogTitle>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (role === "imprimeur" && !sourceAgentId) {
            toast.error("Sélectionnez l'agent de vente source pour l'imprimeur.");
            return;
          }
          const trimmedUsername = username.trim();
          if (
            trimmedUsername &&
            !/^[a-zA-Z0-9._-]{3,32}$/.test(trimmedUsername)
          ) {
            setUsernameError(
              "L'identifiant doit contenir 3 à 32 caractères : lettres, chiffres, points, underscores ou tirets uniquement.",
            );
            return;
          }
          setUsernameError("");
          setUsername(trimmedUsername);
          const wa = sameAsTel ? telephone : whatsapp;
          await onSubmit({
            name,
            email,
            username: trimmedUsername,
            password,
            role,
            telephone,
            whatsapp: wa,
            source_agent_id: role === "imprimeur" ? sourceAgentId : null,
          });
          setPassword("");
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="ed-name">Nom complet</Label>
          <Input id="ed-name" value={name} onChange={(e) => setName(sanitizeNameInput(e.target.value))} required maxLength={100} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ed-email">Email</Label>
          <Input
            id="ed-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ed-username">Username (identifiant de connexion)</Label>
          <Input
            id="ed-username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setUsernameError("");
            }}
            onBlur={() => {
              const v = username.trim();
              if (v && !/^[a-zA-Z0-9._-]{3,32}$/.test(v)) {
                setUsernameError(
                  "L'identifiant doit contenir 3 à 32 caractères : lettres, chiffres, points, underscores ou tirets uniquement.",
                );
              } else {
                setUsernameError("");
              }
            }}
            placeholder="ex: jean.dupont"
            maxLength={32}
            aria-invalid={Boolean(usernameError)}
            className={usernameError ? "border-destructive" : ""}
          />
          {usernameError && (
            <p className="text-sm text-destructive">{usernameError}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="ed-password">Nouveau mot de passe</Label>
          <Input
            id="ed-password"
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Laisser vide pour ne pas changer"
            minLength={6}
          />
          <p className="text-xs text-muted-foreground">
            Min. 6 caractères. Vide = inchangé.
          </p>
        </div>
        <div className="space-y-2">
          <Label>Rôle</Label>
          <Select value={role} onValueChange={(v) => setRole(v as AppRole)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="agent_vente">Agent de vente</SelectItem>
              <SelectItem value="agent_montage">Agent de montage</SelectItem>
              <SelectItem value="imprimeur">Imprimeur</SelectItem>
            </SelectContent>

          </Select>
        </div>
        {role === "imprimeur" && (
          <div className="space-y-2">
            <Label>Source (agent de vente)</Label>
            <Select value={sourceAgentId} onValueChange={setSourceAgentId}>
              <SelectTrigger>
                <SelectValue placeholder="Choisir l'agent de vente…" />
              </SelectTrigger>
              <SelectContent>
                {agentsVente
                  .filter((a) => a.id !== person.id)
                  .map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              L'imprimeur ne verra que les commandes de cet agent.
            </p>
          </div>
        )}
        <PhoneFields
          telephone={telephone}
          whatsapp={whatsapp}
          sameAsTel={sameAsTel}
          onTelephoneChange={setTelephone}
          onWhatsappChange={setWhatsapp}
          onSameChange={setSameAsTel}
        />
        <DialogFooter>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
