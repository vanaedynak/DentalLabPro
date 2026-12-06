import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { Button, Input, Modal, Select, Textarea } from '@/components/ui/Primitives';
import { toast } from 'sonner';

function suggestLogin(fullName: string): string {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', є: 'ye', ж: 'zh', з: 'z',
    и: 'y', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
    р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
    ь: '', ю: 'yu', я: 'ya', ы: 'y', э: 'e', ё: 'yo', ъ: '',
  };
  const clean = fullName
    .toLowerCase()
    .split('')
    .map((ch) => (map[ch] !== undefined ? map[ch] : /[a-z0-9]/.test(ch) ? ch : '_'))
    .join('')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return clean.slice(0, 18) || `tech_${Math.floor(100 + Math.random() * 900)}`;
}

export const EmployeeFormModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editing?: any | null;
  initialName?: string;
  onSaved?: (employee: any) => void;
}> = ({ open, onClose, editing, initialName = '', onSaved }) => {
  const queryClient = useQueryClient();
  const currency = useAuthStore((s) => s.activeLaboratory?.defaultCurrency || 'UAH');

  const { data: rolesData } = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiRequest('/roles'),
    enabled: open,
  });

  const [form, setForm] = useState({
    fullName: '',
    login: '',
    email: '',
    phone: '',
    password: '',
    roleId: '',
    position: '',
    status: 'active',
    salaryMode: 'piecework',
    salaryPercent: '35',
    fixedMonthly: '0',
    notes: '',
  });
  const [loginTouched, setLoginTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setForm({
        fullName: editing.user?.fullName || '',
        login: editing.user?.login || '',
        email: editing.user?.email || '',
        phone: editing.user?.phone || '',
        password: '',
        roleId: editing.role?.id || '',
        position: editing.position || '',
        status: editing.status || 'active',
        salaryMode: editing.salaryConfig?.mode || 'piecework',
        salaryPercent: String(editing.salaryConfig?.percent ?? 35),
        fixedMonthly: String(editing.salaryConfig?.fixedMonthly ?? 0),
        notes: editing.notes || '',
      });
      setLoginTouched(true);
    } else {
      const techRole = (rolesData?.roles || []).find((r: any) => r.code === 'TECHNICIAN');
      setForm({
        fullName: initialName || '',
        login: initialName ? suggestLogin(initialName) : '',
        email: '',
        phone: '',
        password: '',
        roleId: techRole?.id || rolesData?.roles?.[0]?.id || '',
        position: 'Зубний технік',
        status: 'active',
        salaryMode: 'piecework',
        salaryPercent: '35',
        fixedMonthly: '0',
        notes: '',
      });
      setLoginTouched(false);
    }
  }, [open, editing, initialName, rolesData?.roles?.length]);

  const handleSave = async () => {
    if (!form.fullName.trim()) {
      toast.error('Вкажіть ПІБ співробітника');
      return;
    }
    if (!editing && (!form.login.trim() || form.password.length < 6)) {
      toast.error('Для нового співробітника вкажіть логін та пароль (мін. 6 символів)');
      return;
    }

    setSaving(true);
    try {
      const payload: any = {
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || undefined,
        roleId: form.roleId,
        position: form.position.trim() || null,
        status: form.status,
        notes: form.notes.trim() || null,
        salaryConfig: {
          mode: form.salaryMode,
          percent: Number(form.salaryPercent) || 0,
          fixedMonthly: Number(form.fixedMonthly) || 0,
        },
      };

      let saved: any;
      if (editing) {
        if (form.password) payload.newPassword = form.password;
        saved = await apiRequest(`/employees/${editing.id}`, { method: 'PATCH', body: payload });
      } else {
        payload.login = form.login.trim();
        payload.password = form.password;
        saved = await apiRequest('/employees', { method: 'POST', body: payload });
      }

      queryClient.invalidateQueries({ queryKey: ['employees'] });
      if (editing?.id) queryClient.invalidateQueries({ queryKey: ['employee', editing.id] });
      toast.success(editing ? 'Дані співробітника оновлено' : 'Співробітника додано');
      onSaved?.(saved);
      onClose();
    } catch (e: any) {
      toast.error(e.message || 'Помилка збереження');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Редагувати техніка / співробітника' : 'Новий технік / співробітник'}
      subtitle="Профіль, роль, доступ та схема оплати в одній формі"
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving} pill>
            Скасувати
          </Button>
          <Button onClick={handleSave} disabled={saving} pill>
            {saving ? 'Збереження...' : 'Зберегти'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="ПІБ *"
            value={form.fullName}
            onChange={(e) => {
              const name = e.target.value;
              setForm((f) => ({
                ...f,
                fullName: name,
                login: !editing && !loginTouched ? suggestLogin(name) : f.login,
              }));
            }}
            placeholder="Максим Бондаренко"
            autoFocus
          />
          <Input
            label="Спеціалізація / Посада"
            value={form.position}
            onChange={(e) => setForm({ ...form, position: e.target.value })}
            placeholder="Кераміст / CAD-CAM / Протезист"
          />
          <Input
            label="Телефон"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="+380..."
          />
          <Input
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="Необов’язково"
          />
          <Input
            label="Логін для входу *"
            value={form.login}
            disabled={Boolean(editing)}
            onChange={(e) => {
              setLoginTouched(true);
              setForm({ ...form, login: e.target.value });
            }}
            placeholder="bondarenko"
          />
          <Input
            label={editing ? 'Новий пароль (якщо змінюєте)' : 'Пароль (мін. 6 символів) *'}
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="••••••"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select
            label="Роль доступу"
            value={form.roleId}
            onChange={(e) => setForm({ ...form, roleId: e.target.value })}
          >
            {(rolesData?.roles || []).map((r: any) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <Select
            label="Статус"
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
          >
            <option value="active">Активний</option>
            <option value="vacation">У відпустці</option>
            <option value="inactive">Неактивний</option>
          </Select>
          <Select
            label="Схема зарплати"
            value={form.salaryMode}
            onChange={(e) => setForm({ ...form, salaryMode: e.target.value })}
          >
            <option value="piecework">Відрядна (за одиницю)</option>
            <option value="percent">Відсоток (%)</option>
            <option value="fixed">Фіксований оклад</option>
          </Select>
        </div>

        {form.salaryMode === 'percent' && (
          <Input
            label="Відсоток техніку (%)"
            type="number"
            value={form.salaryPercent}
            onChange={(e) => setForm({ ...form, salaryPercent: e.target.value })}
          />
        )}
        {form.salaryMode === 'fixed' && (
          <Input
            label={`Оклад на місяць (${currency})`}
            type="number"
            value={form.fixedMonthly}
            onChange={(e) => setForm({ ...form, fixedMonthly: e.target.value })}
          />
        )}

        <Textarea
          label="Нотатка"
          rows={2}
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
          placeholder="Додаткова інформація..."
        />
      </div>
    </Modal>
  );
};
