import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, AlertTriangle, ArrowDownLeft, ArrowUpRight, Package } from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatDateTime, formatMoney } from '@/lib/format';
import { Badge, Button, Card, Input, Modal, Select } from '@/components/ui/Primitives';
import { toast } from 'sonner';

export const InventoryPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { activeLaboratory, can } = useAuthStore();
  const currency = activeLaboratory?.defaultCurrency || 'UAH';
  const canManage = can(PERMISSIONS.INVENTORY_MANAGE);
  const canMove = can(PERMISSIONS.INVENTORY_MOVEMENTS);

  const [tab, setTab] = useState<'materials' | 'movements'>('materials');
  const [matModal, setMatModal] = useState(false);
  const [matForm, setMatForm] = useState({
    categoryId: '',
    name: '',
    manufacturer: '',
    sku: '',
    unit: 'pcs',
    quantityOnHand: '10',
    minQuantity: '5',
    purchasePrice: '100',
  });
  const [moveModal, setMoveModal] = useState<{ open: boolean; material: any | null; type: 'receipt' | 'write_off' }>({
    open: false,
    material: null,
    type: 'receipt',
  });
  const [moveForm, setMoveForm] = useState({ quantity: '1', unitCost: '', note: '' });

  const { data } = useQuery({
    queryKey: ['inventory'],
    queryFn: () => apiRequest('/inventory'),
  });
  const { data: movements = [] } = useQuery({
    queryKey: ['inventory-movements'],
    queryFn: () => apiRequest('/inventory/movements'),
    enabled: tab === 'movements',
  });

  const saveMaterial = async () => {
    try {
      await apiRequest('/inventory/materials', {
        method: 'POST',
        body: {
          ...matForm,
          quantityOnHand: Number(matForm.quantityOnHand) || 0,
          minQuantity: Number(matForm.minQuantity) || 0,
          purchasePrice: Number(matForm.purchasePrice) || 0,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      setMatModal(false);
      toast.success('Матеріал додано на склад');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const saveMovement = async () => {
    if (!moveModal.material) return;
    try {
      await apiRequest('/inventory/movements', {
        method: 'POST',
        body: {
          materialId: moveModal.material.id,
          type: moveModal.type,
          quantity: Number(moveForm.quantity),
          unitCost: moveForm.unitCost !== '' ? Number(moveForm.unitCost) : undefined,
          note: moveForm.note,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      setMoveModal({ open: false, material: null, type: 'receipt' });
      toast.success(moveModal.type === 'receipt' ? 'Прихід оформлено' : 'Списання оформлено');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const summary = data?.summary || { totalItems: 0, lowStockCount: 0, totalStockValue: 0 };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
            Склад та облік матеріалів
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Контроль залишків, мінімальних порогів, приходу та автоматичного списання по нарядах
          </p>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => setMatModal(true)}>
            <Plus className="w-4 h-4" /> Додати матеріал
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card padding="sm">
          <div className="text-xs text-slate-400">Найменувань на складі</div>
          <div className="font-display font-extrabold text-2xl tabular-nums mt-1">{summary.totalItems}</div>
        </Card>
        <Card padding="sm">
          <div className="text-xs text-slate-400 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Критичний залишок
          </div>
          <div className="font-display font-extrabold text-2xl tabular-nums text-amber-600 mt-1">
            {summary.lowStockCount}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-xs text-slate-400">Загальна вартість складу</div>
          <div className="font-display font-extrabold text-2xl tabular-nums accent-text mt-1">
            {formatMoney(summary.totalStockValue, currency)}
          </div>
        </Card>
      </div>

      <div className="flex gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 w-fit">
        <button
          onClick={() => setTab('materials')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${tab === 'materials' ? 'accent-bg text-white' : 'text-slate-500'}`}
        >
          Залишки матеріалів
        </button>
        <button
          onClick={() => setTab('movements')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${tab === 'movements' ? 'accent-bg text-white' : 'text-slate-500'}`}
        >
          Історія приходів і списань
        </button>
      </div>

      {tab === 'materials' ? (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="table-cell-density text-left">Матеріал / Виробник</th>
                  <th className="table-cell-density text-left">Категорія</th>
                  <th className="table-cell-density text-right">Залишок</th>
                  <th className="table-cell-density text-right">Мінімум</th>
                  <th className="table-cell-density text-right">Ціна закупівлі</th>
                  <th className="table-cell-density text-right">Вартість</th>
                  {canMove && <th className="table-cell-density text-right">Операції</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.materials || []).map((m: any) => (
                  <tr key={m.id}>
                    <td className="table-cell-density">
                      <div className="font-semibold flex items-center gap-2">
                        <Package className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>{m.name}</span>
                        {m.isLowStock && <Badge color="#EF4444">МАЛО</Badge>}
                      </div>
                      <div className="text-xs text-slate-400">{m.manufacturer || '—'} • SKU: {m.sku || '—'}</div>
                    </td>
                    <td className="table-cell-density text-xs text-slate-500">{m.category?.name || '—'}</td>
                    <td className={`table-cell-density text-right font-bold tabular-nums ${m.isLowStock ? 'text-rose-600' : ''}`}>
                      {m.quantityOnHand} {m.unit}
                    </td>
                    <td className="table-cell-density text-right tabular-nums text-slate-400">
                      {m.minQuantity} {m.unit}
                    </td>
                    <td className="table-cell-density text-right tabular-nums">{formatMoney(m.purchasePrice, m.currency)}</td>
                    <td className="table-cell-density text-right font-semibold tabular-nums">{formatMoney(m.stockValue, m.currency)}</td>
                    {canMove && (
                      <td className="table-cell-density text-right whitespace-nowrap space-x-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setMoveForm({ quantity: '1', unitCost: String(m.purchasePrice), note: '' });
                            setMoveModal({ open: true, material: m, type: 'receipt' });
                          }}
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" /> Прихід
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setMoveForm({ quantity: '1', unitCost: String(m.purchasePrice), note: '' });
                            setMoveModal({ open: true, material: m, type: 'write_off' });
                          }}
                        >
                          <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" /> Списати
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="table-cell-density text-left">Дата</th>
                <th className="table-cell-density text-left">Матеріал</th>
                <th className="table-cell-density text-left">Тип</th>
                <th className="table-cell-density text-right">Кількість</th>
                <th className="table-cell-density text-right">Сума</th>
                <th className="table-cell-density text-left">Примітка</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(movements as any[]).map((mv) => (
                <tr key={mv.id}>
                  <td className="table-cell-density text-xs text-slate-500">{formatDateTime(mv.createdAt)}</td>
                  <td className="table-cell-density font-semibold">{mv.material.name}</td>
                  <td className="table-cell-density">
                    <Badge color={mv.quantityDelta > 0 ? '#10B981' : '#EF4444'}>{mv.type}</Badge>
                  </td>
                  <td className={`table-cell-density text-right font-bold tabular-nums ${mv.quantityDelta > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {mv.quantityDelta > 0 ? '+' : ''}
                    {mv.quantityDelta} {mv.material.unit}
                  </td>
                  <td className="table-cell-density text-right tabular-nums">{formatMoney(mv.totalCost, currency)}</td>
                  <td className="table-cell-density text-xs text-slate-500">
                    {mv.order?.orderNumber ? `[${mv.order.orderNumber}] ` : ''}
                    {mv.note || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Add Material Modal */}
      <Modal
        open={matModal}
        onClose={() => setMatModal(false)}
        title="Новий матеріал на склад"
        footer={
          <>
            <Button variant="outline" onClick={() => setMatModal(false)}>Скасувати</Button>
            <Button onClick={saveMaterial}>Зберегти</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Назва матеріалу *" value={matForm.name} onChange={(e) => setMatForm({ ...matForm, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Категорія" value={matForm.categoryId} onChange={(e) => setMatForm({ ...matForm, categoryId: e.target.value })}>
              <option value="">Без категорії</option>
              {(data?.categories || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Input label="Виробник" value={matForm.manufacturer} onChange={(e) => setMatForm({ ...matForm, manufacturer: e.target.value })} />
            <Input label="Артикул (SKU)" value={matForm.sku} onChange={(e) => setMatForm({ ...matForm, sku: e.target.value })} />
            <Select label="Одиниця" value={matForm.unit} onChange={(e) => setMatForm({ ...matForm, unit: e.target.value })}>
              <option value="pcs">Штуки (pcs)</option>
              <option value="g">Грами (g)</option>
              <option value="ml">Мілілітри (ml)</option>
              <option value="disc">Диски (disc)</option>
              <option value="pack">Упаковки (pack)</option>
            </Select>
            <Input label="Початковий залишок" type="number" value={matForm.quantityOnHand} onChange={(e) => setMatForm({ ...matForm, quantityOnHand: e.target.value })} />
            <Input label="Мін. поріг сповіщення" type="number" value={matForm.minQuantity} onChange={(e) => setMatForm({ ...matForm, minQuantity: e.target.value })} />
          </div>
          <Input label={`Ціна закупівлі за 1 од. (${currency})`} type="number" value={matForm.purchasePrice} onChange={(e) => setMatForm({ ...matForm, purchasePrice: e.target.value })} />
        </div>
      </Modal>

      {/* Movement Modal */}
      <Modal
        open={moveModal.open}
        onClose={() => setMoveModal({ open: false, material: null, type: 'receipt' })}
        title={moveModal.type === 'receipt' ? `Прихід: ${moveModal.material?.name}` : `Списання: ${moveModal.material?.name}`}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setMoveModal({ open: false, material: null, type: 'receipt' })}>Скасувати</Button>
            <Button onClick={saveMovement}>Провести</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label={`Кількість (${moveModal.material?.unit || ''})`} type="number" step="0.01" value={moveForm.quantity} onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })} />
          {moveModal.type === 'receipt' && (
            <Input label={`Ціна за одиницю (${currency})`} type="number" value={moveForm.unitCost} onChange={(e) => setMoveForm({ ...moveForm, unitCost: e.target.value })} />
          )}
          <Input label="Примітка" value={moveForm.note} onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })} placeholder="Накладна / причина списання" />
        </div>
      </Modal>
    </div>
  );
};
