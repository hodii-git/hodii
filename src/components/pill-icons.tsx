/** Small colour icons for the property-type pills (same soft 3D look as the main tabs). Drawn in code, so they stay sharp and need no image files. */
import type { JSX } from "react";
import type { PropertyType } from "@/lib/mongodb/taxonomy";

const S = { viewBox: "0 0 48 48", fill: "none", "aria-hidden": true } as const;
type P = { className?: string };
const g = (id: string, a: string, b: string, v = false) => <linearGradient id={id} x1="0" y1="0" x2={v ? "0" : "1"} y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>;

const Win = ({ x, y, w = 5, h = 5 }: { x: number; y: number; w?: number; h?: number }) => <rect x={x} y={y} width={w} height={h} rx="1" fill="#8fd0ff" />;

export function AllIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-all-a", "#ff8a7a", "#e8344f")}{g("pi-all-b", "#ffd36b", "#f59a1b")}{g("pi-all-c", "#7ad6ff", "#2f7bff")}{g("pi-all-d", "#9be37a", "#3aa55a")}</defs>
      <rect x="5" y="5" width="17" height="17" rx="5" fill="url(#pi-all-a)" /><rect x="26" y="5" width="17" height="17" rx="5" fill="url(#pi-all-b)" />
      <rect x="5" y="26" width="17" height="17" rx="5" fill="url(#pi-all-c)" /><rect x="26" y="26" width="17" height="17" rx="5" fill="url(#pi-all-d)" />
      <path d="M8 9q4-3 11-1M29 9q4-3 11-1M8 30q4-3 11-1M29 30q4-3 11-1" stroke="#fff" strokeOpacity=".45" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function HouseIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-h-roof", "#e0804a", "#a8532a", true)}{g("pi-h-wall", "#fff6e6", "#ebcb98")}{g("pi-h-lawn", "#7fd35a", "#3f9d3a", true)}</defs>
      <rect x="4" y="38" width="40" height="5" rx="2.5" fill="url(#pi-h-lawn)" />
      <rect x="9" y="21" width="30" height="18" rx="2" fill="url(#pi-h-wall)" />
      <path d="M5 23 24 7l19 16z" fill="url(#pi-h-roof)" /><path d="M5 23 24 7l19 16" stroke="#fff" strokeOpacity=".35" strokeWidth="1.2" />
      <Win x={13} y={26} w={6} /><Win x={29} y={26} w={6} />
      <rect x="21" y="28" width="7" height="11" rx="1.4" fill="#a85a2c" /><circle cx="26" cy="34" r=".8" fill="#ffe27a" />
    </svg>
  );
}

export function ApartmentIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-a-body", "#9db4ff", "#5468e8")}{g("pi-a-side", "#c9d4ff", "#8d9cf0")}</defs>
      <rect x="6" y="40" width="36" height="3.5" rx="1.75" fill="#4a5ad0" opacity=".35" />
      <rect x="21" y="12" width="21" height="29" rx="2.5" fill="url(#pi-a-side)" />
      <rect x="6" y="5" width="21" height="36" rx="2.5" fill="url(#pi-a-body)" />
      {[10, 17, 24, 31].map((y) => <g key={y}><rect x="10" y={y} width="4.5" height="4.5" rx="1" fill="#fff" opacity=".9" /><rect x="18" y={y} width="4.5" height="4.5" rx="1" fill="#fff" opacity=".9" /></g>)}
      {[18, 25, 32].map((y) => <rect key={y} x="30" y={y} width="4.5" height="4.5" rx="1" fill="#fff" opacity=".8" />)}
      <rect x="11" y="36" width="6" height="5" rx="1" fill="#2c3aa8" />
    </svg>
  );
}

export function VillaIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-v-wall", "#ffffff", "#e8dcc6")}{g("pi-v-roof", "#4fc3b0", "#1f8a86", true)}{g("pi-v-pool", "#8fe3ff", "#2aa6e8")}</defs>
      <rect x="4" y="40" width="40" height="4" rx="2" fill="#3f9d3a" opacity=".8" />
      <rect x="6" y="20" width="36" height="20" rx="2" fill="url(#pi-v-wall)" />
      <path d="M3 22 24 9l21 13z" fill="url(#pi-v-roof)" /><path d="M3 22 24 9l21 13" stroke="#fff" strokeOpacity=".35" strokeWidth="1.1" />
      <rect x="9" y="26" width="9" height="9" rx="1.2" fill="#8fd0ff" /><rect x="30" y="26" width="9" height="9" rx="1.2" fill="#8fd0ff" />
      <path d="M13.5 26v9M9 30.5h9M34.5 26v9M30 30.5h9" stroke="#fff" strokeWidth=".9" />
      <rect x="20.5" y="27" width="7" height="13" rx="1.5" fill="#1f8a86" />
      <ellipse cx="38" cy="43" rx="6" ry="2" fill="url(#pi-v-pool)" />
    </svg>
  );
}

