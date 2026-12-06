export type DentitionType = 'permanent' | 'primary';
export type ToothNumberingSystem = 'FDI' | 'UNIVERSAL' | 'PALMER';
export type ToothKind = 'molar' | 'premolar' | 'canine' | 'incisor';
export type JawSide = 'upper' | 'lower';
export type ToothState =
  | 'present'
  | 'missing'
  | 'abutment'
  | 'pontic'
  | 'implant'
  | 'root';

export interface ToothMetadata {
  fdi: string;
  universal: string;
  palmer: string;
  dentition: DentitionType;
  jaw: JawSide;
  quadrant: number;
  side: 'right' | 'left';
  positionFromMidline: number; // 1 = central incisor .. 8 = wisdom molar
  kind: ToothKind;
  nameUk: string;
  nameRu: string;
  nameEn: string;
}

const PERMANENT_NAMES: Record<number, { uk: string; ru: string; en: string; kind: ToothKind }> = {
  1: { uk: 'Центральний різець', ru: 'Центральный резец', en: 'Central Incisor', kind: 'incisor' },
  2: { uk: 'Боковий різець', ru: 'Боковой резец', en: 'Lateral Incisor', kind: 'incisor' },
  3: { uk: 'Ікло', ru: 'Клык', en: 'Canine', kind: 'canine' },
  4: { uk: 'Перший премоляр', ru: 'Первый премоляр', en: 'First Premolar', kind: 'premolar' },
  5: { uk: 'Другий премоляр', ru: 'Второй премоляр', en: 'Second Premolar', kind: 'premolar' },
  6: { uk: 'Перший моляр', ru: 'Первый моляр', en: 'First Molar', kind: 'molar' },
  7: { uk: 'Другий моляр', ru: 'Второй моляр', en: 'Second Molar', kind: 'molar' },
  8: { uk: 'Третій моляр (мудрості)', ru: 'Третий моляр (мудрости)', en: 'Third Molar', kind: 'molar' },
};

const PRIMARY_NAMES: Record<number, { uk: string; ru: string; en: string; kind: ToothKind }> = {
  1: { uk: 'Молочний центральний різець', ru: 'Молочный центральный резец', en: 'Primary Central Incisor', kind: 'incisor' },
  2: { uk: 'Молочний боковий різець', ru: 'Молочный боковой резец', en: 'Primary Lateral Incisor', kind: 'incisor' },
  3: { uk: 'Молочне ікло', ru: 'Молочный клык', en: 'Primary Canine', kind: 'canine' },
  4: { uk: 'Перший молочний моляр', ru: 'Первый молочный моляр', en: 'Primary First Molar', kind: 'molar' },
  5: { uk: 'Другий молочний моляр', ru: 'Второй молочный моляр', en: 'Primary Second Molar', kind: 'molar' },
};

const PRIMARY_PALMER_LETTER = ['', 'A', 'B', 'C', 'D', 'E'];

function buildPermanentTeeth(): ToothMetadata[] {
  const list: ToothMetadata[] = [];
  // Upper right Q1: 18 -> 11 (Universal 1..8)
  for (let pos = 8; pos >= 1; pos--) {
    const info = PERMANENT_NAMES[pos];
    list.push({
      fdi: `1${pos}`,
      universal: String(9 - pos),
      palmer: `${pos}┘`,
      dentition: 'permanent',
      jaw: 'upper',
      quadrant: 1,
      side: 'right',
      positionFromMidline: pos,
      kind: info.kind,
      nameUk: info.uk,
      nameRu: info.ru,
      nameEn: info.en,
    });
  }
  // Upper left Q2: 21 -> 28 (Universal 9..16)
  for (let pos = 1; pos <= 8; pos++) {
    const info = PERMANENT_NAMES[pos];
    list.push({
      fdi: `2${pos}`,
      universal: String(8 + pos),
      palmer: `└${pos}`,
      dentition: 'permanent',
      jaw: 'upper',
      quadrant: 2,
      side: 'left',
      positionFromMidline: pos,
      kind: info.kind,
      nameUk: info.uk,
      nameRu: info.ru,
      nameEn: info.en,
    });
  }
  // Lower right Q4: 48 -> 41 (Universal 32..25)
  for (let pos = 8; pos >= 1; pos--) {
    const info = PERMANENT_NAMES[pos];
    list.push({
      fdi: `4${pos}`,
      universal: String(24 + pos),
      palmer: `${pos}┐`,
      dentition: 'permanent',
      jaw: 'lower',
      quadrant: 4,
      side: 'right',
      positionFromMidline: pos,
      kind: info.kind,
      nameUk: info.uk,
      nameRu: info.ru,
      nameEn: info.en,
    });
  }
  // Lower left Q3: 31 -> 38 (Universal 24..17)
  for (let pos = 1; pos <= 8; pos++) {
    const info = PERMANENT_NAMES[pos];
    list.push({
      fdi: `3${pos}`,
      universal: String(25 - pos),
      palmer: `┌${pos}`,
      dentition: 'permanent',
      jaw: 'lower',
      quadrant: 3,
      side: 'left',
      positionFromMidline: pos,
      kind: info.kind,
      nameUk: info.uk,
      nameRu: info.ru,
      nameEn: info.en,
    });
  }
  return list;
}

