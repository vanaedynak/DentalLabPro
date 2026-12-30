import React, { useEffect, useState } from 'react';
import { useAuthStore } from '@/store/auth';
import { resolveAssetUrl } from '@/lib/api';
import { cn } from '@/lib/format';

/**
 * Renders the active laboratory's custom uploaded logo (preserving aspect ratio),
 * or falls back cleanly to the default D.A. Lab "DA" badge when no logo is set.
 */
export const LabBrandMark: React.FC<{
  size?: 'xs' | 'sm' | 'md' | 'lg';
  shape?: 'rounded' | 'circle';
  className?: string;
  /** When true, renders nothing unless a custom logo is configured. */
  onlyCustom?: boolean;
}> = ({ size = 'md', shape = 'rounded', className, onlyCustom = false }) => {
  const activeLaboratory = useAuthStore((s) => s.activeLaboratory);
  const logoSrc = resolveAssetUrl(activeLaboratory?.logoUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoSrc]);

  const sizeClass = {
    xs: 'w-7 h-7 text-[10px]',
    sm: 'w-8.5 h-8.5 text-xs',
    md: 'w-9.5 h-9.5 text-sm',
    lg: 'w-11 h-11 text-xs',
  }[size];

  const radiusClass = shape === 'circle' ? 'rounded-full' : 'rounded-2xl';

  if (logoSrc && !imgFailed) {
    return (
      <div
        className={cn(
          sizeClass,
          shape === 'circle' ? 'rounded-xl' : 'rounded-2xl',
          'overflow-hidden flex items-center justify-center shrink-0 bg-white/95 dark:bg-slate-900/90 border border-slate-200/75 dark:border-white/15 shadow-sm p-0.5',
          className,
        )}
      >
        <img
          src={logoSrc}
          alt={activeLaboratory?.name || 'D.A. Lab'}
          draggable={false}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain select-none"
        />
      </div>
    );
  }

  if (onlyCustom) return null;

  return (
    <div
      className={cn(
        sizeClass,
        radiusClass,
        'primary-bg flex items-center justify-center font-display font-extrabold shadow-sm shrink-0',
        className,
      )}
    >
      DA
    </div>
  );
};
