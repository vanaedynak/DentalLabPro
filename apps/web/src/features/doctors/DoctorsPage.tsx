import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Search,
  Phone,
  Building2,
  CreditCard,
  Edit3,
  X,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatDate, formatMoney, localizeDentalLabel } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  Drawer,
  GroupedSection,
  Input,
  Modal,
  Select,
} from '@/components/ui/Primitives';
import { PhotoManager, uploadEntityMedia, type MediaItem } from '@/components/ui/PhotoManager';
import { DoctorFormModal } from '@/components/forms/DoctorFormModal';
import { toast } from 'sonner';

export const DoctorsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canManage = can(PERMISSIONS.DOCTORS_MANAGE);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('open'));
  const [formModal, setFormModal] = useState<{ open: boolean; editing: any | null }>({
    open: false,
    editing: null,
  });
  useEffect(() => {
    const openParam = searchParams.get('open');
    if (openParam) {
      navigate(`/doctors/${openParam}`, { replace: true });
    }
  }, [searchParams, navigate]);

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors', search],
    queryFn: () => apiRequest(`/doctors${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  });

  const { data: detail } = useQuery({
    queryKey: ['doctor', selectedId],
    queryFn: () => apiRequest(`/doctors/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const handleUploadDoctorPhotos = async (files: File[]) => {
    if (!selectedId) return;
    await uploadEntityMedia('doctor', selectedId, files, { setAsAvatar: !detail?.avatarUrl });
    queryClient.invalidateQueries({ queryKey: ['doctor', selectedId] });
    queryClient.invalidateQueries({ queryKey: ['doctors'] });
    toast.success(`Додано фото: ${files.length}`);
  };

  const handleReplaceDoctorPhoto = async (item: MediaItem, newFile: File) => {
    const fd = new FormData();
    fd.append('file', newFile);
    await apiRequest(`/media/${item.id}`, { method: 'PATCH', body: fd, isFormData: true });
    queryClient.invalidateQueries({ queryKey: ['doctor', selectedId] });
    queryClient.invalidateQueries({ queryKey: ['doctors'] });
  };

  const handleDeleteDoctorPhoto = async (item: MediaItem) => {
    await apiRequest(`/media/${item.id}`, { method: 'DELETE' });
    queryClient.invalidateQueries({ queryKey: ['doctor', selectedId] });
    queryClient.invalidateQueries({ queryKey: ['doctors'] });
    toast.success('Фото видалено');
  };

  const totalDebtAll = (doctors as any[]).reduce((s, d) => s + Math.max(0, Number(d.debt) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white">
            Лікарі та клініки
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Клієнтів: <strong>{doctors.length}</strong> · Загальний борг:{' '}
            <strong className="text-rose-600 tabular-nums">{formatMoney(totalDebtAll, currency)}</strong>
          </p>
        </div>
        {canManage && (
          <Button pill size="md" onClick={() => setFormModal({ open: true, editing: null })}>
            <Plus className="w-4 h-4" /> Додати лікаря
          </Button>
        )}
      </div>

      {/* Clean Pill Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Пошук лікаря за ПІБ, клінікою або телефоном..."
          className="w-full h-11 pl-10.5 pr-9 rounded-full text-sm surface-card border border-slate-200/80 dark:border-slate-800 focus:outline-none focus:border-[var(--accent)]"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {(doctors as any[]).map((d) => (
          <Card
            key={d.id}
            onClick={() => navigate(`/doctors/${d.id}`)}
            className="hover:border-[var(--accent)] hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-3.5"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  {d.avatarUrl ? (
                    <img
                      src={d.avatarUrl}
                      alt={d.fullName}
                      className="w-11.5 h-11.5 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-11.5 h-11.5 rounded-full primary-soft-bg primary-text dark:bg-white/10 dark:text-white flex items-center justify-center font-display font-extrabold text-sm shrink-0">
                      {d.fullName?.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-base text-slate-900 dark:text-white truncate">
                      {d.fullName}
                    </h3>
                    {d.clinicName && (
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                        <Building2 className="w-3.5 h-3.5 shrink-0" /> {d.clinicName}
                      </div>
                    )}
                  </div>
                </div>

                {/* Direct 1-click Edit button right on the Doctor card! */}
                {canManage && (
                  <button
                    type="button"
                    title="Редагувати лікаря"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFormModal({ open: true, editing: d });
                    }}
                    className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {d.phone && (
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5" /> {d.phone}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                <Badge color="#3B82F6">Нарядів: {d.ordersCount}</Badge>
                {d.portalAccount && <Badge color="#10B981">Портал</Badge>}
                {d.defaultDiscountPct > 0 && <Badge color="#7C3AED">-{d.defaultDiscountPct}%</Badge>}
              </div>
            </div>

          </Card>
        ))}
      </div>

      {/* Doctor Detail Drawer */}
      <Drawer
        open={Boolean(selectedId)}
        onClose={() => {
          setSelectedId(null);
          if (searchParams.has('open')) {
            searchParams.delete('open');
            setSearchParams(searchParams, { replace: true });
          }
        }}
        title={detail?.fullName || 'Картка лікаря'}
        subtitle={detail?.clinicName || detail?.phone || ''}
        width="lg"
        headerActions={
          detail && (
            <div className="flex items-center gap-1.5">
              {can(PERMISSIONS.ORDERS_CREATE) && (
                <Button size="sm" variant="outline" pill onClick={() => navigate(`/orders/new?doctorId=${detail.id}`)}>
                  <Plus className="w-3.5 h-3.5" /> Наряд
                </Button>
              )}
              {canManage && (
                <Button
                  size="sm"
                  variant="secondary"
                  pill
                  onClick={() => setFormModal({ open: true, editing: detail })}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          )
        }
      >
        {detail && (
          <div className="space-y-5">
            {detail.notes && (
              <div className="surface-card border border-slate-200/70 dark:border-slate-800 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                <strong>Нотатка:</strong> {detail.notes}
              </div>
            )}

            {/* Doctor Photo Gallery (Requirement 5!) */}
            <GroupedSection title={`Фотографії картки лікаря (${detail.attachments?.length || 0})`}>
              <div className="p-4">
                <PhotoManager
                  items={detail.attachments || []}
                  readOnly={!canManage}
                  emptyText="Додайте фото лікаря, клініки, візитки або договір"
                  onAddFiles={handleUploadDoctorPhotos}
                  onReplaceItem={handleReplaceDoctorPhoto}
                  onDeleteItem={handleDeleteDoctorPhoto}
                />
              </div>
            </GroupedSection>

            <GroupedSection title={`Історія нарядів (${detail.orders?.length || 0})`}>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50/80 dark:bg-slate-950/60 text-slate-400">
                    <tr>
                      <th className="p-2.5 text-left">Наряд</th>
                      <th className="p-2.5 text-left">Пацієнт</th>
                      <th className="p-2.5 text-left">Статус</th>
                      <th className="p-2.5 text-right">Сума</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(detail.orders || []).map((o: any) => (
                      <tr
                        key={o.id}
                        onClick={() => navigate(`/orders?open=${o.id}`)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="p-2.5 font-mono-num font-bold">{o.orderNumber}</td>
                        <td className="p-2.5 font-medium">{o.patientName}</td>
                        <td className="p-2.5">
                          <Badge color={o.status.color}>{o.status.name}</Badge>
                        </td>
                        <td className="p-2.5 text-right tabular-nums font-semibold">
                          {formatMoney(o.totalDoctorPrice, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GroupedSection>

          </div>
        )}
      </Drawer>

      {/* Unified Single-Form Doctor Modal (contacts + discount + photos + portal in ONE form!) */}
      <DoctorFormModal
        open={formModal.open}
        onClose={() => setFormModal({ open: false, editing: null })}
        editing={formModal.editing}
      />

    </div>
  );
};
