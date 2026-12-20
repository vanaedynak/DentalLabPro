import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { VITA_SHADE_COLORS, type CustomShade } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';

/** Lab-wide custom shades, stored in the laboratory settings. */
export function useCustomShades(): CustomShade[] {
  const { data } = useQuery<any>({
    queryKey: ['settings'],
    queryFn: () => apiRequest('/settings'),
    staleTime: 60_000,
  });
  return Array.isArray(data?.config?.customShades) ? data.config.customShades : [];
}

export function useSaveCustomShades() {
  const queryClient = useQueryClient();
  return async (shades: CustomShade[]) => {
    const res = await apiRequest<{ customShades: CustomShade[] }>('/settings/custom-shades', {
      method: 'PUT',
      body: { shades },
    });
    queryClient.setQueryData(['settings'], (old: any) =>
      old ? { ...old, config: { ...(old.config || {}), customShades: res.customShades } } : old,
    );
    queryClient.invalidateQueries({ queryKey: ['settings'] });
    return res.customShades;
  };
}

export function shadeHex(shade: string | null | undefined, custom: CustomShade[] = []): string | null {
  if (!shade) return null;
  return VITA_SHADE_COLORS[shade] || custom.find((c) => c.name === shade)?.color || null;
}

function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

/**
 * Real VITA shades are pale cream tones that look alike in a list. For badges we keep
 * the hue (so the A/B/C/D families stay recognisable) but deepen saturation and
 * lightness so neighbouring shades are easy to tell apart without opening the order.
 */
export function vividShade(hex: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const [h, s, l] = hexToHsl(hex);
  if (s < 0.08 && l > 0.9) return 'hsl(40 30% 88%)'; // bleach shades: keep them near-white
  const sat = Math.min(0.92, Math.max(0.55, s * 1.25));
  const light = Math.min(0.72, Math.max(0.42, l - 0.14));
  return `hsl(${Math.round(h)} ${Math.round(sat * 100)}% ${Math.round(light * 100)}%)`;
}

export function shadeTextColor(hex: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return '#1E1206';
  const [, , l] = hexToHsl(hex);
  return l < 0.45 ? '#FFFFFF' : '#1E1206';
}

/** Saturated shade chip used in order lists, tables and cards. */
export const ShadeBadge: React.FC<{ shade?: string | null; className?: string; prefix?: string }> = ({
  shade,
  className = '',
  prefix,
}) => {
  const custom = useCustomShades();
  if (!shade) return null;
  const hex = shadeHex(shade, custom) || '#E8C57B';
  const bg = VITA_SHADE_COLORS[shade] ? vividShade(hex) : hex;
  return (
    <span
      title={`Відтінок ${shade}`}
      className={`shade-badge ${className}`}
      style={{ backgroundColor: bg, color: VITA_SHADE_COLORS[shade] ? '#1E1206' : shadeTextColor(hex) }}
    >
      {prefix && <span className="opacity-70 font-semibold">{prefix}</span>}
      {shade}
    </span>
  );
};
