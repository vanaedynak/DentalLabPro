import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  ClipboardList,
  Stethoscope,
  Wrench,
  Users,
  UserRound,
  Package,
  X,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useAuthStore } from '@/store/auth';

export const CommandPalette: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const currency = useAuthStore((s) => s.activeLaboratory?.defaultCurrency || 'UAH');

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || query.trim().length < 1) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiRequest(`/search?q=${encodeURIComponent(query.trim())}`);
        setResults(res);
      } catch {
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  const go = (path: string) => {
    onClose();
    navigate(path);
  };

  const hasAny =
    results &&
    (results.orders?.length ||
      results.patients?.length ||
      results.doctors?.length ||
      results.works?.length ||
      results.employees?.length ||
      results.materials?.length);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <Search className="w-5 h-5 text-slate-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Введіть номер наряду, ПІБ пацієнта, лікаря, номер зуба (напр. 11, 36), роботу..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          {!query.trim() && (
            <div className="text-center py-8 text-xs text-slate-500">
              Глобальний пошук по нарядах, пацієнтах, лікарях, зубах (FDI), каталогу робіт, техніках і складі
            </div>
          )}

          {loading && (
            <div className="text-center py-6 text-xs text-slate-400">Пошук...</div>
          )}

          {query.trim() && !loading && !hasAny && (
            <div className="text-center py-8 text-sm text-slate-500">
              Нічого не знайдено за запитом «{query}»
            </div>
          )}

          {results?.orders?.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Наряди ({results.orders.length})
              </div>
              {results.orders.map((o: any) => (
                <button
                  key={o.id}
                  onClick={() => go(`/orders?open=${o.id}`)}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ClipboardList className="w-4 h-4 accent-text shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        <span className="font-mono-num mr-2">{o.orderNumber}</span>
                        {o.patientName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{o.doctorName}</div>
                    </div>
                  </div>
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0"
                    style={{ backgroundColor: `${o.status.color}20`, color: o.status.color }}
                  >
                    {o.status.name}
                  </span>
                </button>
              ))}
            </div>
          )}

          {results?.patients?.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Пацієнти ({results.patients.length})
              </div>
              {results.patients.map((p: any) => (
                <button
                  key={p.id}
                  onClick={() => go(`/patients?open=${p.id}`)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
                >
                  <UserRound className="w-4 h-4 text-teal-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{p.fullName}</div>
                    <div className="text-xs text-slate-500 truncate">{p.doctorName || p.phone || 'Пацієнт'}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {results?.doctors?.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Лікарі ({results.doctors.length})
              </div>
              {results.doctors.map((d: any) => (
                <button
                  key={d.id}
                  onClick={() => go(`/doctors?open=${d.id}`)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
                >
                  <Stethoscope className="w-4 h-4 text-blue-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{d.fullName}</div>
                    <div className="text-xs text-slate-500 truncate">{d.clinicName || d.phone}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {results?.works?.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Каталог робіт ({results.works.length})
              </div>
              {results.works.map((w: any) => (
                <button
                  key={w.id}
                  onClick={() => go(`/catalog`)}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Wrench className="w-4 h-4 text-violet-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{w.name}</div>
                      <div className="text-xs text-slate-500">{w.categoryName}</div>
                    </div>
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                    {formatMoney(w.doctorPrice, currency)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {results?.employees?.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Співробітники ({results.employees.length})
              </div>
              {results.employees.map((e: any) => (
                <button
                  key={e.id}
                  onClick={() => go(`/employees`)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
                >
                  <Users className="w-4 h-4 text-emerald-500 shrink-0" />
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white">{e.fullName}</div>
                    <div className="text-xs text-slate-500">{e.position || e.roleName}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {results?.materials?.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Склад ({results.materials.length})
              </div>
              {results.materials.map((m: any) => (
                <button
                  key={m.id}
                  onClick={() => go(`/inventory`)}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Package className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">{m.name}</span>
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-slate-500">
                    {m.quantityOnHand} {m.unit}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
