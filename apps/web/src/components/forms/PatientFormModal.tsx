import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { VITA_SHADES } from '@dentallab/shared';
import { apiRequest } from '@/lib/api';
import { Button, Input, Modal, Select, Textarea } from '@/components/ui/Primitives';
import { PhotoManager, uploadEntityMedia, type MediaItem } from '@/components/ui/PhotoManager';
import { toast } from 'sonner';

export const PatientFormModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editing?: any | null;
  initialName?: string;
  initialDoctorId?: string;
  onSaved?: (patient: any) => void;
  onPickExisting?: (patient: any) => void;
}> = ({ open, onClose, editing, initialName = '', initialDoctorId = '', onSaved, onPickExisting }) => {
  const queryClient = useQueryClient();

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiRequest('/doctors'),
    enabled: open,
  });

  const { data: existingPatients = [] } = useQuery({
    queryKey: ['patients'],
    queryFn: () => apiRequest('/patients'),
    enabled: open,
  });

  const { data: existingMedia = [] } = useQuery({
    queryKey: ['media', 'patient', editing?.id],
    queryFn: () => apiRequest(`/media?entityType=patient&entityId=${editing.id}`),
    enabled: open && Boolean(editing?.id),
  });

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    age: '',
    gender: '',
    defaultShade: '',
    doctorId: '',
    notes: '',
  });
  const [draftFiles, setDraftFiles] = useState<MediaItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setForm({
        fullName: editing.fullName || '',
        phone: editing.phone || '',
        email: editing.email || '',
        age: editing.age != null ? String(editing.age) : '',
        gender: editing.gender || '',
        defaultShade: editing.defaultShade || '',
        doctorId: editing.doctorId || '',
        notes: editing.notes || '',
      });
    } else {
      setForm({
        fullName: initialName || '',
        phone: '',
        email: '',
        age: '',
        gender: '',
        defaultShade: '',
        doctorId: initialDoctorId || '',
        notes: '',
      });
    }
    setDraftFiles([]);
  }, [open, editing, initialName, initialDoctorId]);

  // Duplicate detection against existing patients
  const duplicates = useMemo(() => {
    const nameQ = form.fullName.trim().toLowerCase();
    const phoneQ = form.phone.replace(/\D/g, '');
    if (nameQ.length < 3 && phoneQ.length < 6) return [];
    return (existingPatients as any[])
      .filter((p) => {
        if (editing && p.id === editing.id) return false;
        const nameMatch = nameQ.length >= 3 && p.fullName?.toLowerCase().includes(nameQ);
        const phoneMatch =
          phoneQ.length >= 6 && (p.phone || '').replace(/\D/g, '').includes(phoneQ);
        return nameMatch || phoneMatch;
      })
      .slice(0, 3);
  }, [existingPatients, form.fullName, form.phone, editing]);

  const handleAddDraftOrLive = async (files: File[]) => {
    if (editing?.id) {
      await uploadEntityMedia('patient', editing.id, files, {
        setAsAvatar: !editing.avatarUrl && existingMedia.length === 0,
      });
      queryClient.invalidateQueries({ queryKey: ['media', 'patient', editing.id] });
      queryClient.invalidateQueries({ queryKey: ['patient', editing.id] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      toast.success('Фото додано до картки пацієнта');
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
    queryClient.invalidateQueries({ queryKey: ['media', 'patient', editing?.id] });
    queryClient.invalidateQueries({ queryKey: ['patient', editing?.id] });
  };

  const handleDeletePhoto = async (item: MediaItem) => {
    if (item.file) {
      setDraftFiles((prev) => prev.filter((x) => x.id !== item.id));
      return;
    }
    await apiRequest(`/media/${item.id}`, { method: 'DELETE' });
    queryClient.invalidateQueries({ queryKey: ['media', 'patient', editing?.id] });
    queryClient.invalidateQueries({ queryKey: ['patient', editing?.id] });
    toast.success('Фото видалено');
  };

  const handleSave = async () => {
    if (!form.fullName.trim()) {
      toast.error('Вкажіть ПІБ пацієнта');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        age: form.age !== '' ? Number(form.age) : null,
        gender: form.gender || null,
        defaultShade: form.defaultShade || null,
        doctorId: form.doctorId || null,
        notes: form.notes.trim() || null,
      };
      const saved = editing
        ? await apiRequest(`/patients/${editing.id}`, { method: 'PATCH', body: payload })
        : await apiRequest('/patients', { method: 'POST', body: payload });

      if (!editing && draftFiles.length > 0 && saved?.id) {
        const filesToUpload = draftFiles.map((d) => d.file).filter((f): f is File => Boolean(f));
        if (filesToUpload.length > 0) {
          await uploadEntityMedia('patient', saved.id, filesToUpload, { setAsAvatar: true });
        }
      }

      queryClient.invalidateQueries({ queryKey: ['patients'] });
      if (editing?.id) queryClient.invalidateQueries({ queryKey: ['patient', editing.id] });
      toast.success(editing ? 'Картку пацієнта оновлено' : 'Пацієнта додано');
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
      title={editing ? 'Редагувати пацієнта' : 'Новий пацієнт'}
      subtitle="Усі дані пацієнта та фотопротокол в одній формі"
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
            label="ПІБ пацієнта *"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            placeholder="Петренко Іван Васильович"
            autoFocus
          />
          <Input
            label="Телефон"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="+380..."
          />
        </div>

        {/* Live Duplicate Prevention Alert */}
        {duplicates.length > 0 && (
          <div className="p-3 radius-control bg-amber-500/10 border border-amber-500/30 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Знайдено схожих пацієнтів — перевірте, щоб не створювати дублікат:</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {duplicates.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    if (onPickExisting) {
                      onPickExisting(p);
                      onClose();
                    }
                  }}
                  className="px-3 py-1 rounded-full text-xs font-semibold bg-white dark:bg-slate-900 border border-amber-400/50 text-slate-800 dark:text-slate-100 hover:border-[var(--accent)] cursor-pointer"
                >
                  {p.fullName} {p.phone ? `· ${p.phone}` : ''} {onPickExisting ? '→ Обрати' : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Input
            label="Вік"
            type="number"
            min={1}
            max={120}
            value={form.age}
            onChange={(e) => setForm({ ...form, age: e.target.value })}
            placeholder="35"
          />
          <Select
            label="Стать"
            value={form.gender}
            onChange={(e) => setForm({ ...form, gender: e.target.value })}
          >
            <option value="">Не вказано</option>
            <option value="male">Чоловіча</option>
            <option value="female">Жіноча</option>
          </Select>
          <Select
            label="Відтінок VITA"
            value={form.defaultShade}
            onChange={(e) => setForm({ ...form, defaultShade: e.target.value })}
          >
            <option value="">Не вказано</option>
            {VITA_SHADES.map((sh) => (
              <option key={sh} value={sh}>
                {sh}
              </option>
            ))}
          </Select>
          <Input
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="email@..."
          />
        </div>

        <Select
          label="Лікуючий лікар"
          value={form.doctorId}
          onChange={(e) => setForm({ ...form, doctorId: e.target.value })}
        >
          <option value="">— Не прив’язано —</option>
          {(doctors as any[]).map((d) => (
            <option key={d.id} value={d.id}>
              {d.fullName} {d.clinicName ? `(${d.clinicName})` : ''}
            </option>
          ))}
        </Select>

        <Textarea
          label="Нотатки (прикус, особливості, алергії)"
          rows={2}
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
          placeholder="Коротка інформація про пацієнта..."
        />

        <div className="space-y-1.5 pt-1">
          <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
            Фотографії пацієнта (усмішка, відтінок, документи)
          </label>
          <PhotoManager
            items={shownPhotos}
            compact
            emptyText="Зробіть фото камерою або прикріпіть з галереї"
            onAddFiles={handleAddDraftOrLive}
            onReplaceItem={handleReplacePhoto}
            onDeleteItem={handleDeletePhoto}
          />
        </div>
      </div>
    </Modal>
  );
};
