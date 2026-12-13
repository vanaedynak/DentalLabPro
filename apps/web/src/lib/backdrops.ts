import { useSyncExternalStore } from 'react';

/**
 * Background themes: a full palette (buttons, cards, panels) plus the backdrop drawn
 * behind the whole interface. Gradients are pure CSS; nature themes draw a light SVG
 * scene (see AppBackdrop) so nothing heavy has to be downloaded.
 */
export interface BackdropTheme {
  id: string;
  name: string;
  kind: 'gradient' | 'nature';
  /** The mode the palette was designed for. */
  theme: 'light' | 'dark';
  /** CSS background of the base layer. */
  background: string;
  primaryColor: string;
  accentColor: string;
  buttonColor: string;
  backgroundColor: string;
  cardColor: string;
  sidebarColor: string;
  borderRadius: number;
  /** Default dimming for this theme, in %. */
  dim: number;
  description?: string;
}

const g = (
  id: string,
  name: string,
  theme: 'light' | 'dark',
  stops: string,
  palette: Pick<BackdropTheme, 'primaryColor' | 'accentColor' | 'buttonColor' | 'backgroundColor' | 'cardColor' | 'sidebarColor'>,
): BackdropTheme => ({
  id,
  name,
  kind: 'gradient',
  theme,
  background: stops,
  borderRadius: 20,
  dim: 0,
  ...palette,
});

