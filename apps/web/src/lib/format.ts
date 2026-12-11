import { CURRENCY_SYMBOLS, type CurrencyCode } from '@dentallab/shared';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMoney(
  value: number | null | undefined,
  currency: string = 'UAH',
): string {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const sym = CURRENCY_SYMBOLS[currency as CurrencyCode] || currency;
  const formatted = new Intl.NumberFormat('uk-UA', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value));
  return `${formatted} ${sym}`;
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toInputDate(date?: string | Date | null): string {
  const d = date ? new Date(date) : new Date();
  return d.toISOString().slice(0, 10);
}

const legacyDentalLabels = new Map([
  ['Металлокерамика', 'Металокераміка'],
  ['Циркониевая коронка', 'Цирконієва коронка'],
  ['Керамическая коронка', 'Керамічна коронка'],
  ['Винир', 'Вінір'],
  ['Опорная коронка', 'Опорна коронка'],
  ['Промежуточная часть (понтик)', 'Проміжна частина (понтик)'],
  ['Другая конструкция', 'Інша конструкція'],
  ['Другая работа', 'Інша робота'],
  ['Другое', 'Інше'],
  ['Одиночная коронка', 'Одиночна коронка'],
  ['Мостовидная конструкция', 'Мостоподібна конструкція'],
  ['Опорный зуб', 'Опорний зуб'],
  ['Промежуточный зуб (понтик)', 'Проміжний зуб (понтик)'],
  ['Конструкция', 'Конструкція'],
]);

export function localizeDentalLabel(label: string): string {
  const suffix = label.match(/ \(зуб \d{2}\)$/)?.[0] || '';
  const name = suffix ? label.slice(0, -suffix.length) : label;
  return (legacyDentalLabels.get(name) || name.replace(/^Мост (?=№\d)/, 'Міст ')) + suffix;
}

export function localizeDentalOptions<T extends { name: string; shortLabel?: string }>(options: T[]): T[] {
  return options.map((option) => ({
    ...option,
    name: localizeDentalLabel(option.name),
    ...(option.shortLabel ? { shortLabel: localizeDentalLabel(option.shortLabel) } : {}),
  }));
}
