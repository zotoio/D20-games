import { DAY } from "../../content/rules.ts";

export const metres = (m: number): string => (m < 1000 ? `${Math.round(m)} m` : m < 1e6 ? `${(m / 1000).toFixed(m < 1e4 ? 1 : 0)} km` : m < 1e9 ? `${(m / 1e6).toFixed(0)} Mm` : `${(m / 1e9).toFixed(m < 1e10 ? 2 : 1)} Gm`);
export const speed = (v: number): string => (v < 5000 ? `${Math.round(v)} m/s` : `${Math.round(v / 1000)} km/s`);
export const credits = (n: number): string => Math.round(n).toLocaleString("en-US");
export const span = (s: number): string => {
  const d = Math.floor(s / DAY);
  const h = Math.floor((s % DAY) / 3600);
  return d > 0 ? `${d} d ${String(h).padStart(2, "0")} h` : `${h} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} m`;
};
/** Days since the start, as a date. */
export const date = (s: number): string => `Day ${Math.floor(s / DAY) + 1}, ${String(Math.floor((s % DAY) / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
