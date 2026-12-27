export interface ToothConnection {
  from: string;
  to: string;
}

export const PERMANENT_UPPER_ARCH = [
  '18', '17', '16', '15', '14', '13', '12', '11',
  '21', '22', '23', '24', '25', '26', '27', '28',
] as const;

export const PERMANENT_LOWER_ARCH = [
  '48', '47', '46', '45', '44', '43', '42', '41',
  '31', '32', '33', '34', '35', '36', '37', '38',
] as const;

export const PRIMARY_UPPER_ARCH = [
  '55', '54', '53', '52', '51',
  '61', '62', '63', '64', '65',
] as const;

export const PRIMARY_LOWER_ARCH = [
  '85', '84', '83', '82', '81',
  '71', '72', '73', '74', '75',
] as const;

const ARCH_SEQUENCES: ReadonlyArray<ReadonlyArray<string>> = [
  PERMANENT_UPPER_ARCH,
  PERMANENT_LOWER_ARCH,
  PRIMARY_UPPER_ARCH,
  PRIMARY_LOWER_ARCH,
];

const ARCH_META = new Map<string, { archIndex: number; posIndex: number }>();
ARCH_SEQUENCES.forEach((seq, archIndex) => {
  seq.forEach((code, posIndex) => {
    ARCH_META.set(code, { archIndex, posIndex });
  });
});

export function areAdjacentTeeth(a: string, b: string): boolean {
  const ma = ARCH_META.get(String(a));
  const mb = ARCH_META.get(String(b));
  if (!ma || !mb || ma.archIndex !== mb.archIndex) return false;
  return Math.abs(ma.posIndex - mb.posIndex) === 1;
}

/**
 * Returns a normalized adjacent crown connection ordered left-to-right along the dental arch,
 * or null if the two tooth codes are identical, unknown, or not immediate arch neighbors.
 */
export function normalizeToothConnection(a: string, b: string): ToothConnection | null {
  const sa = String(a).trim();
  const sb = String(b).trim();
  const ma = ARCH_META.get(sa);
  const mb = ARCH_META.get(sb);
  if (!ma || !mb || ma.archIndex !== mb.archIndex) return null;
  if (Math.abs(ma.posIndex - mb.posIndex) !== 1) return null;
  return ma.posIndex < mb.posIndex ? { from: sa, to: sb } : { from: sb, to: sa };
}

export function toothConnectionKey(a: string, b: string): string | null {
  const norm = normalizeToothConnection(a, b);
  return norm ? `${norm.from}-${norm.to}` : null;
}

function compareConnections(a: ToothConnection, b: ToothConnection): number {
  const ma = ARCH_META.get(a.from);
  const mb = ARCH_META.get(b.from);
  if (!ma || !mb) return a.from.localeCompare(b.from);
  if (ma.archIndex !== mb.archIndex) return ma.archIndex - mb.archIndex;
  return ma.posIndex - mb.posIndex;
}

export function normalizeToothConnections(input: unknown): ToothConnection[] {
  if (!Array.isArray(input)) return [];
  const unique = new Map<string, ToothConnection>();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { from?: unknown; to?: unknown };
    if (typeof item.from !== 'string' && typeof item.from !== 'number') continue;
    if (typeof item.to !== 'string' && typeof item.to !== 'number') continue;
    const norm = normalizeToothConnection(String(item.from), String(item.to));
    if (!norm) continue;
    unique.set(`${norm.from}-${norm.to}`, norm);
  }
  return Array.from(unique.values()).sort(compareConnections);
}

/**
 * Computes connected groups of teeth ordered along the dental arch.
 * Each returned group contains at least 2 teeth.
 */
export function getConnectedToothGroups(connections: ToothConnection[]): string[][] {
  const norm = normalizeToothConnections(connections);
  if (norm.length === 0) return [];
  const adj = new Map<string, Set<string>>();
  for (const { from, to } of norm) {
    if (!adj.has(from)) adj.set(from, new Set());
    if (!adj.has(to)) adj.set(to, new Set());
    adj.get(from)!.add(to);
    adj.get(to)!.add(from);
  }

  const visited = new Set<string>();
  const groups: string[][] = [];
  for (const start of adj.keys()) {
    if (visited.has(start)) continue;
    const stack = [start];
    const comp: string[] = [];
    visited.add(start);
    while (stack.length > 0) {
      const curr = stack.pop()!;
      comp.push(curr);
      for (const next of adj.get(curr) || []) {
        if (!visited.has(next)) {
          visited.add(next);
          stack.push(next);
        }
      }
    }
    comp.sort((a, b) => (ARCH_META.get(a)?.posIndex ?? 0) - (ARCH_META.get(b)?.posIndex ?? 0));
    if (comp.length >= 2) groups.push(comp);
  }

  groups.sort((ga, gb) => {
    const ma = ARCH_META.get(ga[0]);
    const mb = ARCH_META.get(gb[0]);
    if (!ma || !mb) return 0;
    if (ma.archIndex !== mb.archIndex) return ma.archIndex - mb.archIndex;
    return ma.posIndex - mb.posIndex;
  });
  return groups;
}

export function getConnectedGroupForTooth(toothCode: string, connections: ToothConnection[]): string[] {
  const groups = getConnectedToothGroups(connections);
  return groups.find((g) => g.includes(String(toothCode))) || [];
}

export function formatConnectedGroupLabel(group: string[]): string {
  if (group.length === 0) return '';
  if (group.length === 1) return group[0];
  return `${group[0]}–${group[group.length - 1]}`;
}

export const TOOTH_CONNECTION_ENTRY_KIND = 'tooth_connection';

/**
 * Extracts tooth connections stored inside an order's existing `appliedRulesJson` array
 * (avoiding destructive/unapplied database schema changes on existing deployments).
 */
export function extractToothConnectionsFromMeta(raw: unknown): ToothConnection[] {
  if (!Array.isArray(raw)) return [];
  const candidates = raw.filter(
    (entry): entry is { kind: string; from: unknown; to: unknown } =>
      Boolean(entry && typeof entry === 'object' && (entry as any).kind === TOOTH_CONNECTION_ENTRY_KIND),
  );
  return normalizeToothConnections(candidates);
}

/**
 * Merges normalized tooth connections into an order's existing `appliedRulesJson` array
 * while preserving any unrelated entries that may already exist.
 */
export function mergeToothConnectionsIntoMeta(rawExisting: unknown, connections: unknown): any[] {
  const preserved = Array.isArray(rawExisting)
    ? rawExisting.filter(
        (entry) => !(entry && typeof entry === 'object' && (entry as any).kind === TOOTH_CONNECTION_ENTRY_KIND),
      )
    : [];
  const normalized = normalizeToothConnections(connections);
  return [
    ...preserved,
    ...normalized.map(({ from, to }) => ({ kind: TOOTH_CONNECTION_ENTRY_KIND, from, to })),
  ];
}
