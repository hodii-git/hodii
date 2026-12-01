/**
 * Short counts for headings and badges: 999 stays 999, 1,234 reads 1.2K, 3,500 reads 3.5K, 12,300 reads 12.3K, 120,000 reads 120K, 1,250,000 reads 1.2M.
 * Use it where the exact number does not matter; prices and anything a person might copy stay in full.
 */
export function compactCount(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs < 1000) return `${sign}${Math.round(abs)}`;
  const unit = (v: number, s: string) => {
    const digits = v >= 100 ? 0 : 1;
    const t = (Math.floor(v * 10 ** digits) / 10 ** digits).toFixed(digits).replace(/\.0$/, "");
    return `${sign}${t}${s}`;
  };
  if (abs < 1_000_000) return abs >= 999_950 ? `${sign}1M` : unit(abs / 1000, "K");
  return unit(abs / 1_000_000, "M");
}