export const GRADIENT_THEMES: BackdropTheme[] = [
  g('g-ocean', 'Глибокий океан', 'dark',
    'radial-gradient(120% 90% at 85% 0%, #1AA0C9 0%, transparent 55%), radial-gradient(90% 80% at 0% 100%, #0E4C7A 0%, transparent 60%), linear-gradient(160deg, #0A1A33 0%, #0B2A52 55%, #08304F 100%)',
    { primaryColor: '#7DD3FC', accentColor: '#38BDF8', buttonColor: '#0EA5E9', backgroundColor: '#0A1A33', cardColor: '#0F2440', sidebarColor: '#0B1B33' }),
  g('g-amethyst', 'Аметист', 'dark',
    'radial-gradient(110% 90% at 100% 0%, #6D3FD1 0%, transparent 55%), radial-gradient(100% 80% at 0% 100%, #2B3A8F 0%, transparent 60%), linear-gradient(160deg, #150B2B 0%, #2A1652 60%, #1B1D52 100%)',
    { primaryColor: '#C4B5FD', accentColor: '#A78BFA', buttonColor: '#8B5CF6', backgroundColor: '#150B2B', cardColor: '#211539', sidebarColor: '#1A1031' }),
  g('g-emerald', 'Смарагд', 'dark',
    'radial-gradient(110% 90% at 90% 0%, #10B981 0%, transparent 50%), radial-gradient(100% 80% at 0% 100%, #065F46 0%, transparent 60%), linear-gradient(160deg, #03201A 0%, #064034 60%, #04302A 100%)',
    { primaryColor: '#6EE7B7', accentColor: '#34D399', buttonColor: '#10B981', backgroundColor: '#03201A', cardColor: '#0A2E26', sidebarColor: '#06261F' }),
  g('g-graphite', 'Графіт', 'dark',
    'radial-gradient(100% 80% at 80% 0%, #4B5262 0%, transparent 55%), linear-gradient(160deg, #0F1115 0%, #1C2027 55%, #2A2F39 100%)',
    { primaryColor: '#E2E8F0', accentColor: '#CBD5E1', buttonColor: '#E2E8F0', backgroundColor: '#121418', cardColor: '#1C1F25', sidebarColor: '#16181D' }),
  g('g-turquoise', 'Бірюза', 'dark',
    'radial-gradient(110% 90% at 85% 0%, #14B8A6 0%, transparent 55%), radial-gradient(90% 80% at 0% 100%, #0B6E73 0%, transparent 60%), linear-gradient(160deg, #042F33 0%, #064A4F 60%, #053B40 100%)',
    { primaryColor: '#99F6E4', accentColor: '#2DD4BF', buttonColor: '#14B8A6', backgroundColor: '#042F33', cardColor: '#093C40', sidebarColor: '#063438' }),
  g('g-midnight-gold', 'Преміум ніч', 'dark',
    'radial-gradient(80% 60% at 100% 0%, rgba(233,185,73,.28) 0%, transparent 60%), radial-gradient(90% 70% at 0% 100%, #2A2440 0%, transparent 65%), linear-gradient(165deg, #07080D 0%, #121626 60%, #1A1830 100%)',
    { primaryColor: '#F5D489', accentColor: '#E9B949', buttonColor: '#E9B949', backgroundColor: '#0A0B12', cardColor: '#151826', sidebarColor: '#10121C' }),
  g('g-aurora', 'Аврора', 'dark',
    'radial-gradient(70% 60% at 15% 10%, rgba(45,212,191,.55) 0%, transparent 60%), radial-gradient(70% 60% at 85% 20%, rgba(139,92,246,.55) 0%, transparent 60%), radial-gradient(80% 60% at 60% 100%, rgba(236,72,153,.4) 0%, transparent 60%), linear-gradient(170deg, #061B2A 0%, #0B1630 100%)',
    { primaryColor: '#99F6E4', accentColor: '#5EEAD4', buttonColor: '#14B8A6', backgroundColor: '#071A2A', cardColor: '#0E2236', sidebarColor: '#0A1C2E' }),
  g('g-cosmos', 'Космос', 'dark',
    'radial-gradient(60% 50% at 80% 15%, rgba(244,114,182,.45) 0%, transparent 60%), radial-gradient(80% 70% at 10% 90%, rgba(87,28,110,.9) 0%, transparent 65%), linear-gradient(160deg, #0A0718 0%, #1C0B36 60%, #2A0E4A 100%)',
    { primaryColor: '#F9A8D4', accentColor: '#F472B6', buttonColor: '#EC4899', backgroundColor: '#0D0A1D', cardColor: '#1A1130', sidebarColor: '#140D27' }),
  g('g-ember', 'Жар', 'dark',
    'radial-gradient(90% 70% at 90% 0%, rgba(251,146,60,.55) 0%, transparent 55%), radial-gradient(90% 70% at 0% 100%, #4A1515 0%, transparent 65%), linear-gradient(160deg, #160A0A 0%, #2E1010 60%, #3A1610 100%)',
    { primaryColor: '#FDBA74', accentColor: '#FB923C', buttonColor: '#F97316', backgroundColor: '#170B0B', cardColor: '#261313', sidebarColor: '#1E0F0F' }),
  g('g-sky', 'Небо', 'light',
    'radial-gradient(90% 70% at 100% 0%, #C7D2FE 0%, transparent 60%), radial-gradient(90% 70% at 0% 100%, #BAE6FD 0%, transparent 60%), linear-gradient(160deg, #EFF6FF 0%, #E0F2FE 50%, #EEF2FF 100%)',
    { primaryColor: '#1E3A8A', accentColor: '#2563EB', buttonColor: '#2563EB', backgroundColor: '#EEF5FF', cardColor: '#FFFFFF', sidebarColor: '#F5F9FF' }),
  g('g-peach', 'Персик', 'light',
    'radial-gradient(90% 70% at 100% 0%, #FECDD3 0%, transparent 60%), radial-gradient(90% 70% at 0% 100%, #FED7AA 0%, transparent 60%), linear-gradient(160deg, #FFF7ED 0%, #FFF1F2 55%, #FDF2F8 100%)',
    { primaryColor: '#9F1239', accentColor: '#E11D48', buttonColor: '#F43F5E', backgroundColor: '#FFF5F2', cardColor: '#FFFFFF', sidebarColor: '#FFF8F6' }),
  g('g-mint', 'М’ята', 'light',
    'radial-gradient(90% 70% at 100% 0%, #99F6E4 0%, transparent 60%), radial-gradient(90% 70% at 0% 100%, #BBF7D0 0%, transparent 60%), linear-gradient(160deg, #F0FDF4 0%, #ECFEFF 60%, #F0FDFA 100%)',
    { primaryColor: '#115E59', accentColor: '#0D9488', buttonColor: '#0D9488', backgroundColor: '#EFFBF7', cardColor: '#FFFFFF', sidebarColor: '#F4FCF9' }),
  g('g-lavender', 'Лавандовий туман', 'light',
    'radial-gradient(90% 70% at 100% 0%, #DDD6FE 0%, transparent 60%), radial-gradient(90% 70% at 0% 100%, #FBCFE8 0%, transparent 60%), linear-gradient(160deg, #F5F3FF 0%, #FAF5FF 55%, #FDF2F8 100%)',
    { primaryColor: '#4C1D95', accentColor: '#7C3AED', buttonColor: '#7C3AED', backgroundColor: '#F6F3FE', cardColor: '#FFFFFF', sidebarColor: '#FAF8FF' }),
  g('g-sand', 'Пісок', 'light',
    'radial-gradient(90% 70% at 100% 0%, #FDE68A 0%, transparent 55%), radial-gradient(90% 70% at 0% 100%, #E7D3B5 0%, transparent 60%), linear-gradient(160deg, #FBF7F0 0%, #F6EEDF 60%, #F1E6D3 100%)',
    { primaryColor: '#78350F', accentColor: '#B45309', buttonColor: '#B45309', backgroundColor: '#FAF5EC', cardColor: '#FFFDF8', sidebarColor: '#FCF8F1' }),
  g('g-iris', 'Ірис', 'light',
    'radial-gradient(80% 60% at 0% 0%, #C7D2FE 0%, transparent 60%), radial-gradient(80% 60% at 100% 30%, #F5D0FE 0%, transparent 60%), radial-gradient(80% 60% at 40% 100%, #A5F3FC 0%, transparent 60%), linear-gradient(160deg, #F5F7FF 0%, #FBF5FF 100%)',
    { primaryColor: '#312E81', accentColor: '#4F46E5', buttonColor: '#4F46E5', backgroundColor: '#F4F5FF', cardColor: '#FFFFFF', sidebarColor: '#F8F8FF' }),
];

