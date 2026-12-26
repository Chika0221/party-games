/** YES の ○ と NO の ×。色が見分けにくくても形で分かる。 */
export function Maru({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <circle cx="50" cy="50" r="37" fill="none" stroke="currentColor" strokeWidth="19" />
    </svg>
  );
}

export function Batsu({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d="M20 20 80 80M80 20 20 80" fill="none" stroke="currentColor" strokeWidth="20" />
    </svg>
  );
}

/** 丸い筆先で跳ね上げたチェック。 */
export function Check({ label }: { label?: string }) {
  return (
    <svg viewBox="0 0 100 100" className="check" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <path d="M17 55C27 60 35 69 41 80C50 53 65 33 86 19" fill="none" stroke="currentColor" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ as: Tag = "p" }: { as?: "p" | "h1" }) {
  return (
    <Tag className="logo">
      <span>なんにん</span>
      <span className="logo-yes">イエス？</span>
    </Tag>
  );
}
