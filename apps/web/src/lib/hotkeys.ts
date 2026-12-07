import { DEFAULT_HOTKEYS, type HotkeyAction, type HotkeyMap } from '@dentallab/shared';

/**
 * Normalizes a KeyboardEvent into a portable, human-readable shortcut string,
 * e.g. "Ctrl+S", "Alt+C", "ArrowRight", "Space", "Delete", "F1", "[".
 */
export function eventToHotkeyString(e: KeyboardEvent): string | null {
  const key = e.key;
  if (key === 'Control' || key === 'Shift' || key === 'Alt' || key === 'Meta') {
    return null;
  }

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey && key.length > 1) parts.push('Shift');

  let normalizedKey = key;
  if (key === ' ') normalizedKey = 'Space';
  else if (key === 'Esc') normalizedKey = 'Escape';
  else if (key === 'Del') normalizedKey = 'Delete';
  else if (key.length === 1) {
    // Support Cyrillic keyboard layouts seamlessly via e.code when modifiers are pressed
    if ((e.ctrlKey || e.metaKey || e.altKey) && e.code?.startsWith('Key')) {
      normalizedKey = e.code.slice(3).toUpperCase();
    } else if (e.code === 'BracketLeft') {
      normalizedKey = '[';
    } else if (e.code === 'BracketRight') {
      normalizedKey = ']';
    } else {
      normalizedKey = key.toUpperCase();
    }
  }

  parts.push(normalizedKey);
  return parts.join('+');
}

export function normalizeHotkeyCombo(combo: string): string {
  return (combo || '')
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const low = p.toLowerCase();
      if (low === 'ctrl' || low === 'control' || low === 'cmd' || low === 'meta') return 'Ctrl';
      if (low === 'alt' || low === 'option') return 'Alt';
      if (low === 'shift') return 'Shift';
      if (low === 'space' || low === ' ') return 'Space';
      if (low === 'esc' || low === 'escape') return 'Escape';
      if (low === 'del' || low === 'delete') return 'Delete';
      if (p.length === 1) return p.toUpperCase();
      return p;
    })
    .join('+');
}

export function matchesHotkey(e: KeyboardEvent, expectedCombo: string | undefined): boolean {
  if (!expectedCombo) return false;
  const pressed = eventToHotkeyString(e);
  if (!pressed) return false;
  return normalizeHotkeyCombo(pressed) === normalizeHotkeyCombo(expectedCombo);
}

export function mergeHotkeys(custom?: Partial<HotkeyMap> | null): HotkeyMap {
  return {
    ...DEFAULT_HOTKEYS,
    ...(custom || {}),
  };
}

export function formatHotkeyLabel(combo: string): string {
  if (!combo) return '—';
  return combo
    .replace('ArrowLeft', '←')
    .replace('ArrowRight', '→')
    .replace('ArrowUp', '↑')
    .replace('ArrowDown', '↓')
    .replace('Space', 'Пробіл')
    .replace('Escape', 'Esc')
    .replace('Delete', 'Del');
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

export function findHotkeyAction(
  e: KeyboardEvent,
  hotkeys: HotkeyMap,
): HotkeyAction | null {
  const pressed = eventToHotkeyString(e);
  if (!pressed) return null;
  const normPressed = normalizeHotkeyCombo(pressed);
  for (const [action, combo] of Object.entries(hotkeys) as Array<[HotkeyAction, string]>) {
    if (combo && normalizeHotkeyCombo(combo) === normPressed) {
      return action;
    }
  }
  return null;
}
