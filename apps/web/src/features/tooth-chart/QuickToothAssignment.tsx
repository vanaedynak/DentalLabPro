import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eraser, X } from 'lucide-react';
import { DENTURE_WORKS, type DentureWorkType, type ToothWorkOption } from '@dentallab/shared';
import { Button, Modal } from '@/components/ui/Primitives';
import { DentureIllustration } from './DentureIllustration';

export type QuickBrush = ToothWorkOption | 'erase';

export function QuickWorkPicker({
  options, brush, onChoose, onDenture, onClose, mobileOpen, onMobileClose,
}: {
  options: ToothWorkOption[];
  brush: QuickBrush | null;
  onChoose: (brush: QuickBrush) => void;
  onDenture: (type: DentureWorkType) => void;
  onClose: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}) {
  const choices = (closeAfterPick: boolean) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-1.5">
      {options.map((option) => (
        <Button
          key={option.id}
          variant={brush !== 'erase' && brush?.id === option.id ? 'primary' : 'outline'}
          className="justify-start min-h-11 h-auto py-2 !whitespace-normal text-left"
          aria-pressed={brush !== 'erase' && brush?.id === option.id}
          title={option.name}
          onClick={() => {
            onChoose(option);
            if (closeAfterPick) onMobileClose();
          }}
        >
          <span className="w-2.5 h-2.5 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />
          <span className="text-xs leading-tight">{option.name}</span>
        </Button>
      ))}
      <Button
        variant={brush === 'erase' ? 'primary' : 'outline'}
        className="justify-start min-h-11"
        aria-pressed={brush === 'erase'}
        onClick={() => {
          onChoose('erase');
          if (closeAfterPick) onMobileClose();
        }}
      >
        <Eraser className="w-4 h-4" /> Стерти
      </Button>
      <div className="col-span-full grid gap-1.5 pt-2 border-t border-slate-200 dark:border-white/15">
        {(Object.keys(DENTURE_WORKS) as DentureWorkType[]).map((type) => (
          <Button
            key={type}
            variant="outline"
            className="justify-start min-h-11 !whitespace-normal text-left"
            onClick={() => {
              onDenture(type);
              if (closeAfterPick) onMobileClose();
            }}
          >
            <div className="w-10 shrink-0 [&_img]:w-10 [&_img]:h-8 [&_img]:p-0.5">
              <DentureIllustration type={type} decorative />
            </div>
            <span className="text-xs leading-tight">{DENTURE_WORKS[type].name}</span>
          </Button>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <aside aria-label="Швидке призначення" className="hidden xl:block space-y-2 border-l border-slate-200 dark:border-white/15 pl-3">
        <div className="flex items-center justify-between gap-1">
          <h3 className="text-xs font-bold">Вид роботи</h3>
          <button type="button" aria-label="Закрити швидке призначення" onClick={onClose} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        {choices(false)}
      </aside>
      {mobileOpen && createPortal(
        <Modal title="Швидке призначення" open onClose={onMobileClose} size="sm">
          {choices(true)}
        </Modal>,
        document.body,
      )}
    </>
  );
}

interface Stroke {
  id: number;
  codes: Set<string>;
  x: number;
  y: number;
  moved: boolean;
}

export function ToothBrushSurface({
  enabled, onAssign, children,
}: {
  enabled: boolean;
  onAssign: (codes: string[], isTap: boolean) => void;
  children: (preview: string[]) => React.ReactNode;
}) {
  const active = useRef<Stroke | null>(null);
  const [preview, setPreview] = useState<string[]>([]);
  const toothAt = (element: EventTarget | null) =>
    element instanceof Element ? element.closest('[data-quick-tooth]')?.getAttribute('data-quick-tooth') : null;

  const track = (event: React.PointerEvent<HTMLDivElement>) => {
    const stroke = active.current;
    if (!stroke || event.pointerId !== stroke.id) return;
    const distance = Math.hypot(event.clientX - stroke.x, event.clientY - stroke.y);
    const steps = Math.max(1, Math.ceil(distance / 6));
    const count = stroke.codes.size;
    for (let step = 1; step <= steps; step++) {
      const x = stroke.x + (event.clientX - stroke.x) * step / steps;
      const y = stroke.y + (event.clientY - stroke.y) * step / steps;
      const target = document.elementFromPoint(x, y);
      const code = event.currentTarget.contains(target) ? toothAt(target) : null;
      if (code) stroke.codes.add(code);
    }
    stroke.moved ||= distance > 8 || stroke.codes.size > 1;
    stroke.x = event.clientX;
    stroke.y = event.clientY;
    if (stroke.codes.size !== count) setPreview([...stroke.codes]);
  };

  const reset = (event: React.PointerEvent<HTMLDivElement>) => {
    if (active.current?.id !== event.pointerId) return;
    active.current = null;
    setPreview([]);
  };

  return (
    <div
      className={enabled ? 'quick-tooth-surface min-w-0' : 'min-w-0'}
      onPointerDownCapture={(event) => {
        const code = toothAt(event.target);
        if (!enabled || !code || event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.isPrimary || active.current) return;
        const { pointerId, clientX, clientY } = event;
        active.current = { id: pointerId, codes: new Set([code]), x: clientX, y: clientY, moved: false };
        event.currentTarget.setPointerCapture(pointerId);
        setPreview([code]);
      }}
      onPointerMoveCapture={track}
      onPointerUpCapture={(event) => {
        const stroke = active.current;
        if (!stroke || stroke.id !== event.pointerId) return;
        event.stopPropagation();
        track(event);
        reset(event);
        onAssign([...stroke.codes], !stroke.moved);
      }}
      onPointerCancelCapture={reset}
      onLostPointerCapture={reset}
      onClickCapture={(event) => {
        if (enabled && event.detail > 0 && toothAt(event.target)) event.stopPropagation();
      }}
    >
      {children(preview)}
    </div>
  );
}
