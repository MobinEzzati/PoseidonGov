function TridentMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-6 shrink-0"
      fill="none"
      stroke="var(--color-accent)"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3v18" />
      <path d="M5 4v4a7 7 0 0 0 14 0V4" />
      <path d="M3.5 6 5 4l1.5 2" />
      <path d="M17.5 6 19 4l1.5 2" />
      <path d="M10.5 5 12 3l1.5 2" />
    </svg>
  );
}

export default function TopBar() {
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-surface px-6">
      <TridentMark />
      <span className="font-semibold tracking-tight">PoseidonGov</span>
      <span className="hidden text-sm text-muted sm:inline">
        Deal intelligence · GovCon &amp; Aviation
      </span>
    </header>
  );
}
