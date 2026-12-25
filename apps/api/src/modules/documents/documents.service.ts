import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service';
import { newId } from '../../common/crypto';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

const A5_WIDTH = 419.53; // 148 mm
const A5_HEIGHT = 595.28; // 210 mm

const UPPER_JAW_RIGHT = ['18', '17', '16', '15', '14', '13', '12', '11'];
const UPPER_JAW_LEFT = ['21', '22', '23', '24', '25', '26', '27', '28'];
const LOWER_JAW_RIGHT = ['48', '47', '46', '45', '44', '43', '42', '41'];
const LOWER_JAW_LEFT = ['31', '32', '33', '34', '35', '36', '37', '38'];

type WorkCheckboxKey =
  | 'crown'
  | 'implant_crown'
  | 'inlay'
  | 'veneer'
  | 'bridge'
  | 'partial_denture'
  | 'full_denture'
  | 'metal_ceramic'
  | 'zirconia'
  | 'emax'
  | 'press_ceramic'
  | 'biogel_clasp'
  | 'ortho'
  | 'other';

interface WorkCheckboxDef {
  key: WorkCheckboxKey;
  label: string;
  isOther?: boolean;
}

const WORK_COLUMNS: WorkCheckboxDef[][] = [
  [
    { key: 'crown', label: 'Коронка' },
    { key: 'implant_crown', label: 'Коронка на імплантат' },
    { key: 'inlay', label: 'Вкладка / Накладка' },
    { key: 'veneer', label: 'Вінір' },
    { key: 'bridge', label: 'Мостоподібний протез' },
  ],
  [
    { key: 'partial_denture', label: 'Частковий знімний протез' },
    { key: 'full_denture', label: 'Повний знімний протез' },
    { key: 'metal_ceramic', label: 'Металокераміка' },
    { key: 'zirconia', label: 'Цирконієва коронка' },
    { key: 'emax', label: 'Кераміка (e.max)' },
  ],
  [
    { key: 'press_ceramic', label: 'Прес-кераміка' },
    { key: 'biogel_clasp', label: 'Бюгельний протез' },
    { key: 'ortho', label: 'Ортодонтична конструкція' },
    { key: 'other', label: 'Інше:', isOther: true },
  ],
];

interface ToothPrintInfo {
  code: string;
  selected: boolean;
  state: string; // present | missing | abutment | pontic | implant | root
  role: string; // '' | abutment | pontic
  workShort: string;
  workName: string;
  isDentureTooth?: boolean;
}

interface BridgeSpan {
  groupId: string;
  codes: string[];
}

interface OrderPrintAnalysis {
  toothMap: Map<string, ToothPrintInfo>;
  primaryTeethCodes: string[];
  checkedWorks: Set<WorkCheckboxKey>;
  otherWorkNames: string[];
  legendEntries: Array<{ short: string; name: string }>;
  jawLevelNotes: string[];
  bridgeSpans: BridgeSpan[];
}

