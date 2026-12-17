import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, Sparkles, Activity, Layers, ArrowRight } from 'lucide-react';
import { apiRequest, IS_DEMO_MODE } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { Button, Input } from '@/components/ui/Primitives';
import { toast } from 'sonner';

const DEMO_USERS = [
  { label: 'Власник', login: 'owner', pass: 'Owner123!', badge: 'Повний доступ' },
  { label: 'Адміністратор', login: 'admin', pass: 'Admin123!', badge: 'Управління' },
  { label: 'Технік', login: 'tech1', pass: 'Tech123!', badge: 'Наряди та ЗП' },
  { label: 'Лікар', login: 'doctor1', pass: 'Doctor123!', badge: 'Портал лікаря' },
];

export const LoginPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);

  const [identifier, setIdentifier] = useState(IS_DEMO_MODE ? 'owner' : '');
  const [password, setPassword] = useState(IS_DEMO_MODE ? 'Owner123!' : '');

  const [reg, setReg] = useState({
    labName: '',
    fullName: '',
    login: '',
    email: '',
    password: '',
    phone: '',
  });

  const handleLogin = async (e?: React.FormEvent, customId?: string, customPass?: string) => {
    e?.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: {
          identifier: customId ?? identifier,
          password: customPass ?? password,
          platform: 'web',
          deviceName: navigator.userAgent.slice(0, 48),
        },
      });
      setSession(res);
      toast.success(`Вітаємо, ${res.user.fullName}!`);
      navigate('/');
    } catch (err: any) {
      toast.error(err.message || 'Помилка авторизації');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest('/auth/register', {
        method: 'POST',
        body: reg,
      });
      setSession(res);
      toast.success(`Лабораторію «${res.activeLaboratory.name}» створено!`);
      navigate('/');
    } catch (err: any) {
      toast.error(err.message || 'Помилка реєстрації');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 app-canvas">
      {/* Left Brand Showcase */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative overflow-hidden bg-gradient-to-br from-[#162440] via-[#243B64] to-[#0F172A] text-white p-12 flex-col justify-between">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-blue-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-500 text-white flex items-center justify-center font-display font-extrabold text-lg shadow-lg shadow-blue-500/30">
            DA
          </div>
          <div>
            <div className="font-display font-extrabold text-xl tracking-tight">
              D.A. <span className="text-blue-400">Lab</span>
            </div>
            <div className="text-xs text-slate-300/75">Commercial Dental Laboratory ERP</div>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/25 text-blue-200 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" /> Синхронізація в реальному часі + Офлайн-режим
          </div>
          <h1 className="font-display font-extrabold text-4xl xl:text-5xl leading-tight tracking-tight">
            Повний контроль над вашою зуботехнічною лабораторією
          </h1>
          <p className="text-slate-300 text-base leading-relaxed">
            Інтерактивна зубна формула FDI, незалежні прайси для лікарів і техніків, візуальний
            каталог робіт, облік оплати техніків і друк нарядів.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-4">
            <div className="p-4 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-sm">
              <Activity className="w-5 h-5 text-teal-400 mb-2" />
              <div className="font-semibold text-sm">Зубна формула</div>
              <div className="text-xs text-slate-400 mt-0.5">FDI / Universal / Молочні + 3D STL</div>
            </div>
            <div className="p-4 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-sm">
              <Layers className="w-5 h-5 text-sky-400 mb-2" />
              <div className="font-semibold text-sm">Конструктор формул</div>
              <div className="text-xs text-slate-400 mt-0.5">Гнучкі правила ЗП і націнок без коду</div>
            </div>
            <div className="p-4 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-sm">
              <ShieldCheck className="w-5 h-5 text-emerald-400 mb-2" />
              <div className="font-semibold text-sm">Точні фінанси</div>
              <div className="text-xs text-slate-400 mt-0.5">P&L окремо від каси + журнал аудиту</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-500">
          © {new Date().getFullYear()} D.A. Lab • PostgreSQL + Real-time Sync
        </div>
      </div>

      {/* Right Auth Card */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center items-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between">
            <div className="lg:hidden flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl accent-bg text-white flex items-center justify-center font-bold">
                DA
              </div>
              <span className="font-display font-bold text-lg">D.A. Lab</span>
            </div>
            <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1 ml-auto">
              {(['uk', 'ru', 'en'] as const).map((lng) => (
                <button
                  key={lng}
                  onClick={() => {
                    i18n.changeLanguage(lng);
                    localStorage.setItem('dentallab_lang', lng);
                  }}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer ${
                    i18n.language === lng
                      ? 'accent-bg text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {lng === 'uk' ? 'UA' : lng.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-7 shadow-xl shadow-slate-900/5">
            {/* Demo-only: the real server has no sample accounts and open signup is disabled. */}
            {IS_DEMO_MODE && (
            <div className="flex p-1 bg-slate-100 dark:bg-slate-950 rounded-xl mb-6">
              <button
                onClick={() => setTab('login')}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                  tab === 'login'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {t('auth.loginTab')}
              </button>
              <button
                onClick={() => setTab('register')}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                  tab === 'register'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {t('auth.registerTab')}
              </button>
            </div>
            )}

            {tab === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h2 className="font-display font-bold text-xl text-slate-900 dark:text-white">
                    {t('auth.title')}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">{t('auth.subtitle')}</p>
                </div>

                <Input
                  label={t('auth.identifier')}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="owner"
                  required
                />
                <Input
                  label={t('auth.password')}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />

                <Button type="submit" size="lg" className="w-full" disabled={loading}>
                  {loading ? t('app.loading') : t('auth.signIn')}
                  <ArrowRight className="w-4 h-4" />
                </Button>

                {IS_DEMO_MODE && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
                    {t('auth.demoAccounts')}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {DEMO_USERS.map((d) => (
                      <button
                        type="button"
                        key={d.login}
                        onClick={() => {
                          setIdentifier(d.login);
                          setPassword(d.pass);
                          handleLogin(undefined, d.login, d.pass);
                        }}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[var(--accent)] hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition cursor-pointer"
                      >
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {d.label}
                        </div>
                        <div className="text-[10px] text-slate-500">{d.badge}</div>
                      </button>
                    ))}
                  </div>
                </div>
                )}
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <Input
                  label={t('auth.labName')}
                  value={reg.labName}
                  onChange={(e) => setReg({ ...reg, labName: e.target.value })}
                  placeholder="Моя Зуботехнічна Лабораторія"
                  required
                />
                <Input
                  label={t('auth.fullName')}
                  value={reg.fullName}
                  onChange={(e) => setReg({ ...reg, fullName: e.target.value })}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label={t('auth.login')}
                    value={reg.login}
                    onChange={(e) => setReg({ ...reg, login: e.target.value })}
                    required
                  />
                  <Input
                    label={t('auth.phone')}
                    value={reg.phone}
                    onChange={(e) => setReg({ ...reg, phone: e.target.value })}
                  />
                </div>
                <Input
                  label={t('auth.email')}
                  type="email"
                  value={reg.email}
                  onChange={(e) => setReg({ ...reg, email: e.target.value })}
                  required
                />
                <Input
                  label={t('auth.password')}
                  type="password"
                  value={reg.password}
                  onChange={(e) => setReg({ ...reg, password: e.target.value })}
                  required
                />
                <Button type="submit" size="lg" className="w-full" disabled={loading}>
                  {t('auth.createLab')}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
