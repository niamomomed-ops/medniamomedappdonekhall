import { useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkSectionPassword } from "@/lib/section-gate.functions";

const STORAGE_KEY = "admin-section-unlocked";
const PWD_KEY = "admin-section-password";

export function getSectionPassword(): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem(PWD_KEY);
}
export function PasswordGate({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const [unlocked, setUnlocked] = useState(() => {
    if (typeof window === "undefined") return false;
    return sessionStorage.getItem(STORAGE_KEY) === "1" && sessionStorage.getItem(PWD_KEY) !== null;
  });
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);
  const check = useServerFn(checkSectionPassword);

  if (unlocked) return <>{children}</>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await check({ data: { password: value } });
      if (res.ok) {
        sessionStorage.setItem(STORAGE_KEY, "1");
		sessionStorage.setItem(PWD_KEY, value);
        setUnlocked(true);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <form
        onSubmit={submit}
        className="space-y-4 rounded-lg border bg-card p-6 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-lg font-semibold">{title}</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Cette section est protégée. Saisissez le mot de passe pour continuer.
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="pwd">Mot de passe</Label>
          <Input
            id="pwd"
            type="password"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(false);
            }}
            autoFocus
            aria-invalid={error}
          />
          {error && (
            <p className="text-xs text-destructive">Mot de passe incorrect.</p>
          )}
        </div>
        <Button type="submit" className="w-full">
          Déverrouiller
        </Button>
      </form>
    </div>
  );
}
