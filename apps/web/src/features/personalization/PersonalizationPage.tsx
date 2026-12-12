import React from 'react';
import { useTranslation } from 'react-i18next';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { UserPreferencesPayload } from '@dentallab/shared';
import { useAuthStore } from '@/store/auth';
import { apiRequest } from '@/lib/api';
import { cn } from '@/lib/format';
import { Card } from '@/components/ui/Primitives';

/** A row of mutually exclusive options. */
function Choice<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ id: T; label: string; icon?: React.ComponentType<{ className?: string }> }>;
  onChange: (id: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-[var(--primary-soft)]">
      {options.map(({ id, label, icon: Icon }) => (
        <button
          key={String(id)}
          type="button"
          onClick={() => onChange(id)}
          className={cn(
            'inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-sm font-medium cursor-pointer transition',
            value === id ? 'bg-[var(--card-bg)] shadow-sm text-[var(--primary)]' : 'text-muted hover:text-[var(--primary)]',
          )}
        >
          {Icon && <Icon className="w-4 h-4" />}
          {label}
        </button>
      ))}
    </div>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-sm font-semibold">{title}</div>
        {hint && <div className="text-xs text-muted mt-0.5">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export const PersonalizationPage: React.FC = () => {
  const { i18n } = useTranslation();
  const { preferences, setPreferences } = useAuthStore();

  const update = (patch: Partial<UserPreferencesPayload>) => {
    setPreferences({ ...preferences, ...patch });
    apiRequest('/settings/preferences', { method: 'PATCH', body: patch }).catch(() => {});
  };

  const changeLanguage = (lng: 'uk' | 'ru' | 'en') => {
    i18n.changeLanguage(lng);
    localStorage.setItem('dentallab_lang', lng);
    apiRequest('/auth/profile', { method: 'PATCH', body: { language: lng } }).catch(() => {});
  };

  const lang = (['uk', 'ru', 'en'].includes(i18n.language) ? i18n.language : 'uk') as 'uk' | 'ru' | 'en';

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight">Оформлення</h1>
        <p className="text-sm text-muted mt-1">Зміни застосовуються одразу і зберігаються у вашому профілі.</p>
      </div>

      <Card className="divide-y divide-[var(--line)]">
        <Row title="Тема">
          <Choice
            value={preferences.theme}
            onChange={(theme) => update({ theme })}
            options={[
              { id: 'light', label: 'Світла', icon: Sun },
              { id: 'dark', label: 'Темна', icon: Moon },
              { id: 'system', label: 'Як у системі', icon: Monitor },
            ]}
          />
        </Row>

        <Row title="Розмір тексту">
          <Choice
            value={preferences.fontScale || 1}
            onChange={(fontScale) => update({ fontScale })}
            options={[
              { id: 0.93, label: 'Менший' },
              { id: 1, label: 'Звичайний' },
              { id: 1.1, label: 'Більший' },
            ]}
          />
        </Row>

        <Row title="Мова інтерфейсу">
          <Choice
            value={lang}
            onChange={changeLanguage}
            options={[
              { id: 'uk', label: 'Українська' },
              { id: 'ru', label: 'Русский' },
              { id: 'en', label: 'English' },
            ]}
          />
        </Row>
      </Card>

      <Card className="divide-y divide-[var(--line)]">
        <Row title="Нумерація зубів" hint="Як підписувати зуби у формулі та нарядах">
          <Choice
            value={preferences.toothNumbering}
            onChange={(toothNumbering) => update({ toothNumbering })}
            options={[
              { id: 'FDI', label: 'FDI (11–48)' },
              { id: 'UNIVERSAL', label: 'Universal (1–32)' },
            ]}
          />
        </Row>

        <Row title="Вигляд зубної формули">
          <Choice
            value={preferences.dentalChartVariant || 'arch'}
            onChange={(dentalChartVariant) => update({ dentalChartVariant })}
            options={[
              { id: 'arch', label: 'Дуга' },
              { id: 'compact', label: 'Сітка' },
            ]}
          />
        </Row>
      </Card>
    </div>
  );
};