function buildPrimaryTeeth(): ToothMetadata[] {
  const list: ToothMetadata[] = [];
  const upperLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  const lowerLetters = ['T', 'S', 'R', 'Q', 'P', 'O', 'N', 'M', 'L', 'K'];

  // Q5: 55 -> 51 (A..E)
  for (let pos = 5; pos >= 1; pos--) {
    const info = PRIMARY_NAMES[pos];
    list.push({
      fdi: `5${pos}`,
      universal: upperLetters[5 - pos],
      palmer: `${PRIMARY_PALMER_LETTER[pos]}┘`,
      dentition: 'primary',
      jaw: 'upper',
      quadrant: 5,
      side: 'right',
      positionFromMidline: pos,
      kind: info.kind,
      nameUk: info.uk,
      nameRu: info.ru,
      nameEn: info.en,
    });
  }
  // Q6: 61 -> 65 (F..J)
  for (let pos = 1; pos <= 5; pos++) {
    const info = PRIMARY_NAMES[pos];
    list.push({
      fdi: `6${pos}`,
      universal: upperLetters[4 + pos],
      palmer: `└${PRIMARY_PALMER_LETTER[pos]}`,
      dentition: 'primary',
      jaw: 'upper',
      quadrant: 6,
      side: 'left',
      positionFromMidline: pos,
      kind: info.kind,
      nameUk: info.uk,
      nameRu: info.ru,
      nameEn: info.en,
    });
  }
  // Q8: 85 -> 81 (T..P)
  for (let pos = 5; pos >= 1; pos--) {
    const info = PRIMARY_NAMES[pos];
    list.push({
      fdi: `8${pos}`,
      universal: lowerLetters[5 - pos],
      palmer: `${PRIMARY_PALMER_LETTER[pos]}┐`,
      dentition: 'primary',
      jaw: 'lower',
      quadrant: 8,
      side: 'right',
      positionFromMidline: pos,
      kind: info.kind,
      nameUk: info.uk,
      nameRu: info.ru,
      nameEn: info.en,
    });
  }
  // Q7: 71 -> 75 (O..K)
  for (let pos = 1; pos <= 5; pos++) {
    const info = PRIMARY_NAMES[pos];
    list.push({
      fdi: `7${pos}`,
      universal: lowerLetters[4 + pos],
      palmer: `┌${PRIMARY_PALMER_LETTER[pos]}`,
      dentition: 'primary',
      jaw: 'lower',
      quadrant: 7,
      side: 'left',
      positionFromMidline: pos,
      kind: info.kind,
      nameUk: info.uk,
      nameRu: info.ru,
      nameEn: info.en,
    });
  }
  return list;
}

export const PERMANENT_TEETH: ToothMetadata[] = buildPermanentTeeth();
export const PRIMARY_TEETH: ToothMetadata[] = buildPrimaryTeeth();
export const ALL_TEETH: ToothMetadata[] = [...PERMANENT_TEETH, ...PRIMARY_TEETH];

export const TOOTH_BY_FDI: Record<string, ToothMetadata> = Object.fromEntries(
  ALL_TEETH.map((t) => [t.fdi, t]),
);

export function formatToothCode(fdi: string, system: ToothNumberingSystem = 'FDI'): string {
  const meta = TOOTH_BY_FDI[fdi];
  if (!meta) return fdi;
  if (system === 'UNIVERSAL') return meta.universal;
  if (system === 'PALMER') return meta.palmer;
  return meta.fdi;
}

