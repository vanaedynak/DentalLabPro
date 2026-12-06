import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck, Search } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { Badge, Card } from '@/components/ui/Primitives';

export const AuditPage: React.FC = () => {
  const [moduleFilter, setModuleFilter] = useState('all');
  const [search, setSearch] = useState('');

  const { data } = useQuery({
    queryKey: ['audit', moduleFilter, search],
    queryFn: () =>
      apiRequest(
        `/audit?module=${moduleFilter}${search ? `&search=${encodeURIComponent(search)}` : ''}`,
      ),
  });

  const items = data?.items || [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 accent-text" /> Журнал дій і фінансового аудиту
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Незмінна історія всіх критичних операцій, змін нарядів, оплат, зарплат, прав доступу та резервних копій
        </p>
      </div>

      <Card padding="sm" className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Пошук по дії, сутності або користувачу..."
            className="w-full h-9 pl-9 pr-3 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="h-9 px-3 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
        >
          <option value="all">Усі розділи</option>
          <option value="finance">Фінанси та ЗП</option>
          <option value="orders">Наряди</option>
          <option value="catalog">Прайс і каталог</option>
          <option value="formulas">Формули</option>
          <option value="employees">Співробітники</option>
          <option value="doctors">Лікарі</option>
          <option value="inventory">Склад</option>
          <option value="rbac">Ролі та права</option>
          <option value="settings">Налаштування</option>
          <option value="backups">Резервні копії</option>
          <option value="auth">Авторизація</option>
        </select>
      </Card>

      <Card padding="none" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="table-cell-density text-left">Час</th>
                <th className="table-cell-density text-left">Користувач</th>
                <th className="table-cell-density text-left">Розділ</th>
                <th className="table-cell-density text-left">Дія</th>
                <th className="table-cell-density text-left">Деталі змін</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((row: any) => (
                <tr key={row.id} className="align-top">
                  <td className="table-cell-density text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(row.createdAt)}
                  </td>
                  <td className="table-cell-density text-xs font-semibold whitespace-nowrap">
                    {row.actor?.fullName || 'Система'}
                  </td>
                  <td className="table-cell-density">
                    <Badge color={row.module === 'finance' ? '#059669' : row.module === 'rbac' ? '#EF4444' : '#3B82F6'}>
                      {row.module}
                    </Badge>
                  </td>
                  <td className="table-cell-density font-mono-num text-xs font-semibold">{row.action}</td>
                  <td className="table-cell-density text-[11px] font-mono-num text-slate-500 max-w-md break-all">
                    {row.afterJson ? JSON.stringify(row.afterJson).slice(0, 180) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
