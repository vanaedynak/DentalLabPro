import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Search,
  Phone,
  Stethoscope,
  Edit3,
  Trash2,
  ClipboardList,
  Camera,
  UserRound,
  LayoutGrid,
  Table as TableIcon,
  X,
} from 'lucide-react';
import { PERMISSIONS, VITA_SHADE_COLORS } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatDate, formatMoney } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
  EmptyState,
  GroupedSection,
} from '@/components/ui/Primitives';
import { PhotoManager, uploadEntityMedia, type MediaItem } from '@/components/ui/PhotoManager';
import { PatientFormModal } from '@/components/forms/PatientFormModal';
import { toast } from 'sonner';

export const PatientsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [search, setSearch] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('open'));
  const [formModal, setFormModal] = useState<{ open: boolean; editing: any | null }>({
    open: false,
    editing: null,
  });
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  useEffect(() => {
    const openParam = searchParams.get('open');
    if (openParam) setSelectedId(openParam);
  }, [searchParams]);

  const qs = new URLSearchParams();
  if (search.trim()) qs.set('search', search.trim());
  if (doctorFilter !== 'all') qs.set('doctorId', doctorFilter);

  const { data: patients = [], isLoading } = useQuery({
    queryKey: ['patients', qs.toString()],
    queryFn: () => apiRequest(`/patients?${qs.toString()}`),
  });

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
  });

  const { data: detail } = useQuery({
    queryKey: ['patient', selectedId],
    queryFn: () => apiRequest(`/patients/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const handleUploadPhotos = async (files: File[]) => {
    if (!selectedId) return;
    await uploadEntityMedia('patient', selectedId, files, {
      setAsAvatar: !detail?.avatarUrl,
    });
    queryClient.invalidateQueries({ queryKey: ['patient', selectedId] });
    queryClient.invalidateQueries({ queryKey: ['patients'] });
    toast.success(`Додано фото: ${files.length}`);
  };

  const handleReplacePhoto = async (item: MediaItem, newFile: File) => {
    const fd = new FormData();
    fd.append('file', newFile);
    await apiRequest(`/media/${item.id}`, { method: 'PATCH', body: fd, isFormData: true });
    queryClient.invalidateQueries({ queryKey: ['patient', selectedId] });
    queryClient.invalidateQueries({ queryKey: ['patients'] });
  };

  const handleDeletePhoto = async (item: MediaItem) => {
    await apiRequest(`/media/${item.id}`, { method: 'DELETE' });
    queryClient.invalidateQueries({ queryKey: ['patient', selectedId] });
    queryClient.invalidateQueries({ queryKey: ['patients'] });
    toast.success('Фото видалено');
  };

  const handleDeletePatient = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/patients/${deleteTarget.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      if (selectedId === deleteTarget.id) setSelectedId(null);
      setDeleteTarget(null);
      toast.success('Пацієнта видалено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white">
            Пацієнти
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Всього пацієнтів: <strong className="tabular-nums">{patients.length}</strong> · швидкий пошук без дублікатів
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:inline-flex surface-card p-1 rounded-full border border-slate-200/70 dark:border-slate-800">
            <button
              onClick={() => setViewMode('cards')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer',
                viewMode === 'cards' ? 'primary-bg' : 'text-slate-500',
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Картки
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer',
                viewMode === 'table' ? 'primary-bg' : 'text-slate-500',
              )}
            >
              <TableIcon className="w-3.5 h-3.5" /> Таблиця
            </button>
          </div>

          <Button pill size="md" onClick={() => setFormModal({ open: true, editing: null })}>
            <Plus className="w-4 h-4" /> Додати пацієнта
          </Button>
        </div>
      </div>

      {/* Clean Search + Doctor Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Пошук пацієнта за ПІБ, телефоном або лікарем..."
            className="w-full h-11 pl-10 pr-9 rounded-full text-sm surface-card border border-slate-200/80 dark:border-slate-800 focus:outline-none focus:border-[var(--accent)]"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <select
          value={doctorFilter}
          onChange={(e) => setDoctorFilter(e.target.value)}
          className="h-11 px-4 rounded-full text-xs sm:text-sm font-medium surface-card border border-slate-200/80 dark:border-slate-800"
        >
          <option value="all">Усі лікарі</option>
          {(doctors as any[]).map((d) => (
            <option key={d.id} value={d.id}>
              {d.fullName}
            </option>
          ))}
        </select>
      </div>

      {/* Content */}
      {isLoading ? (
        <Card className="py-12 text-center text-sm text-slate-400">Завантаження...</Card>
      ) : (patients as any[]).length === 0 ? (
        <Card>
          <EmptyState
            icon={<UserRound className="w-6 h-6" />}
            title="Пацієнтів не знайдено"
            description="Додайте першого пацієнта або створіть наряд — пацієнт збережеться автоматично"
            action={
              <Button pill onClick={() => setFormModal({ open: true, editing: null })}>
                <Plus className="w-4 h-4" /> Новий пацієнт
              </Button>
            }
          />
        </Card>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {(patients as any[]).map((p) => (
            <Card
              key={p.id}
              onClick={() => setSelectedId(p.id)}
              className="hover:border-[var(--accent)] hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-3.5 group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {p.avatarUrl ? (
                    <img
                      src={p.avatarUrl}
                      alt={p.fullName}
                      className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full primary-soft-bg primary-text dark:bg-white/10 dark:text-white flex items-center justify-center font-display font-extrabold text-sm shrink-0">
                      {p.fullName?.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-base text-slate-900 dark:text-white truncate">
                      {p.fullName}
                    </h3>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                      {p.age && <span>{p.age} р.</span>}
                      {p.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" /> {p.phone}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Direct 1-click Edit button right on the card! */}
                <button
                  type="button"
                  title="Редагувати пацієнта"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFormModal({ open: true, editing: p });
                  }}
                  className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {p.doctor && (
                  <Badge color="#243B64">
                    <Stethoscope className="w-3 h-3" /> {p.doctor.fullName}
                  </Badge>
                )}
                {p.defaultShade && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-extrabold text-slate-900 border border-black/10"
                    style={{ backgroundColor: VITA_SHADE_COLORS[p.defaultShade] || '#F2D6A0' }}
                  >
                    VITA {p.defaultShade}
                  </span>
                )}
                <Badge color="#3B82F6">
                  <ClipboardList className="w-3 h-3" /> Нарядів: {p.ordersCount || 0}
                </Badge>
                {p.photosCount > 0 && (
                  <Badge color="#10B981">
                    <Camera className="w-3 h-3" /> {p.photosCount}
                  </Badge>
                )}
              </div>

              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400 truncate">
                  {p.lastOrder
                    ? `Останній: ${p.lastOrder.orderNumber}`
                    : 'Нарядів ще немає'}
                </span>
                {can(PERMISSIONS.ORDERS_CREATE) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/orders/new?patientId=${p.id}`);
                    }}
                    className="font-bold accent-text hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Наряд
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-200/80 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="table-cell-density text-left">Пацієнт</th>
                  <th className="table-cell-density text-left">Телефон</th>
                  <th className="table-cell-density text-left">Лікар</th>
                  <th className="table-cell-density text-center">VITA</th>
                  <th className="table-cell-density text-center">Наряди</th>
                  <th className="table-cell-density text-center">Фото</th>
                  <th className="table-cell-density text-right w-28">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(patients as any[]).map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setSelectedId(p.id)}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer"
                  >
                    <td className="table-cell-density font-semibold text-slate-900 dark:text-white">
                      {p.fullName}
                      {p.age && <span className="text-xs text-slate-400 ml-1.5">({p.age} р.)</span>}
                    </td>
                    <td className="table-cell-density text-xs text-slate-500">{p.phone || '—'}</td>
                    <td className="table-cell-density text-xs text-slate-600 dark:text-slate-300">
                      {p.doctor?.fullName || '—'}
                    </td>
                    <td className="table-cell-density text-center text-xs font-bold">
                      {p.defaultShade || '—'}
                    </td>
                    <td className="table-cell-density text-center font-bold tabular-nums">
                      {p.ordersCount || 0}
                    </td>
                    <td className="table-cell-density text-center tabular-nums text-xs text-slate-500">
                      {p.photosCount || 0}
                    </td>
                    <td
                      className="table-cell-density text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        {can(PERMISSIONS.ORDERS_CREATE) && (
                          <button
                            title="Створити наряд"
                            onClick={() => navigate(`/orders/new?patientId=${p.id}`)}
                            className="p-1.5 rounded-full accent-text hover:bg-blue-500/10 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          title="Редагувати"
                          onClick={() => setFormModal({ open: true, editing: p })}
                          className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Patient Detail Drawer */}
      <Drawer
        open={Boolean(selectedId)}
        onClose={() => {
          setSelectedId(null);
          if (searchParams.has('open')) {
            searchParams.delete('open');
            setSearchParams(searchParams, { replace: true });
          }
        }}
        title={detail?.fullName || 'Картка пацієнта'}
        subtitle={
          detail
            ? [detail.age ? `${detail.age} років` : null, detail.phone, detail.doctor?.fullName]
                .filter(Boolean)
                .join(' · ')
            : ''
        }
        width="lg"
        headerActions={
          detail && (
            <div className="flex items-center gap-1.5">
              {can(PERMISSIONS.ORDERS_CREATE) && (
                <Button size="sm" pill onClick={() => navigate(`/orders/new?patientId=${detail.id}`)}>
                  <Plus className="w-3.5 h-3.5" /> Наряд
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                pill
                onClick={() => setFormModal({ open: true, editing: detail })}
              >
                <Edit3 className="w-3.5 h-3.5" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                pill
                onClick={() => setDeleteTarget(detail)}
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-500" />
              </Button>
            </div>
          )
        }
      >
        {detail && (
          <div className="space-y-5">
            {detail.notes && (
              <div className="surface-card border border-slate-200/70 dark:border-slate-800 p-3.5 text-sm text-slate-600 dark:text-slate-300">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Нотатки
                </span>
                {detail.notes}
              </div>
            )}

            {/* Patient Photo Gallery (Camera + Gallery + Replace + Delete!) */}
            <GroupedSection title={`Фотографії пацієнта (${detail.attachments?.length || 0})`}>
              <div className="p-4">
                <PhotoManager
                  items={detail.attachments || []}
                  emptyText="Прикріпіть фото усмішки, відтінку VITA, рентген або документи"
                  onAddFiles={handleUploadPhotos}
                  onReplaceItem={handleReplacePhoto}
                  onDeleteItem={handleDeletePhoto}
                />
              </div>
            </GroupedSection>

            {/* Patient Order History */}
            <GroupedSection title={`Історія нарядів (${detail.orders?.length || 0})`}>
              {(detail.orders || []).length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  У цього пацієнта ще немає нарядів
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detail.orders.map((o: any) => (
                    <div
                      key={o.id}
                      onClick={() => navigate(`/orders?open=${o.id}`)}
                      className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num font-bold text-xs text-slate-900 dark:text-white">
                            {o.orderNumber}
                          </span>
                          <Badge color={o.status?.color}>{o.status?.name}</Badge>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 truncate">
                          {(o.items || []).map((i: any) => `${i.titleSnapshot} ×${i.quantity}`).join(', ') || 'Наряд'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-sm tabular-nums">
                          {formatMoney(o.totalDoctorPrice, currency)}
                        </div>
                        <div className="text-[11px] text-slate-400">{formatDate(o.createdAt)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GroupedSection>
          </div>
        )}
      </Drawer>

      {/* Unified Patient Form Modal */}
      <PatientFormModal
        open={formModal.open}
        onClose={() => setFormModal({ open: false, editing: null })}
        editing={formModal.editing}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeletePatient}
        title="Видалити пацієнта?"
        description={`Картку пацієнта «${deleteTarget?.fullName}» буде переміщено в архів. Існуючі наряди збережуться.`}
        confirmLabel="Видалити"
      />
    </div>
  );
};
