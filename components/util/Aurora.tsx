// Soft graded light behind a section. The parent needs position:relative and
// isolation:isolate so this can sit at z-index -1 without escaping it.
export function Aurora({
  warm = "18% 30%",
  cool = "84% 70%",
  strength = 1,
}: {
  warm?: string;
  cool?: string;
  strength?: number;
}) {
  return (
    <div
      aria-hidden="true"
      data-aurora
      data-parallax="0.06"
      style={{
        background:
          `radial-gradient(34% 30% at ${warm},rgba(255,106,44,${0.075 * strength}),transparent 100%),` +
          `radial-gradient(32% 30% at ${cool},rgba(51,207,214,${0.065 * strength}),transparent 100%)`,
      }}
    />
  );
}
