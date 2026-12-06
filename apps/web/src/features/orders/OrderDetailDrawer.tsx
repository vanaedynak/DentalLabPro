import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Printer,
  Edit3,
  Trash2,
  Upload,
  Send,
  CreditCard,
  Clock,
  FileText,
  Image as ImageIcon,
  Box,
  History,
} from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest, buildDownloadUrl } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { Badge, Button, ConfirmDialog, Drawer, Input, Modal, Select } from '@/components/ui/Primitives';
import { DentalChart } from '@/features/tooth-chart/DentalChart';
import { StlViewer } from './StlViewer';
import { toast } from 'sonner';

export const OrderDetailDrawer: React.FC<{
  orderId: string | null;
  onClose: () => void;
  onEdit: (order: any) => void;
}> = ({ orderId, onClose, onEdit }) => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can, activeMembership } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';

  const [commentText, setCommentText] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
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
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Статус наряду оновлено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiRequest(`/orders/${orderId}/attachments`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      toast.success(`Файл «${file.name}» завантажено`);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    try {
      await apiRequest(`/orders/${orderId}/comments`, {
        method: 'POST',
        body: { body: commentText.trim(), isInternal },
      });
      setCommentText('');
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRecordPayment = async () => {
    const amt = Number(payAmount);
    if (!amt || amt <= 0 || !order) return;
    try {
      await apiRequest('/finance/payments', {
        method: 'POST',
        body: {
          doctorId: order.doctorId,
          orderId: order.id,
          amount: amt,
          paymentMethod: payMethod,
          kind: amt < (order.debtAmount ?? 0) ? 'prepayment' : 'payment',
          comment: `Оплата по наряду ${order.orderNumber}`,
        },
      });
      setPayOpen(false);
      setPayAmount('');
      queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['finance'] });
      toast.success('Оплату зареєстровано');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDelete = async () => {
    try {
      await apiRequest(`/orders/${orderId}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Наряд видалено');
      setDeleteOpen(false);
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const workColorByTooth: Record<string, string> = {};
  for (const it of order?.items || []) {
    const col = it.workItem?.defaultColor || '#0D9488';
    for (const tc of it.toothCodes || []) workColorByTooth[tc] = col;
  }

  return (
    <>
      <Drawer
        open={Boolean(orderId)}
        onClose={onClose}
        title={order ? `Наряд ${order.orderNumber}` : 'Завантаження...'}
        subtitle={order ? `${order.patientName} • ${order.doctor?.fullName}` : ''}
        width="xl"
        headerActions={
          order && (
            <div className="flex items-center gap-1.5">
              {can(PERMISSIONS.DOCUMENTS_PRINT) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(buildDownloadUrl(`/documents/orders/${order.id}/pdf`), '_blank')}
                >
                  <Printer className="w-3.5 h-3.5" /> PDF
                </Button>
              )}
              {can(PERMISSIONS.ORDERS_EDIT) && (
                <Button size="sm" variant="secondary" onClick={() => onEdit(order)}>
                  <Edit3 className="w-3.5 h-3.5" /> Редагувати
                </Button>
              )}
              {can(PERMISSIONS.ORDERS_DELETE) && (
                <Button size="sm" variant="ghost" onClick={() => setDeleteOpen(true)}>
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
          <div className="space-y-6">
            {/* Status Pipeline Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">Статус:</span>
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
                              : { borderColor: `${st.color}55`, color: st.color }
                          }
                          className="px-2.5 py-1 rounded-full text-xs font-semibold border transition cursor-pointer hover:opacity-90"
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

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Clock className="w-3.5 h-3.5" />
                Термін: <strong className="text-slate-800 dark:text-slate-100">{formatDate(order.dueDate)}</strong>
              </div>
            </div>

            {/* Key Info & Financials */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Лікар</div>
                <div className="font-semibold text-sm mt-0.5">{order.doctor?.fullName}</div>
                <div className="text-xs text-slate-500">{order.doctor?.clinicName || order.doctor?.phone}</div>
              </div>
              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Технік</div>
                <div className="font-semibold text-sm mt-0.5">
                  {order.technician?.user?.fullName || 'Не призначено'}
                </div>
                <div className="text-xs text-slate-500">Відтінок: {order.toothShade || '—'}</div>
              </div>
              {order.totalDoctorPrice != null && (
                <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-400">Вартість / Оплачено</div>
                  <div className="font-display font-bold text-base tabular-nums mt-0.5">
                    {formatMoney(order.totalDoctorPrice, order.currency)}
                  </div>
                  <div className="flex items-center justify-between text-xs mt-0.5">
                    <span className="text-emerald-600 tabular-nums">
                      Опл: {formatMoney(order.paidAmount, order.currency)}
                    </span>
                    {can(PERMISSIONS.FINANCE_RECEIVE_PAYMENT) && (order.debtAmount ?? 0) > 0 && (
                      <button
                        onClick={() => {
                          setPayAmount(String(order.debtAmount));
                          setPayOpen(true);
                        }}
                        className="accent-text font-semibold hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <CreditCard className="w-3 h-3" /> Оплата
                      </button>
                    )}
                  </div>
                </div>
              )}
              {order.totalTechPay != null && (
                <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-400">
                    {order.labProfit != null ? 'Техніку / Прибуток лаб.' : 'Ваш заробіток'}
                  </div>
                  <div className="font-display font-bold text-base tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
                    {formatMoney(order.totalTechPay, order.currency)}
                  </div>
                  {order.labProfit != null && (
                    <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                      Прибуток: {formatMoney(order.labProfit, order.currency)}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Visual Tooth Formula */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Зубна формула
              </h4>
              <DentalChart
                readOnly
                selectedTeeth={(order.teeth || []).map((t: any) => t.toothCode)}
                annotations={(order.teeth || []).map((t: any) => ({
                  toothCode: t.toothCode,
                  dentition: t.dentition,
                  state: t.state,
                  colorHex: t.colorHex,
                  comment: t.comment,
                }))}
                workColorByTooth={workColorByTooth}
              />
            </div>

            {/* Works Breakdown */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Перелік робіт ({order.items?.length || 0})
              </h4>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500">
                    <tr>
                      <th className="p-3 text-left">Робота</th>
                      <th className="p-3 text-left">Зуби</th>
                      <th className="p-3 text-right">К-сть</th>
                      {order.totalDoctorPrice != null && <th className="p-3 text-right">Лікарю</th>}
                      {order.totalTechPay != null && <th className="p-3 text-right">Техніку</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(order.items || []).map((it: any) => (
                      <tr key={it.id}>
                        <td className="p-3 font-medium">{it.titleSnapshot}</td>
                        <td className="p-3 font-mono-num text-xs text-slate-500">
                          {it.toothCodes?.length ? it.toothCodes.join(', ') : '—'}
                        </td>
                        <td className="p-3 text-right tabular-nums">{it.quantity}</td>
                        {order.totalDoctorPrice != null && (
                          <td className="p-3 text-right font-semibold tabular-nums">
                            {formatMoney(it.lineDoctorTotal, order.currency)}
                          </td>
                        )}
                        {order.totalTechPay != null && (
                          <td className="p-3 text-right tabular-nums text-blue-600 dark:text-blue-400">
                            {formatMoney(it.lineTechTotal, order.currency)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Photos & STL Attachments */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Фотографії та 3D STL-файли ({order.attachments?.length || 0})
                </h4>
                {can(PERMISSIONS.ORDERS_UPLOAD_FILES) && (
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Завантаження...' : 'Додати фото / STL'}
                    <input type="file" className="hidden" onChange={handleUpload} disabled={uploading} />
                  </label>
                )}
              </div>

              {activeStl && <StlViewer url={activeStl.url} fileName={activeStl.name} />}

              {(order.attachments || []).length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
                  Прикріпіть фотопротокол, рентген або 3D скан (.stl)
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {order.attachments.map((att: any) => (
                    <div
                      key={att.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950"
                    >
                      {att.kind === 'photo' ? (
                        <a href={att.storagePath} target="_blank" rel="noreferrer">
                          <img
                            src={att.storagePath}
                            alt={att.fileName}
                            className="w-full h-28 object-cover hover:opacity-90"
                          />
                        </a>
                      ) : (
                        <div className="h-28 flex flex-col items-center justify-center p-3 text-center">
                          {att.kind === 'stl' ? (
                            <Box className="w-8 h-8 text-teal-500 mb-1" />
                          ) : (
                            <FileText className="w-8 h-8 text-slate-400 mb-1" />
                          )}
                          {att.kind === 'stl' ? (
                            <button
                              type="button"
                              onClick={() => setActiveStl({ url: att.storagePath, name: att.fileName })}
                              className="text-xs font-semibold accent-text hover:underline cursor-pointer"
                            >
                              Відкрити 3D-перегляд
                            </button>
                          ) : (
                            <a
                              href={att.storagePath}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-semibold accent-text hover:underline"
                            >
                              Завантажити
                            </a>
                          )}
                        </div>
                      )}
                      <div className="px-2.5 py-1.5 text-[11px] truncate text-slate-600 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-800 flex items-center gap-1">
                        {att.kind === 'photo' ? <ImageIcon className="w-3 h-3 shrink-0" /> : null}
                        <span className="truncate">{att.fileName}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Comments */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Коментарі ({order.comments?.length || 0})
              </h4>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {(order.comments || []).map((c: any) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {c.author?.fullName}
                        {c.isInternal && (
                          <Badge color="#F59E0B" className="ml-1.5 text-[10px]">
                            Внутрішній
                          </Badge>
                        )}
                      </span>
                      <span className="text-[11px] text-slate-400">{formatDateTime(c.createdAt)}</span>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{c.body}</p>
                  </div>
                ))}
              </div>

              {can(PERMISSIONS.ORDERS_COMMENT) && (
                <form onSubmit={handleAddComment} className="flex flex-wrap items-center gap-2">
                  <input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Написати коментар до наряду..."
                    className="flex-1 h-9.5 px-3 rounded-xl text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                  {activeMembership?.roleCode !== 'DOCTOR' && (
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isInternal}
                        onChange={(e) => setIsInternal(e.target.checked)}
                      />
                      Тільки для лаб.
                    </label>
                  )}
                  <Button type="submit" size="sm">
                    <Send className="w-3.5 h-3.5" /> Надіслати
                  </Button>
                </form>
              )}
            </div>

            {/* History Log */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" /> Історія змін
              </h4>
              <div className="space-y-1.5">
                {(order.history || []).map((h: any) => (
                  <div key={h.id} className="flex items-center justify-between text-xs text-slate-500 py-1 border-b border-slate-100 dark:border-slate-800/70">
                    <span>
                      <strong className="text-slate-700 dark:text-slate-300">{h.actor?.fullName || 'Система'}</strong>{' '}
                      • {h.action}
                      {h.changesJson?.to ? ` → ${h.changesJson.to}` : ''}
                    </span>
                    <span className="text-[11px]">{formatDateTime(h.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Quick Payment Modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={`Оплата по наряду ${order?.orderNumber || ''}`}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(false)}>Скасувати</Button>
            <Button onClick={handleRecordPayment}>Зарахувати оплату</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label={`Сума (${currency})`}
            type="number"
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
          />
          <Select label="Спосіб оплати" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
            <option value="cash">Готівка</option>
            <option value="card">Картка</option>
            <option value="bank_transfer">Безготівковий переказ (IBAN)</option>
          </Select>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Видалити наряд?"
        description={`Наряд ${order?.orderNumber} (${order?.patientName}) буде переміщено в архів видалених. Ця дія зафіксується в журналі аудиту.`}
        confirmLabel="Видалити"
      />
    </>
  );
};
