import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Eye, EyeOff, Lock, User } from 'lucide-react';
import { apiRequest, IS_DEMO_MODE } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { toast } from 'sonner';
import daLabLogoDark from '@/assets/da-lab-logo-dark.png';

const DEMO_USERS = [
  { label: 'Власник', login: 'owner', pass: 'Owner123!', badge: 'Повний доступ' },
  { label: 'Адміністратор', login: 'admin', pass: 'Admin123!', badge: 'Управління' },
  { label: 'Технік', login: 'tech1', pass: 'Tech123!', badge: 'Наряди та ЗП' },
  { label: 'Лікар', login: 'doctor1', pass: 'Doctor123!', badge: 'Портал лікаря' },
];

const HERO_TITLES: Record<string, string> = {
  uk: 'Повний контроль над вашою зуботехнічною лабораторією',
  ru: 'Полный контроль над вашей зуботехнической лабораторией',
  en: 'Complete control over your dental laboratory',
};

const MetallicBackdrop: React.FC = () => (
  <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    {/* Base obsidian gradient */}
    <div
      className="absolute inset-0"
      style={{
        background:
          'radial-gradient(ellipse 80% 70% at 24% 48%, rgba(36, 36, 40, 0.38) 0%, rgba(10, 10, 12, 0.92) 60%, #050506 100%)',
      }}
    />

    {/* Sweeping satin metallic curves with champagne specular rims */}
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
    >
      <defs>
        <linearGradient id="daArcTopFill" x1="480" y1="0" x2="1520" y2="540" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D1D20" stopOpacity="0.92" />
          <stop offset="42%" stopColor="#121215" stopOpacity="0.88" />
          <stop offset="78%" stopColor="#09090B" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#17171A" stopOpacity="0.9" />
        </linearGradient>

        <linearGradient id="daArcTopMidFill" x1="860" y1="40" x2="1600" y2="480" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#262629" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#111114" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#08080A" stopOpacity="0.95" />
        </linearGradient>

        <linearGradient id="daArcBottomFill" x1="0" y1="680" x2="920" y2="900" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1F1F22" stopOpacity="0.92" />
          <stop offset="52%" stopColor="#0E0E10" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#060608" stopOpacity="0.98" />
        </linearGradient>

        <linearGradient id="daRimTop" x1="690" y1="0" x2="1220" y2="275" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8A8A8E" stopOpacity="0" />
          <stop offset="30%" stopColor="#D6C8B4" stopOpacity="0.45" />
          <stop offset="52%" stopColor="#FFF7EA" stopOpacity="0.96" />
          <stop offset="72%" stopColor="#CBBBA4" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#7C7C80" stopOpacity="0" />
        </linearGradient>

        <linearGradient id="daRimBottom" x1="0" y1="712" x2="760" y2="900" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7D7A74" stopOpacity="0.18" />
          <stop offset="28%" stopColor="#E6DAC8" stopOpacity="0.88" />
          <stop offset="48%" stopColor="#FFF8EE" stopOpacity="0.95" />
          <stop offset="70%" stopColor="#B8A995" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#6D6D70" stopOpacity="0" />
        </linearGradient>

        <linearGradient id="daRimRightInner" x1="1260" y1="45" x2="1600" y2="395" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="45%" stopColor="#D8D4CC" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.06" />
        </linearGradient>

        <radialGradient id="daGlowTop" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(996 168) rotate(32) scale(190 52)">
          <stop offset="0%" stopColor="#FFF2DC" stopOpacity="0.32" />
          <stop offset="50%" stopColor="#D4C2A6" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>

        <radialGradient id="daGlowBottom" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(270 765) rotate(14) scale(230 48)">
          <stop offset="0%" stopColor="#FFF1D9" stopOpacity="0.24" />
          <stop offset="55%" stopColor="#C8B69B" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>

        <filter id="daSoftGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="5.5" />
        </filter>
        <filter id="daThinGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.8" />
        </filter>
      </defs>

      {/* Upper-right sweeping metallic lobe */}
      <path
        d="M520 -20 C675 95, 815 152, 995 168 C1190 185, 1410 300, 1620 530 L1620 -20 Z"
        fill="url(#daArcTopFill)"
      />
      {/* Secondary dark ribbon sweeping out to right */}
      <path
        d="M840 -20 C990 10, 1140 60, 1295 158 C1420 237, 1525 320, 1620 420 L1620 -20 Z"
        fill="url(#daArcTopMidFill)"
      />
      {/* Subtle inner ridge highlight on upper right */}
      <path
        d="M1265 14 C1395 102, 1510 212, 1615 340"
        stroke="url(#daRimRightInner)"
        strokeWidth="1.5"
      />
      {/* Lower-right dark satin contour */}
      <path
        d="M1020 920 C1195 790, 1380 650, 1620 515 L1620 920 Z"
        fill="#0D0D10"
        fillOpacity="0.65"
      />
      {/* Ambient top glow */}
      <ellipse cx="996" cy="168" rx="220" ry="60" fill="url(#daGlowTop)" />
      {/* Soft glowing upper rim */}
      <path
        d="M720 -10 C820 82, 922 146, 1010 176 C1098 206, 1168 242, 1245 292"
        stroke="url(#daRimTop)"
        strokeWidth="5"
        filter="url(#daSoftGlow)"
        opacity="0.85"
      />
      <path
        d="M720 -10 C820 82, 922 146, 1010 176 C1098 206, 1168 242, 1245 292"
        stroke="url(#daRimTop)"
        strokeWidth="1.6"
        filter="url(#daThinGlow)"
      />
      <path
        d="M720 -10 C820 82, 922 146, 1010 176 C1098 206, 1168 242, 1245 292"
        stroke="url(#daRimTop)"
        strokeWidth="0.9"
      />

      {/* Lower-left sweeping dark metallic ribbon */}
      <path
        d="M-20 715 C180 715, 385 752, 620 825 C725 858, 800 886, 865 920 L-20 920 Z"
        fill="url(#daArcBottomFill)"
      />
      <ellipse cx="270" cy="765" rx="240" ry="52" fill="url(#daGlowBottom)" />
      <path
        d="M-20 715 C180 715, 385 752, 620 825 C705 852, 765 876, 825 908"
        stroke="url(#daRimBottom)"
        strokeWidth="5"
        filter="url(#daSoftGlow)"
        opacity="0.82"
      />
      <path
        d="M-20 715 C180 715, 385 752, 620 825 C705 852, 765 876, 825 908"
        stroke="url(#daRimBottom)"
        strokeWidth="1.5"
        filter="url(#daThinGlow)"
      />
      <path
        d="M-20 715 C180 715, 385 752, 620 825 C705 852, 765 876, 825 908"
        stroke="url(#daRimBottom)"
        strokeWidth="0.9"
      />
    </svg>

    {/* Subtle top-left-to-bottom-right vignette to keep text razor-readable */}
    <div
      className="absolute inset-0"
      style={{
        background:
          'radial-gradient(circle at 50% 50%, transparent 45%, rgba(0, 0, 0, 0.45) 100%)',
      }}
    />
  </div>
);

