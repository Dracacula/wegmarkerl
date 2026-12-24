const SHOWN = 3;

export function Initials({ initials }: { initials: readonly string[] }) {
  if (initials.length === 0) return null;
  const rest = initials.length - SHOWN;
  const marks = rest > 1 ? [...initials.slice(0, SHOWN), `+${rest}`] : initials;
  return (
    <span aria-hidden="true" data-testid="together-initials" className="inline-flex shrink-0">
      {marks.map((mark, index) => (
        <span
          key={index}
          className={`grid size-[22px] place-items-center rounded-full text-[11px] font-semibold ${index > 0 ? '-ml-1.5' : ''}`}
          style={{ background: 'var(--book-paper-warm)', color: 'var(--book-ink)', boxShadow: '0 0 0 2px var(--book-pop), inset 0 0 0 1px var(--book-rule-strong)' }}
        >
          {mark}
        </span>
      ))}
    </span>
  );
}
