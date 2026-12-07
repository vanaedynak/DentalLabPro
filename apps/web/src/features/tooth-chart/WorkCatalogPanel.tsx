import React, { useMemo, useState } from 'react';
import {
  Search,
  X,
  Plus,
  FolderPlus,
  Check,
  Sparkles,
} from 'lucide-react';
import { cn, formatMoney } from '@/lib/format';
import { Button, Input, Modal, Select } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

export interface CatalogWorkItem {
  id: string;
  categoryId: string;
  code?: string | null;
  name: string;
  unit: string;
  doctorPrice: number;
  technicianPay?: number;
  materialCost?: number;
  defaultColor?: string | null;
  categoryName?: string;
  categoryColor?: string;
}

export interface CatalogCategoryGroup {
  id: string;
  name: string;
  color: string;
  sortOrder?: number;
  workItems: CatalogWorkItem[];
}

const UNIT_LABELS: Record<string, string> = {
  tooth: 'зуб',
  unit: 'од.',
  jaw: 'щелепа',
  piece: 'виріб',
  hour: 'год',
};

const QUICK_COLOR_SWATCHES = [
  '#0D9488',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
  '#D97706',
  '#059669',
  '#4F46E5',
  '#DC2626',
  '#0284C7',
  '#64748B',
];

/**
 * Exocad-principle visual work selector:
 * - Visual category list/chips with custom colors and keyboard indexes
 * - Color-coded tactile work buttons inside each category
 * - 1-click assignment to selected teeth (or jaw/piece work directly)
 * - Quick inline creation of custom categories and works for lab owners
 */
