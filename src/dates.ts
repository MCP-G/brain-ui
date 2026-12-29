// Dates in the vault may be written 2027-03-09 or 09/03/2027 (day first). Both are read;
// anything the app writes follows whichever style the vault's decisions.md already uses.
export const DATE = String.raw`(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})`;
export type DateStyle = 'iso' | 'dmy';

export function toIso(date: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : date;
}

/** Today's date in the computer's own time zone, as YYYY-MM-DD. */
export function localToday(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function styleOf(md: string): DateStyle {
  const m = new RegExp(`^- ${DATE}`, 'm').exec(md);
  return m?.[1].includes('/') ? 'dmy' : 'iso';
}

export function formatDate(now: Date, style: DateStyle): string {
  const iso = localToday(now);
  return style === 'iso' ? iso : iso.split('-').reverse().join('/');
}

export function daysBetween(fromIso: string, toIsoDate: string): number {
  return Math.round((Date.parse(toIsoDate) - Date.parse(fromIso)) / 86_400_000);
}