const n = (theme: Omit<BackdropTheme, 'kind' | 'borderRadius'> & { borderRadius?: number }): BackdropTheme => ({
  kind: 'nature',
  borderRadius: 20,
  ...theme,
});

export const NATURE_THEMES: BackdropTheme[] = [
  n({
    id: 'n-garden', name: 'Зелений сад', theme: 'light', dim: 12,
    description: 'Листя та сад, зелені кнопки',
    background: 'linear-gradient(180deg, #E8F6E4 0%, #D7EFCF 55%, #BFE3B0 100%)',
    primaryColor: '#14532D', accentColor: '#16A34A', buttonColor: '#16A34A',
    backgroundColor: '#EEF7EA', cardColor: '#FFFFFF', sidebarColor: '#F5FBF2',
  }),
  n({
    id: 'n-autumn', name: 'Осінь', theme: 'light', dim: 12,
    description: 'Осінній парк, помаранчеві кнопки',
    background: 'linear-gradient(180deg, #FDE7C8 0%, #F9CF9C 50%, #E9A56B 100%)',
    primaryColor: '#7C2D12', accentColor: '#EA580C', buttonColor: '#EA580C',
    backgroundColor: '#FCF2E6', cardColor: '#FFFBF5', sidebarColor: '#FFF7EE',
  }),
  n({
    id: 'n-sakura', name: 'Сакура', theme: 'light', dim: 10,
    description: 'Квітучі гілки й пелюстки',
    background: 'linear-gradient(180deg, #FFF1F5 0%, #FDE2EC 55%, #F8D3E2 100%)',
    primaryColor: '#831843', accentColor: '#DB2777', buttonColor: '#DB2777',
    backgroundColor: '#FDF2F6', cardColor: '#FFFFFF', sidebarColor: '#FFF7FA',
  }),
  n({
    id: 'n-sea', name: 'Морський бриз', theme: 'light', dim: 10,
    description: 'Море, хвилі та чайки',
    background: 'linear-gradient(180deg, #E0F2FE 0%, #CDEBFA 45%, #9AD3EE 100%)',
    primaryColor: '#0C4A6E', accentColor: '#0284C7', buttonColor: '#0284C7',
    backgroundColor: '#EDF7FC', cardColor: '#FFFFFF', sidebarColor: '#F4FAFE',
  }),
  n({
    id: 'n-mountains', name: 'Гірський світанок', theme: 'light', dim: 10,
    description: 'Гори, світанок і хмари',
    background: 'linear-gradient(180deg, #FBD5D5 0%, #E9D5FF 45%, #C7D2FE 100%)',
    primaryColor: '#312E81', accentColor: '#6366F1', buttonColor: '#6366F1',
    backgroundColor: '#F4F2FB', cardColor: '#FFFFFF', sidebarColor: '#F9F8FE',
  }),
  n({
    id: 'n-forest-night', name: 'Нічний ліс', theme: 'dark', dim: 15,
    description: 'Ялини, місяць і світлячки',
    background: 'linear-gradient(180deg, #0B1A2B 0%, #0C2228 55%, #0A1F17 100%)',
    primaryColor: '#86EFAC', accentColor: '#4ADE80', buttonColor: '#22C55E',
    backgroundColor: '#08150F', cardColor: '#0F2019', sidebarColor: '#0B1A14',
  }),
];

