import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Edit3,
  Trash2,
  FolderPlus,
  History,
  UserCheck,
  Wrench,
  Package,
  Search,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDateTime, formatMoney } from '@/lib/format';
import { Badge, Button, Card, Input, Modal, Select } from '@/components/ui/Primitives';
import { toast } from 'sonner';

export const CatalogPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canManage = can(PERMISSIONS.CATALOG_MANAGE);
  const canPrice = can(PERMISSIONS.PRICING_MANAGE);

  const [tab, setTab] = useState<'catalog' | 'doctor_prices' | 'tech_rates' | 'history'>('catalog');
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Modals
  const [catModal, setCatModal] = useState<{ open: boolean; editing: any | null }>({ open: false, editing: null });
  const [catForm, setCatForm] = useState({ name: '', color: '#0D9488' });

  const [workModal, setWorkModal] = useState<{ open: boolean; editing: any | null }>({ open: false, editing: null });
  const [workForm, setWorkForm] = useState({
    categoryId: '',
    code: '',
    name: '',
    unit: 'tooth',
    doctorPrice: '1000',
    technicianPay: '350',
    materialCost: '150',
    estimatedHours: '3',
    defaultColor: '#0D9488',
    description: '',
    priceChangeReason: '',
  });

  const [docOverrideModal, setDocOverrideModal] = useState(false);
  const [docOverrideForm, setDocOverrideForm] = useState({
    doctorId: '',
    workItemId: '',
    customPrice: '',
    discountPct: '',
  });

  const [techOverrideModal, setTechOverrideModal] = useState(false);
  const [techOverrideForm, setTechOverrideForm] = useState({
    memberId: '',
    workItemId: '',
    payType: 'fixed' as 'fixed' | 'percent',
    value: '400',
  });

  const [recipeModal, setRecipeModal] = useState<{ open: boolean; work: any | null }>({ open: false, work: null });
  const [recipeLinks, setRecipeLinks] = useState<Array<{ materialId: string; quantityPerUnit: number }>>([]);

  const { data: categories = [] } = useQuery({
    queryKey: ['catalog'],
    queryFn: () => apiRequest('/catalog'),
  });
  const { data: doctorPrices = [] } = useQuery({
    queryKey: ['doctor-prices'],
    queryFn: () => apiRequest('/catalog/doctor-prices'),
    enabled: tab === 'doctor_prices',
  });
  const { data: techRates = [] } = useQuery({
    queryKey: ['tech-rates'],
    queryFn: () => apiRequest('/catalog/tech-rates'),
    enabled: tab === 'tech_rates',
  });
  const { data: priceHistory = [] } = useQuery({
    queryKey: ['price-history'],
    queryFn: () => apiRequest('/catalog/price-history'),
    enabled: tab === 'history',
  });
  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
    enabled: tab === 'doctor_prices' || docOverrideModal,
  });
  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiRequest('/employees'),
    enabled: tab === 'tech_rates' || techOverrideModal,
  });
  const { data: inventoryData } = useQuery({
    queryKey: ['inventory'],
    queryFn: () => apiRequest('/inventory'),
    enabled: recipeModal.open,
  });

  const allWorks = useMemo(
    () =>
      (categories as any[]).flatMap((c) =>
        (c.workItems || []).map((w: any) => ({ ...w, categoryName: c.name, categoryColor: c.color })),
      ),
    [categories],
  );

  const visibleWorks = useMemo(() => {
    return allWorks.filter((w) => {
      if (selectedCatId !== 'all' && w.categoryId !== selectedCatId) return false;
      if (search.trim()) {
        const s = search.toLowerCase();
        if (!w.name.toLowerCase().includes(s) && !(w.code || '').toLowerCase().includes(s)) {
          return false;
        }
      }
      return true;
    });
  }, [allWorks, selectedCatId, search]);

  const saveCategory = async () => {
    try {
      if (catModal.editing) {
        await apiRequest(`/catalog/categories/${catModal.editing.id}`, { method: 'PATCH', body: catForm });
      } else {
        await apiRequest('/catalog/categories', { method: 'POST', body: catForm });
      }
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setCatModal({ open: false, editing: null });
      toast.success('Категорію збережено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const deleteCategory = async (id: string) => {
    try {
      await apiRequest(`/catalog/categories/${id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      if (selectedCatId === id) setSelectedCatId('all');
      toast.success('Категорію видалено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const openWorkForm = (editing: any | null) => {
    if (editing) {
      setWorkForm({
        categoryId: editing.categoryId,
        code: editing.code || '',
        name: editing.name,
        unit: editing.unit || 'tooth',
        doctorPrice: String(editing.doctorPrice),
        technicianPay: String(editing.technicianPay),
        materialCost: String(editing.materialCost),
        estimatedHours: String(editing.estimatedHours || 2),
        defaultColor: editing.defaultColor || editing.categoryColor || '#0D9488',
        description: editing.description || '',
        priceChangeReason: '',
      });
    } else {
      const targetCatId = selectedCatId !== 'all' ? selectedCatId : categories[0]?.id || '';
      const targetCat = (categories as any[]).find((c) => c.id === targetCatId);
      setWorkForm({
        categoryId: targetCatId,
        code: '',
        name: '',
        unit: 'tooth',
        doctorPrice: '1000',
        technicianPay: '350',
        materialCost: '150',
        estimatedHours: '3',
        defaultColor: targetCat?.color || '#0D9488',
        description: '',
        priceChangeReason: '',
      });
    }
    setWorkModal({ open: true, editing });
  };

  const moveCategoryOrder = async (index: number, dir: -1 | 1) => {
    const list = categories as any[];
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    const a = list[index];
    const b = list[target];
    try {
      await Promise.all([
        apiRequest(`/catalog/categories/${a.id}`, { method: 'PATCH', body: { sortOrder: target } }),
        apiRequest(`/catalog/categories/${b.id}`, { method: 'PATCH', body: { sortOrder: index } }),
      ]);
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const moveWorkOrder = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= visibleWorks.length) return;
    const a = visibleWorks[index];
    const b = visibleWorks[target];
    if (a.categoryId !== b.categoryId) return;
    try {
      await Promise.all([
        apiRequest(`/catalog/works/${a.id}`, { method: 'PATCH', body: { sortOrder: target } }),
        apiRequest(`/catalog/works/${b.id}`, { method: 'PATCH', body: { sortOrder: index } }),
      ]);
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const saveWork = async () => {
    try {
      const payload = {
        ...workForm,
        doctorPrice: Number(workForm.doctorPrice) || 0,
        technicianPay: Number(workForm.technicianPay) || 0,
        materialCost: Number(workForm.materialCost) || 0,
        estimatedHours: Number(workForm.estimatedHours) || 1,
      };
      if (workModal.editing) {
        await apiRequest(`/catalog/works/${workModal.editing.id}`, { method: 'PATCH', body: payload });
      } else {
        await apiRequest('/catalog/works', { method: 'POST', body: payload });
      }
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setWorkModal({ open: false, editing: null });
      toast.success('Роботу збережено у прайсі');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const saveDoctorOverride = async () => {
    try {
      await apiRequest('/catalog/doctor-prices', {
        method: 'PUT',
        body: {
          doctorId: docOverrideForm.doctorId,
          workItemId: docOverrideForm.workItemId,
          customPrice: docOverrideForm.customPrice !== '' ? Number(docOverrideForm.customPrice) : null,
          discountPct: docOverrideForm.discountPct !== '' ? Number(docOverrideForm.discountPct) : null,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['doctor-prices'] });
      setDocOverrideModal(false);
      toast.success('Індивідуальну ціну лікаря збережено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const saveTechOverride = async () => {
    try {
      await apiRequest('/catalog/tech-rates', {
        method: 'PUT',
        body: {
          memberId: techOverrideForm.memberId,
          workItemId: techOverrideForm.workItemId,
          payType: techOverrideForm.payType,
          value: Number(techOverrideForm.value) || 0,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['tech-rates'] });
      setTechOverrideModal(false);
      toast.success('Індивідуальну ставку техніка збережено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const saveRecipe = async () => {
    if (!recipeModal.work) return;
    try {
      await apiRequest(`/inventory/recipes/${recipeModal.work.id}`, {
        method: 'PUT',
        body: { links: recipeLinks },
      });
      queryClient.invalidateQueries({ queryKey: ['catalog'] });
      setRecipeModal({ open: false, work: null });
      toast.success('Норми списання матеріалів оновлено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const liveProfit =
    (Number(workForm.doctorPrice) || 0) -
    (Number(workForm.technicianPay) || 0) -
    (Number(workForm.materialCost) || 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
            Довідник робіт і прайс-лист
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Незалежні ціна для лікаря, оплата техніку та собівартість матеріалів з автоматичним розрахунком прибутку
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && tab === 'catalog' && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setCatForm({ name: '', color: '#0D9488' });
                  setCatModal({ open: true, editing: null });
                }}
              >
                <FolderPlus className="w-4 h-4" /> Категорія
              </Button>
              <Button size="sm" onClick={() => openWorkForm(null)}>
                <Plus className="w-4 h-4" /> Додати роботу
              </Button>
            </>
          )}
          {canPrice && tab === 'doctor_prices' && (
            <Button size="sm" onClick={() => setDocOverrideModal(true)}>
              <Plus className="w-4 h-4" /> Індивідуальна ціна лікаря
            </Button>
          )}
          {canPrice && tab === 'tech_rates' && (
            <Button size="sm" onClick={() => setTechOverrideModal(true)}>
              <Plus className="w-4 h-4" /> Індивідуальна ставка техніка
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 w-fit">
        {[
          { id: 'catalog', label: `Загальний прайс (${allWorks.length})`, icon: Wrench },
          { id: 'doctor_prices', label: 'Прайси лікарів', icon: UserCheck },
          { id: 'tech_rates', label: 'Розцінки техніків', icon: Wrench },
          { id: 'history', label: 'Історія цін', icon: History },
        ].map((tItem) => {
          const Icon = tItem.icon;
          return (
            <button
              key={tItem.id}
              onClick={() => setTab(tItem.id as any)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer',
                tab === tItem.id ? 'accent-bg text-white shadow-xs' : 'text-slate-500 hover:text-slate-900 dark:hover:text-white',
              )}
            >
              <Icon className="w-3.5 h-3.5" /> {tItem.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MAIN CATALOG */}
      {tab === 'catalog' && (
        <div className="grid grid-cols-12 gap-4">
          {/* Categories List */}
          <Card padding="sm" className="col-span-12 lg:col-span-3 space-y-1 h-fit">
            <button
              onClick={() => setSelectedCatId('all')}
              className={cn(
                'w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer',
                selectedCatId === 'all' ? 'accent-soft-bg accent-text' : 'hover:bg-slate-100 dark:hover:bg-slate-800',
              )}
            >
              <span>Усі категорії ({categories.length})</span>
              <span className="tabular-nums">{allWorks.length}</span>
            </button>
            {(categories as any[]).map((c, cIdx) => (
              <div
                key={c.id}
                className={cn(
                  'group flex items-center justify-between px-3 py-2 rounded-xl text-xs cursor-pointer transition',
                  selectedCatId === c.id ? 'accent-soft-bg accent-text font-semibold' : 'hover:bg-slate-100 dark:hover:bg-slate-800',
                )}
                onClick={() => setSelectedCatId(c.id)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                  <span className="truncate">{c.name}</span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <span className="text-[11px] text-slate-400 tabular-nums mr-1">{c.workItems?.length || 0}</span>
                  {canManage && (
                    <>
                      <button
                        title="Вище"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveCategoryOrder(cIdx, -1);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        title="Нижче"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveCategoryOrder(cIdx, 1);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setCatForm({ name: c.name, color: c.color });
                          setCatModal({ open: true, editing: c });
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  {canManage && (c.workItems?.length || 0) === 0 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCategory(c.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 hover:text-rose-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </Card>

          {/* Works Table */}
          <Card padding="none" className="col-span-12 lg:col-span-9 overflow-hidden">
            <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Пошук роботи за назвою або кодом (напр. MK-01, Цирконій)..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200/70 dark:border-slate-800">
                  <tr>
                    <th className="table-cell-density text-left">Робота</th>
                    <th className="table-cell-density text-left">Од.</th>
                    <th className="table-cell-density text-right">Ціна лікарю</th>
                    <th className="table-cell-density text-right">Техніку</th>
                    <th className="table-cell-density text-right">Матеріали</th>
                    <th className="table-cell-density text-right">Прибуток лаб.</th>
                    {canManage && <th className="table-cell-density text-right">Дії</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleWorks.map((w: any, wIdx: number) => (
                    <tr key={w.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="table-cell-density">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: w.defaultColor || w.categoryColor }} />
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {w.code && <span className="font-mono-num text-xs text-slate-400 mr-1.5">{w.code}</span>}
                              {w.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {w.categoryName} • ~{w.estimatedHours} год
                              {w.materialLinks?.length > 0 && ` • Матеріалів у рецепті: ${w.materialLinks.length}`}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="table-cell-density text-xs text-slate-500">{w.unit}</td>
                      <td className="table-cell-density text-right font-bold tabular-nums">
                        {formatMoney(w.doctorPrice, currency)}
                      </td>
                      <td className="table-cell-density text-right font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                        {formatMoney(w.technicianPay, currency)}
                      </td>
                      <td className="table-cell-density text-right tabular-nums text-amber-600 dark:text-amber-400">
                        {formatMoney(w.materialCost, currency)}
                      </td>
                      <td className="table-cell-density text-right font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatMoney(w.labProfit, currency)}
                      </td>
                      {canManage && (
                        <td className="table-cell-density text-right whitespace-nowrap">
                          {selectedCatId !== 'all' && (
                            <>
                              <button
                                title="Підняти вище у панелі"
                                onClick={() => moveWorkOrder(wIdx, -1)}
                                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                title="Опустити нижче у панелі"
                                onClick={() => moveWorkOrder(wIdx, 1)}
                                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            title="Прив’язати матеріали складу"
                            onClick={() => {
                              setRecipeLinks(
                                (w.materialLinks || []).map((ml: any) => ({
                                  materialId: ml.materialId,
                                  quantityPerUnit: ml.quantityPerUnit,
                                })),
                              );
                              setRecipeModal({ open: true, work: w });
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
                          >
                            <Package className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openWorkForm(w)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={async () => {
                              await apiRequest(`/catalog/works/${w.id}`, { method: 'DELETE' });
                              queryClient.invalidateQueries({ queryKey: ['catalog'] });
                              toast.success('Роботу видалено');
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: DOCTOR INDIVIDUAL PRICES */}
      {tab === 'doctor_prices' && (
        <Card padding="none" className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="table-cell-density text-left">Лікар</th>
                <th className="table-cell-density text-left">Робота</th>
                <th className="table-cell-density text-right">Базова ціна</th>
                <th className="table-cell-density text-right">Індивідуальна ціна / Знижка</th>
                <th className="table-cell-density text-right">Дії</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(doctorPrices as any[]).map((dp) => (
                <tr key={dp.id}>
                  <td className="table-cell-density font-semibold">{dp.doctor.fullName}</td>
                  <td className="table-cell-density">{dp.workItem.name}</td>
                  <td className="table-cell-density text-right tabular-nums text-slate-400 line-through">
                    {formatMoney(dp.workItem.doctorPrice, currency)}
                  </td>
                  <td className="table-cell-density text-right font-bold tabular-nums accent-text">
                    {dp.customPrice != null
                      ? formatMoney(dp.customPrice, currency)
                      : `Знижка ${dp.discountPct}%`}
                  </td>
                  <td className="table-cell-density text-right">
                    <button
                      onClick={async () => {
                        await apiRequest(`/catalog/doctor-prices/${dp.id}`, { method: 'DELETE' });
                        queryClient.invalidateQueries({ queryKey: ['doctor-prices'] });
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* TAB 3: TECHNICIAN INDIVIDUAL RATES */}
      {tab === 'tech_rates' && (
        <Card padding="none" className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="table-cell-density text-left">Зубний технік</th>
                <th className="table-cell-density text-left">Робота</th>
                <th className="table-cell-density text-right">Базова оплата</th>
                <th className="table-cell-density text-right">Індивідуальна ставка</th>
                <th className="table-cell-density text-right">Дії</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(techRates as any[]).length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-xs text-slate-400">
                    Індивідуальні ставки техніків ще не задані (діє базовий прайс робіт)
                  </td>
                </tr>
              ) : (
                (techRates as any[]).map((tr) => (
                  <tr key={tr.id}>
                    <td className="table-cell-density font-semibold">{tr.member.user.fullName}</td>
                    <td className="table-cell-density">{tr.workItem.name}</td>
                    <td className="table-cell-density text-right tabular-nums text-slate-400">
                      {formatMoney(tr.workItem.technicianPay, currency)}
                    </td>
                    <td className="table-cell-density text-right font-bold tabular-nums text-blue-600">
                      {tr.payType === 'percent' ? `${tr.value}% від ціни лікаря` : formatMoney(tr.value, currency)}
                    </td>
                    <td className="table-cell-density text-right">
                      <button
                        onClick={async () => {
                          await apiRequest(`/catalog/tech-rates/${tr.id}`, { method: 'DELETE' });
                          queryClient.invalidateQueries({ queryKey: ['tech-rates'] });
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      )}

      {/* TAB 4: PRICE CHANGE HISTORY */}
      {tab === 'history' && (
        <Card padding="none" className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="table-cell-density text-left">Дата</th>
                <th className="table-cell-density text-left">Поле</th>
                <th className="table-cell-density text-right">Було</th>
                <th className="table-cell-density text-right">Стало</th>
                <th className="table-cell-density text-left">Хто змінив</th>
                <th className="table-cell-density text-left">Причина</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(priceHistory as any[]).length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-xs text-slate-400">
                    Змін цін ще не зафіксовано
                  </td>
                </tr>
              ) : (
                (priceHistory as any[]).map((h) => (
                  <tr key={h.id}>
                    <td className="table-cell-density text-xs text-slate-500">{formatDateTime(h.createdAt)}</td>
                    <td className="table-cell-density font-mono-num text-xs">{h.fieldName}</td>
                    <td className="table-cell-density text-right tabular-nums text-slate-400">{formatMoney(h.oldValue, currency)}</td>
                    <td className="table-cell-density text-right font-bold tabular-nums">{formatMoney(h.newValue, currency)}</td>
                    <td className="table-cell-density text-xs">{h.changedBy?.fullName || '—'}</td>
                    <td className="table-cell-density text-xs text-slate-500">{h.reason || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      )}

      {/* Category Modal */}
      <Modal
        open={catModal.open}
        onClose={() => setCatModal({ open: false, editing: null })}
        title={catModal.editing ? 'Редагувати категорію' : 'Нова категорія робіт'}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCatModal({ open: false, editing: null })}>Скасувати</Button>
            <Button onClick={saveCategory}>Зберегти</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Назва категорії *" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">Колір у зубній формулі</label>
            <input type="color" value={catForm.color} onChange={(e) => setCatForm({ ...catForm, color: e.target.value })} className="h-10 w-24 rounded-xl cursor-pointer" />
          </div>
        </div>
      </Modal>

      {/* Work Item Modal */}
      <Modal
        open={workModal.open}
        onClose={() => setWorkModal({ open: false, editing: null })}
        title={workModal.editing ? 'Редагувати роботу в прайсі' : 'Новий вид роботи'}
        subtitle="Ціна лікарю, оплата техніку та матеріали задаються незалежно"
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setWorkModal({ open: false, editing: null })}>Скасувати</Button>
            <Button onClick={saveWork}>Зберегти роботу</Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Select label="Категорія *" value={workForm.categoryId} onChange={(e) => setWorkForm({ ...workForm, categoryId: e.target.value })}>
                {(categories as any[]).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </div>
            <Input label="Код / Артикул" value={workForm.code} onChange={(e) => setWorkForm({ ...workForm, code: e.target.value })} placeholder="MK-01" />
          </div>

          <Input label="Назва роботи *" value={workForm.name} onChange={(e) => setWorkForm({ ...workForm, name: e.target.value })} placeholder="Металокерамічна коронка" />

          <div className="grid grid-cols-3 gap-3 items-end">
            <Select label="Одиниця виміру" value={workForm.unit} onChange={(e) => setWorkForm({ ...workForm, unit: e.target.value })}>
              <option value="tooth">Зуб / Одиниця</option>
              <option value="jaw">Щелепа</option>
              <option value="piece">Штука / Виріб</option>
              <option value="hour">Година</option>
            </Select>
            <Input label="Час виконання (год)" type="number" step="0.5" value={workForm.estimatedHours} onChange={(e) => setWorkForm({ ...workForm, estimatedHours: e.target.value })} />
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">Колір кнопки</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={workForm.defaultColor}
                  onChange={(e) => setWorkForm({ ...workForm, defaultColor: e.target.value })}
                  className="h-10.5 w-14 rounded-xl cursor-pointer border border-slate-200 dark:border-slate-700"
                />
                <span className="text-xs font-mono-num text-slate-400">{workForm.defaultColor}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Input label={`Ціна лікарю (${currency})`} type="number" value={workForm.doctorPrice} onChange={(e) => setWorkForm({ ...workForm, doctorPrice: e.target.value })} />
            <Input label={`Оплата техніку (${currency})`} type="number" value={workForm.technicianPay} onChange={(e) => setWorkForm({ ...workForm, technicianPay: e.target.value })} />
            <Input label={`Матеріали (${currency})`} type="number" value={workForm.materialCost} onChange={(e) => setWorkForm({ ...workForm, materialCost: e.target.value })} />
          </div>

          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              Автоматичний прибуток лабораторії з 1 од.:
            </span>
            <span className="font-display font-extrabold text-base tabular-nums text-emerald-700 dark:text-emerald-300">
              {formatMoney(liveProfit, currency)}
            </span>
          </div>

          {workModal.editing && (
            <Input
              label="Причина зміни ціни (для історії)"
              value={workForm.priceChangeReason}
              onChange={(e) => setWorkForm({ ...workForm, priceChangeReason: e.target.value })}
              placeholder="Оновлення прайсу на 2026 рік"
            />
          )}
        </div>
      </Modal>

      {/* Doctor Price Override Modal */}
      <Modal
        open={docOverrideModal}
        onClose={() => setDocOverrideModal(false)}
        title="Індивідуальна ціна для лікаря"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setDocOverrideModal(false)}>Скасувати</Button>
            <Button onClick={saveDoctorOverride}>Зберегти</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select label="Лікар" value={docOverrideForm.doctorId} onChange={(e) => setDocOverrideForm({ ...docOverrideForm, doctorId: e.target.value })}>
            <option value="">— Оберіть лікаря —</option>
            {(doctors as any[]).map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </Select>
          <Select label="Робота" value={docOverrideForm.workItemId} onChange={(e) => setDocOverrideForm({ ...docOverrideForm, workItemId: e.target.value })}>
            <option value="">— Оберіть роботу —</option>
            {allWorks.map((w: any) => <option key={w.id} value={w.id}>{w.name} ({w.doctorPrice} {currency})</option>)}
          </Select>
          <Input label={`Фіксована ціна (${currency})`} type="number" value={docOverrideForm.customPrice} onChange={(e) => setDocOverrideForm({ ...docOverrideForm, customPrice: e.target.value })} placeholder="Напр. 1900" />
          <Input label="Або знижка (%)" type="number" value={docOverrideForm.discountPct} onChange={(e) => setDocOverrideForm({ ...docOverrideForm, discountPct: e.target.value })} placeholder="Напр. 10" />
        </div>
      </Modal>

      {/* Tech Rate Override Modal */}
      <Modal
        open={techOverrideModal}
        onClose={() => setTechOverrideModal(false)}
        title="Індивідуальна ставка техніка"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setTechOverrideModal(false)}>Скасувати</Button>
            <Button onClick={saveTechOverride}>Зберегти</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select label="Технік" value={techOverrideForm.memberId} onChange={(e) => setTechOverrideForm({ ...techOverrideForm, memberId: e.target.value })}>
            <option value="">— Оберіть співробітника —</option>
            {(employees as any[]).map((e) => <option key={e.id} value={e.id}>{e.user.fullName}</option>)}
          </Select>
          <Select label="Робота" value={techOverrideForm.workItemId} onChange={(e) => setTechOverrideForm({ ...techOverrideForm, workItemId: e.target.value })}>
            <option value="">— Оберіть роботу —</option>
            {allWorks.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
          <Select label="Тип розрахунку" value={techOverrideForm.payType} onChange={(e) => setTechOverrideForm({ ...techOverrideForm, payType: e.target.value as any })}>
            <option value="fixed">Фіксована сума за одиницю ({currency})</option>
            <option value="percent">Відсоток (%) від ціни лікаря</option>
          </Select>
          <Input label="Значення" type="number" value={techOverrideForm.value} onChange={(e) => setTechOverrideForm({ ...techOverrideForm, value: e.target.value })} />
        </div>
      </Modal>

      {/* Work-to-Material Recipe Modal */}
      <Modal
        open={recipeModal.open}
        onClose={() => setRecipeModal({ open: false, work: null })}
        title={`Норма витрат матеріалів: ${recipeModal.work?.name || ''}`}
        subtitle="Ці матеріали автоматично списуватимуться зі складу при створенні нарядів"
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setRecipeModal({ open: false, work: null })}>Скасувати</Button>
            <Button onClick={saveRecipe}>Зберегти норму</Button>
          </>
        }
      >
        <div className="space-y-3">
          {recipeLinks.map((rl, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <select
                value={rl.materialId}
                onChange={(e) =>
                  setRecipeLinks((arr) => arr.map((x, i) => (i === idx ? { ...x, materialId: e.target.value } : x)))
                }
                className="flex-1 h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
              >
                <option value="">— Оберіть матеріал —</option>
                {(inventoryData?.materials || []).map((m: any) => (
                  <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>
                ))}
              </select>
              <input
                type="number"
                step="0.01"
                value={rl.quantityPerUnit}
                onChange={(e) =>
                  setRecipeLinks((arr) =>
                    arr.map((x, i) => (i === idx ? { ...x, quantityPerUnit: Number(e.target.value) } : x)),
                  )
                }
                className="w-24 h-9 px-2 rounded-xl text-xs text-right border border-slate-200 dark:border-slate-700 bg-transparent"
              />
              <button
                onClick={() => setRecipeLinks((arr) => arr.filter((_, i) => i !== idx))}
                className="p-1.5 text-rose-500 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setRecipeLinks((arr) => [...arr, { materialId: '', quantityPerUnit: 1 }])}
          >
            <Plus className="w-3.5 h-3.5" /> Додати матеріал
          </Button>
        </div>
      </Modal>
    </div>
  );
};
