import type React from 'react';
import {
  ClipboardList,
  BookOpen,
  Stethoscope,
  Users,
  FileText,
  ShieldCheck,
  Settings,
  Palette,
  Plus,
  LayoutGrid,
  Star,
  Bookmark,
  Sparkles,
  Layers,
  Wrench,
  Globe,
  Folder,
  CheckCircle2,
  Clock,
  Paintbrush,
} from 'lucide-react';

export const NAV_ICON_OPTIONS: Array<{
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'ClipboardList', label: 'Наряди', icon: ClipboardList },
  { key: 'Plus', label: 'Новий', icon: Plus },
  { key: 'Stethoscope', label: 'Лікарі', icon: Stethoscope },
  { key: 'Users', label: 'Персонал', icon: Users },
  { key: 'BookOpen', label: 'Каталог', icon: BookOpen },
  { key: 'Paintbrush', label: 'Кольори', icon: Paintbrush },
  { key: 'Palette', label: 'Оформлення', icon: Palette },
  { key: 'FileText', label: 'Документи', icon: FileText },
  { key: 'ShieldCheck', label: 'Журнал', icon: ShieldCheck },
  { key: 'Settings', label: 'Налаштування', icon: Settings },
  { key: 'LayoutGrid', label: 'Меню', icon: LayoutGrid },
  { key: 'Star', label: 'Обране', icon: Star },
  { key: 'Bookmark', label: 'Закладка', icon: Bookmark },
  { key: 'Sparkles', label: 'Швидко', icon: Sparkles },
  { key: 'Layers', label: 'Конструкції', icon: Layers },
  { key: 'Wrench', label: 'Інструменти', icon: Wrench },
  { key: 'CheckCircle2', label: 'Готові', icon: CheckCircle2 },
  { key: 'Clock', label: 'Терміни', icon: Clock },
  { key: 'Folder', label: 'Папка', icon: Folder },
  { key: 'Globe', label: 'Посилання', icon: Globe },
];

const ICON_MAP = new Map(NAV_ICON_OPTIONS.map((item) => [item.key, item.icon]));

export function getNavIcon(key?: string): React.ComponentType<{ className?: string }> {
  return (key && ICON_MAP.get(key)) || Star;
}
