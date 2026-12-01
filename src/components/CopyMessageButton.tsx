import { useState } from "react";
import { Copy, Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Props = {
  getMessage: () => string | null | undefined | Promise<string | null | undefined>;
  size?: "sm" | "default" | "icon";
  variant?: "ghost" | "outline" | "secondary" | "default";
  className?: string;
  title?: string;
  disabled?: boolean;
};

/**
 * Small icon button next to any WhatsApp trigger. Copies the message
 * (as it would be sent on WhatsApp) into the clipboard.
 */
export function CopyMessageButton({
  getMessage,
  size = "sm",
  variant = "ghost",
  className = "",
  title = "Copier le message",
  disabled,
}: Props) {
  const [copied, setCopied] = useState(false);

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      const raw = await getMessage();
      const msg = (raw ?? "").toString();
      if (!msg.trim()) {
        toast.error("Message vide — rien à copier");
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(msg);
      } else {
        const ta = document.createElement("textarea");
        ta.value = msg;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      toast.success("Message copié");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Impossible de copier le message");
    }
  };

  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      className={`h-8 w-8 p-0 text-muted-foreground hover:text-foreground ${className}`}
      onClick={handleClick}
      disabled={disabled}
      title={title}
      aria-label={title}
    >
      {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
    </Button>
  );
}
