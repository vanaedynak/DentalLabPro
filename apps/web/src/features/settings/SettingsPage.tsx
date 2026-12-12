import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  ClipboardList,
  Wallet,
  Shield,
  Bell,
  DatabaseBackup,
  Save,
  Plus,
  Download,
  RotateCcw,
  Trash2,
  Upload,
  Keyboard,
} from 'lucide-react';
import {
  PERMISSIONS,
  PERMISSION_GROUPS,
} from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDateTime } from '@/lib/format';
import { Badge, Button, Card, Input, Modal, Select, Switch } from '@/components/ui/Primitives';
import { HotkeysEditorPanel } from '@/components/ui/HotkeysManager';
import { EXTRA_NAV } from '@/components/layout/AppShell';
import { toast } from 'sonner';

export const SettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setSession, can } = useAuthStore();

  const [tab, setTab] = useState<
    'lab' | 'orders' | 'salaries' | 'users' | 'hotkeys' | 'notifications' | 'backups'
  >('lab');

  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest('/settings'),
  });
  const { data: rolesData } = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiRequest('/roles'),
    enabled: tab === 'users' && can(PERMISSIONS.EMPLOYEES_VIEW),
  });
  const { data: backups = [] } = useQuery({
    queryKey: ['backups'],
    queryFn: () => apiRequest('/backups'),
    enabled: tab === 'backups' && can(PERMISSIONS.BACKUPS_MANAGE),
  });

  // Editable states synced from DB
  const [labForm, setLabForm] = useState<any>({});
  const [cfgForm, setCfgForm] = useState<any>({});
  const [newStatus, setNewStatus] = useState({ name: '', color: '#3B82F6', triggersPayrollAccrual: false });
  const [newLabModal, setNewLabModal] = useState(false);
  const [newLabName, setNewLabName] = useState('');

  // Role modal
  const [roleModal, setRoleModal] = useState<{ open: boolean; editing: any | null }>({ open: false, editing: null });
  const [roleForm, setRoleForm] = useState<{ name: string; description: string; permissions: string[] }>({
    name: '',
    description: '',
    permissions: [],
  });

  useEffect(() => {
    if (!settings) return;
    setLabForm({
      name: settings.laboratory.name || '',
      address: settings.laboratory.address || '',
      phone: settings.laboratory.phone || '',
      email: settings.laboratory.email || '',
      defaultCurrency: settings.laboratory.defaultCurrency || 'UAH',
      timezone: settings.laboratory.timezone || 'Europe/Kyiv',
      requisites: settings.laboratory.requisites || {},
    });
    setCfgForm(settings.config || {});
  }, [settings]);

  const saveLab = async () => {
    try {
      await apiRequest('/settings/lab', { method: 'PATCH', body: labForm });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      const me = await apiRequest('/auth/me');
      setSession(me);
      toast.success('Налаштування лабораторії збережено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const saveConfig = async () => {
    try {
      await apiRequest('/settings/config', { method: 'PATCH', body: cfgForm });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast.success('Конфігурацію збережено у базі даних');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const uploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await apiRequest('/settings/lab/logo', { method: 'POST', body: fd, isFormData: true });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast.success('Логотип лабораторії оновлено');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const addStatus = async () => {
    if (!newStatus.name.trim()) return;
    try {
      await apiRequest('/orders/statuses', { method: 'POST', body: newStatus });
      setNewStatus({ name: '', color: '#3B82F6', triggersPayrollAccrual: false });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['statuses'] });
      toast.success('Новий статус додано');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const saveRole = async () => {
    try {
      if (roleModal.editing) {
        await apiRequest(`/roles/${roleModal.editing.id}`, { method: 'PATCH', body: roleForm });
      } else {
        await apiRequest('/roles', { method: 'POST', body: roleForm });
      }
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setRoleModal({ open: false, editing: null });
      toast.success('Роль та права доступу збережено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const createBackup = async () => {
    try {
      await apiRequest('/backups/create', { method: 'POST' });
      queryClient.invalidateQueries({ queryKey: ['backups'] });
      toast.success('Резервну копію створено!');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const importBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await apiRequest('/backups/import', { method: 'POST', body: parsed });
      queryClient.invalidateQueries();
      toast.success('Дані з резервної копії імпортовано');
    } catch (err: any) {
      toast.error(err.message || 'Некоректний JSON резервної копії');
    }
  };

  const createNewLab = async () => {
    if (!newLabName.trim()) return;
    try {
      const res = await apiRequest('/settings/laboratories', {
        method: 'POST',
        body: { name: newLabName.trim(), defaultCurrency: 'UAH' },
      });
      const switched = await apiRequest('/auth/switch-lab', {
        method: 'POST',
        body: { laboratoryId: res.id },
      });
      setSession(switched);
      queryClient.clear();
      setNewLabModal(false);
      setNewLabName('');
      toast.success(`Нову лабораторію «${res.name}» створено та активовано`);
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const extraNav = EXTRA_NAV.filter((i) => !i.perm || can(i.perm));

  const tabs = [
    { id: 'lab', label: t('settings.tabs.lab'), icon: Building2 },
    { id: 'orders', label: t('settings.tabs.orders'), icon: ClipboardList },
    { id: 'salaries', label: t('settings.tabs.salaries'), icon: Wallet },
    { id: 'users', label: t('settings.tabs.users'), icon: Shield },
    { id: 'hotkeys', label: 'Гарячі клавіші', icon: Keyboard },
    { id: 'notifications', label: t('settings.tabs.notifications'), icon: Bell },
    { id: 'backups', label: t('settings.tabs.backups'), icon: DatabaseBackup },
  ] as const;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight">
          {t('settings.title')}
        </h1>
        <p className="text-sm text-muted mt-1">Налаштування лабораторії, команди та інтерфейсу</p>
      </div>

      <div className="grid grid-cols-12 gap-5">
        {/* Settings Left Navigation */}
        <Card padding="sm" className="col-span-12 lg:col-span-3 space-y-1 h-fit">
          {tabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer text-left',
                  tab === item.id
                    ? 'accent-soft-bg accent-text font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800',
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
          {extraNav.length > 0 && (
            <div className="pt-2 mt-2 border-t border-line space-y-1">
              <div className="px-3 pt-1 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Інше
              </div>
              {extraNav.map(({ id, path, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => navigate(path)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer text-left text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t(`nav.${id}`)}</span>
                </button>
              ))}
            </div>
          )}
        </Card>

        {/* Settings Panel Content */}
        <div className="col-span-12 lg:col-span-9 space-y-4">
          {/* 9.1 LAB SETTINGS */}
          {tab === 'lab' && (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display font-bold text-lg">Лабораторія та реквізити</h2>
                <div className="flex items-center gap-2">
                  {can(PERMISSIONS.SETTINGS_MANAGE_LAB) && (
                    <Button size="sm" variant="outline" onClick={() => setNewLabModal(true)}>
                      <Plus className="w-4 h-4" /> Нова філія / лабораторія
                    </Button>
                  )}
                  {can(PERMISSIONS.SETTINGS_MANAGE_LAB) && (
                    <Button size="sm" onClick={saveLab}>
                      <Save className="w-4 h-4" /> Зберегти
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                {settings?.laboratory?.logoUrl ? (
                  <img src={settings.laboratory.logoUrl} alt="Logo" className="w-16 h-16 rounded-2xl object-cover border" />
                ) : (
                  <div className="w-16 h-16 rounded-2xl accent-bg text-white flex items-center justify-center font-display font-extrabold text-xl">
                    DA
                  </div>
                )}
                <div>
                  <div className="font-semibold text-sm">Логотип лабораторії</div>
                  <div className="text-xs text-slate-500 mb-2">Використовується на PDF-бланках нарядів і в інтерфейсі</div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Завантажити логотип
                    <input type="file" accept="image/*" className="hidden" onChange={uploadLogo} />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Input label="Назва лабораторії" value={labForm.name || ''} onChange={(e) => setLabForm({ ...labForm, name: e.target.value })} />
                <Input label="Телефон" value={labForm.phone || ''} onChange={(e) => setLabForm({ ...labForm, phone: e.target.value })} />
                <Input label="Email" value={labForm.email || ''} onChange={(e) => setLabForm({ ...labForm, email: e.target.value })} />
                <Input label="Адреса" value={labForm.address || ''} onChange={(e) => setLabForm({ ...labForm, address: e.target.value })} />
                <Select label="Валюта за замовчуванням" value={labForm.defaultCurrency || 'UAH'} onChange={(e) => setLabForm({ ...labForm, defaultCurrency: e.target.value })}>
                  <option value="UAH">Українська гривня (UAH ₴)</option>
                  <option value="USD">Долар США (USD $)</option>
                  <option value="EUR">Євро (EUR €)</option>
                  <option value="PLN">Польський злотий (PLN zł)</option>
                </Select>
                <Select label="Часовий пояс" value={labForm.timezone || 'Europe/Kyiv'} onChange={(e) => setLabForm({ ...labForm, timezone: e.target.value })}>
                  <option value="Europe/Kyiv">Europe/Kyiv (UTC+2/+3)</option>
                  <option value="Europe/Warsaw">Europe/Warsaw (UTC+1/+2)</option>
                  <option value="Europe/Berlin">Europe/Berlin (UTC+1/+2)</option>
                  <option value="UTC">UTC</option>
                </Select>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Банківські реквізити</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input label="Юридична назва / ФОП" value={labForm.requisites?.legalName || ''} onChange={(e) => setLabForm({ ...labForm, requisites: { ...labForm.requisites, legalName: e.target.value } })} />
                  <Input label="ЄДРПОУ / ІПН" value={labForm.requisites?.edrpou || ''} onChange={(e) => setLabForm({ ...labForm, requisites: { ...labForm.requisites, edrpou: e.target.value } })} />
                  <Input label="IBAN" value={labForm.requisites?.iban || ''} onChange={(e) => setLabForm({ ...labForm, requisites: { ...labForm.requisites, iban: e.target.value } })} />
                  <Input label="Банк" value={labForm.requisites?.bank || ''} onChange={(e) => setLabForm({ ...labForm, requisites: { ...labForm.requisites, bank: e.target.value } })} />
                </div>
              </div>
            </Card>
          )}

          {/* 9.2 ORDER SETTINGS & CUSTOM STATUSES */}
          {tab === 'orders' && (
            <div className="space-y-4">
              <Card className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-lg">Наряди та нумерація</h2>
                  <Button size="sm" onClick={saveConfig}><Save className="w-4 h-4" /> Зберегти</Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Input label="Префікс номера" value={cfgForm.orderNumberPrefix || 'DL'} onChange={(e) => setCfgForm({ ...cfgForm, orderNumberPrefix: e.target.value })} />
                  <Input label="Наступний номер" type="number" value={cfgForm.nextOrderSequence || 1} onChange={(e) => setCfgForm({ ...cfgForm, nextOrderSequence: Number(e.target.value) })} />
                  <Input label="Кількість цифр" type="number" value={cfgForm.orderNumberPadding || 4} onChange={(e) => setCfgForm({ ...cfgForm, orderNumberPadding: Number(e.target.value) })} />
                  <Input label="Стандартний термін (днів)" type="number" value={cfgForm.defaultDueDays || 5} onChange={(e) => setCfgForm({ ...cfgForm, defaultDueDays: Number(e.target.value) })} />
                </div>
                <div className="space-y-2.5 pt-2">
                  <Switch checked={Boolean(cfgForm.orderNumberIncludeYear)} onChange={(v) => setCfgForm({ ...cfgForm, orderNumberIncludeYear: v })} label="Включати рік у номер наряду (напр. DL-2026-0001)" />
                  <Switch checked={Boolean(cfgForm.allowOrderEditAfterDelivered)} onChange={(v) => setCfgForm({ ...cfgForm, allowOrderEditAfterDelivered: v })} label="Дозволяти редагування наряду після статусу «Робота готова»" />
                  <Switch checked={Boolean(cfgForm.allowDoctorPortal)} onChange={(v) => setCfgForm({ ...cfgForm, allowDoctorPortal: v })} label="Дозволити доступ лікарів до особистого порталу" />
                </div>
              </Card>

              <Card className="space-y-4">
                <h3 className="font-display font-bold text-base">Конструктор статусів нарядів</h3>
                <div className="space-y-2">
                  {(settings?.statuses || []).map((st: any) => (
                    <div key={st.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-2.5">
                        <input
                          type="color"
                          defaultValue={st.color}
                          onBlur={async (e) => {
                            await apiRequest(`/orders/statuses/${st.id}`, { method: 'PATCH', body: { color: e.target.value } });
                            queryClient.invalidateQueries({ queryKey: ['settings'] });
                            queryClient.invalidateQueries({ queryKey: ['statuses'] });
                          }}
                          className="w-7 h-7 rounded cursor-pointer"
                        />
                        <span className="font-semibold text-sm">{st.name}</span>
                        {st.isInitial && <Badge color="#6366F1">Початковий</Badge>}
                        {st.isFinal && <Badge color="#059669">Фінальний</Badge>}
                        {st.triggersPayrollAccrual && <Badge color="#2563EB">Нараховує ЗП</Badge>}
                      </div>
                      <button
                        onClick={async () => {
                          try {
                            await apiRequest(`/orders/statuses/${st.id}`, { method: 'DELETE' });
                            queryClient.invalidateQueries({ queryKey: ['settings'] });
                            toast.success('Статус видалено');
                          } catch (e: any) {
                            toast.error(e.message);
                          }
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex-1 min-w-[180px]">
                    <Input label="Назва нового статусу" value={newStatus.name} onChange={(e) => setNewStatus({ ...newStatus, name: e.target.value })} placeholder="Напр.: На глазуруванні" />
                  </div>
                  <input type="color" value={newStatus.color} onChange={(e) => setNewStatus({ ...newStatus, color: e.target.value })} className="h-9.5 w-12 rounded-xl cursor-pointer" />
                  <label className="flex items-center gap-1.5 text-xs h-9.5 px-2">
                    <input type="checkbox" checked={newStatus.triggersPayrollAccrual} onChange={(e) => setNewStatus({ ...newStatus, triggersPayrollAccrual: e.target.checked })} />
                    Нараховувати ЗП
                  </label>
                  <Button size="sm" onClick={addStatus}><Plus className="w-4 h-4" /> Додати статус</Button>
                </div>
              </Card>
            </div>
          )}

          {/* 9.4 SALARY SETTINGS */}
          {tab === 'salaries' && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-lg">Зарплати техніків</h2>
                <Button size="sm" onClick={saveConfig}><Save className="w-4 h-4" /> Зберегти</Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select label="Схема оплати за замовчуванням" value={cfgForm.defaultSalaryMode || 'piecework'} onChange={(e) => setCfgForm({ ...cfgForm, defaultSalaryMode: e.target.value })}>
                  <option value="piecework">Відрядна (за кожну одиницю роботи)</option>
                  <option value="percent">Відсоток (%) від вартості робіт</option>
                  <option value="fixed">Фіксована ставка</option>
                </Select>
                <Select label="Розрахунковий період" value={cfgForm.defaultSalaryPeriod || 'monthly'} onChange={(e) => setCfgForm({ ...cfgForm, defaultSalaryPeriod: e.target.value })}>
                  <option value="weekly">Щотижня</option>
                  <option value="biweekly">Двічі на місяць (аванс + розрахунок)</option>
                  <option value="monthly">Щомісяця</option>
                </Select>
              </div>
              <Switch
                checked={Boolean(cfgForm.autoAccruePayrollOnStatus)}
                onChange={(v) => setCfgForm({ ...cfgForm, autoAccruePayrollOnStatus: v })}
                label="Автоматичне нарахування зарплати при переході наряду в статус «Робота готова»"
                description="Запобігає подвійному нарахуванню та миттєво оновлює баланс техніка"
              />
            </Card>
          )}

          {/* 9.5 USERS & RBAC ROLES */}
          {tab === 'users' && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display font-bold text-lg">Ролі та права доступу</h2>
                  <p className="text-xs text-slate-500">Створюйте власні ролі та гнучко обмежуйте доступ до фінансів, видалення, редагування та зарплат</p>
                </div>
                {can(PERMISSIONS.SETTINGS_MANAGE_ROLES) && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setRoleForm({ name: '', description: '', permissions: [PERMISSIONS.ORDERS_VIEW_OWN] });
                      setRoleModal({ open: true, editing: null });
                    }}
                  >
                    <Plus className="w-4 h-4" /> Нова роль
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(rolesData?.roles || []).map((r: any) => (
                  <div key={r.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-bold text-sm">{r.name}</span>
                        {r.isSystem && <Badge color="#0D9488" className="ml-2">Системна</Badge>}
                      </div>
                      <span className="text-xs text-slate-400">Користувачів: {r._count?.members || 0}</span>
                    </div>
                    <p className="text-xs text-slate-500">{r.description || 'Користувацька роль'}</p>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-semibold accent-text">
                        Дозволів: {Array.isArray(r.permissionsJson) ? r.permissionsJson.length : 0}
                      </span>
                      {can(PERMISSIONS.SETTINGS_MANAGE_ROLES) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRoleForm({
                              name: r.name,
                              description: r.description || '',
                              permissions: Array.isArray(r.permissionsJson) ? r.permissionsJson : [],
                            });
                            setRoleModal({ open: true, editing: r });
                          }}
                        >
                          Налаштувати права
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* INTERFACE & THEME */}
          {tab === 'notifications' && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-lg">Сповіщення</h2>
                <Button size="sm" onClick={saveConfig}><Save className="w-4 h-4" /> Зберегти</Button>
              </div>
              <div className="space-y-3">
                {[
                  ['newOrder', 'Нові наряди', 'Миттєве сповіщення адміністраторам при створенні наряду'],
                  ['statusChanged', 'Зміна статусу наряду', 'Сповіщення про переходи наряду між етапами'],
                  ['overdueOrder', 'Прострочені роботи', 'Попередження про наряди з минулим терміном'],
                  ['newComment', 'Нові коментарі', 'Сповіщення про коментарі лікарів і техніків'],
                  ['salaryAccrued', 'Нарахування зарплати', 'Інформування техніка про нарахування за виконаний наряд'],
                ].map(([key, label, desc]) => (
                  <Switch
                    key={key}
                    checked={Boolean(cfgForm.notifications?.[key])}
                    onChange={(v) =>
                      setCfgForm({ ...cfgForm, notifications: { ...cfgForm.notifications, [key]: v } })
                    }
                    label={label}
                    description={desc}
                  />
                ))}
              </div>
            </Card>
          )}

          {/* 9.6.5 HOTKEYS */}
          {tab === 'hotkeys' && (
            <Card className="space-y-4">
              <div>
                <h2 className="font-display font-bold text-lg">Гарячі клавіші робочого простору</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Налаштуйте зручні комбінації клавіш для швидкої роботи із зубною формулою та нарядами на ПК
                </p>
              </div>
              <HotkeysEditorPanel />
            </Card>
          )}

          {/* 9.8 BACKUPS */}
          {tab === 'backups' && (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold text-lg">Резервне копіювання та відновлення</h2>
                  <p className="text-xs text-slate-500">Захист усіх даних лабораторії від втрати</p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Upload className="w-3.5 h-3.5" /> Імпорт JSON
                    <input type="file" accept=".json" className="hidden" onChange={importBackupFile} />
                  </label>
                  <Button size="sm" onClick={createBackup}>
                    <DatabaseBackup className="w-4 h-4" /> Створити копію зараз
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <Switch
                  checked={Boolean(cfgForm.backups?.autoEnabled)}
                  onChange={(v) => setCfgForm({ ...cfgForm, backups: { ...cfgForm.backups, autoEnabled: v } })}
                  label="Автоматичні копії"
                />
                <Input
                  label="Частота (годин)"
                  type="number"
                  value={cfgForm.backups?.frequencyHours || 24}
                  onChange={(e) => setCfgForm({ ...cfgForm, backups: { ...cfgForm.backups, frequencyHours: Number(e.target.value) } })}
                />
                <div className="flex items-end">
                  <Button size="sm" variant="secondary" onClick={saveConfig} className="w-full">
                    Зберегти розклад
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                {(backups as any[]).length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-400">
                    Резервних копій ще не створено. Натисніть «Створити копію зараз».
                  </div>
                ) : (
                  (backups as any[]).map((b) => (
                    <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                      <div>
                        <div className="font-mono-num font-bold">{b.fileName}</div>
                        <div className="text-slate-400">
                          {formatDateTime(b.createdAt)} • {(b.fileSize / 1024).toFixed(1)} KB • {b.triggerType}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => window.open(buildDownloadUrl(`/backups/${b.id}/download`), '_blank')}
                        >
                          <Download className="w-3.5 h-3.5" /> Завантажити
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            await apiRequest(`/backups/${b.id}/restore`, { method: 'POST' });
                            queryClient.invalidateQueries();
                            toast.success('Дані відновлено з резервної копії');
                          }}
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Відновити
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Role Permissions Matrix Modal */}
      <Modal
        open={roleModal.open}
        onClose={() => setRoleModal({ open: false, editing: null })}
        title={roleModal.editing ? `Права ролі: ${roleModal.editing.name}` : 'Нова роль доступу'}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setRoleModal({ open: false, editing: null })}>Скасувати</Button>
            <Button onClick={saveRole}>Зберегти роль</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Назва ролі *" value={roleForm.name} onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })} />
            <Input label="Опис" value={roleForm.description} onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PERMISSION_GROUPS.map((grp) => (
              <div key={grp.key} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider accent-text">{grp.key}</div>
                {grp.permissions.map((perm) => {
                  const checked = roleForm.permissions.includes(perm);
                  return (
                    <label key={perm} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={roleModal.editing?.code === 'OWNER'}
                        onChange={() =>
                          setRoleForm((f) => ({
                            ...f,
                            permissions: checked
                              ? f.permissions.filter((p) => p !== perm)
                              : [...f.permissions, perm],
                          }))
                        }
                      />
                      <span className="font-mono-num text-[11px]">{perm}</span>
                    </label>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* Create New Laboratory Modal */}
      <Modal
        open={newLabModal}
        onClose={() => setNewLabModal(false)}
        title="Створити додаткову лабораторію / філію"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setNewLabModal(false)}>Скасувати</Button>
            <Button onClick={createNewLab}>Створити</Button>
          </>
        }
      >
        <Input
          label="Назва нової лабораторії *"
          value={newLabName}
          onChange={(e) => setNewLabName(e.target.value)}
          placeholder="D.A. Lab — Львів"
        />
      </Modal>
    </div>
  );
};
