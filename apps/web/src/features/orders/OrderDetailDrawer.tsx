import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Printer,
  Edit3,
  Trash2,
  Send,
  Wallet,
  Check,
  Clock,
  History,
  Camera,
  ImagePlus,
  CheckCircle2,
  X,
  Calendar,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatDate, formatDateTime, formatMoney, localizeDentalLabel } from '@/lib/format';
import {
  Badge,
  Button,
  CollapsibleSection,
  ConfirmDialog,
  Drawer,
  GroupedSection,
  Input,
  Modal,
  Select,
} from '@/components/ui/Primitives';
import { DentureIllustration } from '@/features/tooth-chart/DentureIllustration';
import { DentalChart, type ToothVisualInfo } from '@/features/tooth-chart/DentalChart';
import type { OrderWorkGroupMeta } from '@dentallab/shared';
import { PhotoManager, type MediaItem } from '@/components/ui/PhotoManager';
import { StlViewer } from './StlViewer';
import { toast } from 'sonner';
import { ShadeBadge } from '@/lib/shades';
import { orderTechnicianNames, orderTechnicians } from '@/lib/order-technicians';

export const OrderDetailDrawer: React.FC<{
  orderId: string | null;
  onClose: () => void;
  onEdit: (order: any) => void;
}> = ({ orderId, onClose, onEdit }) => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can, activeMembership } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';

  const commentCamRef = useRef<HTMLInputElement>(null);
  const commentFileRef = useRef<HTMLInputElement>(null);

  const [commentText, setCommentText] = useState('');
  const [commentFiles, setCommentFiles] = useState<File[]>([]);
  const [isInternal, setIsInternal] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [activeStl, setActiveStl] = useState<{ url: string; name: string } | null>(null);
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [approveAmount, setApproveAmount] = useState('');
  const [approving, setApproving] = useState(false);
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState('cash');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutComment, setPayoutComment] = useState('');
  const [paying, setPaying] = useState(false);

  const isDoctor = activeMembership?.roleCode === 'DOCTOR';
  const canSeeFinancials = can(PERMISSIONS.ORDERS_VIEW_FINANCIALS);
  const canPayout = can(PERMISSIONS.SALARIES_PAYOUT);
  const currencyLabel = currency === 'UAH' ? 'грн' : currency;

  const { data: order, isLoading } = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => apiRequest(`/orders/${orderId}`),
    enabled: Boolean(orderId),
  });

  const { data: statuses = [] } = useQuery({
    queryKey: ['statuses'],
    queryFn: () => apiRequest('/orders/statuses'),
    enabled: Boolean(orderId),
  });

  if (!orderId) return null;

  const handleStatusChange = async (statusId: string) => {
    try {
      await apiRequest(`/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { statusId },
      });
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Статус наряду оновлено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const uploadAttachments = async (files: File[], category: 'order' | 'completed_work') => {
    for (const file of files) {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('category', category);
      await apiRequest(`/orders/${orderId}/attachments`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
    }
    queryClient.invalidateQueries({ queryKey: ['order', orderId] });
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    toast.success(
      category === 'completed_work'
        ? 'Фото виконаної роботи додано'
        : `Завантажено файлів: ${files.length}`,
    );
  };

  const replaceAttachment = async (item: MediaItem, newFile: File) => {
    const fd = new FormData();
    fd.append('file', newFile);
    await apiRequest(`/orders/${orderId}/attachments/${item.id}`, {
      method: 'PATCH',
      body: fd,
      isFormData: true,
    });
    queryClient.invalidateQueries({ queryKey: ['order', orderId] });
  };

  const deleteAttachment = async (item: MediaItem) => {
    await apiRequest(`/orders/${orderId}/attachments/${item.id}`, { method: 'DELETE' });
    queryClient.invalidateQueries({ queryKey: ['order', orderId] });
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    toast.success('Файл видалено');
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() && commentFiles.length === 0) return;
    setSendingComment(true);
    try {
      const createdComment = await apiRequest(`/orders/${orderId}/comments`, {
        method: 'POST',
        body: { body: commentText.trim() || '📷 Фото до коментаря', isInternal },
      });
      // Attach any selected photos directly to this comment!
      if (commentFiles.length > 0 && createdComment?.id) {
        for (const f of commentFiles) {
          const fd = new FormData();
          fd.append('file', f);
          fd.append('category', 'comment');
          fd.append('commentId', createdComment.id);
          await apiRequest(`/orders/${orderId}/attachments`, {
            method: 'POST',
            body: fd,
            isFormData: true,
          });
        }
      }
      setCommentText('');
      setCommentFiles([]);
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSendingComment(false);
    }
  };

  const handleDelete = async () => {
    try {
      await apiRequest(`/orders/${orderId}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['incoming-orders-count'] });
      toast.success('Наряд видалено');
      setDeleteOpen(false);
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openApprove = () => {
    setApproveAmount(
      order?.totalTechPay != null && Number(order.totalTechPay) > 0 ? String(order.totalTechPay) : '',
    );
    setApproveModalOpen(true);
  };

  const submitApprove = async () => {
    const raw = approveAmount.replace(',', '.').trim();
    let payload: { totalTechPay?: number } = {};
    if (raw !== '') {
      const val = Number(raw);
      if (!Number.isFinite(val) || val < 0) {
        toast.error(`Вкажіть коректну загальну вартість роботи (${currencyLabel})`);
        return;
      }
      payload = { totalTechPay: val };
    }
    setApproving(true);
    try {
      await apiRequest(`/orders/${orderId}/approve`, {
        method: 'POST',
        body: payload,
      });
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['incoming-orders-count'] });
      setApproveModalOpen(false);
      toast.success('Наряд схвалено і передано в роботу');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setApproving(false);
    }
  };

  const openPayout = () => {
    setPayoutAmount(
      order?.totalTechPay != null && Number(order.totalTechPay) > 0 ? String(order.totalTechPay) : '',
    );
    setPayoutMethod('cash');
    setPayoutComment('');
    setPayoutModalOpen(true);
  };

  const submitPayout = async () => {
    const existingPay = Number(order?.totalTechPay || 0);
    const val = existingPay > 0 ? existingPay : Number(payoutAmount.replace(',', '.').trim());
    if (!Number.isFinite(val) || val <= 0) {
      toast.error(`Вкажіть суму до виплати (${currencyLabel})`);
      return;
    }
    setPaying(true);
    try {
      await apiRequest(`/orders/${orderId}/payout`, {
        method: 'POST',
        body: { amount: val, paymentMethod: payoutMethod, comment: payoutComment },
      });
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['tech-payout-history'] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setPayoutModalOpen(false);
      toast.success('Наряд оплачено');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setPaying(false);
    }
  };

  const workColorByTooth: Record<string, string> = {};
  const toothVisuals: Record<string, ToothVisualInfo> = {};
  const orderConstructions: OrderWorkGroupMeta[] = (order?.items || []).map((it: any, idx: number) => {
    const meta = (it.metadata && typeof it.metadata === 'object' ? it.metadata : it.metadataJson || {}) as any;
    const col = meta.color || it.workItem?.defaultColor || '#16A34A';
    const codes: string[] = Array.isArray(it.toothCodes) ? it.toothCodes : [];
    const teethEntries =
      Array.isArray(meta.teeth) && meta.teeth.length > 0
        ? meta.teeth
        : codes.map((c: string) => ({
            toothCode: c,
            workTypeName: it.titleSnapshot,
            shortLabel: (it.titleSnapshot || '').slice(0, 6),
          }));
    const bridgeLabel =
      meta.constructionType === 'bridge' && meta.bridgeNumber ? `М${meta.bridgeNumber}` : undefined;
    for (const te of teethEntries) {
      const toothColor = te.color || col;
      workColorByTooth[te.toothCode] = toothColor;
      toothVisuals[te.toothCode] = {
        color: toothColor,
        workLabel: `${localizeDentalLabel(te.workTypeName || '')}${te.roleName ? ` · ${localizeDentalLabel(te.roleName)}` : ''}`,
        shortLabel: localizeDentalLabel(te.shortLabel || te.workTypeName || '').slice(0, 6),
        bridgeLabel,
        role: te.role,
        roleShort: te.role === 'abutment' ? 'Оп' : te.role === 'pontic' ? 'Понт' : undefined,
        groupName: localizeDentalLabel(meta.groupName || it.titleSnapshot || ''),
      };
    }
    return {
      groupId: meta.groupId || it.id || `grp-${idx}`,
      groupName: localizeDentalLabel(meta.groupName || it.titleSnapshot || ''),
      constructionType: meta.constructionType || 'single',
      constructionTypeName: meta.constructionTypeName || 'Конструкція',
      jaw: meta.jaw ?? null,
      dentureTeeth: Array.isArray(meta.dentureTeeth) ? meta.dentureTeeth.map(String) : undefined,
      bridgeNumber: meta.bridgeNumber ?? null,
      color: col,
      teeth: teethEntries,
      manualTechPay: it.manualTechPay ?? meta.manualTechPay ?? null,
    };
  });

  const allAttachments: any[] = order?.attachments || [];
  const orderAttachments = allAttachments.filter((a) => !a.category || a.category === 'order');
  const completedWorkPhotos = allAttachments.filter((a) => a.category === 'completed_work');
  const commentPhotosByCommentId = new Map<string, MediaItem[]>();
  for (const a of allAttachments) {
    if (a.category === 'comment' && a.commentId) {
      const list = commentPhotosByCommentId.get(a.commentId) || [];
      list.push(a);
      commentPhotosByCommentId.set(a.commentId, list);
    }
  }

  return (
    <>
      <Drawer
        open={Boolean(orderId)}
        onClose={onClose}
        title={order ? `${order.patientName}` : 'Завантаження...'}
        subtitle={order ? `Наряд ${order.orderNumber} · ${order.doctor?.fullName}` : ''}
        width="xl"
        headerActions={
          order && (
            <div className="flex items-center gap-1.5">
              {can(PERMISSIONS.DOCUMENTS_PRINT) && (
                <Button
                  size="sm"
                  variant="outline"
                  pill
                  onClick={() => window.open(buildDownloadUrl(`/documents/orders/${order.id}/pdf`), '_blank')}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">PDF</span>
                </Button>
              )}
              {order.approvalStatus === 'pending' && can(PERMISSIONS.ORDERS_VIEW_ALL) && can(PERMISSIONS.ORDERS_EDIT) && (
                <Button
                  size="sm"
                  pill
                  onClick={openApprove}
                  className="!bg-emerald-600 hover:!bg-emerald-700 !text-white"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Схвалити наряд</span>
                </Button>
              )}
              {can(PERMISSIONS.ORDERS_EDIT) && (
                <Button size="sm" pill onClick={() => onEdit(order)}>
                  <Edit3 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Редагувати</span>
                </Button>
              )}
              {can(PERMISSIONS.ORDERS_DELETE) && (
                <Button size="sm" variant="ghost" pill onClick={() => setDeleteOpen(true)}>
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                </Button>
              )}
            </div>
          )
        }
      >
        {isLoading || !order ? (
          <div className="py-12 text-center text-sm text-slate-400">Завантаження наряду...</div>
        ) : (
          <div className="space-y-5">
            {/* Status Pipeline Bar (or Pending Approval Banner for doctor orders) */}
            {order.approvalStatus === 'pending' ? (
              <div className="surface-card border border-amber-400/70 bg-amber-50/85 dark:bg-amber-950/35 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge color="#D97706">Очікує підтвердження</Badge>
                    <span className="text-xs font-semibold text-amber-900 dark:text-amber-100">
                      Від лікаря: {order.doctor?.fullName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-amber-900/80 dark:text-amber-200/80">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Подано: <strong>{formatDateTime(order.submittedAt || order.createdAt)}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-rose-500" />
                      Дедлайн: <strong>{formatDate(order.dueDate)}</strong>
                    </span>
                  </div>
                </div>
                {can(PERMISSIONS.ORDERS_VIEW_ALL) && can(PERMISSIONS.ORDERS_EDIT) && (
                  <p className="text-xs text-amber-800/90 dark:text-amber-200/80">
                    Перед схваленням ви можете натиснути «Редагувати», щоб вказати техніка, відтінок, зуби, матеріали або вартість роботи.
                  </p>
                )}
              </div>
            ) : (
            <div className="surface-card border border-slate-200/70 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Етап виробництва
                </span>
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    Дата видачі: <strong>{formatDate(order.issuedDate || order.createdAt)}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-rose-500" />
                    Дедлайн: <strong>{formatDate(order.dueDate)}</strong>
                  </span>
                </div>
              </div>

              {can(PERMISSIONS.ORDERS_CHANGE_STATUS) ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(statuses as any[]).map((st) => {
                      const active = st.id === order.statusId;
                      return (
                        <button
                          key={st.id}
                          onClick={() => !active && handleStatusChange(st.id)}
                          style={
                            active
                              ? { backgroundColor: st.color, color: '#fff', borderColor: st.color }
                              : { borderColor: `${st.color}45`, color: st.color }
                          }
                          className="px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer hover:opacity-90"
                        >
                          {st.name}
                        </button>
                      );
                    })}
                  </div>
                  {canSeeFinancials && order.status?.isFinal && (
                    order.techPayoutStatus === 'paid' ? (
                      <Badge color="#10B981">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Оплачено {order.techPaidAmount != null ? formatMoney(order.techPaidAmount, order.currency) : ''}
                      </Badge>
                    ) : (
                      <Badge color="#F59E0B">Невиплачено</Badge>
                    )
                  )}
                </div>
              ) : (
                <Badge color={order.status?.color}>{order.status?.name}</Badge>
              )}

              {/* Payout bar for lab owner/admin on approved orders */}
              {canSeeFinancials && (
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2 flex-wrap">
                    <Wallet className="w-4 h-4 accent-text" />
                    <span>Загальна вартість роботи:</span>
                    <strong className="font-display text-sm tabular-nums text-slate-900 dark:text-white">
                      {order.totalTechPay != null && Number(order.totalTechPay) > 0
                        ? formatMoney(order.totalTechPay, order.currency)
                        : 'Не вказано'}
                    </strong>
                    {order.techPayoutStatus === 'paid' && order.techPaidAt && (
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                        · Виплачено {formatDateTime(order.techPaidAt)}
                        {order.techPayout?.paidBy?.fullName ? ` (${order.techPayout.paidBy.fullName})` : ''}
                      </span>
                    )}
                  </div>
                  {order.status?.isFinal && order.techPayoutStatus !== 'paid' && canPayout && (
                    <Button size="sm" pill onClick={openPayout} className="!bg-emerald-600 hover:!bg-emerald-700 !text-white">
                      <Wallet className="w-3.5 h-3.5" /> Виплатити
                    </Button>
                  )}
                </div>
              )}
            </div>
            )}

            {/* Key Info (Doctor, Technician [hidden from doctors], Shade & Works Count) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="surface-card border border-slate-200/65 dark:border-white/10 p-3.5">
                <div className="text-[11px] text-slate-400">Лікар</div>
                <div className="font-bold text-sm mt-0.5 truncate">{order.doctor?.fullName}</div>
                <div className="text-xs text-slate-500 truncate">
                  {order.doctor?.clinicName || order.doctor?.phone || '—'}
                </div>
              </div>
              {!isDoctor ? (
                <div className="surface-card border border-slate-200/65 dark:border-white/10 p-3.5">
                  <div className="text-[11px] text-slate-400">
                    {orderTechnicians(order).length > 1 ? `Техніки (${orderTechnicians(order).length})` : 'Технік'}
                  </div>
                  <div className="font-bold text-sm mt-0.5" title={orderTechnicianNames(order)}>
                    {orderTechnicians(order).length
                      ? orderTechnicians(order).map((t) => <div key={t.id} className="truncate">{t.name}</div>)
                      : 'Не призначено'}
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    Відтінок: {order.toothShade ? <ShadeBadge shade={order.toothShade} /> : '—'}
                  </div>
                </div>
              ) : (
                <div className="surface-card border border-slate-200/65 dark:border-white/10 p-3.5">
                  <div className="text-[11px] text-slate-400">Відтінок зубів</div>
                  <div className="mt-1">
                    {order.toothShade ? <ShadeBadge shade={order.toothShade} /> : '—'}
                  </div>
                </div>
              )}
              <div className="surface-card border border-slate-200/65 dark:border-white/10 p-3.5 col-span-2 sm:col-span-1">
                <div className="text-[11px] text-slate-400">Конструкцій / Зубів</div>
                <div className="font-display font-extrabold text-base tabular-nums mt-0.5">
                  {orderConstructions.length} / {Object.keys(toothVisuals).length}
                </div>
              </div>
            </div>

            {order.comment && (
              <div className="surface-card border border-slate-200/65 dark:border-white/10 p-3.5 text-sm text-slate-700 dark:text-slate-200">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Коментар до наряду
                </span>
                {order.comment}
              </div>
            )}

            {/* Interactive Read-Only 3-Variant Dental Chart (EXPANDED by default!) */}
            <CollapsibleSection title="Повна зубна формула" defaultOpen>
              <div className="p-2 sm:p-4">
                <DentalChart
                  readOnly
                  compact
                  selectedTeeth={[]}
                  annotations={(order.teeth || []).map((t: any) => ({
                    toothCode: t.toothCode,
                    dentition: t.dentition,
                    state: t.state,
                    colorHex: t.colorHex,
                    comment: t.comment,
                  }))}
                  workColorByTooth={workColorByTooth}
                  toothVisuals={toothVisuals}
                  constructions={orderConstructions}
                  toothConnections={order.toothConnections || []}
                />
              </div>
            </CollapsibleSection>

            {/* Independent Constructions Breakdown (COLLAPSED by default, expandable on click!) */}
            <CollapsibleSection
              title={`Роботи (${order.items?.length || 0})`}
              subtitle="Розгорнути «Роботи»"
              defaultOpen={false}
              trailing={
                !isDoctor ? (
                  <div className="text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Оплата техніку
                    </div>
                    <div className="font-display font-extrabold text-xs sm:text-sm tabular-nums text-blue-600 dark:text-blue-400">
                      {order.totalTechPay != null && Number(order.totalTechPay) > 0
                        ? formatMoney(order.totalTechPay, order.currency)
                        : 'Не вказано'}
                    </div>
                  </div>
                ) : undefined
              }
            >
              <div className="divide-y divide-slate-100 dark:divide-white/10 -mx-4 -mb-4">
                {(order.items || []).map((it: any, idx: number) => {
                  const grp = orderConstructions[idx];
                  const manualPay = it.manualTechPay ?? grp?.manualTechPay ?? null;
                  return (
                    <div
                      key={it.id}
                      style={{ borderLeftColor: grp?.color || '#16A34A' }}
                      className="p-4 border-l-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: grp?.color || '#16A34A' }}
                            />
                            <span className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                              {localizeDentalLabel(it.titleSnapshot || '')}
                            </span>
                            {grp?.constructionType === 'bridge' && (
                              <Badge color={grp.color} className="text-[10px]">
                                Мостоподібна конструкція
                              </Badge>
                            )}
                          </div>
                          {!isDoctor && it.assignedTechnician?.user?.fullName && (
                            <div className="text-xs text-slate-400 mt-0.5">
                              Технік: {it.assignedTechnician.user.fullName}
                            </div>
                          )}
                        </div>
                        {!isDoctor && (
                          <div className="text-right shrink-0">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Оплата техніку
                            </div>
                            <div className="font-display font-extrabold text-base tabular-nums text-blue-600 dark:text-blue-400">
                              {manualPay != null && manualPay > 0
                                ? formatMoney(manualPay, order.currency)
                                : 'Не вказано'}
                            </div>
                          </div>
                        )}
                      </div>

                      <DentureIllustration type={grp?.constructionType} />

                      {grp?.teeth && grp.teeth.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {grp.teeth.map((te) => (
                            <span
                              key={te.toothCode}
                              style={{
                                backgroundColor: `${grp.color}18`,
                                borderColor: `${grp.color}45`,
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs"
                            >
                              <strong className="font-mono-num" style={{ color: grp.color }}>
                                {te.toothCode}
                              </strong>
                              <span className="text-slate-700 dark:text-slate-200 font-medium">
                                {localizeDentalLabel(te.workTypeName || '')}
                              </span>
                              {te.roleName && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-slate-900/10 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                                  {te.role === 'abutment' ? 'Опора' : te.role === 'pontic' ? 'Понтик' : localizeDentalLabel(te.roleName || '')}
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </CollapsibleSection>

            {/* Order Photos & STL Scans */}
            <GroupedSection title={`Фото наряду та 3D STL (${orderAttachments.length})`}>
              <div className="p-4 space-y-3">
                {activeStl && <StlViewer url={activeStl.url} fileName={activeStl.name} />}
                <PhotoManager
                  items={orderAttachments}
                  allowAllFiles
                  readOnly={!can(PERMISSIONS.ORDERS_UPLOAD_FILES)}
                  emptyText="Прикріпіть фотопротокол, фото відтінку, рентген або 3D скан (.stl)"
                  onAddFiles={(files) => uploadAttachments(files, 'order')}
                  onReplaceItem={replaceAttachment}
                  onDeleteItem={deleteAttachment}
                  onOpenStl={(item) => setActiveStl({ url: item.storagePath, name: item.fileName })}
                />
              </div>
            </GroupedSection>

            {/* Completed Work Photos (dedicated gallery for finished lab prostheses!) */}
            <GroupedSection
              title={`Фото виконаної роботи (${completedWorkPhotos.length})`}
              action={
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Контроль якості
                </span>
              }
            >
              <div className="p-4">
                <PhotoManager
                  items={completedWorkPhotos}
                  readOnly={!can(PERMISSIONS.ORDERS_UPLOAD_FILES)}
                  emptyText="Сфотографуйте готову роботу перед видачею лікарю"
                  onAddFiles={(files) => uploadAttachments(files, 'completed_work')}
                  onReplaceItem={replaceAttachment}
                  onDeleteItem={deleteAttachment}
                />
              </div>
            </GroupedSection>

            {/* Comments with Photo Attachments */}
            <GroupedSection title={`Коментарі (${order.comments?.length || 0})`}>
              <div className="p-4 space-y-3">
                <div className="space-y-2.5 max-h-72 overflow-y-auto">
                  {(order.comments || []).length === 0 ? (
                    <div className="text-center py-3 text-xs text-slate-400">
                      Коментарів ще немає
                    </div>
                  ) : (
                    (order.comments || []).map((c: any) => {
                      const cPhotos = commentPhotosByCommentId.get(c.id) || [];
                      return (
                        <div
                          key={c.id}
                          className="p-3 radius-control bg-slate-50 dark:bg-slate-950/70 border border-slate-200/60 dark:border-slate-800 space-y-2"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {c.author?.fullName}
                              {c.isInternal && (
                                <Badge color="#F59E0B" className="ml-1.5 text-[10px]">
                                  Внутрішній
                                </Badge>
                              )}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {formatDateTime(c.createdAt)}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700 dark:text-slate-300">{c.body}</p>
                          {cPhotos.length > 0 && (
                            <PhotoManager
                              items={cPhotos}
                              compact
                              readOnly={!can(PERMISSIONS.ORDERS_UPLOAD_FILES)}
                              onReplaceItem={replaceAttachment}
                              onDeleteItem={deleteAttachment}
                            />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {can(PERMISSIONS.ORDERS_COMMENT) && (
                  <form onSubmit={handleAddComment} className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {/* Hidden camera & gallery inputs for comment photos */}
                    <input
                      ref={commentCamRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          setCommentFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                        }
                        e.target.value = '';
                      }}
                    />
                    <input
                      ref={commentFileRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          setCommentFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                        }
                        e.target.value = '';
                      }}
                    />

                    {/* Draft comment photos preview strip */}
                    {commentFiles.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {commentFiles.map((f, idx) => (
                          <div key={idx} className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200">
                            <img
                              src={URL.createObjectURL(f)}
                              alt={f.name}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setCommentFiles((arr) => arr.filter((_, i) => i !== idx))}
                              className="absolute top-0.5 right-0.5 w-4.5 h-4.5 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Написати коментар..."
                        className="flex-1 min-w-[160px] h-10 px-3.5 rounded-full text-sm bg-slate-100/80 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => commentCamRef.current?.click()}
                        title="Зробити фото до коментаря"
                        className="w-9.5 h-9.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => commentFileRef.current?.click()}
                        title="Додати фото з галереї"
                        className="w-9.5 h-9.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4" />
                      </button>
                      {activeMembership?.roleCode !== 'DOCTOR' && (
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isInternal}
                            onChange={(e) => setIsInternal(e.target.checked)}
                          />
                          Лаб.
                        </label>
                      )}
                      <Button type="submit" size="sm" pill disabled={sendingComment}>
                        <Send className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </GroupedSection>

            {/* Collapsible History Log */}
            <CollapsibleSection
              title={`Історія змін (${order.history?.length || 0})`}
              badge={<History className="w-3.5 h-3.5 text-slate-400" />}
            >
              <div className="space-y-1.5">
                {(order.history || []).map((h: any) => {
                  const cj = h.changesJson || {};
                  const isPriceEvt = h.action === 'PRICE_ADJUSTED';
                  return (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 py-1.5 border-b border-slate-100 dark:border-slate-800/70 last:border-none"
                    >
                      <span>
                        <strong className="text-slate-700 dark:text-slate-300">
                          {h.actor?.fullName || 'Система'}
                        </strong>{' '}
                        · {isPriceEvt ? 'Зміна вартості' : h.action}
                        {cj.to ? ` → ${cj.to}` : ''}
                        {isPriceEvt && (
                          <span className="ml-1.5 text-amber-600 dark:text-amber-400 font-semibold tabular-nums">
                            (Початкова: {formatMoney(cj.initialAutoPrice ?? cj.previousTotalPrice ?? 0, order.currency)} → Змінена: {formatMoney(cj.newTotalPrice ?? 0, order.currency)}
                            {cj.reason ? ` · ${cj.reason}` : ''})
                          </span>
                        )}
                      </span>
                      <span className="text-[11px]">{formatDateTime(h.createdAt)}</span>
                    </div>
                  );
                })}
              </div>
            </CollapsibleSection>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Видалити наряд?"
        description={`Наряд ${order?.orderNumber} (${order?.patientName}) буде переміщено в архів видалених.`}
        confirmLabel="Видалити"
      />

      <Modal
        open={approveModalOpen}
        onClose={() => !approving && setApproveModalOpen(false)}
        title="Схвалити наряд від лікаря"
        subtitle={order ? `${order.orderNumber} · ${order.patientName}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setApproveModalOpen(false)} disabled={approving}>
              Скасувати
            </Button>
            <Button
              pill
              onClick={submitApprove}
              disabled={approving}
              className="!bg-emerald-600 hover:!bg-emerald-700 !text-white"
            >
              <Check className="w-4 h-4" />
              {approving ? 'Схвалення...' : 'Схвалити наряд'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Після схвалення наряд перейде в загальний розділ «Наряди» зі статусом «В роботі».
          </p>
          <Input
            label={`Загальна вартість роботи (${currencyLabel})`}
            type="number"
            min={0}
            step="any"
            value={approveAmount}
            onChange={(e) => setApproveAmount(e.target.value)}
            placeholder="Необов’язково (наприклад, 500)"
          />
          {can(PERMISSIONS.ORDERS_EDIT) && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                setApproveModalOpen(false);
                if (order) onEdit(order);
              }}
            >
              <Edit3 className="w-3.5 h-3.5" /> Спочатку відредагувати деталі наряду
            </Button>
          )}
        </div>
      </Modal>

      <Modal
        open={payoutModalOpen}
        onClose={() => !paying && setPayoutModalOpen(false)}
        title="Виплатити наряд"
        subtitle={order ? `${order.orderNumber} · ${order.patientName}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="outline" pill onClick={() => setPayoutModalOpen(false)} disabled={paying}>
              Скасувати
            </Button>
            <Button
              pill
              onClick={submitPayout}
              disabled={paying}
              className="!bg-emerald-600 hover:!bg-emerald-700 !text-white"
            >
              <Wallet className="w-4 h-4" />
              {paying ? 'Виплата...' : 'Підтвердити виплату'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {order && Number(order.totalTechPay || 0) > 0 ? (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Сума до виплати
              </div>
              <div className="font-display font-extrabold text-2xl tabular-nums text-emerald-800 dark:text-emerald-200 mt-0.5">
                {formatMoney(order.totalTechPay, order.currency || currency)}
              </div>
              {orderTechnicianNames(order) && (
                <div className="text-xs text-emerald-700/80 dark:text-emerald-300/80 mt-1">
                  Технік(и): {orderTechnicianNames(order)}
                </div>
              )}
            </div>
          ) : (
            <Input
              label={`Сума до виплати (${currencyLabel}) *`}
              type="number"
              min={0.01}
              step="any"
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              placeholder="Наприклад, 500"
              required
            />
          )}
          <Select label="Спосіб виплати" value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value)}>
            <option value="cash">Готівка</option>
            <option value="card">На картку</option>
            <option value="bank_transfer">Банківський переказ</option>
            <option value="other">Інше</option>
          </Select>
          <Input
            label="Коментар (необов’язково)"
            value={payoutComment}
            onChange={(e) => setPayoutComment(e.target.value)}
            placeholder="Наприклад, виплачено повністю"
          />
        </div>
      </Modal>
    </>
  );
};