function resolveLogoBwPath(): string | null {
  const candidates = [
    path.join(__dirname, 'assets', 'da-lab-logo-bw.png'),
    path.resolve(process.cwd(), 'apps/api/src/modules/documents/assets/da-lab-logo-bw.png'),
    path.resolve(process.cwd(), 'src/modules/documents/assets/da-lab-logo-bw.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function formatUaDate(value: Date | string | null | undefined, timeZone?: string | null): string {
  if (!value) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('uk-UA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: timeZone || 'Europe/Kyiv',
    }).format(d);
  } catch {
    return d.toLocaleDateString('uk-UA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }
}

function stripToothSuffix(name: string): string {
  return name.replace(/\s*\(зуб\s+\d{2}\)\s*$/i, '').trim();
}

function getShortWorkCode(workTypeId: string | undefined, rawName: string, role?: string): string {
  const id = (workTypeId || '').toLowerCase();
  const s = stripToothSuffix(rawName).toLowerCase();

  let base = '';
  if (id === 'mk' || /металокер|металлокер|\bмк\b|\bmk\b/.test(s)) base = 'МК';
  else if (id === 'veneer' || /вінір|винир|veneer/.test(s)) base = 'ВІН';
  else if (id === 'facet' || /фасет|facet/.test(s)) base = 'ФС';
  else if (id === 'inlay' || /вкладк|накладк|inlay|onlay|overlay|кукс|культ/.test(s)) base = 'ВКЛ';
  else if (id === 'zirconia' || /циркон|zircon|zro/.test(s)) base = 'ЦР';
  else if (/прес|press/.test(s)) base = 'ПР';
  else if (/e\.?\s*max|е\.?\s*макс/.test(s)) base = 'EM';
  else if (/імплант|имплант|implant|ti-base|гвинтов/.test(s)) base = 'ІМП';
  else if (/частков.*протез|частич.*протез|мікропротез|метелик|бабочк|partial/.test(s)) base = 'ЧЗП';
  else if (/повн.*протез|полн.*протез|full.?denture/.test(s)) base = 'ПЗП';
  else if (/бюгел|біогел|биогел|clasp/.test(s)) base = 'БЮГ';
  else if (/ортодонт|кап[аиу]|елайнер|элайнер|ретейнер|ortho/.test(s)) base = 'ОРТ';
  else if (id === 'ceramic' || /кераміч|керамич|суцільнокер|цельнокер/.test(s)) base = 'КЕР';
  else if (/тимчас|времен/.test(s)) base = 'ТМ';
  else if (id === 'pontic' || /понтик|проміжн|промежуточн/.test(s)) base = 'П';
  else if (id === 'abutment_crown' || /опорн/.test(s)) base = 'ОП';
  else if (/коронк|crown/.test(s)) base = 'КР';
  else if (s) {
    const cleaned = stripToothSuffix(rawName).replace(/[^А-ЯІЇЄҐа-яіїєґA-Za-z0-9]/g, '');
    base = cleaned.slice(0, 3).toUpperCase();
  }

  if (role === 'pontic') return 'П';
  return base || '•';
}

function classifyWorkCheckboxes(
  workTypeId: string | undefined,
  textParts: string[],
  constructionType: string,
  role?: string,
  toothState?: string,
): WorkCheckboxKey[] {
  const matched = new Set<WorkCheckboxKey>();
  const id = (workTypeId || '').toLowerCase();
  const text = textParts.filter(Boolean).join(' ').toLowerCase();

  const isMetalCeramic = id === 'mk' || /металокер|металлокер|\bмк\b|\bmk\b/.test(text);
  const isZirconia = id === 'zirconia' || /циркон|zircon|zro/.test(text);
  const isEmax = /e\.?\s*max|е\.?\s*макс|суцільнокер|цельнокер/.test(text) || id === 'ceramic' || (!isMetalCeramic && /керамічн\w*\s+коронк|керамическ\w*\s+коронк/.test(text));
  const isPress = /прес|press/.test(text);
  const isVeneer = id === 'veneer' || id === 'facet' || /вінір|винир|фасет|veneer|facet/.test(text);
  const isInlay = id === 'inlay' || /вкладк|накладк|inlay|onlay|overlay|кукс|культ/.test(text);
  const isImplant = /імплант|имплант|implant|ti-base|гвинтов/.test(text) || toothState === 'implant';
  const isPartialDenture =
    constructionType === 'partial-denture' ||
    /частков.*протез|частич.*протез|мікропротез|метелик|бабочк|partial/.test(text);
  const isFullDenture =
    constructionType === 'full-denture' ||
    /повн.*протез|полн.*протез|full.?denture/.test(text);
  const isBridge =
    constructionType === 'bridge' ||
    id === 'pontic' ||
    id === 'abutment_crown' ||
    role === 'abutment' ||
    role === 'pontic' ||
    toothState === 'abutment' ||
    toothState === 'pontic' ||
    /міст|мост|понтик|pontic|bridge/.test(text);
  const isBiogelClasp = /бюгел|біогел|биогел|clasp/.test(text);
  const isOrtho = /ортодонт|кап[аиу]|елайнер|элайнер|ретейнер|брекет|ortho|aligner/.test(text);

  if (isMetalCeramic) matched.add('metal_ceramic');
  if (isZirconia) matched.add('zirconia');
  if (isEmax) matched.add('emax');
  if (isPress) matched.add('press_ceramic');
  if (isVeneer) matched.add('veneer');
  if (isInlay) matched.add('inlay');
  if (isImplant) matched.add('implant_crown');
  if (isPartialDenture) matched.add('partial_denture');
  if (isFullDenture) matched.add('full_denture');
  if (isBridge) matched.add('bridge');
  if (isBiogelClasp) matched.add('biogel_clasp');
  if (isOrtho) matched.add('ortho');

  const isExplicitGenericCrown =
    id === 'abutment_crown' ||
    /тимчасов\w*\s+коронк|временн\w*\s+коронк|опорн\w*\s+коронк|одиночн\w*\s+коронк/.test(text) ||
    (!isMetalCeramic && !isZirconia && !isEmax && !isImplant && !isPress && /коронк|crown/.test(text));
  if (isExplicitGenericCrown) matched.add('crown');

  return Array.from(matched);
}

function analyzeOrderForPrint(order: any): OrderPrintAnalysis {
  const toothMap = new Map<string, ToothPrintInfo>();
  const checkedWorks = new Set<WorkCheckboxKey>();
  const otherNamesSet = new Set<string>();
  const legendMap = new Map<string, string>();
  const jawLevelNotes: string[] = [];
  const bridgeSpans: BridgeSpan[] = [];
  const primarySet = new Set<string>();

  const isPermanent = (code: string) =>
    UPPER_JAW_RIGHT.includes(code) ||
    UPPER_JAW_LEFT.includes(code) ||
    LOWER_JAW_RIGHT.includes(code) ||
    LOWER_JAW_LEFT.includes(code);

  const ensureTooth = (code: string): ToothPrintInfo => {
    const clean = String(code).trim();
    let entry = toothMap.get(clean);
    if (!entry) {
      entry = { code: clean, selected: false, state: 'present', role: '', workShort: '', workName: '' };
      toothMap.set(clean, entry);
    }
    if (/^[5-8][1-5]$/.test(clean)) primarySet.add(clean);
    return entry;
  };

  // Seed tooth states directly from order_teeth
  for (const t of order.teeth || []) {
    const code = String(t.toothCode || '').trim();
    if (!code) continue;
    const entry = ensureTooth(code);
    entry.state = t.state || 'present';
    if (entry.state === 'abutment' || entry.state === 'pontic') entry.role = entry.state;
    if (entry.state !== 'missing') entry.selected = true;
    if (entry.state === 'implant') checkedWorks.add('implant_crown');
    if (entry.state === 'abutment' || entry.state === 'pontic') checkedWorks.add('bridge');
  }

  // Enrich with order_items and construction metadata
  for (const item of order.items || []) {
    const meta = (item.metadataJson && typeof item.metadataJson === 'object' ? item.metadataJson : {}) as any;
    const ctype = String(meta.constructionType || '');
    const title = String(item.titleSnapshot || '').trim();
    const groupName = String(meta.groupName || '').trim();
    const itemTextParts = [title, groupName, String(meta.constructionTypeName || ''), String(item.notes || '')];

    const metaTeeth: any[] = Array.isArray(meta.teeth) ? meta.teeth : [];
    const fallbackCodes: string[] = Array.isArray(item.toothCodesJson) ? item.toothCodesJson.map(String) : [];
    const dentureTeeth: string[] = Array.isArray(meta.dentureTeeth) ? meta.dentureTeeth.map(String) : [];

    // Item-level checkbox classification
    const itemMatches = classifyWorkCheckboxes(undefined, itemTextParts, ctype);
    for (const k of itemMatches) checkedWorks.add(k);

    if (ctype === 'partial-denture' || ctype === 'full-denture') {
      const label = ctype === 'full-denture' ? 'Повний протез' : 'Частковий протез';
      const short = ctype === 'full-denture' ? 'ПЗП' : 'ЧЗП';
      const jawText =
        meta.jaw === 'upper' ? 'в/щ' : meta.jaw === 'lower' ? 'н/щ' : meta.jaw === 'both' ? 'обидві щелепи' : '';
      if (dentureTeeth.length > 0) {
        for (const code of dentureTeeth) {
          const entry = ensureTooth(code);
          entry.selected = true;
          entry.isDentureTooth = true;
          if (!entry.workShort) {
            entry.workShort = short;
            entry.workName = label;
          }
        }
        legendMap.set(short, label);
      } else {
        jawLevelNotes.push(`${label}${jawText ? ` (${jawText})` : ''}`);
      }
      continue;
    }

    if (metaTeeth.length > 0) {
      const codesInGroup: string[] = [];
      for (const te of metaTeeth) {
        const code = String(te.toothCode || '').trim();
        if (!code) continue;
        codesInGroup.push(code);
        const wName = stripToothSuffix(String(te.workTypeName || title || groupName));
        const role = String(te.role || '');
        const entry = ensureTooth(code);
        entry.selected = true;
        if (role) entry.role = role;
        if (role === 'pontic') entry.state = 'pontic';
        else if (role === 'abutment') entry.state = 'abutment';

        const toothMatches = classifyWorkCheckboxes(
          te.workTypeId,
          [wName, String(te.shortLabel || ''), String(te.note || ''), ...itemTextParts],
          ctype,
          entry.role,
          entry.state,
        );
        for (const k of toothMatches) checkedWorks.add(k);
        if (toothMatches.length === 0 && (wName || title)) {
          checkedWorks.add('other');
          otherNamesSet.add(wName || stripToothSuffix(title));
        }

        const shortCode = getShortWorkCode(te.workTypeId, wName || title, entry.role);
        entry.workShort = shortCode;
        entry.workName = wName || stripToothSuffix(title);
        if (shortCode && shortCode !== 'П' && shortCode !== '•') {
          const cleanName = wName || shortCode;
          if (!legendMap.has(shortCode)) legendMap.set(shortCode, cleanName);
        }
      }
      if (ctype === 'bridge' && codesInGroup.length >= 2) {
        bridgeSpans.push({ groupId: String(meta.groupId || item.id), codes: codesInGroup });
      }
    } else if (fallbackCodes.length > 0) {
      if (itemMatches.length === 0 && title) {
        checkedWorks.add('other');
        otherNamesSet.add(stripToothSuffix(title));
      }
      const shortCode = getShortWorkCode(undefined, title);
      for (const code of fallbackCodes) {
        const entry = ensureTooth(code);
        entry.selected = true;
        if (!entry.workShort) {
          entry.workShort = entry.role === 'pontic' ? 'П' : shortCode;
          entry.workName = stripToothSuffix(title);
        }
      }
      if (shortCode && shortCode !== 'П' && shortCode !== '•' && title) {
        if (!legendMap.has(shortCode)) legendMap.set(shortCode, stripToothSuffix(title));
      }
      if (ctype === 'bridge' && fallbackCodes.length >= 2) {
        bridgeSpans.push({ groupId: String(meta.groupId || item.id), codes: fallbackCodes });
      }
    } else if (title || groupName) {
      if (itemMatches.length === 0 || ctype === 'other') {
        checkedWorks.add('other');
        otherNamesSet.add(stripToothSuffix(title || groupName));
      }
      jawLevelNotes.push(stripToothSuffix(title || groupName));
    }
  }

  // Ensure any tooth selected only in order_teeth still gets an understandable mark
  for (const [code, info] of toothMap.entries()) {
    if (!isPermanent(code) && /^[5-8][1-5]$/.test(code)) primarySet.add(code);
    if (info.selected && !info.workShort) {
      if (info.state === 'implant') info.workShort = 'ІМП';
      else if (info.state === 'pontic') info.workShort = 'П';
      else if (info.state === 'abutment') info.workShort = 'ОП';
      else if (info.state === 'root') info.workShort = 'К';
    }
  }

  return {
    toothMap,
    primaryTeethCodes: Array.from(primarySet).sort(),
    checkedWorks,
    otherWorkNames: Array.from(otherNamesSet).slice(0, 3),
    legendEntries: Array.from(legendMap.entries()).map(([short, name]) => ({ short, name })),
    jawLevelNotes: Array.from(new Set(jawLevelNotes)).slice(0, 3),
    bridgeSpans,
  };
}

function fitTextSingleLine(
  doc: PDFKit.PDFDocument,
  text: string,
  font: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
): { text: string; size: number } {
  const safe = text.replace(/\s+/g, ' ').trim();
  let size = maxSize;
  doc.font(font).fontSize(size);
  while (size > minSize && doc.widthOfString(safe) > maxWidth) {
    size = Math.round((size - 0.3) * 10) / 10;
    doc.fontSize(size);
  }
  if (doc.widthOfString(safe) <= maxWidth) return { text: safe, size };
  let truncated = safe;
  while (truncated.length > 1 && doc.widthOfString(`${truncated}…`) > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return { text: `${truncated}…`, size };
}

function drawLabeledLine(
  doc: PDFKit.PDFDocument,
  label: string,
  value: string,
  x: number,
  y: number,
  totalWidth: number,
  regularFont: string,
  boldFont: string,
  fontSize = 10,
  valueBold = false,
) {
  doc.font(boldFont).fontSize(fontSize).fillColor('#000000');
  const labelW = doc.widthOfString(label);
  doc.text(label, x, y, { lineBreak: false });

  const lineStart = x + labelW + 5;
  const lineEnd = x + totalWidth;
  const lineY = y + fontSize + 3.2;

  if (value && lineEnd > lineStart + 6) {
    const valFont = valueBold ? boldFont : regularFont;
    const fitted = fitTextSingleLine(doc, value, valFont, lineEnd - lineStart - 4, fontSize - 0.4, 7.0);
    doc
      .font(valFont)
      .fontSize(fitted.size)
      .fillColor('#000000')
      .text(fitted.text, lineStart + 3, y + (fontSize - fitted.size) * 0.55, {
        lineBreak: false,
      });
  }

  doc
    .moveTo(lineStart, lineY)
    .lineTo(lineEnd, lineY)
    .lineWidth(0.9)
    .strokeColor('#000000')
    .stroke();
}

function drawToothCell(
  doc: PDFKit.PDFDocument,
  code: string,
  x: number,
  y: number,
  w: number,
  h: number,
  info: ToothPrintInfo | undefined,
  regularFont: string,
  boldFont: string,
) {
  const r = 3.2;
  const state = info?.state || '';
  const isMissing = state === 'missing' && !info?.workShort;
  const isSelected = Boolean(info?.selected) && !isMissing;
  const isPontic = isSelected && (info?.role === 'pontic' || state === 'pontic');
  const isAbutment = isSelected && (info?.role === 'abutment' || state === 'abutment');
  const isImplant = isSelected && state === 'implant';
  const isRootOnly = isSelected && state === 'root' && !info?.workName;

  if (isPontic) {
    // Diagonal B&W hatching for pontic teeth (clear without color!)
    doc.save();
    doc.roundedRect(x, y, w, h, r).fillColor('#FFFFFF').fill();
    doc.roundedRect(x, y, w, h, r).clip();
    doc.lineWidth(0.85).strokeColor('#000000');
    for (let d = -h; d < w + h; d += 3.6) {
      doc.moveTo(x + d, y + h).lineTo(x + d + h, y).stroke();
    }
    doc.restore();

    doc.roundedRect(x, y, w, h, r).lineWidth(1.25).strokeColor('#000000').stroke();

    // Solid white label plate behind number & code for razor-sharp contrast over hatching
    doc.roundedRect(x + 2, y + 3.5, w - 4, 11.5, 2).fillColor('#FFFFFF').fill();
    doc.font(boldFont).fontSize(7.8).fillColor('#000000').text(code, x, y + 5.2, {
      width: w,
      align: 'center',
      lineBreak: false,
    });

    doc.roundedRect(x + 3.5, y + 17.5, w - 7, 10.5, 2).fillColor('#000000').fill();
    doc.font(boldFont).fontSize(6.2).fillColor('#FFFFFF').text('П', x, y + 19.8, {
      width: w,
      align: 'center',
      lineBreak: false,
    });
    return;
  }

  if (isRootOnly) {
    doc.roundedRect(x, y, w, h, r).fillAndStroke('#FFFFFF', '#000000');
    doc.lineWidth(1.0).roundedRect(x, y, w, h, r).strokeColor('#000000').stroke();
    doc.font(boldFont).fontSize(7.8).fillColor('#000000').text(code, x, y + 5.5, {
      width: w,
      align: 'center',
      lineBreak: false,
    });
    doc.font(boldFont).fontSize(6.0).fillColor('#000000').text('К', x, y + 19.5, {
      width: w,
      align: 'center',
      lineBreak: false,
    });
    return;
  }

  if (isSelected) {
    // Solid black fill with white number & short monochrome work code
    doc.roundedRect(x, y, w, h, r).fillColor('#000000').fill();
    doc.roundedRect(x, y, w, h, r).lineWidth(isAbutment ? 1.4 : 0.9).strokeColor('#000000').stroke();

    if (isAbutment) {
      // Crisp white inner corner frame marks abutment teeth even without color
      doc.roundedRect(x + 1.6, y + 1.6, w - 3.2, h - 3.2, 2.2).lineWidth(0.55).strokeColor('#FFFFFF').stroke();
    } else if (isImplant) {
      // Dashed white inner frame marks implant teeth distinctly without color
      doc.save();
      doc.dash(1.8, { space: 1.4 }).lineWidth(0.55).strokeColor('#FFFFFF');
      doc.roundedRect(x + 1.6, y + 1.6, w - 3.2, h - 3.2, 2.2).stroke();
      doc.undash();
      doc.restore();
    }

    doc.font(boldFont).fontSize(8.0).fillColor('#FFFFFF').text(code, x, y + 5.5, {
      width: w,
      align: 'center',
      lineBreak: false,
    });

    const tag = info?.workShort || '';
    if (tag) {
      const tagFit = fitTextSingleLine(doc, tag, boldFont, w - 2.4, 5.8, 4.3);
      doc.font(boldFont).fontSize(tagFit.size).fillColor('#FFFFFF').text(tagFit.text, x + 0.5, y + 19.2, {
        width: w - 1,
        align: 'center',
        lineBreak: false,
      });
    }
    return;
  }

  if (isMissing) {
    // Dashed gray border + crisp visible X mark below number for missing teeth
    doc.save();
    doc.roundedRect(x, y, w, h, r).fillColor('#FFFFFF').fill();
    doc.dash(2.2, { space: 1.8 }).lineWidth(0.65).strokeColor('#666666');
    doc.roundedRect(x, y, w, h, r).stroke();
    doc.undash();
    doc.lineWidth(0.75).strokeColor('#555555');
    doc.moveTo(x + 6.5, y + 18.5).lineTo(x + w - 6.5, y + 26.5).stroke();
    doc.moveTo(x + w - 6.5, y + 18.5).lineTo(x + 6.5, y + 26.5).stroke();
    doc.restore();
    doc.font(regularFont).fontSize(7.4).fillColor('#555555').text(code, x, y + 5.8, {
      width: w,
      align: 'center',
      lineBreak: false,
    });
    return;
  }

  // Unselected tooth: crisp white cell, black outline, black number, small center dot
  doc.roundedRect(x, y, w, h, r).fillColor('#FFFFFF').fill();
  doc.roundedRect(x, y, w, h, r).lineWidth(0.65).strokeColor('#555555').stroke();
  doc.font(regularFont).fontSize(7.6).fillColor('#000000').text(code, x, y + 5.8, {
    width: w,
    align: 'center',
    lineBreak: false,
  });
  doc.circle(x + w / 2, y + 22.8, 0.9).fillColor('#555555').fill();
}

function drawCheckbox(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  size: number,
  checked: boolean,
) {
  if (checked) {
    doc.roundedRect(x, y, size, size, 1.8).fillColor('#000000').fill();
    doc.roundedRect(x, y, size, size, 1.8).lineWidth(1.0).strokeColor('#000000').stroke();
    doc
      .save()
      .moveTo(x + size * 0.22, y + size * 0.52)
      .lineTo(x + size * 0.43, y + size * 0.74)
      .lineTo(x + size * 0.80, y + size * 0.27)
      .lineWidth(1.55)
      .lineCap('round')
      .lineJoin('round')
      .strokeColor('#FFFFFF')
      .stroke()
      .restore();
  } else {
    doc.roundedRect(x, y, size, size, 1.8).fillColor('#FFFFFF').fill();
    doc.roundedRect(x, y, size, size, 1.8).lineWidth(1.0).strokeColor('#000000').stroke();
  }
}

function resolveCyrillicFont(): { regular: string | null; bold: string | null } {
  const candidates = [
    { regular: 'C:\\Windows\\Fonts\\arial.ttf', bold: 'C:\\Windows\\Fonts\\arialbd.ttf' },
    { regular: 'C:\\Windows\\Fonts\\segoeui.ttf', bold: 'C:\\Windows\\Fonts\\segoeuib.ttf' },
    { regular: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', bold: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.regular)) {
      return { regular: c.regular, bold: fs.existsSync(c.bold) ? c.bold : c.regular };
    }
  }
  return { regular: null, bold: null };
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async listTemplates(laboratoryId: string) {
    return this.prisma.documentTemplate.findMany({
      where: { laboratoryId },
      orderBy: [{ type: 'asc' }, { isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async createTemplate(auth: AuthContext, body: any) {
    if (!body.name?.trim() || !body.type) {
      throw new BadRequestException('Вкажіть назву й тип шаблону');
    }
    if (body.isDefault) {
      await this.prisma.documentTemplate.updateMany({
        where: { laboratoryId: auth.laboratoryId, type: body.type },
        data: { isDefault: false },
      });
    }
    return this.prisma.documentTemplate.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        type: body.type,
        name: body.name.trim(),
        isDefault: Boolean(body.isDefault),
        configJson: body.config || {},
      },
    });
  }

  async updateTemplate(auth: AuthContext, id: string, body: any) {
    const existing = await this.prisma.documentTemplate.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    if (!existing) throw new NotFoundException('Шаблон не знайдено');
    if (body.isDefault) {
      await this.prisma.documentTemplate.updateMany({
        where: { laboratoryId: auth.laboratoryId, type: existing.type },
        data: { isDefault: false },
      });
    }
    return this.prisma.documentTemplate.update({
      where: { id },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.isDefault !== undefined ? { isDefault: Boolean(body.isDefault) } : {}),
        ...(body.config !== undefined ? { configJson: body.config } : {}),
      },
    });
  }

  async deleteTemplate(auth: AuthContext, id: string) {
    await this.prisma.documentTemplate.deleteMany({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    return { ok: true };
  }

  private createPdf(): { doc: PDFKit.PDFDocument; regularFont: string; boldFont: string } {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const fonts = resolveCyrillicFont();
    let regularFont = 'Helvetica';
    let boldFont = 'Helvetica-Bold';
    if (fonts.regular) {
      doc.registerFont('LabRegular', fonts.regular);
      regularFont = 'LabRegular';
    }
    if (fonts.bold) {
      doc.registerFont('LabBold', fonts.bold);
      boldFont = 'LabBold';
    }
    doc.font(regularFont);
    return { doc, regularFont, boldFont };
  }

  private createOrderA5Pdf(): { doc: PDFKit.PDFDocument; regularFont: string; boldFont: string } {
    const doc = new PDFDocument({
      size: [A5_WIDTH, A5_HEIGHT],
      margin: 0,
      info: {
        Title: 'D.A. Lab — Зуботехнічний наряд (A5)',
        Author: 'D.A. Lab',
      },
    });
    const fonts = resolveCyrillicFont();
    let regularFont = 'Helvetica';
    let boldFont = 'Helvetica-Bold';
    if (fonts.regular) {
      doc.registerFont('LabRegular', fonts.regular);
      regularFont = 'LabRegular';
    }
    if (fonts.bold) {
      doc.registerFont('LabBold', fonts.bold);
      boldFont = 'LabBold';
    }
    doc.font(regularFont);
    return { doc, regularFont, boldFont };
  }

  private collectPdfBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.end();
    });
  }

  async generateOrderPdf(auth: AuthContext, orderId: string): Promise<{ buffer: Buffer; filename: string }> {
    const [order, lab, template] = await Promise.all([
      this.prisma.order.findFirst({
        where: { id: orderId, laboratoryId: auth.laboratoryId, deletedAt: null },
        include: {
          doctor: true,
          technician: { include: { user: true } },
          status: true,
          teeth: { orderBy: { toothCode: 'asc' } },
          items: true,
        },
      }),
      this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } }),
      this.prisma.documentTemplate.findFirst({
        where: { laboratoryId: auth.laboratoryId, type: 'order_ticket', isDefault: true },
      }),
    ]);

    if (!order || !lab) throw new NotFoundException('Наряд не знайдено');
    const cfg = (template?.configJson as any) || {
      showLogo: true,
      showToothFormula: true,
      showSignatures: true,
    };

    const { doc, regularFont, boldFont } = this.createOrderA5Pdf();
    const marginX = 24;
    const contentW = A5_WIDTH - marginX * 2; // 371.53 pt
    const rightEdge = A5_WIDTH - marginX; // 395.53 pt

    // Pure white page background (for guaranteed clean B&W printing)
    doc.rect(0, 0, A5_WIDTH, A5_HEIGHT).fillColor('#FFFFFF').fill();

    // =========================================================================
    // 1. HEADER — D.A. Lab Logo (left) + Order # & Creation Date boxes (right)
    // =========================================================================
    const logoPath = resolveLogoBwPath();
    if (cfg.showLogo !== false) {
      if (logoPath) {
        doc.image(logoPath, marginX, 17, { width: 132 });
      } else {
        doc.font(boldFont).fontSize(24).fillColor('#000000').text('D.A. Lab', marginX, 34, { lineBreak: false });
        doc.font(regularFont).fontSize(7).fillColor('#000000').text('ЗУБОТЕХНІЧНА ЛАБОРАТОРІЯ', marginX, 66, { lineBreak: false });
      }
    }

    const boxX = 270;
    const boxW = rightEdge - boxX; // 125.53 pt
    const boxH = 24;
    const orderNumStr = String(order.orderNumber || '');
    const createdDateStr = formatUaDate(order.createdAt, lab.timezone);

    // Order Number Box
    const numY = 33;
    doc.font(boldFont).fontSize(10.5).fillColor('#000000').text('№ наряду:', 182, numY + 6.5, {
      width: boxX - 182 - 7,
      align: 'right',
      lineBreak: false,
    });
    doc.rect(boxX, numY, boxW, boxH).lineWidth(1.05).strokeColor('#000000').stroke();
    const numFit = fitTextSingleLine(doc, orderNumStr, boldFont, boxW - 10, 10.5, 7.5);
    doc.font(boldFont).fontSize(numFit.size).fillColor('#000000').text(numFit.text, boxX + 5, numY + (boxH - numFit.size) / 2 - 0.5, {
      width: boxW - 10,
      align: 'center',
      lineBreak: false,
    });

    // Creation Date Box
    const dateY = 66;
    doc.font(boldFont).fontSize(10.5).fillColor('#000000').text('Дата:', 182, dateY + 6.5, {
      width: boxX - 182 - 7,
      align: 'right',
      lineBreak: false,
    });
    doc.rect(boxX, dateY, boxW, boxH).lineWidth(1.05).strokeColor('#000000').stroke();
    doc.font(boldFont).fontSize(10.2).fillColor('#000000').text(createdDateStr, boxX + 5, dateY + (boxH - 10.2) / 2 - 0.5, {
      width: boxW - 10,
      align: 'center',
      lineBreak: false,
    });

    // Header separator line
    doc.moveTo(marginX, 113).lineTo(rightEdge, 113).lineWidth(1.25).strokeColor('#000000').stroke();

    // =========================================================================
    // 2. ORDER INFO — Auto-filled fields + generous manual writing lines
    // =========================================================================
    const doctorText = [
      order.doctor?.fullName || '',
      order.doctor?.clinicName ? `(${order.doctor.clinicName})` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const issuedDateStr = formatUaDate(order.issuedDate || order.createdAt, lab.timezone);
    const dueDateStr = formatUaDate(order.dueDate, lab.timezone);

    drawLabeledLine(doc, 'Лікар:', doctorText, marginX, 126, contentW, regularFont, boldFont, 10, false);
    drawLabeledLine(doc, 'Пацієнт:', order.patientName || '', marginX, 152, contentW, regularFont, boldFont, 10, false);

    const midGap = 12;
    const halfW = (contentW - midGap) / 2;
    drawLabeledLine(doc, 'Дата здачі:', issuedDateStr, marginX, 178, halfW, regularFont, boldFont, 9.8, false);
    drawLabeledLine(doc, 'Дата готовності:', dueDateStr, marginX + halfW + midGap, 178, halfW, regularFont, boldFont, 9.8, false);

    const shadeW = 205;
    const timeW = contentW - shadeW - midGap;
    drawLabeledLine(doc, 'Колір:', order.toothShade || '', marginX, 204, shadeW, regularFont, boldFont, 10, true);
    drawLabeledLine(doc, 'Час:', '', marginX + shadeW + midGap, 204, timeW, regularFont, boldFont, 10, false);

    // Additional (manual) & Notes (auto comment if present + room for handwriting)
    const noteY = 230;
    const leftColW = halfW;
    const rightColX = marginX + halfW + midGap;

    doc.font(boldFont).fontSize(9.8).fillColor('#000000').text('Додатково:', marginX, noteY, { lineBreak: false });
    doc.moveTo(marginX, noteY + 26).lineTo(marginX + leftColW, noteY + 26).lineWidth(0.55).strokeColor('#555555').stroke();
    doc.moveTo(marginX, noteY + 45).lineTo(marginX + leftColW, noteY + 45).lineWidth(0.55).strokeColor('#555555').stroke();

    doc.font(boldFont).fontSize(9.8).fillColor('#000000').text('Примітки:', rightColX, noteY, { lineBreak: false });
    const commentClean = String(order.comment || '').replace(/\s+/g, ' ').trim();
    if (commentClean) {
      doc.font(regularFont).fontSize(7.6).fillColor('#000000').text(commentClean, rightColX, noteY + 15.2, {
        width: leftColW,
        height: 31,
        ellipsis: true,
        lineGap: 10.2,
      });
    }
    doc.moveTo(rightColX, noteY + 26).lineTo(rightColX + leftColW, noteY + 26).lineWidth(0.55).strokeColor('#555555').stroke();
    doc.moveTo(rightColX, noteY + 45).lineTo(rightColX + leftColW, noteY + 45).lineWidth(0.55).strokeColor('#555555').stroke();

    // =========================================================================
    // 3. DENTAL FORMULA (FDI, 2 horizontal rows, pure B&W non-color coding)
    // =========================================================================
    const analysis = analyzeOrderForPrint(order);

    const chartTopY = 290;
    // Quadrant side labels
    doc.font(regularFont).fontSize(6.3).fillColor('#555555');
    doc.text('ПРАВА', marginX, chartTopY - 2, { width: 80, align: 'left', lineBreak: false });
    doc.text('ЛІВА', rightEdge - 80, chartTopY - 2, { width: 80, align: 'right', lineBreak: false });

    const cellGap = 2.6;
    const midlineGap = 11.0;
    const cellW = (contentW - 14 * cellGap - midlineGap) / 16; // ~20.25 pt
    const cellH = 32;

    const getCellX = (idx: number): number => {
      // idx 0..7 = right quadrant, idx 8..15 = left quadrant
      if (idx < 8) return marginX + idx * (cellW + cellGap);
      return marginX + 8 * cellW + 7 * cellGap + midlineGap + (idx - 8) * (cellW + cellGap);
    };

    const upperY = chartTopY + 10;
    const lowerY = upperY + cellH + 8;
    const upperCodes = [...UPPER_JAW_RIGHT, ...UPPER_JAW_LEFT];
    const lowerCodes = [...LOWER_JAW_RIGHT, ...LOWER_JAW_LEFT];

    // Map cell centers for bridge brackets
    const cellBounds = new Map<string, { x: number; y: number; w: number; h: number; jaw: 'upper' | 'lower' }>();

    // Bridge brackets drawn cleanly above upper jaw / below lower jaw
    for (let i = 0; i < 16; i++) {
      const cx = getCellX(i);
      cellBounds.set(upperCodes[i], { x: cx, y: upperY, w: cellW, h: cellH, jaw: 'upper' });
      cellBounds.set(lowerCodes[i], { x: cx, y: lowerY, w: cellW, h: cellH, jaw: 'lower' });
    }

    if (cfg.showToothFormula !== false) {
      // Bridge span indicator bars (strictly B&W thin solid brackets)
      for (const span of analysis.bridgeSpans) {
        for (const jaw of ['upper', 'lower'] as const) {
          const pts = span.codes
            .map((c) => cellBounds.get(c))
            .filter((b): b is NonNullable<typeof b> => Boolean(b && b.jaw === jaw));
          if (pts.length < 2) continue;
          const minX = Math.min(...pts.map((p) => p.x + p.w / 2));
          const maxX = Math.max(...pts.map((p) => p.x + p.w / 2));
          const barY = jaw === 'upper' ? upperY - 4 : lowerY + cellH + 4;
          const tickDir = jaw === 'upper' ? 2.5 : -2.5;
          doc.lineWidth(0.95).strokeColor('#000000');
          doc.moveTo(minX, barY).lineTo(maxX, barY).stroke();
          for (const p of pts) {
            doc.moveTo(p.x + p.w / 2, barY).lineTo(p.x + p.w / 2, barY + tickDir).stroke();
          }
        }
      }

      // Draw all 32 permanent tooth cells
      for (let i = 0; i < 16; i++) {
        const uCode = upperCodes[i];
        const lCode = lowerCodes[i];
        drawToothCell(doc, uCode, getCellX(i), upperY, cellW, cellH, analysis.toothMap.get(uCode), regularFont, boldFont);
        drawToothCell(doc, lCode, getCellX(i), lowerY, cellW, cellH, analysis.toothMap.get(lCode), regularFont, boldFont);
      }

      // Crisp midline vertical separator & subtle horizontal jaw divider
      const midX = A5_WIDTH / 2;
      doc.moveTo(midX, upperY - 2).lineTo(midX, lowerY + cellH + 2).lineWidth(1.3).strokeColor('#000000').stroke();
      doc.moveTo(marginX, upperY + cellH + 4).lineTo(rightEdge, upperY + cellH + 4).lineWidth(0.55).strokeColor('#666666').stroke();

      // Compact B&W Legend row
      const legendY = lowerY + cellH + 9;
      let lx = marginX;
      // Solid black swatch
      doc.roundedRect(lx, legendY + 0.5, 6.5, 6.5, 1.2).fillColor('#000000').fill();
      lx += 9;
      doc.font(regularFont).fontSize(6.6).fillColor('#000000').text('Обраний зуб', lx, legendY + 0.3, { lineBreak: false });
      lx += doc.widthOfString('Обраний зуб') + 11;

      // Hatched pontic swatch
      doc.save();
      doc.roundedRect(lx, legendY + 0.5, 6.5, 6.5, 1.2).fillColor('#FFFFFF').fill();
      doc.roundedRect(lx, legendY + 0.5, 6.5, 6.5, 1.2).clip();
      doc.lineWidth(0.7).strokeColor('#000000');
      for (let d = -6; d < 14; d += 2.6) {
        doc.moveTo(lx + d, legendY + 7).lineTo(lx + d + 7, legendY).stroke();
      }
      doc.restore();
      doc.roundedRect(lx, legendY + 0.5, 6.5, 6.5, 1.2).lineWidth(0.75).strokeColor('#000000').stroke();
      lx += 9;
      doc.font(regularFont).fontSize(6.6).fillColor('#000000').text('П — понтик (міст)', lx, legendY + 0.3, { lineBreak: false });
      lx += doc.widthOfString('П — понтик (міст)') + 11;

      // Abutment border swatch
      doc.roundedRect(lx, legendY + 0.5, 6.5, 6.5, 1.2).fillColor('#000000').fill();
      doc.roundedRect(lx + 1.2, legendY + 1.7, 4.1, 4.1, 0.7).lineWidth(0.45).strokeColor('#FFFFFF').stroke();
      lx += 9;
      doc.font(regularFont).fontSize(6.6).fillColor('#000000').text('Опора', lx, legendY + 0.3, { lineBreak: false });
      lx += doc.widthOfString('Опора') + 11;

      // Missing swatch
      doc.save();
      doc.roundedRect(lx, legendY + 0.5, 6.5, 6.5, 1.2).fillColor('#FFFFFF').fill();
      doc.dash(1.5, { space: 1.2 }).lineWidth(0.55).strokeColor('#555555');
      doc.roundedRect(lx, legendY + 0.5, 6.5, 6.5, 1.2).stroke();
      doc.undash();
      doc.moveTo(lx + 1.3, legendY + 1.8).lineTo(lx + 5.2, legendY + 5.7).stroke();
      doc.moveTo(lx + 5.2, legendY + 1.8).lineTo(lx + 1.3, legendY + 5.7).stroke();
      doc.restore();
      lx += 9;
      doc.font(regularFont).fontSize(6.6).fillColor('#000000').text('Відсутній', lx, legendY + 0.3, { lineBreak: false });

      // Compact abbreviations & non-chart constructions (wraps cleanly up to 2 short lines)
      const summaryParts: string[] = [];
      for (const le of analysis.legendEntries) {
        summaryParts.push(`${le.short} — ${le.name}`);
      }
      for (const note of analysis.jawLevelNotes) {
        summaryParts.push(note);
      }
      if (analysis.primaryTeethCodes.length > 0) {
        summaryParts.push(`Молочні: ${analysis.primaryTeethCodes.join(', ')}`);
      }
      if (summaryParts.length > 0) {
        const sumText = summaryParts.join(' • ');
        doc.font(regularFont).fontSize(6.5).fillColor('#333333').text(sumText, marginX, legendY + 10.5, {
          width: contentW,
          height: 18,
          ellipsis: true,
          lineGap: 1.4,
        });
      }
    }

    // =========================================================================
    // 4. WORK TYPES — 3 columns of checkboxes (auto-checked + manual ready)
    // =========================================================================
    const worksTitleY = 414;
    const worksTitle = 'Види роботи:';
    doc.font(boldFont).fontSize(12.2).fillColor('#000000');
    const titleW = doc.widthOfString(worksTitle);
    const titleX = (A5_WIDTH - titleW) / 2;
    const ruleY = worksTitleY + 7.2;

    doc.moveTo(marginX, ruleY).lineTo(titleX - 10, ruleY).lineWidth(1.25).strokeColor('#000000').stroke();
    doc.text(worksTitle, titleX, worksTitleY, { lineBreak: false });
    doc.moveTo(titleX + titleW + 10, ruleY).lineTo(rightEdge, ruleY).lineWidth(1.25).strokeColor('#000000').stroke();

    const colX = [marginX, marginX + 112, marginX + 245];
    const colRight = [marginX + 107, marginX + 239, rightEdge];
    const cbSize = 10.5;
    const rowStartY = 439;
    const rowStep = 21;

    for (let ci = 0; ci < WORK_COLUMNS.length; ci++) {
      const col = WORK_COLUMNS[ci];
      const cx = colX[ci];
      const maxLabelW = colRight[ci] - cx - cbSize - 4.5;

      for (let ri = 0; ri < col.length; ri++) {
        const def = col[ri];
        const ry = rowStartY + ri * rowStep;
        const isChecked = analysis.checkedWorks.has(def.key);

        drawCheckbox(doc, cx, ry, cbSize, isChecked);

        const labelX = cx + cbSize + 4.5;
        if (def.isOther) {
          doc.font(regularFont).fontSize(8.0).fillColor('#000000').text(def.label, labelX, ry + 1.5, { lineBreak: false });
          const otherLineStart = labelX + doc.widthOfString(def.label) + 4;
          const otherLineEnd = colRight[ci];
          if (analysis.otherWorkNames.length > 0 && otherLineEnd > otherLineStart + 8) {
            const otherStr = analysis.otherWorkNames.join(', ');
            const fittedOther = fitTextSingleLine(doc, otherStr, regularFont, otherLineEnd - otherLineStart - 2, 7.2, 5.8);
            doc.font(regularFont).fontSize(fittedOther.size).fillColor('#000000').text(fittedOther.text, otherLineStart + 1, ry + 2.0, {
              lineBreak: false,
            });
          }
          doc.moveTo(otherLineStart, ry + 10.5).lineTo(otherLineEnd, ry + 10.5).lineWidth(0.9).strokeColor('#000000').stroke();
        } else {
          const labelFit = fitTextSingleLine(doc, def.label, regularFont, maxLabelW, 8.0, 6.6);
          doc.font(isChecked ? boldFont : regularFont).fontSize(labelFit.size).fillColor('#000000').text(
            labelFit.text,
            labelX,
            ry + (cbSize - labelFit.size) / 2,
            { lineBreak: false },
          );
        }
      }
    }

    // =========================================================================
    // 5. SIGNATURE — clean bottom line matching template
    // =========================================================================
    if (cfg.showSignatures !== false) {
      const sigY = 556;
      const sigLabel = 'Підпис:';
      doc.font(boldFont).fontSize(10.5).fillColor('#000000');
      const sigLabelW = doc.widthOfString(sigLabel);
      const sigLabelX = 200;
      const sigLineY = sigY + 10;

      doc.moveTo(marginX, sigLineY).lineTo(sigLabelX - 10, sigLineY).lineWidth(1.1).strokeColor('#000000').stroke();
      doc.text(sigLabel, sigLabelX, sigY + 1, { lineBreak: false });
      doc.moveTo(sigLabelX + sigLabelW + 8, sigLineY).lineTo(rightEdge, sigLineY).lineWidth(1.1).strokeColor('#000000').stroke();
    }

    const buffer = await this.collectPdfBuffer(doc);
    return { buffer, filename: `Order_${order.orderNumber}.pdf` };
  }

  async generatePayslipPdf(auth: AuthContext, memberId: string): Promise<{ buffer: Buffer; filename: string }> {
    const [member, lab] = await Promise.all([
      this.prisma.laboratoryMember.findFirst({
        where: { id: memberId, laboratoryId: auth.laboratoryId },
        include: {
          user: true,
          role: true,
          salaryAccruals: {
            include: { order: { select: { orderNumber: true, patientName: true } } },
            orderBy: { createdAt: 'desc' },
            take: 60,
          },
          salaryPayouts: { orderBy: { paidAt: 'desc' }, take: 40 },
        },
      }),
      this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } }),
    ]);

    if (!member || !lab) throw new NotFoundException('Співробітника не знайдено');

    const { doc, regularFont, boldFont } = this.createPdf();
    doc.font(boldFont).fontSize(16).fillColor('#0F172A').text(lab.name, 42, 42);
    doc.font(boldFont).fontSize(13).fillColor('#0D9488').text('РОЗРАХУНКОВИЙ ЛИСТ СПІВРОБІТНИКА', 42, 68);
    doc.font(regularFont).fontSize(10).fillColor('#334155');
    doc.text(`Співробітник: ${member.user.fullName} (${member.position || member.role.name})`, 42, 92);
    doc.text(`Дата формування: ${new Date().toLocaleDateString('uk-UA')}`, 42, 108);

    const totalAccrued = round2(member.salaryAccruals.reduce((s, a) => s + toNum(a.amount), 0));
    const totalPaid = round2(member.salaryPayouts.reduce((s, p) => s + toNum(p.amount), 0));
    const balance = round2(totalAccrued - totalPaid);

    let y = 135;
    doc.rect(42, y, 511, 34).fill('#F0FDFA');
    doc.font(boldFont).fontSize(10).fillColor('#0F172A');
    doc.text(`Нараховано: ${totalAccrued.toFixed(2)} ${lab.defaultCurrency}`, 52, y + 11);
    doc.text(`Виплачено: ${totalPaid.toFixed(2)} ${lab.defaultCurrency}`, 225, y + 11);
    doc.fillColor('#0D9488').text(`До виплати: ${balance.toFixed(2)} ${lab.defaultCurrency}`, 395, y + 11);

    y += 52;
    doc.font(boldFont).fontSize(11).fillColor('#0F172A').text('Нарахування:', 42, y);
    y += 18;
    doc.font(regularFont).fontSize(9).fillColor('#334155');
    for (const acc of member.salaryAccruals.slice(0, 25)) {
      doc.text(acc.createdAt.toLocaleDateString('uk-UA'), 42, y, { width: 70 });
      doc.text(acc.description || acc.kind, 118, y, { width: 320 });
      doc.text(`${toNum(acc.amount).toFixed(2)} ${lab.defaultCurrency}`, 445, y, { width: 105, align: 'right' });
      y += 16;
    }

    y += 14;
    doc.font(boldFont).fontSize(11).fillColor('#0F172A').text('Виплати та аванси:', 42, y);
    y += 18;
    doc.font(regularFont).fontSize(9).fillColor('#334155');
    for (const p of member.salaryPayouts.slice(0, 15)) {
      doc.text(p.paidAt.toLocaleDateString('uk-UA'), 42, y, { width: 70 });
      doc.text(`${p.kind} (${p.paymentMethod}) ${p.comment || ''}`, 118, y, { width: 320 });
      doc.text(`${toNum(p.amount).toFixed(2)} ${p.currency}`, 445, y, { width: 105, align: 'right' });
      y += 16;
    }

    const buffer = await this.collectPdfBuffer(doc);
    return { buffer, filename: `Payslip_${member.user.login}.pdf` };
  }

  async exportOrdersExcel(auth: AuthContext): Promise<{ buffer: Buffer; filename: string }> {
    const orders = await this.prisma.order.findMany({
      where: { laboratoryId: auth.laboratoryId, deletedAt: null, approvalStatus: 'approved' },
      include: {
        doctor: true,
        technician: { include: { user: true } },
        status: true,
        items: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Наряди');
    ws.columns = [
      { header: '№ Наряду', key: 'num', width: 16 },
      { header: 'Дата видачі', key: 'issued', width: 14 },
      { header: 'Дедлайн', key: 'due', width: 14 },
      { header: 'Статус', key: 'status', width: 18 },
      { header: 'Пріоритет', key: 'priority', width: 12 },
      { header: 'Лікар', key: 'doctor', width: 26 },
      { header: 'Пацієнт', key: 'patient', width: 26 },
      { header: 'Технік', key: 'tech', width: 22 },
      { header: 'Конструкції та оплата техніку', key: 'works', width: 52 },
    ];
    ws.getRow(1).font = { bold: true };

    for (const o of orders) {
      ws.addRow({
        num: o.orderNumber,
        issued: (o.issuedDate || o.createdAt).toISOString().slice(0, 10),
        due: o.dueDate.toISOString().slice(0, 10),
        status: o.status.name,
        priority: o.priority,
        doctor: o.doctor.fullName,
        patient: o.patientName,
        tech: o.technician?.user.fullName || '',
        works: o.items
          .map((i) => {
            const pay = toNum(i.lineTechTotal);
            const teeth = Array.isArray(i.toothCodesJson) ? (i.toothCodesJson as string[]).join(',') : '';
            return `${i.titleSnapshot}${teeth ? ` [${teeth}]` : ''}${pay > 0 ? ` — ${pay} ${o.currency}` : ''}`;
          })
          .join('; '),
      });
    }

    const arrayBuf = await wb.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      filename: `DA_Lab_Orders_${new Date().toISOString().slice(0, 10)}.xlsx`,
    };
  }
}
