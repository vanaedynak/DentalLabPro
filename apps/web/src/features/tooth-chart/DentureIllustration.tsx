import React from 'react';
import { DENTURE_WORKS, isDentureWorkType } from '@dentallab/shared';
import partialDenture from './assets/partial-denture.webp';
import fullDenture from './assets/full-denture.webp';

const illustrations = {
  'partial-denture': partialDenture,
  'full-denture': fullDenture,
};

export function DentureIllustration({ type, decorative = false }: { type?: string; decorative?: boolean }) {
  if (!isDentureWorkType(type)) return null;

  return (
    <img
      src={illustrations[type]}
      alt={decorative ? '' : DENTURE_WORKS[type].name}
      className="h-16 w-28 object-contain rounded-lg bg-slate-100 dark:bg-white/10 p-1.5"
    />
  );
}
