export function toNum(val: any): number {
  if (val == null) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'object' && typeof val.toNumber === 'function') {
    return val.toNumber();
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}
