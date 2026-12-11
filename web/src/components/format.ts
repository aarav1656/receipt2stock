export const money = (usd: number, digits = 2) => "$" + usd.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const units = (u: string | number | undefined) => Number(u ?? 0) / 1e6;
export const shares = (n: number) => (n === 0 ? "0" : n.toFixed(n < 0.001 ? 6 : 4));
export const short = (a: string) => a.slice(0, 6) + "…" + a.slice(-4);
const ms = (t: number) => (t < 1e12 ? t * 1000 : t);
export const day = (t: number) => new Date(ms(t)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const ago = (t: number, now = Date.now()) => {
  const s = Math.max(0, Math.round((now - ms(t)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86_400) return Math.floor(s / 3600) + " h ago";
  return day(t);
};
