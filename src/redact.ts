// Hides tax references, account numbers, codes, passwords and login emails in the page.
// A single HTML file is easy to share by accident; the vault keeps the real values.
// It's a safety net that works on patterns. It will miss things, so don't rely on it.

const SENSITIVE = /\b(UTR|gateway(?: id)?|authentication code|auth code|personal code|account no\.?|account number|login|mortgage|EORI|TSP|sort code|IBAN|ICO registration|password|passport|national insurance|social security|SSN|tax id|API key)\b/i;
// After these words the value can look like anything, so everything after the colon or cell goes
const SECRET = /^(.*\b(?:password|passphrase|passcode|secret|API key|access token)\b[^:|]*[:|][\s*]*)\S.*$/i;
const PIN = /^(.*\bPIN\b[^:|]*[:|][\s*]*)\S.*$/; // capitals only: 'pin' is an ordinary word
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// Code-like tokens: long digit runs, with or without spaces (12345 67890), letters+digits
// (ZC000001), and six-letter all-caps codes (Companies House auth codes). Digit runs come
// first so a spaced number is masked as one value, not two.
const CODE = /\b\d[\d ]{4,}\d\b|\b(?=[A-Z0-9]*\d)[A-Z0-9]{5,}\b|\b[A-Z]{6}\b/g;
export const MASK = '•••';

export function redactLine(line: string): { line: string; hidden: number } {
  const secret = SECRET.exec(line) ?? PIN.exec(line);
  if (secret) return { line: secret[1] + MASK, hidden: 1 };
  if (!SENSITIVE.test(line)) return { line, hidden: 0 };
  let hidden = 0;
  const out = line
    .replace(EMAIL, () => {
      hidden++;
      return MASK;
    })
    .replace(CODE, (match) => {
      // keep dates and years readable
      if (/^\d{4}$/.test(match.trim())) return match;
      hidden++;
      return MASK;
    });
  return { line: out, hidden };
}

export function redact(text: string): { text: string; hidden: number } {
  let hidden = 0;
  const lines = text.split('\n').map((l) => {
    const r = redactLine(l);
    hidden += r.hidden;
    return r.line;
  });
  return { text: lines.join('\n'), hidden };
}
