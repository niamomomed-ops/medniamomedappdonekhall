type Props = {
  position?: number | null;
  /** Month number 1..12. If absent, derived from createdAt. */
  month?: number | null;
  createdAt?: string | null;
  className?: string;
  size?: "sm" | "md";
  title?: string;
};

export function MonthlyPositionChip({
  position,
  month,
  createdAt,
  className = "",
  size = "sm",
  title,
}: Props) {
  if (position === null || position === undefined) return null;
  let m = month ?? null;
  if (!m && createdAt) {
    const d = new Date(createdAt);
    if (!Number.isNaN(d.getTime())) m = d.getMonth() + 1;
  }
  if (!m) m = new Date().getMonth() + 1;

  const padding = size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]";
  return (
    <span
      title={title ?? `Position dans le mois — ${position}/${m}`}
      className={`inline-flex w-fit items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/10 font-semibold text-indigo-700 dark:text-indigo-300 ${padding} ${className}`}
    >
      <span aria-hidden>🔢</span>
      <span className="tabular-nums">
        {position}/{m}
      </span>
    </span>
  );
}