export const WorkCatalogPanel: React.FC<{
  categories: CatalogCategoryGroup[];
  activeCategoryId: string;
  onCategoryChange: (catId: string) => void;
  activeWorkId: string;
  onActiveWorkChange: (workId: string) => void;
  onAssignWork: (work: CatalogWorkItem) => void;
  selectedTeethCount: number;
  currency: string;
  canManageCatalog?: boolean;
  compactMobile?: boolean;
}> = ({
  categories,
  activeCategoryId,
  onCategoryChange,
  activeWorkId,
  onActiveWorkChange,
  onAssignWork,
  selectedTeethCount,
  currency,
  canManageCatalog = false,
  compactMobile = false,
}) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');

  // Inline quick-create modals (add custom category or work without leaving order!)
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catForm, setCatForm] = useState({ name: '', color: '#0D9488' });
  const [workModalOpen, setWorkModalOpen] = useState(false);
  const [workForm, setWorkForm] = useState({
    categoryId: '',
    code: '',
    name: '',
    unit: 'tooth',
    doctorPrice: '1500',
    technicianPay: '500',
    materialCost: '200',
    defaultColor: '#2563EB',
  });

  const allWorks = useMemo(
    () =>
      categories.flatMap((c) =>
        (c.workItems || []).map((w) => ({
          ...w,
          categoryName: c.name,
          categoryColor: c.color,
        })),
      ),
    [categories],
  );

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === activeCategoryId) || categories[0] || null,
    [categories, activeCategoryId],
  );

  const displayedWorks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return allWorks.filter(
        (w) =>
          w.name.toLowerCase().includes(q) ||
          (w.code || '').toLowerCase().includes(q) ||
          (w.categoryName || '').toLowerCase().includes(q),
      );
    }
    if (!activeCategory) return [];
    return (activeCategory.workItems || []).map((w) => ({
      ...w,
      categoryName: activeCategory.name,
      categoryColor: activeCategory.color,
    }));
  }, [search, allWorks, activeCategory]);

  const handleSaveCategory = async () => {
    if (!catForm.name.trim()) return;
    try {
      const created = await apiRequest('/catalog/categories', {
        method: 'POST',
        body: catForm,
      });
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      if (created?.id) onCategoryChange(created.id);
      setCatForm({ name: '', color: '#0D9488' });
      setCatModalOpen(false);
      toast.success('Категорію додано');
    } catch (e: any) {
      toast.error(e.message || 'Помилка створення категорії');
    }
  };

  const handleSaveWork = async () => {
    if (!workForm.name.trim() || !workForm.categoryId) return;
    try {
      const created = await apiRequest('/catalog/works', {
        method: 'POST',
        body: {
          ...workForm,
          doctorPrice: Number(workForm.doctorPrice) || 0,
          technicianPay: Number(workForm.technicianPay) || 0,
          materialCost: Number(workForm.materialCost) || 0,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      if (created?.categoryId) onCategoryChange(created.categoryId);
      if (created?.id) onActiveWorkChange(created.id);
      setWorkModalOpen(false);
      toast.success('Роботу додано в каталог');
    } catch (e: any) {
      toast.error(e.message || 'Помилка створення роботи');
    }
  };

  return (
    <div className="flex flex-col gap-3 min-h-0">
      {/* Header + Search */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Конструкції та роботи
          </div>
          <div className="text-xs text-slate-500 truncate">
            {selectedTeethCount > 0
              ? `Клік призначить на обрані зуби (${selectedTeethCount})`
              : 'Оберіть зуби або клікніть роботу'}
          </div>
        </div>
        {canManageCatalog && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              title="Додати нову категорію"
              className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setWorkForm({
                  categoryId: activeCategory?.id || categories[0]?.id || '',
                  code: '',
                  name: '',
                  unit: 'tooth',
                  doctorPrice: '1500',
                  technicianPay: '500',
                  materialCost: '200',
                  defaultColor: activeCategory?.color || '#2563EB',
                });
                setWorkModalOpen(true);
              }}
              title="Додати власну роботу"
              className="w-8 h-8 rounded-full primary-bg flex items-center justify-center cursor-pointer transition shadow-xs"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Instant Work Search */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Пошук коронки, вініру, протеза..."
          className="w-full h-9.5 pl-8.5 pr-8 rounded-full text-xs font-medium bg-slate-100/90 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 focus:outline-none focus:border-[var(--accent)]"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Category Selector (Horizontal swipeable pills on mobile OR compact color-coded grid on desktop) */}
      {!search.trim() && (
        <div
          className={cn(
            compactMobile
              ? 'flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1'
              : 'flex flex-wrap gap-1.5 max-h-44 overflow-y-auto overscroll-contain pr-0.5',
          )}
        >
          {categories.map((cat, idx) => {
            const isActive = activeCategory?.id === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onCategoryChange(cat.id);
                  if (cat.workItems?.[0]?.id) {
                    onActiveWorkChange(cat.workItems[0].id);
                  }
                }}
                style={
                  isActive
                    ? { backgroundColor: cat.color, borderColor: cat.color, color: '#FFFFFF' }
                    : { borderColor: `${cat.color}45` }
                }
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl font-semibold transition cursor-pointer border shrink-0',
                  compactMobile ? 'px-3 py-2 text-xs min-h-[38px]' : 'px-2.5 py-1.5 text-[11px]',
                  !isActive &&
                    'bg-white dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800',
                )}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: isActive ? '#FFFFFF' : cat.color }}
                />
                <span className="truncate max-w-[155px]">{cat.name}</span>
                {!compactMobile && idx < 9 && (
                  <span
                    className={cn(
                      'text-[9px] font-mono-num px-1 rounded',
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400',
                    )}
                  >
                    {idx + 1}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Colored Work Buttons Grid */}
      <div
        className={cn(
          'grid gap-2 overflow-y-auto overscroll-contain pr-0.5',
          compactMobile ? 'grid-cols-1 sm:grid-cols-2 max-h-[46vh]' : 'grid-cols-1 max-h-[420px]',
        )}
      >
        {displayedWorks.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            У цій категорії поки немає робіт
          </div>
        ) : (
          displayedWorks.map((w, idx) => {
            const btnColor = w.defaultColor || w.categoryColor || '#2563EB';
            const isHighlighted = activeWorkId === w.id;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  onActiveWorkChange(w.id);
                  onAssignWork(w);
                }}
                style={{
                  borderLeftColor: btnColor,
                  backgroundColor: isHighlighted ? `${btnColor}18` : undefined,
                  borderColor: isHighlighted ? btnColor : undefined,
                }}
                className={cn(
                  'group relative w-full text-left rounded-2xl border border-slate-200/85 dark:border-slate-800 border-l-[5px] bg-white dark:bg-slate-900/90 hover:shadow-md active:scale-[0.99] transition cursor-pointer flex items-center justify-between gap-2.5',
                  compactMobile ? 'px-3.5 py-3 min-h-[56px]' : 'px-3 py-2.5',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {w.code && (
                      <span
                        className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded-md text-white shrink-0"
                        style={{ backgroundColor: btnColor }}
                      >
                        {w.code}
                      </span>
                    )}
                    <span className="font-semibold text-xs sm:text-[13px] text-slate-900 dark:text-white leading-snug line-clamp-2">
                      {w.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                    <span>{UNIT_LABELS[w.unit] || w.unit}</span>
                    {search.trim() && w.categoryName && (
                      <span className="truncate">· {w.categoryName}</span>
                    )}
                    {!compactMobile && idx < 9 && (
                      <span className="font-mono-num text-[10px] opacity-65">[{idx + 1}]</span>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0 flex flex-col items-end gap-1">
                  <span className="font-display font-extrabold text-xs sm:text-sm tabular-nums text-slate-900 dark:text-white">
                    {formatMoney(w.doctorPrice, currency)}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold transition',
                      selectedTeethCount > 0
                        ? 'text-white shadow-2xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500',
                    )}
                    style={selectedTeethCount > 0 ? { backgroundColor: btnColor } : undefined}
                  >
                    {selectedTeethCount > 0 ? (
                      <>
                        <Check className="w-2.5 h-2.5" /> Призначити
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-2.5 h-2.5" /> Додати
                      </>
                    )}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Quick Create Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Нова категорія робіт"
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setCatModalOpen(false)}>
              Скасувати
            </Button>
            <Button pill onClick={handleSaveCategory}>
              Створити
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Назва категорії *"
            value={catForm.name}
            onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
            placeholder="Напр. Телескопічні конструкції"
          />
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Колір кнопок</label>
            <div className="flex flex-wrap items-center gap-2">
              {QUICK_COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setCatForm({ ...catForm, color: hex })}
                  style={{ backgroundColor: hex }}
                  className={cn(
                    'w-7 h-7 rounded-full cursor-pointer transition',
                    catForm.color === hex && 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110',
                  )}
                />
              ))}
              <input
                type="color"
                value={catForm.color}
                onChange={(e) => setCatForm({ ...catForm, color: e.target.value })}
                className="w-8 h-8 rounded-lg cursor-pointer"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Quick Create Work Modal */}
      <Modal
        open={workModalOpen}
        onClose={() => setWorkModalOpen(false)}
        title="Додати нову роботу"
        size="md"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setWorkModalOpen(false)}>
              Скасувати
            </Button>
            <Button pill onClick={handleSaveWork}>
              Додати в прайс
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Select
                label="Категорія *"
                value={workForm.categoryId}
                onChange={(e) => setWorkForm({ ...workForm, categoryId: e.target.value })}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <Input
              label="Код"
              value={workForm.code}
              onChange={(e) => setWorkForm({ ...workForm, code: e.target.value })}
              placeholder="TL-01"
            />
          </div>
          <Input
            label="Назва роботи *"
            value={workForm.name}
            onChange={(e) => setWorkForm({ ...workForm, name: e.target.value })}
            placeholder="Напр. Повноанатомічна цирконієва коронка"
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <Select
              label="Одиниця"
              value={workForm.unit}
              onChange={(e) => setWorkForm({ ...workForm, unit: e.target.value })}
            >
              <option value="tooth">Зуб</option>
              <option value="jaw">Щелепа</option>
              <option value="piece">Виріб</option>
              <option value="hour">Година</option>
            </Select>
            <Input
              label={`Ціна (${currency})`}
              type="number"
              value={workForm.doctorPrice}
              onChange={(e) => setWorkForm({ ...workForm, doctorPrice: e.target.value })}
            />
            <Input
              label={`Техніку (${currency})`}
              type="number"
              value={workForm.technicianPay}
              onChange={(e) => setWorkForm({ ...workForm, technicianPay: e.target.value })}
            />
            <Input
              label={`Матер. (${currency})`}
              type="number"
              value={workForm.materialCost}
              onChange={(e) => setWorkForm({ ...workForm, materialCost: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Колір кнопки роботи</label>
            <div className="flex flex-wrap items-center gap-2">
              {QUICK_COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setWorkForm({ ...workForm, defaultColor: hex })}
                  style={{ backgroundColor: hex }}
                  className={cn(
                    'w-6.5 h-6.5 rounded-full cursor-pointer transition',
                    workForm.defaultColor === hex &&
                      'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110',
                  )}
                />
              ))}
              <input
                type="color"
                value={workForm.defaultColor}
                onChange={(e) => setWorkForm({ ...workForm, defaultColor: e.target.value })}
                className="w-8 h-8 rounded-lg cursor-pointer"
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
