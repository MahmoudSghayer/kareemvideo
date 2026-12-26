const STAR = "M12 2.6l2.8 5.9 6.4.8-4.7 4.5 1.2 6.4L12 17l-5.7 3.2 1.2-6.4-4.7-4.5 6.4-.8z";

export function Star({ lit }: { lit?: boolean }) {
  return (
    <svg data-star={lit ? "lit" : ""} viewBox="0 0 24 24" aria-hidden="true">
      <path d={STAR} />
    </svg>
  );
}

/** Five stars filled to `value`, from the side the page reads from. Decoration: say the number in text. */
export function Stars({ value }: { value: number }) {
  const row = (lit: boolean) => [0, 1, 2, 3, 4].map((i) => <Star key={i} lit={lit} />);
  return (
    <span data-stars aria-hidden="true">
      {row(false)}
      <span style={{ width: `${(Math.max(0, Math.min(5, value)) / 5) * 100}%` }}>{row(true)}</span>
    </span>
  );
}
