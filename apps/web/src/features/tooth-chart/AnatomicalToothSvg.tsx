import React from 'react';

export type AnatomicalToothShape =
  | 'upper_central'
  | 'upper_lateral'
  | 'lower_central'
  | 'lower_lateral'
  | 'upper_canine'
  | 'lower_canine'
  | 'upper_premolar'
  | 'lower_premolar_1'
  | 'lower_premolar_2'
  | 'upper_molar_1'
  | 'upper_molar_2'
  | 'lower_molar_1'
  | 'lower_molar_2'
  | 'upper_wisdom'
  | 'lower_wisdom';

export interface ArchSlot {
  x: number;
  y: number;
  angle: number; // degrees, 0 = buccal/labial facing UP (-Y), 180 = facing DOWN (+Y)
  scale: number;
  mirror: boolean; // mirrors anatomical asymmetry horizontally across midline
  labelX: number;
  labelY: number;
  shape: AnatomicalToothShape;
}

/** Picks readable text color (#FFFFFF or #0F172A) for any 6-digit hex swatch. */
export function contrastTextColor(hex: string): string {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 0.68 ? '#0F172A' : '#FFFFFF';
}

function mixHex(hex: string, targetHex: string, weight: number): string {
  const parse = (h: string): [number, number, number] | null => {
    const c = (h || '').trim().replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return null;
    return [
      parseInt(c.slice(0, 2), 16),
      parseInt(c.slice(2, 4), 16),
      parseInt(c.slice(4, 6), 16),
    ];
  };
  const a = parse(hex);
  const b = parse(targetHex);
  if (!a || !b) return hex;
  const t = Math.max(0, Math.min(1, weight));
  const r = Math.round(a[0] * (1 - t) + b[0] * t);
  const g = Math.round(a[1] * (1 - t) + b[1] * t);
  const bl = Math.round(a[2] * (1 - t) + b[2] * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

/**
 * Anatomically proportioned horseshoe occlusal arch coordinates (420 x 620 viewBox).
 * Teeth are generously sized and sit in natural interproximal contact along
 * parabolic maxillary & mandibular arches, matching realistic dental chart diagrams.
 */
export function buildPermanentArchLayout(): Record<string, ArchSlot> {
  const CX = 210;

  // Upper jaw right half (Q1: 11..18). Q2 (21..28) mirrors horizontally.
  const upperHalf: Array<{
    pos: number;
    dx: number;
    y: number;
    angle: number;
    scale: number;
    shape: AnatomicalToothShape;
    labelOffset: number;
  }> = [
    { pos: 1, dx: -17.8, y: 66, angle: -5, scale: 1.15, shape: 'upper_central', labelOffset: 31 },
    { pos: 2, dx: -50.0, y: 74, angle: -18, scale: 1.07, shape: 'upper_lateral', labelOffset: 30 },
    { pos: 3, dx: -78.0, y: 92, angle: -36, scale: 1.10, shape: 'upper_canine', labelOffset: 31 },
    { pos: 4, dx: -101.0, y: 119, angle: -54, scale: 1.12, shape: 'upper_premolar', labelOffset: 31 },
    { pos: 5, dx: -119.5, y: 149, angle: -67, scale: 1.12, shape: 'upper_premolar', labelOffset: 31 },
    { pos: 6, dx: -134.0, y: 187, angle: -78, scale: 1.24, shape: 'upper_molar_1', labelOffset: 37 },
    { pos: 7, dx: -143.0, y: 230, angle: -84, scale: 1.17, shape: 'upper_molar_2', labelOffset: 35 },
    { pos: 8, dx: -148.0, y: 268, angle: -88, scale: 1.04, shape: 'upper_wisdom', labelOffset: 31 },
  ];

  // Lower jaw right half (Q4: 41..48). Q3 (31..38) mirrors horizontally.
  const lowerHalf: Array<{
    pos: number;
    dx: number;
    y: number;
    angle: number;
    scale: number;
    shape: AnatomicalToothShape;
    labelOffset: number;
  }> = [
    { pos: 1, dx: -12.2, y: 554, angle: 183, scale: 1.06, shape: 'lower_central', labelOffset: 29 },
    { pos: 2, dx: -36.0, y: 549, angle: 194, scale: 1.07, shape: 'lower_lateral', labelOffset: 29 },
    { pos: 3, dx: -61.5, y: 534, angle: 212, scale: 1.10, shape: 'lower_canine', labelOffset: 30 },
    { pos: 4, dx: -86.5, y: 509, angle: 231, scale: 1.10, shape: 'lower_premolar_1', labelOffset: 31 },
    { pos: 5, dx: -108.0, y: 478, angle: 246, scale: 1.14, shape: 'lower_premolar_2', labelOffset: 31 },
    { pos: 6, dx: -127.0, y: 438, angle: 257, scale: 1.24, shape: 'lower_molar_1', labelOffset: 37 },
    { pos: 7, dx: -138.5, y: 394, angle: 264, scale: 1.17, shape: 'lower_molar_2', labelOffset: 35 },
    { pos: 8, dx: -145.5, y: 354, angle: 269, scale: 1.04, shape: 'lower_wisdom', labelOffset: 31 },
  ];

  const layout: Record<string, ArchSlot> = {};

  for (const item of upperHalf) {
    const radR = ((item.angle + 180) * Math.PI) / 180;
    const xR = CX + item.dx;
    layout[`1${item.pos}`] = {
      x: xR,
      y: item.y,
      angle: item.angle,
      scale: item.scale,
      mirror: false,
      shape: item.shape,
      labelX: xR - Math.sin(radR) * item.labelOffset,
      labelY: item.y + Math.cos(radR) * item.labelOffset,
    };

    const angleL = -item.angle;
    const radL = ((angleL + 180) * Math.PI) / 180;
    const xL = CX - item.dx;
    layout[`2${item.pos}`] = {
      x: xL,
      y: item.y,
      angle: angleL,
      scale: item.scale,
      mirror: true,
      shape: item.shape,
      labelX: xL - Math.sin(radL) * item.labelOffset,
      labelY: item.y + Math.cos(radL) * item.labelOffset,
    };
  }

  for (const item of lowerHalf) {
    const radR = ((item.angle + 180) * Math.PI) / 180;
    const xR = CX + item.dx;
    layout[`4${item.pos}`] = {
      x: xR,
      y: item.y,
      angle: item.angle,
      scale: item.scale,
      mirror: false,
      shape: item.shape,
      labelX: xR - Math.sin(radR) * item.labelOffset,
      labelY: item.y + Math.cos(radR) * item.labelOffset,
    };

    const angleL = 360 - item.angle;
    const radL = ((angleL + 180) * Math.PI) / 180;
    const xL = CX - item.dx;
    layout[`3${item.pos}`] = {
      x: xL,
      y: item.y,
      angle: angleL,
      scale: item.scale,
      mirror: true,
      shape: item.shape,
      labelX: xL - Math.sin(radL) * item.labelOffset,
      labelY: item.y + Math.cos(radL) * item.labelOffset,
    };
  }

  return layout;
}

export function buildPrimaryArchLayout(): Record<string, ArchSlot> {
  const CX = 210;
  const upperHalf: Array<{
    pos: number;
    dx: number;
    y: number;
    angle: number;
    scale: number;
    shape: AnatomicalToothShape;
    labelOffset: number;
  }> = [
    { pos: 1, dx: -20, y: 102, angle: -8, scale: 1.12, shape: 'upper_central', labelOffset: 31 },
    { pos: 2, dx: -54, y: 112, angle: -24, scale: 1.04, shape: 'upper_lateral', labelOffset: 30 },
    { pos: 3, dx: -85, y: 136, angle: -44, scale: 1.08, shape: 'upper_canine', labelOffset: 31 },
    { pos: 4, dx: -110, y: 175, angle: -64, scale: 1.14, shape: 'upper_molar_2', labelOffset: 35 },
    { pos: 5, dx: -126, y: 224, angle: -79, scale: 1.20, shape: 'upper_molar_1', labelOffset: 37 },
  ];

  const lowerHalf: Array<{
    pos: number;
    dx: number;
    y: number;
    angle: number;
    scale: number;
    shape: AnatomicalToothShape;
    labelOffset: number;
  }> = [
    { pos: 1, dx: -17, y: 514, angle: 186, scale: 1.06, shape: 'lower_central', labelOffset: 29 },
    { pos: 2, dx: -47, y: 505, angle: 202, scale: 1.07, shape: 'lower_lateral', labelOffset: 29 },
    { pos: 3, dx: -78, y: 480, angle: 224, scale: 1.10, shape: 'lower_canine', labelOffset: 30 },
    { pos: 4, dx: -105, y: 440, angle: 245, scale: 1.14, shape: 'lower_molar_2', labelOffset: 35 },
    { pos: 5, dx: -123, y: 390, angle: 261, scale: 1.20, shape: 'lower_molar_1', labelOffset: 37 },
  ];

  const layout: Record<string, ArchSlot> = {};
  for (const item of upperHalf) {
    const radR = ((item.angle + 180) * Math.PI) / 180;
    const xR = CX + item.dx;
    layout[`5${item.pos}`] = {
      x: xR,
      y: item.y,
      angle: item.angle,
      scale: item.scale,
      mirror: false,
      shape: item.shape,
      labelX: xR - Math.sin(radR) * item.labelOffset,
      labelY: item.y + Math.cos(radR) * item.labelOffset,
    };
    const angleL = -item.angle;
    const radL = ((angleL + 180) * Math.PI) / 180;
    const xL = CX - item.dx;
    layout[`6${item.pos}`] = {
      x: xL,
      y: item.y,
      angle: angleL,
      scale: item.scale,
      mirror: true,
      shape: item.shape,
      labelX: xL - Math.sin(radL) * item.labelOffset,
      labelY: item.y + Math.cos(radL) * item.labelOffset,
    };
  }
  for (const item of lowerHalf) {
    const radR = ((item.angle + 180) * Math.PI) / 180;
    const xR = CX + item.dx;
    layout[`8${item.pos}`] = {
      x: xR,
      y: item.y,
      angle: item.angle,
      scale: item.scale,
      mirror: false,
      shape: item.shape,
      labelX: xR - Math.sin(radR) * item.labelOffset,
      labelY: item.y + Math.cos(radR) * item.labelOffset,
    };
    const angleL = 360 - item.angle;
    const radL = ((angleL + 180) * Math.PI) / 180;
    const xL = CX - item.dx;
    layout[`7${item.pos}`] = {
      x: xL,
      y: item.y,
      angle: angleL,
      scale: item.scale,
      mirror: true,
      shape: item.shape,
      labelX: xL - Math.sin(radL) * item.labelOffset,
      labelY: item.y + Math.cos(radL) * item.labelOffset,
    };
  }
  return layout;
}

interface CuspDome {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot?: number;
}

interface ToothGeometry {
  outline: string;
  innerRim: string;
  /** Softly shaded rounded cusp domes giving realistic 3D occlusal volume */
  cusps: CuspDome[];
  /** Concave shaded fossae / occlusal valleys */
  shadows: string[];
  /** Crisp primary developmental grooves */
  fissures: string[];
  /** Subtle secondary slope ridges / fine grooves */
  fineGrooves?: string[];
  /** Softly shaded marginal highlights */
  highlights: string[];
  /** Small anatomical pits */
  pits?: Array<{ cx: number; cy: number; r: number }>;
}

const TOOTH_GEOMETRY: Record<AnatomicalToothShape, ToothGeometry> = {
  upper_central: {
    outline:
      'M -14.8,-10.2 C -6.8,-13.0 6.8,-13.0 14.5,-10.0 C 16.2,-4.0 13.8,6.6 9.4,11.8 C 5.8,15.6 -5.4,15.8 -9.6,11.4 C -14.0,6.4 -16.4,-4.0 -14.8,-10.2 Z',
    innerRim:
      'M -12.6,-8.2 C -5.8,-10.4 5.8,-10.4 12.2,-8.0 C 13.4,-3.2 11.4,5.4 7.6,9.4 C 4.2,12.6 -4.2,12.6 -7.8,9.2 C -11.6,5.2 -13.6,-3.2 -12.6,-8.2 Z',
    cusps: [
      { cx: 0, cy: 9.2, rx: 6.2, ry: 3.6 },
      { cx: -10.5, cy: -2.0, rx: 2.8, ry: 7.2, rot: 14 },
      { cx: 10.2, cy: -2.0, rx: 2.8, ry: 7.2, rot: -14 },
    ],
    shadows: [
      // Sculpted concave lingual fossa
      'M -10.8,-5.4 C -4.2,-6.8 4.2,-6.8 10.4,-5.2 C 9.4,2.0 5.4,6.8 0,7.2 C -5.4,6.8 -9.4,2.0 -10.8,-5.4 Z',
    ],
    highlights: [
      'M -11.6,-9.0 C -4.5,-11.0 4.5,-11.0 11.2,-8.8',
      'M -5.8,9.4 C -2.4,12.2 2.4,12.2 5.8,9.2',
    ],
    fissures: [
      'M -12.0,-7.0 C -5.0,-8.6 5.0,-8.6 11.6,-6.8',
      'M -8.6,-3.6 C -7.2,2.2 -3.8,6.4 0,7.0 C 3.8,6.4 7.2,2.2 8.4,-3.6',
    ],
    fineGrooves: ['M -3.8,6.6 C -1.8,5.6 1.8,5.6 3.8,6.6'],
  },

  upper_lateral: {
    outline:
      'M -12.8,-9.8 C -5.6,-12.4 5.8,-12.4 12.6,-9.6 C 14.2,-3.8 11.8,6.2 7.8,10.8 C 4.2,14.2 -4.2,14.2 -8.0,10.6 C -12.0,6.0 -14.4,-3.6 -12.8,-9.8 Z',
    innerRim:
      'M -10.6,-7.8 C -4.8,-9.8 4.8,-9.8 10.4,-7.6 C 11.4,-2.8 9.4,4.8 6.0,8.2 C 3.0,11.0 -3.0,11.0 -6.2,8.2 C -9.6,4.6 -11.6,-2.6 -10.6,-7.8 Z',
    cusps: [
      { cx: 0, cy: 8.2, rx: 5.2, ry: 3.3 },
      { cx: -8.6, cy: -1.8, rx: 2.5, ry: 6.2, rot: 14 },
      { cx: 8.4, cy: -1.8, rx: 2.5, ry: 6.2, rot: -14 },
    ],
    shadows: [
      'M -8.8,-5.0 C -3.4,-6.2 3.4,-6.2 8.6,-4.8 C 7.4,1.8 4.0,5.8 0,6.4 C -4.0,5.8 -7.6,1.8 -8.8,-5.0 Z',
    ],
    highlights: [
      'M -9.6,-8.2 C -3.6,-10.0 3.6,-10.0 9.4,-8.0',
      'M -4.8,8.2 C -2.0,10.8 2.0,10.8 4.8,8.2',
    ],
    fissures: [
      'M -9.8,-6.6 C -4.0,-8.0 4.0,-8.0 9.6,-6.4',
      'M -7.0,-3.2 C -5.8,2.0 -3.0,5.6 0,6.2 C 3.0,5.6 5.8,2.0 6.8,-3.2',
    ],
  },

  lower_central: {
    outline:
      'M -10.0,-9.8 C -4.6,-11.8 4.6,-11.8 10.0,-9.8 C 11.8,-3.4 9.6,6.8 6.0,11.6 C 3.0,14.6 -3.0,14.6 -6.0,11.6 C -9.6,6.8 -11.8,-3.4 -10.0,-9.8 Z',
    innerRim:
      'M -8.0,-7.8 C -3.4,-9.4 3.4,-9.4 8.0,-7.8 C 9.4,-2.6 7.4,5.4 4.4,9.0 C 2.0,11.4 -2.0,11.4 -4.4,9.0 C -7.4,5.4 -9.4,-2.6 -8.0,-7.8 Z',
    cusps: [{ cx: 0, cy: 8.6, rx: 4.0, ry: 3.0 }],
    shadows: [
      'M -6.8,-5.0 C -2.6,-6.0 2.6,-6.0 6.8,-5.0 C 5.8,1.8 3.0,6.0 0,6.6 C -3.0,6.0 -5.8,1.8 -6.8,-5.0 Z',
    ],
    highlights: ['M -7.6,-8.4 C -3.0,-9.6 3.0,-9.6 7.6,-8.4'],
    fissures: [
      'M -7.8,-6.6 L 7.8,-6.6',
      'M -5.4,-3.2 C -4.4,2.4 -2.2,6.2 0,6.8 C 2.2,6.2 4.4,2.4 5.4,-3.2',
    ],
  },

  lower_lateral: {
    outline:
      'M -11.0,-9.8 C -5.0,-12.0 5.0,-12.0 10.8,-9.6 C 12.8,-3.4 10.4,6.6 6.6,11.6 C 3.4,14.6 -3.4,14.6 -6.8,11.4 C -10.6,6.6 -12.8,-3.4 -11.0,-9.8 Z',
    innerRim:
      'M -8.8,-7.8 C -3.8,-9.4 3.8,-9.4 8.6,-7.6 C 10.0,-2.4 8.0,5.2 4.8,9.0 C 2.2,11.4 -2.2,11.4 -4.8,8.8 C -8.0,5.2 -10.0,-2.4 -8.8,-7.8 Z',
    cusps: [{ cx: 0, cy: 8.6, rx: 4.5, ry: 3.1 }],
    shadows: [
      'M -7.4,-5.0 C -2.8,-6.0 2.8,-6.0 7.4,-5.0 C 6.2,1.8 3.2,6.0 0,6.6 C -3.2,6.0 -6.2,1.8 -7.4,-5.0 Z',
    ],
    highlights: ['M -8.2,-8.4 C -3.2,-9.6 3.2,-9.6 8.2,-8.2'],
    fissures: [
      'M -8.4,-6.6 C -3.2,-7.4 3.2,-7.4 8.2,-6.4',
      'M -6.0,-3.2 C -4.8,2.4 -2.4,6.2 0,6.8 C 2.4,6.2 4.8,2.4 6.0,-3.2',
    ],
  },

  upper_canine: {
    outline:
      'M 0,-15.0 C 5.8,-14.4 11.6,-9.4 13.2,-2.2 C 14.4,3.8 10.8,10.8 5.6,13.6 C 2.0,15.4 -2.0,15.4 -5.6,13.6 C -10.8,10.8 -14.4,3.8 -13.2,-2.2 C -11.6,-9.4 -5.8,-14.4 0,-15.0 Z',
    innerRim:
      'M 0,-12.4 C 4.6,-11.8 9.2,-7.6 10.6,-1.6 C 11.4,3.2 8.4,8.6 4.0,11.0 C 1.4,12.2 -1.4,12.2 -4.0,11.0 C -8.4,8.6 -11.4,3.2 -10.6,-1.6 C -9.2,-7.6 -4.6,-11.8 0,-12.4 Z',
    cusps: [
      { cx: 0, cy: -5.2, rx: 3.4, ry: 6.4 },
      { cx: 0, cy: 8.8, rx: 5.2, ry: 3.4 },
    ],
    shadows: [
      'M -9.2,-4.4 C -5.0,-8.2 -2.0,-7.4 -1.8,-0.2 C -1.8,4.6 -4.0,7.2 -6.8,5.4 C -9.6,3.4 -10.8,-1.0 -9.2,-4.4 Z',
      'M 9.2,-4.4 C 5.0,-8.2 2.0,-7.4 1.8,-0.2 C 1.8,4.6 4.0,7.2 6.8,5.4 C 9.6,3.4 10.8,-1.0 9.2,-4.4 Z',
    ],
    highlights: [
      'M -7.4,-8.6 C -3.0,-11.8 0,-12.4 0,-12.4 C 0,-12.4 3.0,-11.8 7.4,-8.6',
      'M 0,-10.8 L 0,7.6',
    ],
    fissures: [
      'M 0,-11.2 C 0.2,-3.4 -0.2,3.4 0,7.8',
      'M -8.8,-4.2 C -4.2,-7.6 4.2,-7.6 8.8,-4.2',
      'M -7.0,2.4 C -4.2,6.2 -1.6,7.4 0,7.4 C 1.6,7.4 4.2,6.2 7.0,2.4',
    ],
  },

  lower_canine: {
    outline:
      'M 0,-14.4 C 5.2,-13.8 10.4,-9.0 11.8,-2.0 C 12.8,3.6 9.8,10.2 5.0,13.0 C 1.8,14.6 -1.8,14.6 -5.0,13.0 C -9.8,10.2 -12.8,3.6 -11.8,-2.0 C -10.4,-9.0 -5.2,-13.8 0,-14.4 Z',
    innerRim:
      'M 0,-11.8 C 4.0,-11.2 8.2,-7.2 9.4,-1.4 C 10.0,2.8 7.4,8.0 3.6,10.2 C 1.2,11.4 -1.2,11.4 -3.6,10.2 C -7.4,8.0 -10.0,2.8 -9.4,-1.4 C -8.2,-7.2 -4.0,-11.2 0,-11.8 Z',
    cusps: [
      { cx: 0, cy: -4.8, rx: 3.0, ry: 5.8 },
      { cx: 0, cy: 8.4, rx: 4.5, ry: 3.0 },
    ],
    shadows: [
      'M -7.8,-4.0 C -4.0,-7.2 -1.6,-6.6 -1.4,0 C -1.4,4.2 -3.2,6.4 -5.6,4.8 C -8.0,3.0 -9.2,-1.0 -7.8,-4.0 Z',
      'M 7.8,-4.0 C 4.0,-7.2 1.6,-6.6 1.4,0 C 1.4,4.2 3.2,6.4 5.6,4.8 C 8.0,3.0 9.2,-1.0 7.8,-4.0 Z',
    ],
    highlights: ['M 0,-10.4 L 0,7.0'],
    fissures: [
      'M 0,-10.6 L 0,7.2',
      'M -7.8,-4.0 C -3.6,-7.0 3.6,-7.0 7.8,-4.0',
      'M -6.2,2.4 C -3.6,5.8 -1.4,6.6 0,6.6 C 1.4,6.6 3.6,5.8 6.2,2.4',
    ],
  },

  upper_premolar: {
    outline:
      'M 0,-14.4 C 8.8,-14.4 15.0,-9.0 15.0,0 C 15.0,9.0 8.8,14.4 0,14.4 C -8.8,14.4 -15.0,9.0 -15.0,0 C -15.0,-9.0 -8.8,-14.4 0,-14.4 Z',
    innerRim:
      'M 0,-11.6 C 6.8,-11.6 11.8,-7.0 11.8,0 C 11.8,7.0 6.8,11.6 0,11.6 C -6.8,11.6 -11.8,7.0 -11.8,0 C -11.8,-7.0 -6.8,-11.6 0,-11.6 Z',
    cusps: [
      // Distinct buccal and palatal sculpted cusp domes
      { cx: 0, cy: -6.8, rx: 9.2, ry: 5.2 },
      { cx: 0, cy: 6.8, rx: 8.4, ry: 4.9 },
    ],
    shadows: [
      'M -11.8,0 C -9.2,-4.0 -4.2,-3.8 0,-3.2 C 4.2,-3.8 9.2,-4.0 11.8,0 C 9.2,4.0 4.2,3.8 0,3.2 C -4.2,3.8 -9.2,4.0 -11.8,0 Z',
    ],
    highlights: [
      'M -7.6,-7.8 C -3.0,-11.0 3.0,-11.0 7.6,-7.8',
      'M -6.8,7.6 C -2.8,10.6 2.8,10.6 6.8,7.6',
    ],
    fissures: [
      'M -8.6,0.2 C -3.2,-0.8 3.2,-0.8 8.6,0.2',
      'M -7.6,0.2 L -10.8,-3.2 M -7.6,0.2 L -10.6,3.4',
      'M 7.6,0.2 L 10.8,-3.2 M 7.6,0.2 L 10.6,3.4',
    ],
    fineGrooves: [
      'M -1.8,-0.4 C -3.0,-3.2 -5.0,-5.4 -6.8,-6.8',
      'M 1.8,-0.4 C 3.0,-3.2 5.0,-5.4 6.8,-6.8',
    ],
    pits: [
      { cx: -7.5, cy: 0.2, r: 0.9 },
      { cx: 7.5, cy: 0.2, r: 0.9 },
    ],
  },

  lower_premolar_1: {
    outline:
      'M 0,-14.0 C 8.0,-13.8 13.8,-8.2 13.6,0 C 13.4,8.2 7.6,13.8 0,14.0 C -7.6,13.8 -13.4,8.2 -13.6,0 C -13.8,-8.2 -8.0,-13.8 0,-14.0 Z',
    innerRim:
      'M 0,-11.2 C 6.2,-11.0 10.8,-6.4 10.6,0 C 10.4,6.4 5.8,11.0 0,11.2 C -5.8,11.0 -10.4,6.4 -10.6,0 C -10.8,-6.4 -6.2,-11.0 0,-11.2 Z',
    cusps: [
      { cx: 0, cy: -5.4, rx: 8.4, ry: 5.8 },
      { cx: 0, cy: 7.6, rx: 6.4, ry: 3.6 },
    ],
    shadows: [
      'M -10.2,1.6 C -7.2,-2.2 -3.2,-2.0 0,0.4 C 3.2,-2.0 7.2,-2.2 10.2,1.6 C 7.4,5.4 3.6,5.8 0,4.8 C -3.6,5.8 -7.4,5.4 -10.2,1.6 Z',
    ],
    highlights: [
      'M -6.8,-7.0 C -2.8,-10.6 2.8,-10.6 6.8,-7.0',
      'M -5.0,8.2 C -2.0,10.2 2.0,10.2 5.0,8.2',
    ],
    fissures: [
      'M -8.4,2.0 C -4.4,0.8 -1.8,2.2 0,2.8 C 1.8,2.2 4.4,0.8 8.4,2.0',
      'M -6.2,1.8 L -8.6,-1.8 M 6.2,1.8 L 8.6,-1.8',
    ],
    pits: [
      { cx: -5.8, cy: 1.8, r: 0.9 },
      { cx: 5.8, cy: 1.8, r: 0.9 },
    ],
  },

  lower_premolar_2: {
    outline:
      'M -10.4,-12.6 C -4.2,-14.6 4.2,-14.6 10.4,-12.6 C 14.2,-8.4 14.4,-0.6 13.2,6.6 C 11.4,12.2 6.0,14.6 0,14.6 C -6.0,14.6 -11.4,12.2 -13.2,6.6 C -14.4,-0.6 -14.2,-8.4 -10.4,-12.6 Z',
    innerRim:
      'M -8.2,-10.0 C -3.4,-11.8 3.4,-11.8 8.2,-10.0 C 11.4,-6.6 11.6,-0.4 10.6,5.2 C 9.0,9.6 4.6,11.6 0,11.6 C -4.6,11.6 -9.0,9.6 -10.6,5.2 C -11.6,-0.4 -11.4,-6.6 -8.2,-10.0 Z',
    cusps: [
      // Lush 3-cusp premolar (buccal + ML + DL)
      { cx: 0, cy: -6.4, rx: 9.0, ry: 5.4 },
      { cx: -5.6, cy: 6.4, rx: 4.8, ry: 4.6 },
      { cx: 5.6, cy: 6.4, rx: 4.8, ry: 4.6 },
    ],
    shadows: [
      'M -10.4,0.2 C -5.8,-3.0 5.8,-3.0 10.4,0.2 C 8.0,5.2 3.2,7.2 0,8.2 C -3.2,7.2 -8.0,5.2 -10.4,0.2 Z',
    ],
    highlights: [
      'M -7.4,-8.0 C -3.0,-11.2 3.0,-11.2 7.4,-8.0',
      'M -7.4,7.4 C -4.8,10.2 -2.4,10.6 -1.8,7.8',
      'M 7.4,7.4 C 4.8,10.2 2.4,10.6 1.8,7.8',
    ],
    fissures: [
      'M -8.8,0.4 C -3.6,2.0 3.6,2.0 8.8,0.4',
      'M 0,1.6 L 0,9.8',
      'M -7.4,0.8 L -9.8,-2.6 M 7.4,0.8 L 9.8,-2.6',
    ],
    pits: [
      { cx: 0, cy: 1.7, r: 1.05 },
      { cx: -7.2, cy: 0.8, r: 0.85 },
      { cx: 7.2, cy: 0.8, r: 0.85 },
    ],
  },

  upper_molar_1: {
    outline:
      'M -12.8,-15.2 C -5.4,-17.4 5.2,-17.0 12.6,-14.0 C 17.6,-10.0 18.8,-2.2 17.0,6.2 C 15.0,13.4 8.2,17.2 -0.4,16.8 C -9.6,16.6 -16.2,12.4 -17.8,4.6 C -19.2,-3.6 -17.2,-11.8 -12.8,-15.2 Z',
    innerRim:
      'M -10.4,-12.4 C -4.4,-14.4 4.2,-14.0 10.2,-11.4 C 14.2,-8.0 15.2,-1.8 13.8,4.8 C 12.2,10.6 6.4,13.6 -0.4,13.4 C -7.8,13.2 -13.2,10.0 -14.4,3.8 C -15.6,-3.0 -14.0,-9.6 -10.4,-12.4 Z',
    cusps: [
      // Four sculptural rounded cusps (MB, DB, MP, DP)
      { cx: -8.6, cy: -8.0, rx: 6.4, ry: 5.8, rot: -12 },
      { cx: 6.6, cy: -7.4, rx: 6.2, ry: 5.4, rot: 14 },
      { cx: -7.4, cy: 7.4, rx: 7.0, ry: 6.0, rot: 8 },
      { cx: 8.6, cy: 7.6, rx: 5.2, ry: 5.0, rot: -10 },
    ],
    shadows: [
      'M -13.4,-1.4 C -7.0,-5.0 -2.6,-4.0 0.2,-0.6 C 3.8,-3.6 8.6,-3.6 13.6,1.4 C 9.8,5.8 5.2,6.8 0.8,6.2 C -4.0,7.2 -9.4,5.4 -13.4,-1.4 Z',
      'M -2.2,-13.0 C 1.6,-10.0 1.4,-4.4 -0.8,-1.0 C -3.8,-4.4 -4.6,-10.0 -2.2,-13.0 Z',
      'M 4.4,1.0 C 7.6,5.8 8.4,10.4 5.4,13.4 C 2.2,10.4 2.0,5.6 4.4,1.0 Z',
    ],
    highlights: [
      'M -11.2,-8.6 C -8.6,-12.6 -4.6,-13.6 -2.6,-10.8',
      'M 3.2,-11.0 C 7.2,-12.4 11.2,-9.8 12.6,-5.2',
      'M -11.6,7.2 C -9.4,12.0 -5.0,13.6 -2.0,11.4',
    ],
    fissures: [
      'M -12.6,-1.2 C -6.6,-0.6 -1.6,-1.8 1.6,-0.2 C 5.6,1.4 9.6,1.2 12.8,2.2',
      'M -2.6,-13.0 C -1.4,-7.2 -1.6,-3.2 -1.0,0.4 C -2.0,4.6 -3.0,8.6 -3.8,12.8',
      'M 6.0,1.2 C 5.8,5.6 6.2,9.6 6.8,12.8',
      'M -10.8,-1.0 L -13.6,-5.2 M -10.8,-1.0 L -13.2,3.4',
      'M 10.6,1.8 L 13.6,-2.2 M 10.6,1.8 L 12.6,6.0',
    ],
    fineGrooves: [
      'M -1.2,-1.0 C -4.6,-4.2 -7.4,-7.2 -9.2,-9.4',
      'M 1.6,-0.2 C 4.6,-4.0 7.4,-7.0 10.0,-9.0',
    ],
    pits: [
      { cx: -1.4, cy: -0.9, r: 1.25 },
      { cx: 5.8, cy: 1.3, r: 1.0 },
    ],
  },

  upper_molar_2: {
    outline:
      'M -11.6,-14.0 C -4.6,-16.2 5.0,-15.8 11.6,-12.8 C 16.2,-8.8 17.2,-1.6 15.4,5.6 C 13.4,12.0 6.8,15.6 -0.8,15.4 C -9.2,15.0 -15.0,11.0 -16.4,3.8 C -17.6,-3.6 -15.8,-10.8 -11.6,-14.0 Z',
    innerRim:
      'M -9.2,-11.4 C -3.8,-13.2 4.0,-12.8 9.2,-10.4 C 13.0,-7.2 13.8,-1.2 12.4,4.4 C 10.6,9.4 5.4,12.2 -0.6,12.0 C -7.2,11.8 -12.0,8.6 -13.2,3.0 C -14.2,-2.8 -12.8,-8.8 -9.2,-11.4 Z',
    cusps: [
      { cx: -7.6, cy: -7.2, rx: 5.8, ry: 5.4, rot: -12 },
      { cx: 6.2, cy: -6.8, rx: 5.6, ry: 5.0, rot: 12 },
      { cx: -6.6, cy: 6.8, rx: 6.2, ry: 5.4, rot: 8 },
      { cx: 7.4, cy: 6.8, rx: 4.8, ry: 4.6, rot: -10 },
    ],
    shadows: [
      'M -11.8,-1.0 C -5.8,-4.0 5.6,-4.0 11.8,0.8 C 8.0,4.8 3.6,5.4 0,5.0 C -4.2,5.8 -8.4,4.4 -11.8,-1.0 Z',
      'M -1.4,-11.6 C 1.4,-8.6 1.4,-3.8 -0.8,-0.6 C -3.4,-3.8 -3.8,-8.6 -1.4,-11.6 Z',
    ],
    highlights: [
      'M -9.8,-7.6 C -7.2,-11.2 -3.6,-12.2 -2.0,-9.6',
      'M 2.8,-9.8 C 6.6,-11.0 10.2,-8.4 11.4,-4.4',
      'M -10.2,6.4 C -8.0,10.8 -4.2,12.2 -1.2,10.4',
    ],
    fissures: [
      'M -11.0,-0.8 C -5.4,0.2 -1.2,-1.0 1.8,0.4 C 5.4,1.6 8.4,1.4 11.2,2.0',
      'M -1.6,-11.6 C -0.8,-6.0 -1.0,-2.6 -0.8,0.4 C -1.4,4.0 -2.2,7.8 -2.8,11.4',
      'M 5.4,1.2 C 5.0,5.0 5.4,8.6 5.8,11.4',
    ],
    pits: [
      { cx: -0.9, cy: -0.3, r: 1.15 },
      { cx: 5.2, cy: 1.3, r: 0.95 },
    ],
  },

  lower_molar_1: {
    outline:
      'M -13.4,-14.4 C -6.4,-17.0 6.4,-17.0 13.4,-14.2 C 18.2,-9.8 19.2,-1.2 17.4,7.2 C 15.2,14.2 8.2,17.2 0,16.6 C -8.4,17.2 -15.4,14.2 -17.4,7.2 C -19.2,-1.2 -18.2,-9.8 -13.4,-14.4 Z',
    innerRim:
      'M -10.8,-11.6 C -5.2,-13.8 5.2,-13.8 10.8,-11.4 C 14.8,-7.8 15.6,-1.0 14.2,5.6 C 12.2,11.2 6.6,13.6 0,13.2 C -6.6,13.6 -12.2,11.2 -14.2,5.6 C -15.6,-1.0 -14.8,-7.8 -10.8,-11.6 Z',
    cusps: [
      // Sculpted 5 mandibular cusp cones (MB, DB, D, ML, DL)
      { cx: -8.6, cy: -7.8, rx: 6.2, ry: 5.4 },
      { cx: 1.6, cy: -8.2, rx: 5.0, ry: 5.0 },
      { cx: 10.6, cy: -6.4, rx: 4.4, ry: 4.8 },
      { cx: -7.4, cy: 7.8, rx: 6.6, ry: 5.6 },
      { cx: 7.6, cy: 7.8, rx: 6.4, ry: 5.6 },
    ],
    shadows: [
      'M -13.8,-0.6 C -7.4,-4.8 7.4,-4.8 13.8,-0.6 C 11.2,5.4 5.0,7.2 0,7.2 C -5.0,7.2 -11.2,5.4 -13.8,-0.6 Z',
      'M -2.2,-13.0 C 1.2,-9.6 1.2,-4.0 -0.4,-0.8 C -2.4,-4.0 -3.6,-9.6 -2.2,-13.0 Z',
      'M 1.4,1.2 C 3.0,5.6 2.2,10.6 -0.2,13.4 C -2.6,10.6 -2.8,5.6 -1.0,1.2 Z',
    ],
    highlights: [
      'M -12.2,-8.0 C -9.4,-12.4 -5.4,-13.4 -3.2,-10.6',
      'M -1.0,-11.4 C 2.0,-13.6 5.6,-12.8 7.4,-9.6',
      'M -12.0,7.2 C -9.4,12.0 -5.0,13.4 -2.0,11.4',
      'M 2.0,11.4 C 5.2,13.4 9.6,12.0 12.0,7.2',
    ],
    fissures: [
      'M -13.0,0.4 C -7.2,-1.0 -2.6,1.6 1.6,0.2 C 5.8,-1.2 9.4,0.8 13.0,0.6',
      'M -2.6,-12.8 C -2.0,-7.2 -1.6,-3.2 -1.2,0.4',
      'M 6.6,-11.2 C 6.2,-6.4 5.6,-2.8 5.2,-0.2',
      'M 0.2,0.6 C 0,5.2 0.2,9.4 0,13.0',
      'M -11.0,-0.2 L -14.0,-4.4 M -11.0,-0.2 L -13.6,4.4',
      'M 11.2,0.4 L 13.8,-3.8 M 11.2,0.4 L 13.6,4.6',
    ],
    pits: [
      { cx: -1.0, cy: 0.7, r: 1.3 },
      { cx: 5.3, cy: -0.2, r: 0.95 },
    ],
  },

  lower_molar_2: {
    outline:
      'M -12.2,-13.4 C -5.4,-15.8 5.4,-15.8 12.2,-13.4 C 16.6,-9.0 17.4,-0.8 15.8,6.8 C 13.8,13.0 7.2,15.8 0,15.4 C -7.2,15.8 -13.8,13.0 -15.8,6.8 C -17.4,-0.8 -16.6,-9.0 -12.2,-13.4 Z',
    innerRim:
      'M -9.8,-10.8 C -4.2,-12.6 4.2,-12.6 9.8,-10.8 C 13.2,-7.2 13.8,-0.6 12.6,5.2 C 11.0,10.0 5.6,12.4 0,12.0 C -5.6,12.4 -11.0,10.0 -12.6,5.2 C -13.8,-0.6 -13.2,-7.2 -9.8,-10.8 Z',
    cusps: [
      { cx: -6.8, cy: -6.6, rx: 5.8, ry: 5.2 },
      { cx: 6.8, cy: -6.6, rx: 5.8, ry: 5.2 },
      { cx: -6.8, cy: 6.6, rx: 5.8, ry: 5.2 },
      { cx: 6.8, cy: 6.6, rx: 5.8, ry: 5.2 },
    ],
    shadows: [
      'M -11.8,0 C -6.2,-3.8 6.2,-3.8 11.8,0 C 8.6,5.0 3.6,6.0 0,6.2 C -3.6,6.0 -8.6,5.0 -11.8,0 Z',
      'M 0,-11.6 C 2.2,-7.8 2.2,-3.2 0,0 C -2.2,-3.2 -2.2,-7.8 0,-11.6 Z',
      'M 0,0 C 2.2,3.2 2.2,7.8 0,11.6 C -2.2,7.8 -2.2,3.2 0,0 Z',
    ],
    highlights: [
      'M -10.0,-7.6 C -7.4,-11.0 -4.0,-11.8 -1.8,-9.6',
      'M 1.8,-9.6 C 4.0,-11.8 7.4,-11.0 10.0,-7.6',
      'M -10.0,7.2 C -7.4,10.8 -4.0,11.6 -1.8,9.4',
      'M 1.8,9.4 C 4.0,11.6 7.4,10.8 10.0,7.2',
    ],
    fissures: [
      'M -11.6,0 C -4.2,0.8 4.2,0.8 11.6,0',
      'M 0,-11.6 C 0.6,-4.2 -0.6,4.2 0,11.6',
      'M -9.8,0.2 L -12.4,-3.6 M -9.8,0.2 L -12.2,4.0',
      'M 9.8,0.2 L 12.4,-3.6 M 9.8,0.2 L 12.2,4.0',
    ],
    pits: [{ cx: 0, cy: 0.4, r: 1.25 }],
  },

  upper_wisdom: {
    outline:
      'M -10.4,-12.2 C -3.8,-14.6 5.4,-14.0 10.8,-10.0 C 14.6,-5.6 15.0,2.2 12.0,8.6 C 8.6,13.4 -0.4,14.8 -8.0,12.2 C -13.6,8.6 -15.0,-0.4 -13.4,-6.8 C -12.4,-9.4 -11.4,-11.0 -10.4,-12.2 Z',
    innerRim:
      'M -8.2,-9.6 C -3.0,-11.6 4.2,-11.0 8.6,-7.8 C 11.6,-4.2 11.8,1.8 9.6,6.8 C 6.8,10.6 -0.2,11.8 -6.4,9.6 C -10.8,6.8 -12.0,-0.2 -10.6,-5.4 Z',
    cusps: [
      { cx: -5.4, cy: -5.8, rx: 4.8, ry: 4.4 },
      { cx: 5.4, cy: -5.2, rx: 4.8, ry: 4.2 },
      { cx: -0.6, cy: 6.2, rx: 6.8, ry: 4.6 },
    ],
    shadows: [
      'M -9.2,-0.4 C -4.8,-4.4 4.8,-4.0 9.2,0.8 C 5.8,5.0 0.4,6.2 -5.0,4.8 C -7.8,3.6 -9.2,1.8 -9.2,-0.4 Z',
    ],
    highlights: [
      'M -8.2,-6.8 C -5.2,-10.4 -1.0,-11.0 2.0,-9.2',
      'M 4.4,-7.8 C 8.2,-6.8 10.2,-3.2 9.8,1.2',
    ],
    fissures: [
      'M -8.8,0.2 C -3.0,0.8 2.8,-0.6 8.6,0.4',
      'M -0.4,-9.4 C -0.8,-3.4 -0.4,2.8 0.8,8.8',
      'M 0,0 L 5.8,-5.4 M 0,0 L -6.0,5.2',
    ],
    pits: [{ cx: -0.3, cy: 0.2, r: 1.15 }],
  },

  lower_wisdom: {
    outline:
      'M -10.8,-12.0 C -4.2,-14.4 4.8,-14.2 11.0,-10.8 C 15.0,-6.2 15.4,2.0 12.4,8.8 C 8.8,13.6 -0.2,14.8 -8.0,12.4 C -13.8,8.8 -15.2,-0.2 -13.4,-6.8 C -12.6,-9.2 -11.8,-10.8 -10.8,-12.0 Z',
    innerRim:
      'M -8.6,-9.4 C -3.4,-11.4 3.8,-11.2 8.8,-8.4 C 12.0,-4.8 12.2,1.6 9.8,7.0 C 7.0,10.8 -0.2,11.8 -6.4,9.8 C -11.0,7.0 -12.2,-0.2 -10.8,-5.4 Z',
    cusps: [
      { cx: -5.4, cy: -5.6, rx: 4.8, ry: 4.4 },
      { cx: 5.4, cy: -5.6, rx: 4.8, ry: 4.4 },
      { cx: -5.2, cy: 5.6, rx: 4.8, ry: 4.4 },
      { cx: 5.2, cy: 5.6, rx: 4.8, ry: 4.4 },
    ],
    shadows: [
      'M -9.4,0 C -5.0,-4.0 5.0,-4.0 9.4,0.4 C 6.0,4.8 0.6,6.0 -4.8,5.0 C -8.0,3.8 -9.4,1.8 -9.4,0 Z',
    ],
    highlights: [
      'M -8.2,-6.8 C -5.2,-10.2 -1.4,-10.8 1.8,-9.0',
      'M 4.0,-7.8 C 8.0,-6.6 10.2,-3.2 9.8,1.2',
    ],
    fissures: [
      'M -9.0,0.2 C -3.4,1.2 3.4,1.2 9.0,-0.2',
      'M 0,-9.2 C 0.6,-3.2 -0.6,3.2 0.2,9.0',
    ],
    pits: [{ cx: 0, cy: 0.4, r: 1.15 }],
  },
};

export interface AnatomicalToothSvgProps {
  idPrefix: string;
  toothCode: string;
  shape: AnatomicalToothShape;
  mirror?: boolean;
  isDark: boolean;
  workColor?: string;
  isSelected?: boolean;
  state: 'present' | 'abutment' | 'pontic' | 'implant' | 'missing' | 'root';
}

/**
 * Renders one realistic silver-porcelain pencil-shaded anatomical occlusal tooth.
 * Individual cusp domes + soft fossa shading create true 3D relief matching
 * professional dental arch diagrams. Assigned work colors wrap the enamel in a
 * translucent glaze so every cusp and groove stays sharp and natural.
 */
export const AnatomicalToothSvg: React.FC<AnatomicalToothSvgProps> = ({
  idPrefix,
  toothCode,
  shape,
  mirror = false,
  isDark,
  workColor,
  isSelected = false,
  state,
}) => {
  const geom = TOOTH_GEOMETRY[shape];
  const isMissing = state === 'missing';
  const isPontic = state === 'pontic';
  const activeHex = isSelected ? '#2563EB' : workColor || null;
  const clipId = `${idPrefix}-clip-${toothCode}`;
  const gradId = `${idPrefix}-grad-${toothCode}`;
  const cuspGradId = `${idPrefix}-cusp-${toothCode}`;

  const baseGrad = activeHex
    ? {
        light: mixHex(activeHex, '#FFFFFF', 0.44),
        mid: mixHex(activeHex, '#FFFFFF', 0.12),
        edge: mixHex(activeHex, '#0F172A', 0.28),
      }
    : isDark
      ? {
          light: '#DCE3EE',
          mid: '#9BA8BC',
          edge: '#475569',
        }
      : {
          light: '#FFFFFF',
          mid: '#E3E8F0',
          edge: '#9FAAB9',
        };

  const outlineColor = isSelected
    ? '#1D4ED8'
    : activeHex
      ? mixHex(activeHex, '#0F172A', 0.40)
      : isMissing
        ? '#94A3B8'
        : isDark
          ? '#CBD5E1'
          : '#647082';

  const fossaFill = activeHex
    ? mixHex(activeHex, '#0F172A', 0.50)
    : isDark
      ? '#1E293B'
      : '#7B879B';

  const fossaOpacity = activeHex ? 0.34 : isDark ? 0.42 : 0.30;

  const fissureColor = activeHex
    ? mixHex(activeHex, '#0F172A', 0.66)
    : isDark
      ? '#1E293B'
      : '#4F5A6B';

  const highlightColor = activeHex
    ? 'rgba(255,255,255,0.58)'
    : isDark
      ? 'rgba(255,255,255,0.54)'
      : 'rgba(255,255,255,0.95)';

  const dashArr = isMissing || isPontic ? '3 2.2' : undefined;

  return (
    <g transform={mirror ? 'scale(-1, 1)' : undefined}>
      {!isMissing && (
        <defs>
          <clipPath id={clipId}>
            <path d={geom.outline} />
          </clipPath>
          <radialGradient id={gradId} cx="42%" cy="32%" r="76%">
            <stop offset="0%" stopColor={baseGrad.light} />
            <stop offset="58%" stopColor={baseGrad.mid} />
            <stop offset="100%" stopColor={baseGrad.edge} />
          </radialGradient>
          <radialGradient id={cuspGradId} cx="50%" cy="42%" r="55%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity={activeHex ? '0.46' : isDark ? '0.42' : '0.88'} />
            <stop offset="72%" stopColor="#FFFFFF" stopOpacity={activeHex ? '0.12' : '0.18'} />
            <stop offset="100%" stopColor={fossaFill} stopOpacity={activeHex ? '0.16' : '0.14'} />
          </radialGradient>
        </defs>
      )}

      {/* Main anatomical enamel silhouette */}
      <path
        d={geom.outline}
        fill={isMissing ? 'transparent' : `url(#${gradId})`}
        stroke={outlineColor}
        strokeWidth={isSelected ? 1.85 : activeHex ? 1.5 : 1.05}
        strokeDasharray={dashArr}
        strokeLinejoin="round"
      />

      {!isMissing && (
        <g clipPath={`url(#${clipId})`} pointerEvents="none">
          {/* Soft concave occlusal/lingual valley shading */}
          {geom.shadows.map((d, idx) => (
            <path key={`sh-${idx}`} d={d} fill={fossaFill} opacity={fossaOpacity} />
          ))}

          {/* Sculpted 3D rounded cusp domes */}
          {geom.cusps.map((c, idx) => (
            <ellipse
              key={`cp-${idx}`}
              cx={c.cx}
              cy={c.cy}
              rx={c.rx}
              ry={c.ry}
              fill={`url(#${cuspGradId})`}
              transform={c.rot ? `rotate(${c.rot} ${c.cx} ${c.cy})` : undefined}
            />
          ))}

          {/* Inner enamel collar sheen */}
          <path
            d={geom.innerRim}
            fill="none"
            stroke={activeHex ? 'rgba(255,255,255,0.34)' : isDark ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.68)'}
            strokeWidth="1.25"
            strokeLinejoin="round"
          />

          {/* Soft feathered shadow right along developmental fissures */}
          {geom.fissures.map((d, idx) => (
            <path
              key={`fss-${idx}`}
              d={d}
              fill="none"
              stroke={fossaFill}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={activeHex ? 0.24 : isDark ? 0.30 : 0.20}
            />
          ))}

          {/* Subtle accessory slope grooves */}
          {geom.fineGrooves?.map((d, idx) => (
            <path
              key={`fg-${idx}`}
              d={d}
              fill="none"
              stroke={fissureColor}
              strokeWidth="0.6"
              strokeLinecap="round"
              opacity={activeHex ? 0.42 : 0.36}
            />
          ))}

          {/* Crisp bright marginal ridge & cusp crest highlights */}
          {geom.highlights.map((d, idx) => (
            <path
              key={`hl-${idx}`}
              d={d}
              fill="none"
              stroke={highlightColor}
              strokeWidth="1.45"
              strokeLinecap="round"
              opacity={activeHex ? 0.52 : 0.80}
            />
          ))}

          {/* Crisp anatomical developmental fissures */}
          {geom.fissures.map((d, idx) => (
            <path
              key={`fs-${idx}`}
              d={d}
              fill="none"
              stroke={fissureColor}
              strokeWidth="0.88"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={activeHex ? 0.78 : isDark ? 0.68 : 0.70}
            />
          ))}

          {/* Small occlusal developmental pits */}
          {geom.pits?.map((pit, idx) => (
            <circle
              key={`pt-${idx}`}
              cx={pit.cx}
              cy={pit.cy}
              r={pit.r}
              fill={fissureColor}
              opacity={activeHex ? 0.66 : 0.58}
            />
          ))}

          {/* Extra crisp dark inner rim for realistic pencil-enamel edge */}
          <path
            d={geom.outline}
            fill="none"
            stroke={outlineColor}
            strokeWidth="0.7"
            opacity="0.42"
          />
        </g>
      )}
    </g>
  );
};
