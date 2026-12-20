import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Printer,
  Edit3,
  Trash2,
  Send,
  CreditCard,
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
      toast.success('Наряд видалено');
      setDeleteOpen(false);
      onClose();
    } catch (err: any) {
      toast.error(err.message);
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
            {/* Status Pipeline Bar */}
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
              ) : (
                <Badge color={order.status?.color}>{order.status?.name}</Badge>
              )}
            </div>

            {/* Key Info (Doctor, Technician, Shade & Works Count — no auto price or lab profit) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="surface-card border border-slate-200/65 dark:border-white/10 p-3.5">
                <div className="text-[11px] text-slate-400">Лікар</div>
                <div className="font-bold text-sm mt-0.5 truncate">{order.doctor?.fullName}</div>
                <div className="text-xs text-slate-500 truncate">
                  {order.doctor?.clinicName || order.doctor?.phone || '—'}
                </div>
              </div>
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

            {/* Interactive Read-Only 3-Variant Dental Chart */}
            <CollapsibleSection title="Повна зубна формула">
              <div className="p-4">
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
                />
              </div>
            </CollapsibleSection>

            {/* Independent Constructions Breakdown (each with its exact manual technician pay) */}
            <GroupedSection title={`Роботи й оплата техніку (${order.items?.length || 0})`}>
              <div className="divide-y divide-slate-100 dark:divide-white/10">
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
                          {it.assignedTechnician?.user?.fullName && (
                            <div className="text-xs text-slate-400 mt-0.5">
                              Технік: {it.assignedTechnician.user.fullName}
                            </div>
                          )}
                        </div>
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
            </GroupedSection>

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
    </>
  );
};
