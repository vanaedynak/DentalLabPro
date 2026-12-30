import {
  formatToothCode,
  getSegmentTeeth,
  normalizeToothConnections,
  toothConnectionKey,
  TOOTH_BY_FDI,
  type DentitionType,
  type ToothConnection,
} from '@dentallab/shared';
import { localizeDentalLabel } from '@/lib/format';
import { useAuthStore } from '@/store/auth';
import { contrastTextColor } from './AnatomicalToothSvg';

const dentitions = (['permanent', 'primary'] as const).map((dentition) => ({
  dentition,
  rows: [getSegmentTeeth('upper_jaw', dentition), getSegmentTeeth('lower_jaw', dentition)],
}));

interface WorkAssignment {
  toothCode: string;
  workTypeName?: string;
  roleName?: string;
  color?: string;
}

interface OrderToothSummaryProps {
  items?: Array<{
    titleSnapshot?: string;
    toothCodes?: string[];
    metadata?: {
      teeth?: WorkAssignment[];
      color?: string;
      constructionType?: string;
      jaw?: 'upper' | 'lower' | 'both' | null;
      dentureTeeth?: string[];
      groupName?: string;
    } | null;
    metadataJson?: {
      teeth?: WorkAssignment[];
      color?: string;
      constructionType?: string;
      jaw?: 'upper' | 'lower' | 'both' | null;
      dentureTeeth?: string[];
      groupName?: string;
    } | null;
    workItem?: { defaultColor?: string } | null;
  }>;
  teeth?: Array<{ toothCode: string; colorHex?: string }>;
  connections?: ToothConnection[];
  /** `mini` = small thumbnail for lists/tables (tiny cells, at most 2 legend lines). */
  variant?: 'default' | 'mini';
}

const MINI_LEGEND_LIMIT = 2;

