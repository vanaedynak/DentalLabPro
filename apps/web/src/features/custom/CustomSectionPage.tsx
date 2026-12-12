import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Plus, Palette, ClipboardList, Stethoscope, Wrench } from 'lucide-react';
import { useAuthStore } from '@/store/auth';
import { Button, Card } from '@/components/ui/Primitives';
import { getNavIcon } from '@/components/layout/navIcons';

export const CustomSectionPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { preferences } = useAuthStore();

  const item =
    (preferences.sidebarItems || []).find((s) => s.id === id) ||
    (preferences.bottomNavItems || []).find((b) => b.id === id);

  const Icon = getNavIcon(item?.icon);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl accent-soft-bg accent-text flex items-center justify-center">
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
              {item?.label || 'Користувацький розділ'}
            </h1>
            <p className="text-xs text-slate-500">
              Персональний розділ навігації · налаштовується в меню «Оформлення»
            </p>
          </div>
        </div>
        <Button variant="outline" pill size="sm" onClick={() => navigate('/personalization')}>
          <Palette className="w-3.5 h-3.5" /> Налаштувати навігацію
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card
          onClick={() => navigate('/orders')}
          className="cursor-pointer hover:border-[var(--accent)] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-5 h-5 accent-text" />
            <span className="font-bold text-sm">Усі наряди</span>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400" />
        </Card>
        <Card
          onClick={() => navigate('/orders/new')}
          className="cursor-pointer hover:border-[var(--accent)] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <Plus className="w-5 h-5 text-emerald-500" />
            <span className="font-bold text-sm">Новий наряд</span>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400" />
        </Card>
        <Card
          onClick={() => navigate('/doctors')}
          className="cursor-pointer hover:border-[var(--accent)] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <Stethoscope className="w-5 h-5 text-blue-500" />
            <span className="font-bold text-sm">Лікарі</span>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400" />
        </Card>
        <Card
          onClick={() => navigate('/tooth-colors')}
          className="cursor-pointer hover:border-[var(--accent)] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <Wrench className="w-5 h-5 text-violet-500" />
            <span className="font-bold text-sm">Кольори зубів</span>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400" />
        </Card>
      </div>
    </div>
  );
};
