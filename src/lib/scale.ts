const vulgar: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅕": 0.2, "⅛": 0.125 };
const number = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?[¼½¾⅓⅔⅕⅛]?|[¼½¾⅓⅔⅕⅛])`;
const leading = new RegExp(String.raw`^(${number})(?:\s*[-–—]\s*(${number}))?(?![0-9])`);

export type ScaledLine = { text: string; scaled: boolean };

function glyph(value: number): string {
  for (const [key, amount] of Object.entries(vulgar)) if (Math.abs(value - amount) < 0.015) return key;
  return "";
}

function amount(text: string): number {
  const raw = text.trim();
  const suffix = raw.slice(-1);
  const fraction = vulgar[suffix] ? suffix : "";
  const base = (fraction ? raw.slice(0, -1) : raw).trim();
  const mixed = base.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  const simple = base.match(/^(\d+)\/(\d+)$/);
  let value: number;
  if (mixed) value = Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  else if (simple) value = Number(simple[1]) / Number(simple[2]);
  else if (base) value = Number(base.replace(",", "."));
  else if (!fraction) return NaN;
  else value = 0;
  return value + (fraction ? vulgar[fraction] : 0);
}

/** Reads a quantity the way it was written, and writes the result back without inventing precision. */
export function formatQuantity(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  const rounded = Math.round(value * 100) / 100;
  const whole = Math.floor(rounded + 1e-9);
  const rest = rounded - whole;
  const fraction = rest > 0 ? glyph(rest) : "";
  if (fraction) return whole ? `${whole}${fraction}` : fraction;
  return String(rounded).replace(/\.0+$/, "");
}

export function scaleLine(line: string, factor: number): ScaledLine {
  if (!(factor > 0)) return { text: line, scaled: false };
  if (factor === 1) return { text: line, scaled: true };
  const match = line.match(leading);
  if (!match) return { text: line, scaled: false };
  const first = amount(match[1]);
  if (!Number.isFinite(first) || first <= 0) return { text: line, scaled: false };
  const rest = line.slice(match[0].length);
  const head = formatQuantity(first * factor);
  if (!match[2]) return { text: `${head}${rest}`, scaled: true };
  const second = amount(match[2]);
  if (!Number.isFinite(second) || second <= 0) return { text: line, scaled: false };
  const separator = match[0].slice(match[1].length, match[0].length - match[2].length);
  return { text: `${head}${separator}${formatQuantity(second * factor)}${rest}`, scaled: true };
}

export function scaleIngredients(lines: string[], factor: number): ScaledLine[] {
  return lines.map(line => scaleLine(line, factor));
}

export function scaleLabel(factor: number): string {
  return `${formatQuantity(factor)}×`;
}
