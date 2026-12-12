import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { apiRequest, IS_DEMO_MODE } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { Button, Input } from '@/components/ui/Primitives';
import { toast } from 'sonner';

/** Quick demo logins are shown only in the demo build and during local development. */
const SHOW_DEMO_USERS = IS_DEMO_MODE || import.meta.env.DEV;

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

  const [identifier, setIdentifier] = useState(SHOW_DEMO_USERS ? 'owner' : '');
  const [password, setPassword] = useState(SHOW_DEMO_USERS ? 'Owner123!' : '');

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
    <div className="min-h-screen app-canvas flex flex-col items-center justify-center p-5 sm:p-10 relative overflow-hidden">
      {/* quiet decorative tooth-arch outline */}
      <svg
        aria-hidden
        viewBox="0 0 600 420"
        className="absolute -bottom-40 left-1/2 -translate-x-1/2 w-[900px] max-w-none text-[var(--line)] pointer-events-none"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M60 400 C60 170 170 40 300 40 C430 40 540 170 540 400" />
        <path d="M110 400 C110 210 195 95 300 95 C405 95 490 210 490 400" />
      </svg>

      <div className="relative w-full max-w-[400px] space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl accent-bg flex items-center justify-center font-display font-extrabold">
              DA
            </div>
            <div className="leading-tight">
              <div className="font-display font-extrabold text-lg tracking-tight">D.A. Lab</div>
              <div className="text-xs text-muted">Зуботехнічна лабораторія</div>
            </div>
          </div>
          <div className="flex items-center gap-0.5 p-1 rounded-lg bg-[var(--primary-soft)]">
            {(['uk', 'ru', 'en'] as const).map((lng) => (
              <button
                key={lng}
                type="button"
                onClick={() => {
                  i18n.changeLanguage(lng);
                  localStorage.setItem('dentallab_lang', lng);
                }}
                className={`px-2 py-0.5 text-xs font-semibold rounded-md cursor-pointer ${
                  i18n.language === lng ? 'bg-[var(--card-bg)] shadow-sm' : 'text-muted'
                }`}
              >
                {lng === 'uk' ? 'UA' : lng.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

          <div className="surface-card border border-line p-6 sm:p-7 shadow-[var(--shadow-pop)]">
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

                {SHOW_DEMO_USERS && (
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
  );
};
