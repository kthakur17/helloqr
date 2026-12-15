import Link from "next/link";

export function StatTile({
  label,
  value,
  hint,
  tone = "default",
  href,
  className = "",
}: {
  label: string;
  value: number | null;
  hint: string;
  tone?: "default" | "dark";
  /** Makes the whole tile a link. */
  href?: string;
  className?: string;
}) {
  const dark = tone === "dark";
  const classes = `flex min-h-40 flex-col justify-between gap-4 p-6 ${dark ? "rounded-[1.25rem] bg-ink text-bg" : "panel"} ${href ? "transition-colors hover:bg-surface-2" : ""} ${className}`;
  const body = (
    <>
      <p className={`text-[0.8rem] font-medium tracking-[0.03em] uppercase ${dark ? "opacity-60" : "text-muted"}`}>{label}</p>
      <div>
        {value === null ? (
          <div className={`h-10 w-20 rounded-xl ${dark ? "bg-white/10" : "skeleton"}`} />
        ) : (
          <p className={`font-display text-[2.75rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums ${dark ? "" : "text-ink"}`}>
            {value.toLocaleString("en-IN")}
          </p>
        )}
        <p className={`mt-2 text-xs ${dark ? "opacity-60" : "text-faint"}`}>{hint}</p>
      </div>
    </>
  );
  return href ? (
    <Link href={href} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}