const DARK_INPUT_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(12, 13, 15, 0.72)',
  borderColor: 'rgba(255, 255, 255, 0.14)',
  color: '#F3F4F6',
};

const SILVER_BTN_STYLE: React.CSSProperties = {
  background: 'linear-gradient(90deg, #686B70 0%, #CFD2D6 34%, #E6E8EB 52%, #7A7D82 100%)',
  color: '#0A0A0C',
  boxShadow: '0 8px 26px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.65)',
};

export const LoginPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setSession = useAuthStore((s) => s.setSession);

  const activeLng = (i18n.resolvedLanguage || i18n.language || 'uk').slice(0, 2);
  const heroTitle = HERO_TITLES[activeLng] || HERO_TITLES.uk;

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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
      queryClient.clear();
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
    <div
      className="relative z-10 min-h-screen w-full overflow-hidden text-white flex flex-col justify-between"
      style={{ backgroundColor: '#060607' }}
    >
      <MetallicBackdrop />

      {/* Top Bar — Mini D.A. Lab Mark */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-4 pt-5 sm:px-9 sm:pt-7 lg:px-11 lg:pt-8">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center font-display font-extrabold text-xs sm:text-sm tracking-tight text-white shrink-0"
            style={{
              background:
                'linear-gradient(145deg, rgba(46, 47, 52, 0.92) 0%, rgba(16, 17, 19, 0.96) 100%)',
              border: '1px solid rgba(255, 255, 255, 0.24)',
              boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 6px 18px rgba(0, 0, 0, 0.5)',
            }}
          >
            DA
          </div>
          <div className="leading-tight min-w-0">
            <div className="font-display font-semibold text-sm sm:text-base tracking-tight text-white/95 truncate">
              D.A. Lab
            </div>
            <div className="hidden sm:block text-[11px] text-neutral-400 tracking-wide truncate">
              Commercial Dental Laboratory ERP
            </div>
          </div>
        </div>

        {/* Mobile language switcher */}
        <div
          className="flex lg:hidden items-center gap-0.5 rounded-full p-0.5 sm:p-1 shrink-0"
          style={{
            backgroundColor: 'rgba(18, 19, 22, 0.78)',
            border: '1px solid rgba(255, 255, 255, 0.18)',
            backdropFilter: 'blur(16px)',
          }}
        >
          {(['uk', 'ru', 'en'] as const).map((lng) => {
            const active = activeLng === lng;
            return (
              <button
                key={lng}
                type="button"
                onClick={() => {
                  i18n.changeLanguage(lng);
                  localStorage.setItem('dentallab_lang', lng);
                }}
                className="px-2.5 py-1 text-[11px] font-bold rounded-full transition cursor-pointer"
                style={
                  active
                    ? { backgroundColor: '#F3F4F6', color: '#0A0A0C' }
                    : { color: 'rgba(229, 231, 235, 0.76)' }
                }
              >
                {lng === 'uk' ? 'UA' : lng.toUpperCase()}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Split Content */}
      <main className="relative z-20 flex-1 flex items-center justify-center px-4 py-6 sm:px-10 sm:py-8 lg:px-14 xl:px-24">
        <div className="w-full max-w-[1260px] grid grid-cols-1 lg:grid-cols-12 items-center gap-8 lg:gap-12">
          {/* Left Hero Column — Official D.A. Lab Metallic Logo + Headline */}
          <div className="flex flex-col items-center lg:items-start text-center lg:text-left lg:col-span-7 xl:col-span-7 lg:pl-8 xl:pl-14 min-w-0">
            <img
              src={daLabLogoDark}
              alt="D.A. Lab — Зуботехнічна лабораторія"
              draggable={false}
              className="w-[220px] sm:w-[300px] lg:w-[365px] xl:w-[400px] max-w-full h-auto select-none object-contain"
            />
            <h1
              className="hidden lg:block mt-9 max-w-[520px] font-display font-semibold text-[2rem] xl:text-[2.38rem] leading-[1.16] tracking-[-0.02em]"
              style={{
                background: 'linear-gradient(180deg, #E5E7EB 0%, #B4B8BF 62%, #8B9098 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              {heroTitle}
            </h1>
          </div>

          {/* Right Auth Column — Language Switcher + Dark Glass Login Card */}
          <div className="w-full max-w-[430px] min-w-0 mx-auto lg:mx-0 lg:ml-auto lg:col-span-5 xl:col-span-5 flex flex-col">
            {/* Desktop language switcher pill aligned to top-right above card */}
            <div className="hidden lg:flex justify-end mb-3.5 pr-1">
              <div
                className="inline-flex items-center gap-0.5 rounded-full p-1"
                style={{
                  backgroundColor: 'rgba(18, 19, 22, 0.72)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  backdropFilter: 'blur(16px)',
                  boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.12)',
                }}
              >
                {(['uk', 'ru', 'en'] as const).map((lng) => {
                  const active = activeLng === lng;
                  return (
                    <button
                      key={lng}
                      type="button"
                      onClick={() => {
                        i18n.changeLanguage(lng);
                        localStorage.setItem('dentallab_lang', lng);
                      }}
                      className="px-3.5 py-1 text-xs font-bold rounded-full transition cursor-pointer"
                      style={
                        active
                          ? { backgroundColor: '#F3F4F6', color: '#0A0A0C' }
                          : { color: 'rgba(229, 231, 235, 0.78)' }
                      }
                    >
                      {lng === 'uk' ? 'UA' : lng.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Frosted Obsidian Glass Card */}
            <div
              className="rounded-[24px] p-6 sm:p-8 relative"
              style={{
                background:
                  'linear-gradient(160deg, rgba(28, 29, 32, 0.68) 0%, rgba(16, 17, 19, 0.80) 58%, rgba(11, 12, 14, 0.86) 100%)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                backdropFilter: 'blur(24px) saturate(135%)',
                WebkitBackdropFilter: 'blur(24px) saturate(135%)',
                boxShadow:
                  '0 28px 70px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.22), inset 0 -1px 0 rgba(255, 255, 255, 0.05)',
              }}
            >
              {/* Subtle top specular rim accent */}
              <div
                className="pointer-events-none absolute inset-x-6 top-0 h-px"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(245, 235, 218, 0.45) 50%, transparent 100%)',
                }}
              />

              {/* Demo-only tabs: real server has no sample accounts and open signup is disabled. */}
              {IS_DEMO_MODE && (
                <div
                  className="flex p-1 rounded-xl mb-6"
                  style={{
                    backgroundColor: 'rgba(8, 8, 10, 0.7)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setTab('login')}
                    className="flex-1 py-2 text-sm font-semibold rounded-lg transition cursor-pointer"
                    style={
                      tab === 'login'
                        ? { backgroundColor: 'rgba(255, 255, 255, 0.12)', color: '#FFFFFF' }
                        : { color: '#9CA3AF' }
                    }
                  >
                    {t('auth.loginTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('register')}
                    className="flex-1 py-2 text-sm font-semibold rounded-lg transition cursor-pointer"
                    style={
                      tab === 'register'
                        ? { backgroundColor: 'rgba(255, 255, 255, 0.12)', color: '#FFFFFF' }
                        : { color: '#9CA3AF' }
                    }
                  >
                    {t('auth.registerTab')}
                  </button>
                </div>
              )}

              {tab === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-5">
                  <div>
                    <h2 className="font-display font-bold text-[1.45rem] tracking-tight text-white">
                      {t('auth.title')}
                    </h2>
                    <p className="text-[13px] text-neutral-400 mt-1.5 leading-relaxed">
                      {t('auth.subtitle')}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="da-login-identifier"
                      className="block text-[13px] font-medium text-neutral-200"
                    >
                      {t('auth.identifier')}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-neutral-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="da-login-identifier"
                        type="text"
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="owner"
                        required
                        className="w-full h-11.5 pl-10 pr-3.5 rounded-xl border text-sm outline-none transition placeholder:text-neutral-500 focus:border-white/40 focus:ring-2 focus:ring-white/10"
                        style={DARK_INPUT_STYLE}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="da-login-password"
                      className="block text-[13px] font-medium text-neutral-200"
                    >
                      {t('auth.password')}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-neutral-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="da-login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        required
                        className="w-full h-11.5 pl-10 pr-10 rounded-xl border text-sm outline-none transition placeholder:text-neutral-500 focus:border-white/40 focus:ring-2 focus:ring-white/10"
                        style={DARK_INPUT_STYLE}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-200 transition cursor-pointer p-0.5"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-12 mt-2 rounded-full font-display font-bold text-[15px] inline-flex items-center justify-center gap-2 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                    style={SILVER_BTN_STYLE}
                  >
                    <span>{loading ? t('app.loading') : t('auth.signIn')}</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={2.25} />
                  </button>

                  {IS_DEMO_MODE && (
                    <div
                      className="pt-4 mt-4"
                      style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}
                    >
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 mb-2.5">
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
                            className="p-2.5 rounded-xl text-left transition cursor-pointer hover:brightness-125"
                            style={{
                              backgroundColor: 'rgba(255, 255, 255, 0.04)',
                              border: '1px solid rgba(255, 255, 255, 0.1)',
                            }}
                          >
                            <div className="text-xs font-bold text-neutral-100">{d.label}</div>
                            <div className="text-[10px] text-neutral-400">{d.badge}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </form>
              ) : (
                <form onSubmit={handleRegister} className="space-y-3.5">
                  <div>
                    <h2 className="font-display font-bold text-xl text-white">
                      {t('auth.registerTab')}
                    </h2>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-neutral-300">
                      {t('auth.labName')}
                    </label>
                    <input
                      value={reg.labName}
                      onChange={(e) => setReg({ ...reg, labName: e.target.value })}
                      placeholder="Моя Зуботехнічна Лабораторія"
                      required
                      className="w-full h-10.5 px-3.5 rounded-xl border text-sm outline-none placeholder:text-neutral-500 focus:border-white/40"
                      style={DARK_INPUT_STYLE}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-neutral-300">
                      {t('auth.fullName')}
                    </label>
                    <input
                      value={reg.fullName}
                      onChange={(e) => setReg({ ...reg, fullName: e.target.value })}
                      required
                      className="w-full h-10.5 px-3.5 rounded-xl border text-sm outline-none focus:border-white/40"
                      style={DARK_INPUT_STYLE}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-neutral-300">
                        {t('auth.login')}
                      </label>
                      <input
                        value={reg.login}
                        onChange={(e) => setReg({ ...reg, login: e.target.value })}
                        required
                        className="w-full h-10.5 px-3 rounded-xl border text-sm outline-none focus:border-white/40"
                        style={DARK_INPUT_STYLE}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-neutral-300">
                        {t('auth.phone')}
                      </label>
                      <input
                        value={reg.phone}
                        onChange={(e) => setReg({ ...reg, phone: e.target.value })}
                        className="w-full h-10.5 px-3 rounded-xl border text-sm outline-none focus:border-white/40"
                        style={DARK_INPUT_STYLE}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-neutral-300">
                      {t('auth.email')}
                    </label>
                    <input
                      type="email"
                      value={reg.email}
                      onChange={(e) => setReg({ ...reg, email: e.target.value })}
                      required
                      className="w-full h-10.5 px-3.5 rounded-xl border text-sm outline-none focus:border-white/40"
                      style={DARK_INPUT_STYLE}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-neutral-300">
                      {t('auth.password')}
                    </label>
                    <input
                      type="password"
                      value={reg.password}
                      onChange={(e) => setReg({ ...reg, password: e.target.value })}
                      required
                      className="w-full h-10.5 px-3.5 rounded-xl border text-sm outline-none focus:border-white/40"
                      style={DARK_INPUT_STYLE}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11.5 mt-1 rounded-full font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
                    style={SILVER_BTN_STYLE}
                  >
                    {t('auth.createLab')}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Footer */}
      <footer className="relative z-20 px-6 pb-5 sm:px-9 sm:pb-6 lg:px-11 lg:pb-7 text-[11px] text-neutral-500 text-center lg:text-left">
        © {new Date().getFullYear()} D.A. Lab • PostgreSQL • Real-time Sync
      </footer>
    </div>
  );
};
