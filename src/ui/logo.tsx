/** Знак: зал офиса сверху. Места стоят дугой, на одном горит свет. */
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="shrink-0" fill="none" strokeWidth="5.4">
      {[-96, -48, 0, 48, 96].map((a, i) => <path key={a} d="M13.6 7.2A14.6 14.6 0 0 1 26.4 7.2" transform={`rotate(${a} 20 20)`} stroke={i === 3 ? "var(--color-sun)" : "currentColor"} />)}
      <circle cx="20" cy="20" r="4.6" fill="currentColor" />
    </svg>
  );
}
export const Logo = ({ size = 30 }: { size?: number }) => (
  <span className="inline-flex items-center gap-2.5" translate="no"><Mark size={size} /><span className="sign text-[34px]">Shtat</span></span>
);
