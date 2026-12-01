import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Search, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ROLE_LABELS, type AppRole } from "@/lib/auth";
import { createSwitchSession, listSwitchTargets } from "@/lib/switch-account.functions";
import { activateSwitch, type SwitchInfo } from "@/lib/switch-session";

function roleLabel(role: string) {
  return ROLE_LABELS[role as AppRole] ?? role;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** Confirmation modal before taking over a member session. */
export function SwitchConfirmDialog({
  target,
  open,
  onOpenChange,
}: {
  target: SwitchInfo | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const doSwitch = useServerFn(createSwitchSession);
  const [pending, setPending] = useState(false);

  const confirm = async () => {
    if (!target) return;
    setPending(true);
    try {
      const res = (await doSwitch({ data: { target_id: target.id } })) as {
        token_hash: string;
        admin_token_hash?: string | null;
        member: SwitchInfo;
      };
      await activateSwitch(res.token_hash, res.member, res.admin_token_hash ?? null);
    } catch (e) {
      setPending(false);
      toast.error((e as Error).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (pending ? null : onOpenChange(v))}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Se connecter en tant que</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Vous allez naviguer avec la session réelle de{" "}
          <span className="font-semibold text-foreground">{target?.name}</span> (
          {target ? roleLabel(target.role) : ""}). Vos actions seront enregistrées sous
          son identité. Un bandeau vous permettra de revenir à votre compte
          administrateur.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Annuler
          </Button>
          <Button onClick={confirm} disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Confirmer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Member picker (profile menu entry). */
export function SwitchAccountPickerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const fetchTargets = useServerFn(listSwitchTargets);
  const [q, setQ] = useState("");
  const [target, setTarget] = useState<SwitchInfo | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["switch-targets"],
    queryFn: () => fetchTargets(),
    enabled: open,
  });
  const members = ((data as SwitchInfo[] | undefined) ?? []).filter((m) =>
    `${m.name} ${m.email} ${roleLabel(m.role)}`.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Switcher de compte</DialogTitle>
          </DialogHeader>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Rechercher un membre…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="max-h-72 space-y-1 overflow-y-auto">
            {isLoading && (
              <div className="py-4 text-center text-sm text-muted-foreground">Chargement…</div>
            )}
            {!isLoading && members.length === 0 && (
              <div className="py-4 text-center text-sm text-muted-foreground">
                Aucun membre disponible
              </div>
            )}
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setTarget(m);
                  onOpenChange(false);
                }}
                className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-foreground">
                  {initials(m.name)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {m.name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {roleLabel(m.role)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <SwitchConfirmDialog
        target={target}
        open={Boolean(target)}
        onOpenChange={(v) => !v && setTarget(null)}
      />
    </>
  );
}

/** Header/profile-menu trigger. */
export function SwitchAccountMenuButton({
  className,
  onOpen,
}: {
  className?: string;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={className}
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
      >
        <UserCog className="mr-2 h-4 w-4" />
        Switcher de compte
      </Button>
      <SwitchAccountPickerDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