export function getSegmentTeeth(
  segment: 'upper_jaw' | 'lower_jaw' | 'upper_front' | 'lower_front' | 'q1' | 'q2' | 'q3' | 'q4',
  dentition: DentitionType = 'permanent',
): string[] {
  const pool = dentition === 'permanent' ? PERMANENT_TEETH : PRIMARY_TEETH;
  switch (segment) {
    case 'upper_jaw':
      return pool.filter((t) => t.jaw === 'upper').map((t) => t.fdi);
    case 'lower_jaw':
      return pool.filter((t) => t.jaw === 'lower').map((t) => t.fdi);
    case 'upper_front':
      return pool.filter((t) => t.jaw === 'upper' && t.positionFromMidline <= 3).map((t) => t.fdi);
    case 'lower_front':
      return pool.filter((t) => t.jaw === 'lower' && t.positionFromMidline <= 3).map((t) => t.fdi);
    case 'q1':
      return pool.filter((t) => t.quadrant === (dentition === 'permanent' ? 1 : 5)).map((t) => t.fdi);
    case 'q2':
      return pool.filter((t) => t.quadrant === (dentition === 'permanent' ? 2 : 6)).map((t) => t.fdi);
    case 'q3':
      return pool.filter((t) => t.quadrant === (dentition === 'permanent' ? 3 : 7)).map((t) => t.fdi);
    case 'q4':
      return pool.filter((t) => t.quadrant === (dentition === 'permanent' ? 4 : 8)).map((t) => t.fdi);
  }
}

export const VITA_CLASSIC_SHADES = [
  'A1', 'A2', 'A3', 'A3.5', 'A4',
  'B1', 'B2', 'B3', 'B4',
  'C1', 'C2', 'C3', 'C4',
  'D2', 'D3', 'D4',
] as const;

export const VITA_SHADES = [
  ...VITA_CLASSIC_SHADES,
  'BL1', 'BL2', 'BL3', 'BL4',
  'OM1', 'OM2', 'OM3',
] as const;

export const VITA_SHADE_COLORS: Record<string, string> = {
  A1: '#F7E7C8',
  A2: '#F2D6A0',
  A3: '#EAC176',
  'A3.5': '#E1AE5A',
  A4: '#CD9245',
  B1: '#F8ECD4',
  B2: '#F1D9A8',
  B3: '#E8C57B',
  B4: '#DEB05C',
  C1: '#ECE0C1',
  C2: '#DEC892',
  C3: '#CFAF6B',
  C4: '#B59049',
  D2: '#F0DFB8',
  D3: '#E4C788',
  D4: '#D5B26B',
  BL1: '#FDFBF7',
  BL2: '#FAF6ED',
  BL3: '#F6EFE0',
  BL4: '#F1E6CE',
  OM1: '#FEFEFC',
  OM2: '#F9F6EE',
  OM3: '#F2EAD8',
};

/**
 * Formats an array of FDI tooth codes cleanly by quadrant ranges,
 * e.g. ['11','12','13','14','15','16','17','18','21','22'] -> "11–18, 21–22"
 */
export function formatToothRanges(codes: string[]): string {
  if (!codes || codes.length === 0) return '';
  const unique = Array.from(new Set(codes.map(String))).filter((c) => /^\d{2}$/.test(c));
  if (unique.length === 0) return codes.join(', ');

  const byQuad = new Map<number, number[]>();
  for (const code of unique) {
    const q = Number(code[0]);
    const n = Number(code);
    if (!byQuad.has(q)) byQuad.set(q, []);
    byQuad.get(q)!.push(n);
  }

  const quadOrder = [1, 2, 3, 4, 5, 6, 7, 8];
  const parts: string[] = [];

  for (const q of quadOrder) {
    const nums = byQuad.get(q);
    if (!nums || nums.length === 0) continue;
    nums.sort((a, b) => a - b);
    let start = nums[0];
    let prev = nums[0];
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] === prev + 1) {
        prev = nums[i];
      } else {
        parts.push(start === prev ? `${start}` : `${start}–${prev}`);
        start = nums[i];
        prev = nums[i];
      }
    }
    parts.push(start === prev ? `${start}` : `${start}–${prev}`);
  }

  return parts.join(', ');
}
