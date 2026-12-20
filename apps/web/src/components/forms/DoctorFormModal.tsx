import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Trash2 } from 'lucide-react';
import { PERMISSIONS } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { Button, CollapsibleSection, ConfirmDialog, Input, Modal, Textarea } from '@/components/ui/Primitives';
import { PhotoManager, uploadEntityMedia, type MediaItem } from '@/components/ui/PhotoManager';
import { toast } from 'sonner';

export const DoctorFormModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editing?: any | null;
  initialName?: string;
  onSaved?: (doctor: any) => void;
  /** Called after the doctor was deleted (e.g. to leave the doctor's page). */
  onDeleted?: () => void;
  onPickExisting?: (doctor: any) => void;
}> = ({ open, onClose, editing, initialName = '', onSaved, onPickExisting, onDeleted }) => {
  const queryClient = useQueryClient();
  const canManageDoctors = useAuthStore((st) => st.can(PERMISSIONS.DOCTORS_MANAGE));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!editing?.id) return;
    setDeleting(true);
    try {
      await apiRequest(`/doctors/${editing.id}`, { method: 'DELETE' });
      toast.success(`${editing.fullName || 'Лікаря'} видалено`);
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      setConfirmDelete(false);
      onClose();
      onDeleted?.();
    } catch (err: any) {
      toast.error(err?.message || 'Не вдалося видалити лікаря');
    } finally {
      setDeleting(false);
    }
  };
  const currency = useAuthStore((s) => s.activeLaboratory?.defaultCurrency || 'UAH');

  const { data: existingDoctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
    enabled: open,
  });

  const { data: existingMedia = [] } = useQuery({
    queryKey: ['media', 'doctor', editing?.id],
    queryFn: () => apiRequest(`/media?entityType=doctor&entityId=${editing.id}`),
    enabled: open && Boolean(editing?.id),
  });

  const [form, setForm] = useState({
    fullName: '',
    clinicName: '',
    phone: '',
    email: '',
    address: '',
    defaultDiscountPct: '0',
    creditLimit: '',
    notes: '',
    portalLogin: '',
    portalPassword: '',
  });
  const [draftFiles, setDraftFiles] = useState<MediaItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setForm({
        fullName: editing.fullName || '',
        clinicName: editing.clinicName || '',
        phone: editing.phone || '',
        email: editing.email || '',
        address: editing.address || '',
        defaultDiscountPct: String(editing.defaultDiscountPct || 0),
        creditLimit: editing.creditLimit != null ? String(editing.creditLimit) : '',
        notes: editing.notes || '',
        portalLogin: '',
        portalPassword: '',
      });
    } else {
      setForm({
        fullName: initialName || '',
        clinicName: '',
        phone: '',
        email: '',
        address: '',
        defaultDiscountPct: '0',
        creditLimit: '',
        notes: '',
        portalLogin: '',
        portalPassword: '',
      });
    }
    setDraftFiles([]);
  }, [open, editing, initialName]);

  // Duplicate check against existing doctors
  const duplicates = useMemo(() => {
    const nameQ = form.fullName.trim().toLowerCase();
    const phoneQ = form.phone.replace(/\D/g, '');
    if (nameQ.length < 3 && phoneQ.length < 6) return [];
    return (existingDoctors as any[])
      .filter((d) => {
        if (editing && d.id === editing.id) return false;
        const nameMatch = nameQ.length >= 3 && d.fullName?.toLowerCase().includes(nameQ);
        const phoneMatch =
          phoneQ.length >= 6 && (d.phone || '').replace(/\D/g, '').includes(phoneQ);
        return nameMatch || phoneMatch;
      })
      .slice(0, 3);
  }, [existingDoctors, form.fullName, form.phone, editing]);

  const handleAddFiles = async (files: File[]) => {
    if (editing?.id) {
      await uploadEntityMedia('doctor', editing.id, files, {
        setAsAvatar: !editing.avatarUrl && existingMedia.length === 0,
      });
      queryClient.invalidateQueries({ queryKey: ['media', 'doctor', editing.id] });
      queryClient.invalidateQueries({ queryKey: ['doctor', editing.id] });
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      toast.success('Фото додано до картки лікаря');
    } else {
      const next = files.map((f) => ({
        id: `draft-${Date.now()}-${Math.random()}`,
        fileName: f.name,
        storagePath: URL.createObjectURL(f),
        mimeType: f.type,
        kind: 'photo',
        file: f,
      }));
      setDraftFiles((prev) => [...next, ...prev]);
    }
  };

  const handleReplacePhoto = async (item: MediaItem, newFile: File) => {
    if (item.file) {
      setDraftFiles((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? { ...x, fileName: newFile.name, storagePath: URL.createObjectURL(newFile), file: newFile }
            : x,
        ),
      );
      return;
    }
    const fd = new FormData();
    fd.append('file', newFile);
    await apiRequest(`/media/${item.id}`, { method: 'PATCH', body: fd, isFormData: true });
    queryClient.invalidateQueries({ queryKey: ['media', 'doctor', editing?.id] });
    queryClient.invalidateQueries({ queryKey: ['doctor', editing?.id] });
    queryClient.invalidateQueries({ queryKey: ['doctors'] });
  };

  const handleDeletePhoto = async (item: MediaItem) => {
    if (item.file) {
      setDraftFiles((prev) => prev.filter((x) => x.id !== item.id));
      return;
    }
    await apiRequest(`/media/${item.id}`, { method: 'DELETE' });
    queryClient.invalidateQueries({ queryKey: ['media', 'doctor', editing?.id] });
    queryClient.invalidateQueries({ queryKey: ['doctor', editing?.id] });
    queryClient.invalidateQueries({ queryKey: ['doctors'] });
    toast.success('Фото видалено');
  };

  const handleSave = async () => {
    if (!form.fullName.trim()) {
      toast.error('Вкажіть ПІБ лікаря');
      return;
    }
    setSaving(true);
    try {
      const payload: any = {
        fullName: form.fullName.trim(),
        clinicName: form.clinicName.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
        defaultDiscountPct: Number(form.defaultDiscountPct) || 0,
        creditLimit: form.creditLimit !== '' ? Number(form.creditLimit) : null,
      };
      if (!editing && form.portalLogin.trim() && form.portalPassword.length >= 6) {
        payload.portalLogin = form.portalLogin.trim();
        payload.portalPassword = form.portalPassword;
      }

      const saved = editing
        ? await apiRequest(`/doctors/${editing.id}`, { method: 'PATCH', body: payload })
        : await apiRequest('/doctors', { method: 'POST', body: payload });

      if (editing && !editing.portalAccount && !editing.user && form.portalLogin.trim() && form.portalPassword.length >= 6) {
        await apiRequest(`/doctors/${editing.id}/portal-account`, {
          method: 'POST',
          body: { login: form.portalLogin.trim(), password: form.portalPassword, email: form.email },
        });
      }

      if (!editing && draftFiles.length > 0 && saved?.id) {
        const filesToUpload = draftFiles.map((d) => d.file).filter((f): f is File => Boolean(f));
        if (filesToUpload.length > 0) {
          await uploadEntityMedia('doctor', saved.id, filesToUpload, { setAsAvatar: true });
        }
      }

      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      if (editing?.id) queryClient.invalidateQueries({ queryKey: ['doctor', editing.id] });
      toast.success(editing ? 'Дані лікаря оновлено' : 'Лікаря додано');
      onSaved?.(saved);
      onClose();
    } catch (e: any) {
      toast.error(e.message || 'Помилка збереження');
    } finally {
      setSaving(false);
    }
  };

  const shownPhotos: MediaItem[] = editing?.id ? existingMedia : draftFiles;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Редагувати лікаря' : 'Новий лікар / клініка'}
      subtitle="Контакти, клініка, знижка, фото та доступ до порталу в одній формі"
      size="lg"
      footer={
        <>
          {editing?.id && canManageDoctors && (
            <Button
              variant="ghost"
              pill
              className="mr-auto text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15"
              onClick={() => setConfirmDelete(true)}
              disabled={saving}
            >
              <Trash2 className="w-4 h-4" /> Видалити
            </Button>
          )}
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
            label="ПІБ лікаря *"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            placeholder="Д-р Володимир Олександрович"
            autoFocus
          />
          <Input
            label="Назва клініки"
            value={form.clinicName}
            onChange={(e) => setForm({ ...form, clinicName: e.target.value })}
            placeholder="GreenDent Clinic"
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
            placeholder="doctor@clinic.ua"
          />
        </div>

        {/* Live Duplicate Check */}
        {duplicates.length > 0 && (
          <div className="p-3 radius-control bg-amber-500/10 border border-amber-500/30 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Знайдено схожих лікарів — перевірте на дублікат:</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {duplicates.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    if (onPickExisting) {
                      onPickExisting(d);
                      onClose();
                    }
                  }}
                  className="px-3 py-1 rounded-full text-xs font-semibold bg-white dark:bg-slate-900 border border-amber-400/50 text-slate-800 dark:text-slate-100 hover:border-[var(--accent)] cursor-pointer"
                >
                  {d.fullName} {d.clinicName ? `(${d.clinicName})` : ''} {onPickExisting ? '→ Обрати' : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        <Input
          label="Адреса доставки"
          value={form.address}
          onChange={(e) => setForm({ ...form, address: e.target.value })}
          placeholder="м. Київ, вул. ..."
        />

        <div className="grid grid-cols-2 gap-3.5">
          <Input
            label="Базова знижка (%)"
            type="number"
            min={0}
            max={100}
            value={form.defaultDiscountPct}
            onChange={(e) => setForm({ ...form, defaultDiscountPct: e.target.value })}
          />
          <Input
            label={`Кредитний ліміт (${currency})`}
            type="number"
            value={form.creditLimit}
            onChange={(e) => setForm({ ...form, creditLimit: e.target.value })}
            placeholder="Без ліміту"
          />
        </div>

        <Textarea
          label="Нотатки та вподобання"
          rows={2}
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
          placeholder="Уподобання по контактах, кур’єр, графік..."
        />

        {/* Doctor Card Photos */}
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
            Фото лікаря / клініки / візитки
          </label>
          <PhotoManager
            items={shownPhotos}
            compact
            emptyText="Прикріпіть фото лікаря, клініки або документи"
            onAddFiles={handleAddFiles}
            onReplaceItem={handleReplacePhoto}
            onDeleteItem={handleDeletePhoto}
          />
        </div>

        {/* Optional Portal Access right inside the same form */}
        {!editing?.portalAccount && !editing?.user && (
          <CollapsibleSection
            title="Особистий портал лікаря (необов’язково)"
            subtitle="Дайте лікарю логін і пароль, щоб він бачив власні наряди та борг"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Логін для входу"
                value={form.portalLogin}
                onChange={(e) => setForm({ ...form, portalLogin: e.target.value })}
                placeholder="doctor_ivan"
              />
              <Input
                label="Пароль (мін. 6 символів)"
                type="password"
                value={form.portalPassword}
                onChange={(e) => setForm({ ...form, portalPassword: e.target.value })}
              />
            </div>
          </CollapsibleSection>
        )}
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => !deleting && setConfirmDelete(false)}
        onConfirm={handleDelete}
        loading={deleting}
        title={`Видалити ${editing?.fullName || 'лікаря'}?`}
        description="Лікар зникне зі списку лікарів і з персоналу, вхід у портал буде закрито. Вже створені наряди залишаться в історії."
        confirmLabel="Видалити"
      />
    </Modal>
  );
};
