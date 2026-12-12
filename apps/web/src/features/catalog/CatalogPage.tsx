import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Edit3,
  Trash2,
  ArrowUp,
  ArrowDown,
  Layers,
  GitBranch,
  RotateCcw,
  Sparkles,
  Check,
} from 'lucide-react';
import {
  BRIDGE_COLOR_PALETTE,
  DEFAULT_BRIDGE_ROLES,
  DENTURE_WORKS,
  DEFAULT_CONSTRUCTION_TYPES,
  DEFAULT_TOOTH_WORK_OPTIONS,
  PERMISSIONS,
  type BridgeRoleOption,
  type ConstructionTypeOption,
  type ToothWorkOption,
} from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, localizeDentalOptions } from '@/lib/format';
import { Badge, Button, Card, Input, Modal, Select } from '@/components/ui/Primitives';
import { DentureIllustration } from '@/features/tooth-chart/DentureIllustration';
import { CustomToothColorsManager } from '@/features/tooth-chart/ToothColorsPage';
import { toast } from 'sonner';

export const CatalogPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { can, setSession } = useAuthStore();
  const canManage = can(PERMISSIONS.CATALOG_MANAGE) || can(PERMISSIONS.SETTINGS_MANAGE_LAB);

  const [tab, setTab] = useState<'works' | 'constructions' | 'colors'>('works');
  const [saving, setSaving] = useState(false);

  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest('/settings'),
  });

  const [workOptions, setWorkOptions] = useState<ToothWorkOption[]>(DEFAULT_TOOTH_WORK_OPTIONS);
  const [constructionTypes, setConstructionTypes] = useState<ConstructionTypeOption[]>(
    DEFAULT_CONSTRUCTION_TYPES,
  );
  const [bridgeRoles, setBridgeRoles] = useState<BridgeRoleOption[]>(DEFAULT_BRIDGE_ROLES);

  // Modals
  const [workModal, setWorkModal] = useState<{ open: boolean; editing: ToothWorkOption | null }>({
    open: false,
    editing: null,
  });
  const [workForm, setWorkForm] = useState({
    name: '',
    shortLabel: '',
    color: '#16A34A',
    defaultConstructionType: 'single' as 'single' | 'bridge' | 'other',
    defaultRole: 'none' as 'none' | 'abutment' | 'pontic',
  });

  const [ctModal, setCtModal] = useState<{ open: boolean; editing: ConstructionTypeOption | null }>({
    open: false,
    editing: null,
  });
  const [ctForm, setCtForm] = useState({ name: '', code: 'other' });

  const [roleModal, setRoleModal] = useState<{ open: boolean; editing: BridgeRoleOption | null }>({
    open: false,
    editing: null,
  });
  const [roleForm, setRoleForm] = useState({ name: '', shortLabel: '', code: 'abutment' });

  useEffect(() => {
    const cfg = settings?.config;
    if (!cfg) return;
    if (Array.isArray(cfg.toothWorkOptions) && cfg.toothWorkOptions.length > 0) {
      setWorkOptions(localizeDentalOptions<ToothWorkOption>(cfg.toothWorkOptions));
    }
    if (Array.isArray(cfg.constructionTypes) && cfg.constructionTypes.length > 0) {
      setConstructionTypes(localizeDentalOptions<ConstructionTypeOption>(cfg.constructionTypes));
    }
    if (Array.isArray(cfg.bridgeRoles) && cfg.bridgeRoles.length > 0) {
      setBridgeRoles(localizeDentalOptions<BridgeRoleOption>(cfg.bridgeRoles));
    }
  }, [settings]);

  const persistConfig = async (
    nextWorks: ToothWorkOption[],
    nextConstructions: ConstructionTypeOption[],
    nextRoles: BridgeRoleOption[],
    successMsg: string,
  ) => {
    setSaving(true);
    try {
      await apiRequest('/settings/config', {
        method: 'PATCH',
        body: {
          toothWorkOptions: nextWorks,
          constructionTypes: nextConstructions,
          bridgeRoles: nextRoles,
        },
      });
      setWorkOptions(nextWorks);
      setConstructionTypes(nextConstructions);
      setBridgeRoles(nextRoles);
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      const me = await apiRequest('/auth/me').catch(() => null);
      if (me) setSession(me);
      toast.success(successMsg);
    } catch (e: any) {
      toast.error(e.message || 'Не вдалося зберегти зміни');
    } finally {
      setSaving(false);
    }
  };

  // Work Options CRUD
  const openWorkModal = (editing: ToothWorkOption | null) => {
    if (editing) {
      setWorkForm({
        name: editing.name,
        shortLabel: editing.shortLabel || '',
        color: editing.color || '#16A34A',
        defaultConstructionType: editing.defaultConstructionType || 'single',
        defaultRole: editing.defaultRole || 'none',
      });
    } else {
      setWorkForm({
        name: '',
        shortLabel: '',
        color: BRIDGE_COLOR_PALETTE[workOptions.length % BRIDGE_COLOR_PALETTE.length],
        defaultConstructionType: 'single',
        defaultRole: 'none',
      });
    }
    setWorkModal({ open: true, editing });
  };

  const saveWorkOption = async () => {
    const name = workForm.name.trim();
    if (!name) {
      toast.error('Вкажіть назву роботи');
      return;
    }
    const shortLabel = workForm.shortLabel.trim() || name.slice(0, 7);
    let next: ToothWorkOption[];
    if (workModal.editing) {
      next = workOptions.map((w) =>
        w.id === workModal.editing!.id
          ? {
              ...w,
              name,
              shortLabel,
              color: workForm.color,
              defaultConstructionType: workForm.defaultConstructionType,
              defaultRole: workForm.defaultRole,
            }
          : w,
      );
    } else {
      next = [
        ...workOptions,
        {
          id: `work-${Date.now()}`,
          name,
          shortLabel,
          color: workForm.color,
          defaultConstructionType: workForm.defaultConstructionType,
          defaultRole: workForm.defaultRole,
          isActive: true,
        },
      ];
    }
    await persistConfig(next, constructionTypes, bridgeRoles, 'Вид роботи збережено');
    setWorkModal({ open: false, editing: null });
  };

  const deleteWorkOption = async (id: string) => {
    const next = workOptions.filter((w) => w.id !== id);
    await persistConfig(next, constructionTypes, bridgeRoles, 'Вид роботи видалено');
  };

  const moveWorkOption = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= workOptions.length) return;
    const copy = [...workOptions];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    await persistConfig(copy, constructionTypes, bridgeRoles, 'Порядок оновлено');
  };

  // Construction Types CRUD
  const saveConstructionType = async () => {
    const name = ctForm.name.trim();
    if (!name) return;
    let next: ConstructionTypeOption[];
    if (ctModal.editing) {
      next = constructionTypes.map((c) =>
        c.id === ctModal.editing!.id ? { ...c, name, code: ctForm.code } : c,
      );
    } else {
      next = [
        ...constructionTypes,
        { id: `ct-${Date.now()}`, code: ctForm.code || `custom_${Date.now()}`, name },
      ];
    }
    await persistConfig(workOptions, next, bridgeRoles, 'Тип конструкції збережено');
    setCtModal({ open: false, editing: null });
  };

  const deleteConstructionType = async (id: string) => {
    const next = constructionTypes.filter((c) => c.id !== id);
    await persistConfig(workOptions, next, bridgeRoles, 'Тип конструкції видалено');
  };

  // Bridge Roles CRUD
  const saveBridgeRole = async () => {
    const name = roleForm.name.trim();
    if (!name) return;
    const shortLabel = roleForm.shortLabel.trim() || name.slice(0, 6);
    let next: BridgeRoleOption[];
    if (roleModal.editing) {
      next = bridgeRoles.map((r) =>
        r.id === roleModal.editing!.id ? { ...r, name, shortLabel, code: roleForm.code } : r,
      );
    } else {
      next = [
        ...bridgeRoles,
        { id: `br-${Date.now()}`, code: roleForm.code || `role_${Date.now()}`, name, shortLabel },
      ];
    }
    await persistConfig(workOptions, constructionTypes, next, 'Роль зуба збережено');
    setRoleModal({ open: false, editing: null });
  };

  const deleteBridgeRole = async (id: string) => {
    const next = bridgeRoles.filter((r) => r.id !== id);
    await persistConfig(workOptions, constructionTypes, next, 'Роль зуба видалено');
  };

  const resetDefaults = async () => {
    await persistConfig(
      DEFAULT_TOOTH_WORK_OPTIONS,
      DEFAULT_CONSTRUCTION_TYPES,
      DEFAULT_BRIDGE_ROLES,
      'Стандартний перелік відновлено',
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white">
            Роботи й конструкції
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Налаштуйте види робіт, конструкції та ролі зубів.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" pill size="sm" onClick={resetDefaults} disabled={saving}>
              <RotateCcw className="w-3.5 h-3.5" /> Стандартні
            </Button>
            {tab === 'works' && (
              <Button pill size="sm" onClick={() => openWorkModal(null)}>
                <Plus className="w-4 h-4" /> Додати роботу
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-1.5 surface-card p-1.5 rounded-full border border-slate-200/70 dark:border-white/10">
        {[
          { id: 'works' as const, label: `Види робіт (${workOptions.length})`, icon: Sparkles },
          { id: 'constructions' as const, label: 'Типи конструкцій і ролі в мості', icon: GitBranch },
          { id: 'colors' as const, label: 'Кольори зубів', icon: Layers },
        ].map((tItem) => {
          const Icon = tItem.icon;
          return (
            <button
              key={tItem.id}
              onClick={() => setTab(tItem.id)}
              className={cn(
                'inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition cursor-pointer',
                tab === tItem.id
                  ? 'primary-bg shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white',
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {tItem.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: WORK OPTIONS (Popup buttons) */}
      {tab === 'works' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {workOptions.map((w, idx) => (
            <Card
              key={w.id}
              padding="sm"
              style={{ borderLeftColor: w.color }}
              className="border-l-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-2xl flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-xs"
                  style={{ backgroundColor: w.color }}
                >
                  {w.shortLabel?.slice(0, 4) || '★'}
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
                    {w.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                    <span>Позначка: {w.shortLabel}</span>
                    {w.defaultConstructionType === 'bridge' && (
                      <Badge color={w.color} className="text-[10px]">
                        Міст ({w.defaultRole === 'pontic' ? 'Понтик' : 'Опора'})
                      </Badge>
                    )}
                  </div>
                </div>
              </div>

              {canManage && (
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveWorkOption(idx, -1)}
                    disabled={idx === 0 || saving}
                    className="p-1.5 rounded-full text-slate-400 hover:text-slate-800 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveWorkOption(idx, 1)}
                    disabled={idx === workOptions.length - 1 || saving}
                    className="p-1.5 rounded-full text-slate-400 hover:text-slate-800 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openWorkModal(w)}
                    className="p-1.5 rounded-full text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteWorkOption(w.id)}
                    className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* TAB 2: CONSTRUCTION TYPES & BRIDGE ROLES */}
      {tab === 'constructions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Construction Types */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4.5 h-4.5 accent-text" />
                <h2 className="font-display font-bold text-base">Типи конструкцій</h2>
              </div>
              {canManage && (
                <Button
                  size="sm"
                  pill
                  variant="outline"
                  onClick={() => {
                    setCtForm({ name: '', code: 'other' });
                    setCtModal({ open: true, editing: null });
                  }}
                >
                  <Plus className="w-3.5 h-3.5" /> Додати
                </Button>
              )}
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {constructionTypes.map((ct) => (
                <div key={ct.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">
                      {ct.name}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      режим: {ct.code === 'bridge' ? 'Міст (група зубів)' : ct.code === 'single' ? 'Одиночна' : 'Інша'}
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCtForm({ name: ct.name, code: ct.code });
                          setCtModal({ open: true, editing: ct });
                        }}
                        className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {constructionTypes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteConstructionType(ct.id)}
                          className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>

          {/* Bridge Tooth Roles */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch className="w-4.5 h-4.5 accent-text" />
                <h2 className="font-display font-bold text-base">Ролі зубів у мостоподібній конструкції</h2>
              </div>
              {canManage && (
                <Button
                  size="sm"
                  pill
                  variant="outline"
                  onClick={() => {
                    setRoleForm({ name: '', shortLabel: '', code: 'abutment' });
                    setRoleModal({ open: true, editing: null });
                  }}
                >
                  <Plus className="w-3.5 h-3.5" /> Додати
                </Button>
              )}
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {bridgeRoles.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">
                      {r.name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Скорочення у формулі: <strong>{r.shortLabel}</strong>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRoleForm({ name: r.name, shortLabel: r.shortLabel, code: r.code });
                          setRoleModal({ open: true, editing: r });
                        }}
                        className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {bridgeRoles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteBridgeRole(r.id)}
                          className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'colors' && <CustomToothColorsManager />}

      {/* Work Option Modal */}
      {tab === 'works' && (
        <Card className="space-y-3">
          <h2 className="font-display font-bold text-base">Роботи без прив’язки до зубів</h2>
          <div className="flex flex-wrap gap-4">
            {Object.entries(DENTURE_WORKS).map(([type, work]) => (
              <div key={type} className="flex items-center gap-3 text-sm font-semibold">
                <DentureIllustration type={type} decorative />
                {work.name}
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={workModal.open}
        onClose={() => setWorkModal({ open: false, editing: null })}
        title={workModal.editing ? 'Редагувати вид роботи' : 'Новий вид роботи'}
        subtitle="Відображатиметься під час вибору зуба"
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setWorkModal({ open: false, editing: null })}>
              Скасувати
            </Button>
            <Button pill onClick={saveWorkOption} disabled={saving}>
              <Check className="w-4 h-4" /> Зберегти
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Input
            label="Назва роботи *"
            value={workForm.name}
            onChange={(e) => setWorkForm({ ...workForm, name: e.target.value })}
            placeholder="Наприклад, Металокераміка, Вінір, Цирконій..."
          />
          <Input
            label="Скорочення у зубній формулі"
            value={workForm.shortLabel}
            onChange={(e) => setWorkForm({ ...workForm, shortLabel: e.target.value })}
            placeholder="МК, Циркон, Вінір..."
          />
          <div className="grid grid-cols-2 gap-2.5">
            <Select
              label="Тип за замовчуванням"
              value={workForm.defaultConstructionType}
              onChange={(e) =>
                setWorkForm({ ...workForm, defaultConstructionType: e.target.value as any })
              }
            >
              <option value="single">Одиночна коронка</option>
              <option value="bridge">Мостоподібна конструкція</option>
              <option value="other">Інша конструкція</option>
            </Select>
            <Select
              label="Роль у мості"
              value={workForm.defaultRole}
              onChange={(e) => setWorkForm({ ...workForm, defaultRole: e.target.value as any })}
            >
              <option value="none">Не вибрано</option>
              <option value="abutment">Опорний зуб</option>
              <option value="pontic">Понтик (проміжний зуб)</option>
            </Select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">
              Колір у зубній формулі
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {BRIDGE_COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setWorkForm({ ...workForm, color: hex })}
                  style={{ backgroundColor: hex }}
                  className={cn(
                    'w-7 h-7 rounded-full cursor-pointer transition',
                    workForm.color === hex && 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110',
                  )}
                />
              ))}
              <input
                type="color"
                value={workForm.color}
                onChange={(e) => setWorkForm({ ...workForm, color: e.target.value })}
                className="w-8 h-8 rounded-lg cursor-pointer"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Construction Type Modal */}
      <Modal
        open={ctModal.open}
        onClose={() => setCtModal({ open: false, editing: null })}
        title={ctModal.editing ? 'Редагувати тип конструкції' : 'Новий тип конструкції'}
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setCtModal({ open: false, editing: null })}>
              Скасувати
            </Button>
            <Button pill onClick={saveConstructionType} disabled={saving}>
              Зберегти
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Назва *"
            value={ctForm.name}
            onChange={(e) => setCtForm({ ...ctForm, name: e.target.value })}
            placeholder="Наприклад, Мостоподібна конструкція"
          />
          <Select
            label="Тип групи"
            value={ctForm.code}
            onChange={(e) => setCtForm({ ...ctForm, code: e.target.value })}
          >
            <option value="single">Одиночний зуб</option>
            <option value="bridge">Міст (група зубів із ролями)</option>
            <option value="other">Інша конструкція</option>
          </Select>
        </div>
      </Modal>

      {/* Bridge Role Modal */}
      <Modal
        open={roleModal.open}
        onClose={() => setRoleModal({ open: false, editing: null })}
        title={roleModal.editing ? 'Редагувати роль зуба' : 'Нова роль зуба в мості'}
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setRoleModal({ open: false, editing: null })}>
              Скасувати
            </Button>
            <Button pill onClick={saveBridgeRole} disabled={saving}>
              Зберегти
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Назва ролі *"
            value={roleForm.name}
            onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
            placeholder="Наприклад, Опорний зуб на импланте"
          />
          <Input
            label="Скорочення у формулі"
            value={roleForm.shortLabel}
            onChange={(e) => setRoleForm({ ...roleForm, shortLabel: e.target.value })}
            placeholder="Опора / Понтик / Импл"
          />
        </div>
      </Modal>
    </div>
  );
};
