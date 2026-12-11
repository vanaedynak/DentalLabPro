import React from 'react';
import { formatToothCode } from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import type { ToothVisualInfo } from './DentalChart';

const rows = [
  ['18', '17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27', '28'],
  ['48', '47', '46', '45', '44', '43', '42', '41', '31', '32', '33', '34', '35', '36', '37', '38'],
];
const primaryRows = [
  ['55', '54', '53', '52', '51', '61', '62', '63', '64', '65'],
  ['85', '84', '83', '82', '81', '71', '72', '73', '74', '75'],
];

export function OrderToothSummary({ assignments }: { assignments: Record<string, ToothVisualInfo> }) {
  const numbering = useAuthStore((state) => state.preferences.toothNumbering);
  const assignedCodes = Object.keys(assignments);
  if (!assignedCodes.length) return null;

  const dentitions = [
    ...(assignedCodes.some((code) => Number(code) < 50) ? [{ label: 'Постійні зуби', rows }] : []),
    ...(assignedCodes.some((code) => Number(code) >= 50) ? [{ label: 'Молочні зуби', rows: primaryRows }] : []),
  ];
  const legend = new Map<string, { info: ToothVisualInfo; codes: string[] }>();
  for (const [code, info] of Object.entries(assignments)) {
    const key = `${info.color} ${info.workLabel}`;
    const entry = legend.get(key) || { info, codes: [] };
    entry.codes.push(formatToothCode(code, numbering));
    legend.set(key, entry);
  }

  return (
    <figure aria-label="Зубна формула наряду" className="space-y-2">
      {dentitions.map(({ label, rows }) => (
        <div key={label} aria-label={label} className="space-y-1">
          {rows.map((row) => (
            <div key={row[0]} className="flex gap-0.5">
              {row.map((code, index) => {
                const info = assignments[code];
                const number = formatToothCode(code, numbering);
                const name = info?.workLabel ? `${number} · ${info.workLabel}` : number;
                return (
                  <span
                    key={code}
                    title={name}
                    aria-label={name}
                    className="flex-1 min-w-0 rounded h-5 grid place-items-center text-[9px] font-semibold tabular-nums bg-slate-100 dark:bg-white/10"
                    style={{
                      borderBottom: info ? `3px solid ${info.color}` : undefined,
                      backgroundColor: info ? `${info.color}25` : undefined,
                      marginInlineStart: index === row.length / 2 ? 3 : undefined,
                    }}
                  >
                    {number}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      ))}
      <figcaption className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
        {Array.from(legend.entries(), ([key, { info, codes }]) => (
          <span key={key} className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: info.color }} />
            {info.workLabel} · {codes.join(', ')}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
