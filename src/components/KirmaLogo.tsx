interface KirmaLogoProps {
  showWordmark?: boolean;
  showTagline?: boolean;
  darkBackground?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function KirmaLogo({
  showWordmark = true,
  showTagline = false,
  darkBackground = false,
  size = 'md',
}: KirmaLogoProps) {
  const iconDim = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';
  const titleSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-2xl' : 'text-base';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDim} shrink-0`}
        aria-label="KIRMA"
      >
        <defs>
          <linearGradient id="kirmaBlue" x1="8" y1="8" x2="28" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00A3E0" />
            <stop offset="100%" stopColor="#005EB8" />
          </linearGradient>
          <linearGradient id="kirmaGreen" x1="26" y1="12" x2="56" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#84D018" />
            <stop offset="100%" stopColor="#1B8A2F" />
          </linearGradient>
        </defs>

        {/* Left circuit stem */}
        <rect x="12" y="10" width="13" height="44" rx="5" fill="url(#kirmaBlue)" />
        {/* Circuit nodes */}
        <circle cx="17" cy="18" r="2.2" fill="#FFFFFF" />
        <path d="M17 18V32" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="21" cy="24" r="2" fill="#FFFFFF" />
        <path d="M21 24L17 29" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />

        {/* Blue lower swoosh */}
        <path
          d="M8 42C8 49 15 53 24 47C30 43 34 36 37 32C31 37 22 43 14 43C11 43 9.5 42.5 8 42Z"
          fill="url(#kirmaBlue)"
        />

        {/* Upper green regenerative leaf */}
        <path
          d="M25 32C31 19 42 12 53 13C47 22 39 29 27 34L25 32Z"
          fill="url(#kirmaGreen)"
        />
        {/* Lower green regenerative leaf */}
        <path
          d="M26 33C38 35 48 43 54 53C42 53 31 46 25 36L26 33Z"
          fill="url(#kirmaGreen)"
        />
        {/* Top orbital accent */}
        <path
          d="M28 15C38 6 52 7 54 15C50 11 39 10 28 15Z"
          fill="#78BE20"
        />
      </svg>

      {showWordmark && (
        <div className="leading-none">
          <div className="flex items-baseline gap-1.5">
            <span
              className={`font-extrabold tracking-tight ${titleSize} ${
                darkBackground ? 'text-white' : 'text-[#0B2D5B]'
              }`}
            >
              KIRMA
            </span>
            <span
              className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                darkBackground
                  ? 'bg-[#5BB718]/20 text-[#9BE552]'
                  : 'bg-[#0077C8]/10 text-[#0077C8]'
              }`}
            >
              EventPass QR
            </span>
          </div>
          {showTagline && (
            <p
              className={`text-[11px] mt-1 font-medium ${
                darkBackground ? 'text-slate-300' : 'text-slate-500'
              }`}
            >
              Tecnología <span className={darkBackground ? 'text-[#84D018] italic' : 'text-[#4CAF17] italic'}>regenerativa.</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
