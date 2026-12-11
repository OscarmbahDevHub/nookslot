export default function Logo({ size = 36 }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#0F6E56" />
        <path d="M18 52 L18 32 A14 14 0 0 1 46 32 L46 52 Z" fill="#E1F5EE" />
        <circle cx="32" cy="38" r="4.5" fill="#0F6E56" />
      </svg>
      <span className="logo-text">
        nook<span>slot</span>
      </span>
    </span>
  )
}