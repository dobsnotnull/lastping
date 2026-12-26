export function LogoMark({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect width="32" height="32" rx="9" fill="#141414" />
      <path d="M5.5 17H9L12 8.5L16 23.5L18.3 17H20.5" fill="none" stroke="#F4F4F5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="25" cy="17" r="1.9" fill="#F0B90B" />
    </svg>
  );
}
