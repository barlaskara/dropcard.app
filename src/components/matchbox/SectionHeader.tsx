export function SectionHeader({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <header className="mb-6">
      <p className="text-flare font-display text-xs uppercase tracking-[0.25em] mb-3">{eyebrow}</p>
      <h1 className="font-display text-3xl text-ink mb-2">{title}</h1>
      {subtitle && <p className="text-ink-muted text-sm">{subtitle}</p>}
    </header>
  );
}
