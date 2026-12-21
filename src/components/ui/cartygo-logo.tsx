export function CartygoLogoIcon({ className = "w-10 h-10" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Cartygo"
    >
      <defs>
        <linearGradient id="cartygo-gold" x1="18" y1="8" x2="86" y2="92" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFF2AD" />
          <stop offset="0.32" stopColor="#E8B85B" />
          <stop offset="0.68" stopColor="#C99032" />
          <stop offset="1" stopColor="#F4D27A" />
        </linearGradient>
        <linearGradient id="cartygo-navy" x1="28" y1="34" x2="78" y2="84" gradientUnits="userSpaceOnUse">
          <stop stopColor="#26345F" />
          <stop offset="1" stopColor="#080D1B" />
        </linearGradient>
        <filter id="cartygo-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#050816" floodOpacity="0.28" />
        </filter>
      </defs>

      <g filter="url(#cartygo-shadow)">
        <circle cx="50" cy="50" r="45" fill="url(#cartygo-navy)" />
        <circle cx="50" cy="50" r="41.5" stroke="url(#cartygo-gold)" strokeWidth="2.5" />

        <path
          d="M68.5 28.5C62.5 21.5 54.7 18 46 18C30.2 18 18 30.8 18 50C18 69.2 30.2 82 46 82C54.8 82 62.8 78.4 68.8 71.2"
          stroke="url(#cartygo-gold)"
          strokeWidth="8.5"
          strokeLinecap="round"
        />

        <path d="M32 46H70L64.5 69H37.5L32 46Z" fill="#F8F5EA" />
        <path d="M37.5 69H64.5" stroke="url(#cartygo-gold)" strokeWidth="4" strokeLinecap="round" />
        <path d="M42 46L45.5 69M58 46L54.5 69" stroke="#D9CFAF" strokeWidth="2.2" />

        <circle cx="43" cy="77" r="5.5" fill="url(#cartygo-gold)" />
        <circle cx="61" cy="77" r="5.5" fill="url(#cartygo-gold)" />
        <circle cx="43" cy="77" r="2.2" fill="#11172A" />
        <circle cx="61" cy="77" r="2.2" fill="#11172A" />

        <path d="M69.5 37.5L77.5 37.5" stroke="url(#cartygo-gold)" strokeWidth="5" strokeLinecap="round" />
        <circle cx="79" cy="37.5" r="2.5" fill="#FFF2AD" />
      </g>
    </svg>
  );
}

export const CartigoLogoIcon = CartygoLogoIcon;
