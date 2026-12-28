export type NumberLimits = {
  min: number;
  max: number;
  decimals?: number;
  exclusiveMin?: boolean;
};

export const parseNumberInput = (raw: string, limits: NumberLimits): number | null => {
  const text = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  if (limits.exclusiveMin ? value <= limits.min : value < limits.min) return null;
  if (value > limits.max) return null;
  const fraction = text.split(".")[1];
  if (fraction && fraction.length > (limits.decimals ?? 2)) return null;
  return value;
};

export const formatHours = (value: number): string => `${Number(value.toFixed(2))} h`;

export const formatClearDate = (isoDate: string): string => {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
};

export const describeNumberLimits = (limits: NumberLimits): string => {
  const lower = limits.exclusiveMin ? "greater than" : "at least";
  const decimals = limits.decimals ?? 2;
  return `Enter a number ${lower} ${limits.min} and at most ${limits.max} (${decimals} decimal places max)`;
};
