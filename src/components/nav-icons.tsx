/** Small illustrated icons for the main header tabs: soft 3D look, drawn in code so they stay sharp at any size and need no image files. */
const S = { viewBox: "0 0 48 48", fill: "none", "aria-hidden": true } as const;

export function SaleIcon({ className = "" }: { className?: string }) {
  return (
    <svg {...S} className={className}>
      <defs>
        <linearGradient id="ni-s-roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c9743a" /><stop offset="1" stopColor="#8f4a22" /></linearGradient>
        <linearGradient id="ni-s-wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff6e6" /><stop offset="1" stopColor="#e9c995" /></linearGradient>
        <linearGradient id="ni-s-side" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f3d9ad" /><stop offset="1" stopColor="#c99a5e" /></linearGradient>
        <linearGradient id="ni-s-lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7fd35a" /><stop offset="1" stopColor="#3f9d3a" /></linearGradient>
      </defs>
      <ellipse cx="24" cy="43.5" rx="20" ry="2.8" fill="#000" opacity=".25" />
      <rect x="3" y="39" width="42" height="4" rx="2" fill="url(#ni-s-lawn)" />
      {/* side wing with balcony */}
      <rect x="4" y="22" width="14" height="17" rx="1.5" fill="url(#ni-s-side)" />
      <rect x="3" y="19" width="16" height="4" rx="1" fill="url(#ni-s-roof)" />
      <rect x="7" y="27" width="8" height="7" rx="1" fill="#8fd0ff" /><path d="M11 27v7M7 30.5h8" stroke="#fff" strokeWidth=".9" />
      {/* main house */}
      <rect x="16" y="20" width="27" height="19" rx="1.5" fill="url(#ni-s-wall)" />
      <path d="M13 21 29.5 7 46 21z" fill="url(#ni-s-roof)" />
      <path d="M13 21 29.5 7 46 21" stroke="#fff" strokeOpacity=".3" strokeWidth="1.1" />
      <rect x="38" y="8" width="4" height="7" rx=".8" fill="#a85a2c" />
      <circle cx="29.5" cy="15" r="2.4" fill="#8fd0ff" stroke="#fff" strokeWidth=".9" />
      <rect x="20" y="25" width="6" height="6" rx="1" fill="#8fd0ff" /><rect x="33" y="25" width="6" height="6" rx="1" fill="#8fd0ff" />
      <path d="M23 25v6M20 28h6M36 25v6M33 28h6" stroke="#fff" strokeWidth=".8" />
      <rect x="27" y="29" width="6" height="10" rx="1.2" fill="#a85a2c" /><circle cx="31.4" cy="34.5" r=".7" fill="#ffe27a" />
      <path d="M20 37h4M36 37h5" stroke="#3f9d3a" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function RentIcon({ className = "" }: { className?: string }) {
  return (
    <svg {...S} className={className}>
      <defs>
        <linearGradient id="ni-r-key" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffe27a" /><stop offset="1" stopColor="#f0a020" /></linearGradient>
        <linearGradient id="ni-r-door" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c8cff" /><stop offset="1" stopColor="#4a3fd1" /></linearGradient>
      </defs>
      <ellipse cx="24" cy="43" rx="16" ry="2.6" fill="#000" opacity=".25" />
      <rect x="10" y="6" width="26" height="36" rx="3" fill="url(#ni-r-door)" />
      <rect x="15" y="12" width="16" height="12" rx="2" fill="#fff" opacity=".22" />
      <circle cx="31" cy="30" r="1.8" fill="#ffe27a" />
      <g transform="rotate(-35 26 28)">
        <circle cx="14" cy="28" r="7.5" fill="url(#ni-r-key)" /><circle cx="14" cy="28" r="3.2" fill="#4a3fd1" />
        <rect x="20" y="26" width="22" height="4.6" rx="2.3" fill="url(#ni-r-key)" />
        <rect x="34" y="30" width="3.2" height="5.5" rx="1" fill="#f0a020" /><rect x="39" y="30" width="3.2" height="4" rx="1" fill="#f0a020" />
      </g>
    </svg>
  );
}

export function StayIcon({ className = "" }: { className?: string }) {
  return (
    <svg {...S} className={className}>
      <defs>
        <linearGradient id="ni-b-blanket" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff7a8a" /><stop offset="1" stopColor="#e03a6a" /></linearGradient>
        <linearGradient id="ni-b-head" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9b7bff" /><stop offset="1" stopColor="#5b3fd1" /></linearGradient>
        <linearGradient id="ni-b-sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffe27a" /><stop offset="1" stopColor="#ff9a3c" /></linearGradient>
      </defs>
      <ellipse cx="24" cy="43" rx="18" ry="2.6" fill="#000" opacity=".25" />
      <circle cx="37" cy="12" r="6" fill="url(#ni-b-sun)" />
      <rect x="5" y="14" width="6" height="26" rx="2.5" fill="url(#ni-b-head)" />
      <rect x="5" y="30" width="38" height="10" rx="3" fill="url(#ni-b-head)" />
      <rect x="9" y="22" width="32" height="12" rx="4" fill="#fff" />
      <rect x="11" y="18" width="12" height="8" rx="3.5" fill="#dfe6ff" />
      <path d="M22 26h19a2 2 0 0 1 2 2v6H22z" fill="url(#ni-b-blanket)" />
    </svg>
  );
}

export function DevelopmentIcon({ className = "" }: { className?: string }) {
  return (
    <svg {...S} className={className}>
      <defs>
        <linearGradient id="ni-d-tower" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7ad0ff" /><stop offset="1" stopColor="#3a86e8" /></linearGradient>
        <linearGradient id="ni-d-low" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffc16b" /><stop offset="1" stopColor="#f0802a" /></linearGradient>
      </defs>
      <ellipse cx="24" cy="43" rx="18" ry="2.6" fill="#000" opacity=".25" />
      <rect x="22" y="10" width="14" height="32" rx="2" fill="url(#ni-d-low)" />
      <rect x="9" y="4" width="16" height="38" rx="2" fill="url(#ni-d-tower)" />
      {[10, 17, 24, 31].map((y) => <g key={y}><rect x="12" y={y} width="4" height="4" rx=".8" fill="#fff" opacity=".85" /><rect x="18" y={y} width="4" height="4" rx=".8" fill="#fff" opacity=".85" /></g>)}
      {[16, 24, 32].map((y) => <rect key={y} x="26" y={y} width="7" height="4" rx=".8" fill="#fff" opacity=".8" />)}
      <path d="M36 10V4h8" stroke="#555" strokeWidth="2" strokeLinecap="round" /><path d="M42 4v7" stroke="#555" strokeWidth="1.4" /><rect x="40" y="11" width="4" height="3" fill="#ffd34a" />
    </svg>
  );
}

export function AreaIcon({ className = "" }: { className?: string }) {
  return (
    <svg {...S} className={className}>
      <defs>
        <linearGradient id="ni-a-map" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9be33a" /><stop offset="1" stopColor="#2bb55a" /></linearGradient>
        <linearGradient id="ni-a-pin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff6b57" /><stop offset="1" stopColor="#d6254a" /></linearGradient>
      </defs>
      <ellipse cx="24" cy="43" rx="18" ry="2.6" fill="#000" opacity=".25" />
      <path d="M4 16 16 11l16 5 12-5v26l-12 5-16-5-12 5z" fill="url(#ni-a-map)" />
      <path d="M16 11v26M32 16v26" stroke="#fff" strokeOpacity=".4" strokeWidth="1.2" />
      <path d="M24 3a9 9 0 0 0-9 9c0 7 9 17 9 17s9-10 9-17a9 9 0 0 0-9-9z" fill="url(#ni-a-pin)" />
      <circle cx="24" cy="12" r="3.4" fill="#fff" />
    </svg>
  );
}
