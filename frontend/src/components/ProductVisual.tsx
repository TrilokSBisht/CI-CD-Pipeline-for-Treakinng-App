import { useEffect, useState } from 'react';

interface ProductVisualProps {
  src?: string | null;
  alt: string;
  visualKey?: string;
  className?: string;
}

function TechnicalGearSvg({ kind }: { kind: string }) {
  switch (kind) {
    case 'poles':
      return (
        <svg viewBox="0 0 240 180" className="w-full h-full" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M96 24L84 156" />
          <path d="M144 24L156 156" />
          <rect x="92" y="20" width="8" height="24" rx="2" fill="currentColor" opacity="0.16" />
          <rect x="140" y="20" width="8" height="24" rx="2" fill="currentColor" opacity="0.16" />
          <path d="M92 26C80 28 74 38 78 52" strokeWidth="1.4" opacity="0.6" />
          <path d="M148 26C160 28 166 38 162 52" strokeWidth="1.4" opacity="0.6" />
          <rect x="86" y="74" width="10" height="7" rx="1" fill="currentColor" />
          <rect x="144" y="74" width="10" height="7" rx="1" fill="currentColor" />
          <rect x="83" y="114" width="9" height="6" rx="1" fill="currentColor" />
          <rect x="148" y="114" width="9" height="6" rx="1" fill="currentColor" />
          <ellipse cx="85" cy="142" rx="10" ry="3.5" strokeWidth="1.6" fill="currentColor" opacity="0.12" />
          <ellipse cx="155" cy="142" rx="10" ry="3.5" strokeWidth="1.6" fill="currentColor" opacity="0.12" />
        </svg>
      );
    case 'thermal':
      return (
        <svg viewBox="0 0 240 180" className="w-full h-full" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M96 34L66 50L50 96L68 102L80 72L80 148L160 148L160 72L172 102L190 96L174 50L144 34C138 44 102 44 96 34Z" fill="currentColor" opacity="0.08" />
          <path d="M96 34L66 50L50 96L68 102L80 72L80 148L160 148L160 72L172 102L190 96L174 50L144 34C138 44 102 44 96 34Z" />
          <path d="M100 36C106 48 134 48 140 36" strokeWidth="1.4" opacity="0.6" />
          <path d="M88 64L88 146" strokeDasharray="3 4" strokeWidth="1.2" opacity="0.5" />
          <path d="M152 64L152 146" strokeDasharray="3 4" strokeWidth="1.2" opacity="0.5" />
          <path d="M96 106H144" strokeWidth="1.2" opacity="0.35" />
          <path d="M96 122H144" strokeWidth="1.2" opacity="0.35" />
        </svg>
      );
    case 'headlamp':
      return (
        <svg viewBox="0 0 240 180" className="w-full h-full" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M46 92C46 66 76 52 120 52C164 52 194 66 194 92C194 114 166 126 120 126C74 126 46 114 46 92Z" strokeDasharray="4 3" opacity="0.45" />
          <rect x="82" y="66" width="76" height="44" rx="8" fill="currentColor" opacity="0.1" />
          <rect x="82" y="66" width="76" height="44" rx="8" />
          <circle cx="110" cy="88" r="13" fill="currentColor" opacity="0.12" />
          <circle cx="110" cy="88" r="13" />
          <circle cx="110" cy="88" r="5" fill="currentColor" opacity="0.5" />
          <circle cx="140" cy="88" r="7" />
          <path d="M120 126L156 150" strokeWidth="1.4" opacity="0.45" />
          <path d="M100 126L78 150" strokeWidth="1.4" opacity="0.45" />
          <path d="M110 126V154" strokeWidth="1.4" opacity="0.45" />
        </svg>
      );
    case 'drybag':
      return (
        <svg viewBox="0 0 240 180" className="w-full h-full" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="78" y="34" width="84" height="14" rx="3" fill="currentColor" opacity="0.15" />
          <rect x="78" y="34" width="84" height="14" rx="3" />
          <path d="M84 48L74 134C74 146 92 152 120 152C148 152 166 146 166 134L156 48Z" fill="currentColor" opacity="0.08" />
          <path d="M84 48L74 134C74 146 92 152 120 152C148 152 166 146 166 134L156 48Z" />
          <path d="M78 41C68 41 66 56 76 62" />
          <path d="M162 41C172 41 174 56 164 62" />
          <path d="M92 98H148" strokeDasharray="3 3" strokeWidth="1.3" opacity="0.5" />
          <rect x="108" y="26" width="24" height="8" rx="2" fill="currentColor" opacity="0.3" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 240 180" className="w-full h-full" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M36 140L88 64L124 112L152 78L204 140Z" fill="currentColor" opacity="0.08" />
          <path d="M36 140L88 64L124 112L152 78L204 140Z" />
          <path d="M76 82L88 88L98 79" strokeWidth="1.4" opacity="0.6" />
        </svg>
      );
  }
}

export function ProductVisual({ src, alt, visualKey = 'mountain', className = '' }: ProductVisualProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#ECEFEE] to-[#DFE4E1] dark:from-[#1B2420] dark:to-[#131A17] text-[#1D3D31] dark:text-[#84B8A3] p-6 select-none ${className}`}
      role="img"
      aria-label={alt}
    >
      <div className="w-3/4 max-w-[200px] aspect-[4/3]">
        <TechnicalGearSvg kind={visualKey} />
      </div>
      <span className="mt-2 text-[11px] font-medium tracking-wide text-[#4C5752] dark:text-[#9BA8A2]">
        Zanskar Field Series
      </span>
    </div>
  );
}