export const ALL_BACKDROP_THEMES = [...GRADIENT_THEMES, ...NATURE_THEMES];

export function findBackdropTheme(id?: string | null): BackdropTheme | undefined {
  if (!id) return undefined;
  return ALL_BACKDROP_THEMES.find((theme) => theme.id === id);
}

/* ------------------------------------------------------------------ */
/* Custom background image: compressed and kept on this device only. */
/* ------------------------------------------------------------------ */

const CUSTOM_KEY = 'dl_custom_backdrop_v1';
const CHANGE_EVENT = 'dl-custom-backdrop-change';
const MAX_SIDE = 1920;
const TARGET_BYTES = 1_200_000; // ~1.2 MB data URL keeps localStorage and rendering light

function readCustom(): string | null {
  try {
    return localStorage.getItem(CUSTOM_KEY);
  } catch {
    return null;
  }
}

export function useCustomBackdrop(): string | null {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener(CHANGE_EVENT, onChange);
      window.addEventListener('storage', onChange);
      return () => {
        window.removeEventListener(CHANGE_EVENT, onChange);
        window.removeEventListener('storage', onChange);
      };
    },
    readCustom,
    () => null,
  );
}

export function clearCustomBackdrop() {
  try {
    localStorage.removeItem(CUSTOM_KEY);
  } catch {}
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

async function loadBitmap(file: File): Promise<{ source: CanvasImageSource; width: number; height: number }> {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      // fall through to <img> decoding (e.g. older Safari with HEIC-converted files)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode'));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Downscales to ≤1920px, re-encodes (WebP, JPEG fallback) and stores the image on this device. */
export async function saveCustomBackdrop(file: File): Promise<void> {
  if (!file.type.startsWith('image/')) throw new Error('Оберіть файл зображення (JPG, PNG, WebP)');
  if (file.size > 30 * 1024 * 1024) throw new Error('Файл завеликий (максимум 30 МБ)');

  const { source, width, height } = await loadBitmap(file);
  if (!width || !height) throw new Error('Не вдалося прочитати зображення');
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Браузер не підтримує обробку зображень');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if ('close' in (source as ImageBitmap)) (source as ImageBitmap).close?.();

  let quality = 0.82;
  const encode = () => {
    const webp = canvas.toDataURL('image/webp', quality);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality);
  };
  let dataUrl = encode();
  while (dataUrl.length > TARGET_BYTES && quality > 0.4) {
    quality -= 0.12;
    dataUrl = encode();
  }

  try {
    localStorage.setItem(CUSTOM_KEY, dataUrl);
  } catch {
    throw new Error('Недостатньо місця в браузері для збереження фону');
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