export function OrderToothSummary({ items = [], teeth = [], connections = [], variant = 'default' }: OrderToothSummaryProps) {
  const isMini = variant === 'mini';
  const numbering = useAuthStore((state) => state.preferences.toothNumbering);
  const connectionSet = new Set(
    normalizeToothConnections(connections).map((c) => `${c.from}-${c.to}`),
  );
  const orderColors = new Map(teeth.map((tooth) => [tooth.toothCode, tooth.colorHex]));
  const legend = new Map<string, { label: string; color: string; codes: Set<string> }>();
  const assignments = new Map<string, Map<string, string>>();
  const assignedDentitions = new Set<DentitionType>();
  const jawDentures: {
    upper?: { type: 'full-denture' | 'partial-denture'; color: string; label: string; teeth: Set<string> };
    lower?: { type: 'full-denture' | 'partial-denture'; color: string; label: string; teeth: Set<string> };
  } = {};

  for (const item of items) {
    const meta = item.metadata ?? item.metadataJson;
    if (meta?.constructionType === 'full-denture' || meta?.constructionType === 'partial-denture') {
      const nameLower = (meta.groupName || item.titleSnapshot || '').toLowerCase();
      const jaw = meta.jaw || (nameLower.includes('нижн') ? 'lower' : 'upper');
      const color = meta.color || (meta.constructionType === 'full-denture' ? '#9F4074' : '#0D9488');
      const label = localizeDentalLabel(meta.groupName || item.titleSnapshot || 'Протез');
      const dTeeth = new Set<string>(
        Array.isArray(meta.dentureTeeth) && meta.dentureTeeth.length > 0
          ? meta.dentureTeeth.map(String)
          : meta.constructionType === 'partial-denture'
            ? jaw === 'lower'
              ? ['46', '45', '44', '34', '35', '36']
              : ['16', '15', '14', '24', '25', '26']
            : [],
      );
      if (jaw === 'upper' || jaw === 'both') {
        jawDentures.upper = { type: meta.constructionType, color, label, teeth: dTeeth };
      }
      if (jaw === 'lower' || jaw === 'both') {
        jawDentures.lower = { type: meta.constructionType, color, label, teeth: dTeeth };
      }
      legend.set(`denture-${jaw}-${label}`, {
        label,
        color,
        codes: dTeeth.size > 0 ? new Set(Array.from(dTeeth).map((c) => formatToothCode(c, numbering))) : new Set([jaw === 'lower' ? 'НЩ' : 'ВЩ']),
      });
      continue;
    }

    const entries = Array.isArray(meta?.teeth) ? meta.teeth : [];
    const detailedCodes = new Set(entries.map((entry) => entry.toothCode));
    const codes = Array.isArray(item.toothCodes) ? item.toothCodes : [];
    const fallbackCodes = codes.filter((code) => !detailedCodes.has(code));
    const work: WorkAssignment[] = [...entries, ...fallbackCodes.map((toothCode) => ({ toothCode }))];

    for (const { toothCode, workTypeName, roleName, color: toothColor } of work) {
      const tooth = TOOTH_BY_FDI[toothCode];
      if (!tooth) continue;
      const workName = localizeDentalLabel(workTypeName || item.titleSnapshot || 'Робота');
      const label = roleName ? `${workName} · ${localizeDentalLabel(roleName)}` : workName;
      const color = toothColor || meta?.color || item.workItem?.defaultColor || orderColors.get(toothCode) || '#16A34A';
      const key = `${color} ${workName}`;
      const entry = legend.get(key) ?? { label: workName, color, codes: new Set<string>() };
      entry.codes.add(formatToothCode(toothCode, numbering));
      legend.set(key, entry);

      const toothWorks = assignments.get(toothCode) ?? new Map<string, string>();
      toothWorks.set(label, color);
      assignments.set(toothCode, toothWorks);
      assignedDentitions.add(tooth.dentition);
    }
  }

  return (
    <figure aria-label="Зубна формула наряду" className={isMini ? 'order-tooth-summary is-mini' : 'order-tooth-summary'}>
      {dentitions
        .filter(({ dentition }) => assignedDentitions.has(dentition) || (!assignments.size && dentition === 'permanent'))
        .map(({ dentition, rows }) => (
          <div key={dentition} aria-label={dentition === 'permanent' ? 'Постійні зуби' : 'Молочні зуби'} className="order-tooth-jaws">
            {rows.map((row, rowIdx) => {
              const jawDenture = rowIdx === 0 ? jawDentures.upper : jawDentures.lower;
              return (
                <div
                  key={row[0]}
                  className="order-tooth-row"
                  data-denture={jawDenture?.type}
                  style={
                    jawDenture
                      ? {
                          boxShadow: `inset 0 0 0 1px ${jawDenture.color}88`,
                          backgroundColor: `${jawDenture.color}1C`,
                          borderRadius: 4,
                          padding: '1px 2px',
                        }
                      : undefined
                  }
                >
                  {row.map((code, index) => {
                    const works = assignments.get(code);
                    const firstColor = works ? Array.from(works.values())[0] : undefined;
                    const isDentureTooth = Boolean(
                      jawDenture &&
                        !works &&
                        (jawDenture.type === 'full-denture' || jawDenture.teeth.has(code)),
                    );
                    const number = formatToothCode(code, numbering);
                    const cellBg = firstColor || (isDentureTooth ? jawDenture?.color : undefined);
                    const nextCode = row[index + 1];
                    const nextKey = nextCode ? toothConnectionKey(code, nextCode) : null;
                    const linkedToNext = Boolean(nextKey && connectionSet.has(nextKey));
                    return (
                      <span
                        key={code}
                        data-tooth={code}
                        data-assigned={works || isDentureTooth ? '' : undefined}
                        data-midline={index === row.length / 2 ? '' : undefined}
                        data-connected-next={linkedToNext ? '' : undefined}
                        title={
                          works
                            ? `${number}: ${Array.from(works.keys()).join(' / ')}`
                            : isDentureTooth
                              ? `${number}: ${jawDenture?.label}`
                              : undefined
                        }
                        className="order-tooth-cell"
                        style={
                          cellBg
                            ? ({
                                backgroundColor: cellBg,
                                color: contrastTextColor(cellBg),
                                opacity: isDentureTooth && !works ? 0.88 : 1,
                                '--conn-color': cellBg,
                              } as React.CSSProperties)
                            : undefined
                        }
                        aria-hidden="true"
                      >
                        {number}
                      </span>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ))}
      <figcaption className="order-tooth-legend">
        {legend.size > 0
          ? Array.from(legend)
              .slice(0, isMini ? MINI_LEGEND_LIMIT : undefined)
              .map(([key, { label, color, codes }]) => (
              <span key={key} className="order-tooth-work" title={`${label} · ${Array.from(codes).join(', ')}`}>
                <span className="order-tooth-swatch" style={{ backgroundColor: color }} />
                <span className="min-w-0 truncate">
                  {label} · {Array.from(codes).join(', ')}
                </span>
              </span>
            ))
          : 'Без призначених зубів'}
        {isMini && legend.size > MINI_LEGEND_LIMIT && (
          <span className="order-tooth-more">+ ще {legend.size - MINI_LEGEND_LIMIT}</span>
        )}
      </figcaption>
    </figure>
  );
}
