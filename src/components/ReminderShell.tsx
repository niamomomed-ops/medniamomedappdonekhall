import type { ReactNode } from "react";
import { BellOff, Clock } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export type ReminderVariant = "red" | "yellow" | "amber";

const VARIANT_STYLES: Record<
  ReminderVariant,
  { border: string; title: string; ar: string }
> = {
  red: {
    border: "border-2 border-red-500/70",
    title: "text-red-700 dark:text-red-300",
    ar: "text-red-700 dark:text-red-300",
  },
  yellow: {
    border: "border-2 border-yellow-500/70",
    title: "text-yellow-700 dark:text-yellow-300",
    ar: "text-yellow-700 dark:text-yellow-300",
  },
  amber: {
    border: "border-2 border-amber-500/60",
    title: "text-amber-700 dark:text-amber-300",
    ar: "text-amber-700 dark:text-amber-300",
  },
};

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  variant: ReminderVariant;
  icon?: ReactNode;
  titleFr: string;
  titleAr?: string;
  descFr?: string;
  descAr?: string;
  children?: ReactNode;
  /** Extra action buttons rendered on the left side of the footer. */
  extraActions?: ReactNode;
  onSnooze?: () => void;
  /** Called when the dialog is closed (X / Esc / overlay). Falls back to onSnooze. */
  onClose?: () => void;
  onDismiss?: () => void;

  snoozeLabel?: string;
  dismissLabel?: string;
  /** If true, hides the default footer (caller renders its own). */
  hideFooter?: boolean;
  /** Extra classes on DialogContent. */
  className?: string;
};

export function ReminderShell({
  open,
  onOpenChange,
  variant,
  icon,
  titleFr,
  titleAr,
  descFr,
  descAr,
  children,
  extraActions,
  onSnooze,
  onClose,
  onDismiss,
  snoozeLabel = "Plus tard",
  dismissLabel = "Ne plus me rappeler",
  hideFooter,
  className,
}: Props) {
  const s = VARIANT_STYLES[variant];

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          if (onClose) onClose();
          else if (onSnooze) onSnooze();
        }
        onOpenChange(o);
      }}
    >

      <DialogContent
        className={`sm:max-w-md ${s.border} ${className ?? ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle className={`flex items-center gap-2 ${s.title}`}>
            {icon}
            {titleFr}
          </DialogTitle>
          {titleAr && (
            <div
              dir="rtl"
              lang="ar"
              className={`text-right text-base font-bold ${s.ar}`}
            >
              {titleAr}
            </div>
          )}
          {descFr && <DialogDescription className="pt-1">{descFr}</DialogDescription>}
          {descAr && (
            <div
              dir="rtl"
              lang="ar"
              className="text-right text-sm text-muted-foreground"
            >
              {descAr}
            </div>
          )}
        </DialogHeader>

        {children}

        {!hideFooter && (
          <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {onDismiss && (
                <Button variant="ghost" onClick={onDismiss}>
                  <BellOff className="mr-1.5 h-4 w-4" />
                  {dismissLabel}
                </Button>
              )}
              {extraActions}
            </div>
            {onSnooze && (
              <Button variant="outline" onClick={onSnooze}>
                <Clock className="mr-1.5 h-4 w-4" />
                {snoozeLabel}
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Small helper: read/write a numeric-map from localStorage. */
export function readReminderMap(key: string): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}
export function writeReminderMap(key: string, m: Record<string, number>) {
  try {
    window.localStorage.setItem(key, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}
