import { User as UserIcon } from "lucide-react";

const PALETTE = [
  { bg: "bg-blue-500/15", text: "text-blue-700 dark:text-blue-300", ring: "ring-blue-500/25" },
  { bg: "bg-emerald-500/15", text: "text-emerald-700 dark:text-emerald-300", ring: "ring-emerald-500/25" },
  { bg: "bg-violet-500/15", text: "text-violet-700 dark:text-violet-300", ring: "ring-violet-500/25" },
  { bg: "bg-amber-500/15", text: "text-amber-700 dark:text-amber-300", ring: "ring-amber-500/25" },
  { bg: "bg-rose-500/15", text: "text-rose-700 dark:text-rose-300", ring: "ring-rose-500/25" },
  { bg: "bg-sky-500/15", text: "text-sky-700 dark:text-sky-300", ring: "ring-sky-500/25" },
  { bg: "bg-fuchsia-500/15", text: "text-fuchsia-700 dark:text-fuchsia-300", ring: "ring-fuchsia-500/25" },
  { bg: "bg-teal-500/15", text: "text-teal-700 dark:text-teal-300", ring: "ring-teal-500/25" },
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return Math.abs(h);
}

type Props = {
  name: string;
  prefix?: string;
  size?: "sm" | "md";
  className?: string;
};

export function CreatedByChip({ name, prefix = "Créé par", size = "sm", className = "" }: Props) {
  const c = PALETTE[hashName(name) % PALETTE.length];
  const sizing =
    size === "md"
      ? "text-sm px-2.5 py-1 gap-1.5"
      : "text-xs px-2 py-0.5 gap-1";
  return (
    <span
      className={`inline-flex items-center rounded-full font-medium ring-1 ${c.bg} ${c.text} ${c.ring} ${sizing} ${className}`}
    >
      <UserIcon className={size === "md" ? "h-3.5 w-3.5" : "h-3 w-3"} />
      <span className="text-muted-foreground/80">{prefix}</span>
      <span>{name}</span>
    </span>
  );
}