export function PenthouseIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-p-tower", "#c9a7ff", "#7a4fe0")}{g("pi-p-top", "#ffe08a", "#f2a516")}</defs>
      <rect x="9" y="17" width="30" height="26" rx="2.5" fill="url(#pi-p-tower)" />
      <rect x="6" y="12" width="36" height="6" rx="2" fill="url(#pi-p-top)" />
      <rect x="13" y="6" width="22" height="7" rx="2" fill="#fff" opacity=".9" /><rect x="16" y="8.3" width="16" height="2.4" rx="1.2" fill="#8fd0ff" />
      {[22, 30].map((y) => <g key={y}><rect x="13" y={y} width="6" height="5" rx="1" fill="#fff" opacity=".9" /><rect x="21" y={y} width="6" height="5" rx="1" fill="#fff" opacity=".9" /><rect x="29" y={y} width="6" height="5" rx="1" fill="#fff" opacity=".9" /></g>)}
      <rect x="21" y="37" width="6" height="6" rx="1" fill="#4a2aa8" />
    </svg>
  );
}

export function BedIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-b-frame", "#ffb37a", "#e8742e")}{g("pi-b-sheet", "#8fd0ff", "#3d8bf0")}</defs>
      <rect x="6" y="12" width="5" height="30" rx="2" fill="url(#pi-b-frame)" />
      <rect x="9" y="26" width="34" height="12" rx="3" fill="url(#pi-b-sheet)" />
      <rect x="9" y="20" width="34" height="8" rx="3" fill="#fff" />
      <rect x="12" y="15" width="12" height="8" rx="3.5" fill="#fff" stroke="#d9e4f5" strokeWidth="1" />
      <rect x="38" y="38" width="5" height="5" rx="1.5" fill="url(#pi-b-frame)" />
    </svg>
  );
}

export function OfficeIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-o-glass", "#7ad6ff", "#2f7bff")}{g("pi-o-side", "#b9e6ff", "#6fb4f5")}</defs>
      <rect x="22" y="14" width="20" height="28" rx="2.5" fill="url(#pi-o-side)" />
      <rect x="7" y="5" width="21" height="37" rx="2.5" fill="url(#pi-o-glass)" />
      {[9, 15, 21, 27, 33].map((y) => <rect key={y} x="11" y={y} width="13" height="3.2" rx="1" fill="#fff" opacity=".85" />)}
      {[19, 25, 31].map((y) => <rect key={y} x="26" y={y} width="12" height="3" rx="1" fill="#fff" opacity=".8" />)}
      <rect x="4" y="41" width="40" height="3" rx="1.5" fill="#2f7bff" opacity=".35" />
    </svg>
  );
}

export function ShopIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-s-wall", "#fff1d6", "#f3c987")}</defs>
      <rect x="7" y="20" width="34" height="22" rx="2" fill="url(#pi-s-wall)" />
      <path d="M5 21 9 8h30l4 13z" fill="#fff" />
      <path d="M9 8h6.2l-1.3 13H5zM21.6 8h6.2l1 13h-8.4zM34.4 8H39l4 13h-8.5z" fill="#ef4b5b" />
      <path d="M5 21q2.2 3.5 4.5 0t4.5 0 4.5 0 4.5 0 4.5 0 4.5 0 4.5 0 4.5 0" fill="#ef4b5b" />
      <rect x="11" y="26" width="13" height="10" rx="1.5" fill="#8fd0ff" /><rect x="28" y="26" width="9" height="16" rx="1.5" fill="#e8742e" />
    </svg>
  );
}

export function WarehouseIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-w-wall", "#cdd5e0", "#8b97aa")}{g("pi-w-roof", "#ff9d5c", "#e0592a", true)}</defs>
      <rect x="5" y="42" width="38" height="2.5" rx="1.25" fill="#8b97aa" opacity=".5" />
      <path d="M4 18 24 7l20 11v24H4z" fill="url(#pi-w-wall)" />
      <path d="M4 18 24 7l20 11" stroke="url(#pi-w-roof)" strokeWidth="3" strokeLinejoin="round" />
      <rect x="12" y="22" width="24" height="20" rx="1.5" fill="#fff" opacity=".92" />
      {[26, 30, 34, 38].map((y) => <path key={y} d={`M12 ${y}h24`} stroke="#b9c4d6" strokeWidth="1.2" />)}
    </svg>
  );
}

export function HotelIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-ho-body", "#ff8fb0", "#e8346f")}{g("pi-ho-sign", "#ffe27a", "#f0a020")}</defs>
      <rect x="9" y="12" width="30" height="30" rx="3" fill="url(#pi-ho-body)" />
      <rect x="13" y="5" width="22" height="9" rx="2.5" fill="url(#pi-ho-sign)" />
      <path d="M18 9.5l1.6 1.5 3.2-3.4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity=".0" />
      <path d="m24 6.8.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z" fill="#fff" />
      {[19, 26].map((y) => <g key={y}><rect x="13" y={y} width="6" height="5" rx="1" fill="#fff" opacity=".92" /><rect x="21" y={y} width="6" height="5" rx="1" fill="#fff" opacity=".92" /><rect x="29" y={y} width="6" height="5" rx="1" fill="#fff" opacity=".92" /></g>)}
      <rect x="20" y="34" width="8" height="8" rx="2" fill="#a8164a" />
    </svg>
  );
}

export function PlotIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-pl-g", "#9be37a", "#3aa55a")}{g("pi-pl-d", "#e9c995", "#c99a5e")}</defs>
      <path d="M4 36 18 18h26L30 40z" fill="url(#pi-pl-g)" /><path d="M4 36 30 40v3L4 39z" fill="url(#pi-pl-d)" /><path d="M30 40 44 18v3L30 43z" fill="#c99a5e" />
      <path d="M11 29 30 33M20 22l14 14M26 20l-12 16" stroke="#fff" strokeOpacity=".4" strokeWidth="1" />
      <rect x="21" y="6" width="2.4" height="17" rx="1" fill="#a85a2c" /><path d="M23.4 7h11l-3 4 3 4h-11z" fill="#ef4b5b" />
    </svg>
  );
}

export function FarmIcon({ className = "" }: P) {
  return (
    <svg {...S} className={className}>
      <defs>{g("pi-f-barn", "#ff7a6b", "#c8342e")}{g("pi-f-field", "#d8e86a", "#8fc13a", true)}</defs>
      <rect x="3" y="36" width="42" height="7" rx="3.5" fill="url(#pi-f-field)" />
      <path d="M9 36V22l13-9 13 9v14z" fill="url(#pi-f-barn)" />
      <path d="M9 22 22 13l13 9" stroke="#fff" strokeOpacity=".5" strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="16" y="25" width="12" height="11" rx="1" fill="#fff" opacity=".95" /><path d="M16 25l12 11M28 25 16 36" stroke="#c8342e" strokeWidth="1.3" />
      <rect x="37" y="18" width="7" height="18" rx="3.5" fill="#e6e8ee" /><path d="M37 22h7" stroke="#b9bfce" />
    </svg>
  );
}

export const TYPE_ICON: Record<PropertyType, (p: P) => JSX.Element> = {
  apartment: ApartmentIcon, apartment_block: ApartmentIcon, serviced_apartment: ApartmentIcon,
  house: HouseIcon, maisonette: HouseIcon, bungalow: HouseIcon, townhouse: HouseIcon, cottage: HouseIcon,
  villa: VillaIcon, mansion: VillaIcon, penthouse: PenthouseIcon,
  bedsitter: BedIcon, studio: BedIcon, student_hostel: BedIcon,
  office: OfficeIcon, commercial_building: OfficeIcon, other_commercial: OfficeIcon,
  shop: ShopIcon, warehouse: WarehouseIcon, industrial: WarehouseIcon, hotel_lodge: HotelIcon,
  residential_plot: PlotIcon, commercial_plot: PlotIcon, other_land: PlotIcon, industrial_land: PlotIcon,
  agricultural_land: FarmIcon, farm_ranch: FarmIcon,
};
