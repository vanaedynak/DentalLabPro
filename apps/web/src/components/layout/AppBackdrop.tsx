import React, { useEffect, useMemo } from 'react';
import { useAuthStore } from '@/store/auth';
import { findBackdropTheme, useCustomBackdrop, type BackdropTheme } from '@/lib/backdrops';

/**
 * Full-screen background behind the whole app (all shells): gradient, illustrated nature
 * scene or the user's own photo, with an adjustable visibility and dimming veil.
 *
 * Performance: scenes are static inline SVG; motion uses only transform/opacity
 * animations (GPU-composited), a handful of particles (fewer on weak/mobile devices),
 * and is disabled entirely by the user switch or prefers-reduced-motion.
 */
export const AppBackdrop: React.FC = () => {
  const preferences = useAuthStore((s) => s.preferences);
  const customImage = useCustomBackdrop();
  const id = preferences.backdropId || '';
  const theme = findBackdropTheme(id);
  const isCustom = id === 'custom' && !!customImage;
  const active = isCustom || !!theme;

  const isDark =
    preferences.theme === 'dark' ||
    (preferences.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const motion = preferences.backdropMotion !== false;
  const opacity = clamp(preferences.backdropOpacity ?? 100, 10, 100) / 100;
  let dim = clamp(preferences.backdropDim ?? theme?.dim ?? 20, 0, 80) / 100;
  // A light scene shown in dark mode needs a stronger veil to keep text readable.
  if (isDark && theme?.theme === 'light') dim = Math.max(dim, 0.55);

  useEffect(() => {
    const root = document.documentElement;
    if (active) {
      root.setAttribute('data-backdrop', isCustom ? 'custom' : theme!.kind);
      root.setAttribute('data-backdrop-motion', motion ? 'on' : 'off');
    } else {
      root.removeAttribute('data-backdrop');
      root.removeAttribute('data-backdrop-motion');
    }
    const lowPower =
      (navigator.hardwareConcurrency || 8) <= 4 || ((navigator as any).deviceMemory || 8) <= 4;
    root.toggleAttribute('data-low-power', lowPower);
  }, [active, isCustom, theme, motion]);

  if (!active) return null;

  return (
    <div className="app-backdrop" aria-hidden="true">
      <div
        className="app-backdrop-base"
        style={{
          opacity,
          background: isCustom ? undefined : theme!.background,
          backgroundImage: isCustom ? `url("${customImage}")` : undefined,
        }}
      >
        {!isCustom && theme?.kind === 'nature' && <NatureScene id={theme.id} />}
      </div>
      {!isCustom && theme && motion && <Particles theme={theme} />}
      <div
        className="app-backdrop-veil"
        style={{ background: isDark ? '#030712' : 'var(--app-bg)', opacity: dim }}
      />
    </div>
  );
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number(value) || 0));
}

/** Deterministic pseudo-random numbers so scenes look identical on every render. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/* ------------------------------ particles ------------------------------ */

type ParticleKind = 'leaf' | 'petal' | 'firefly';

const PARTICLES: Record<string, { kind: ParticleKind; colors: string[]; count: number } | undefined> = {
  'n-garden': { kind: 'leaf', colors: ['#4CAF50', '#66BB6A', '#2E7D32', '#9CCC65'], count: 9 },
  'n-autumn': { kind: 'leaf', colors: ['#E8590C', '#F59F00', '#C92A2A', '#FFB347', '#D9480F'], count: 12 },
  'n-sakura': { kind: 'petal', colors: ['#F9A8D4', '#FBCFE8', '#F472B6', '#FFFFFF'], count: 14 },
  'n-forest-night': { kind: 'firefly', colors: ['#D9F99D', '#FDE68A', '#BEF264'], count: 12 },
};

const Particles: React.FC<{ theme: BackdropTheme }> = ({ theme }) => {
  const config = PARTICLES[theme.id];
  const items = useMemo(() => {
    if (!config) return [];
    const rnd = seeded(theme.id.length * 977 + config.count);
    return Array.from({ length: config.count }, (_, i) => ({
      i,
      x: Math.round(rnd() * 100),
      y: Math.round(rnd() * 100),
      size: 10 + Math.round(rnd() * 12),
      duration: 14 + Math.round(rnd() * 14),
      delay: -Math.round(rnd() * 28),
      drift: Math.round(rnd() * 160 - 80),
      color: config.colors[i % config.colors.length],
    }));
  }, [config, theme.id]);

  if (!config) return null;
  return (
    <div className="app-backdrop-particles" data-kind={config.kind}>
      {items.map((p) => (
        <span
          key={p.i}
          className="bd-particle"
          style={
            {
              left: `${p.x}%`,
              top: config.kind === 'firefly' ? `${30 + p.y * 0.65}%` : undefined,
              width: config.kind === 'firefly' ? 6 : p.size,
              height: config.kind === 'firefly' ? 6 : p.size,
              color: p.color,
              '--bd-duration': `${p.duration}s`,
              '--bd-delay': `${p.delay}s`,
              '--bd-drift': `${p.drift}px`,
            } as React.CSSProperties
          }
        >
          {config.kind === 'leaf' && (
            <svg viewBox="0 0 20 20" width="100%" height="100%">
              <path d="M10 1 C 16 5 18 12 10 19 C 2 12 4 5 10 1 Z" fill="currentColor" />
              <path d="M10 3 L10 18" stroke="rgba(0,0,0,.25)" strokeWidth="1" />
            </svg>
          )}
          {config.kind === 'petal' && (
            <svg viewBox="0 0 20 20" width="100%" height="100%">
              <path d="M10 2 C 15 4 17 10 10 18 C 3 10 5 4 10 2 Z" fill="currentColor" opacity=".9" />
            </svg>
          )}
        </span>
      ))}
    </div>
  );
};

/* ------------------------------ scenes ------------------------------ */

export const NatureScene: React.FC<{ id: string }> = ({ id }) => {
  switch (id) {
    case 'n-garden':
      return <GardenScene />;
    case 'n-autumn':
      return <AutumnScene />;
    case 'n-sakura':
      return <SakuraScene />;
    case 'n-sea':
      return <SeaScene />;
    case 'n-mountains':
      return <MountainScene />;
    case 'n-forest-night':
      return <ForestNightScene />;
    default:
      return null;
  }
};

const Svg: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg className="app-backdrop-scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
    {children}
  </svg>
);

const LEAF = 'M0 0 C 50 -46 150 -50 230 0 C 150 50 50 46 0 0 Z';

const Leaf: React.FC<{ x: number; y: number; r: number; s: number; fill: string; vein?: string }> = ({ x, y, r, s, fill, vein = 'rgba(255,255,255,.35)' }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <path d={LEAF} fill={fill} />
    <path d="M6 0 L 222 0" stroke={vein} strokeWidth="3" fill="none" />
  </g>
);

const GardenScene = () => (
  <Svg>
    <circle cx="1300" cy="150" r="220" fill="#FFF8D6" opacity=".55" />
    <path d="M0 600 C 260 520 460 590 720 550 S 1220 500 1600 570 V900 H0 Z" fill="#B5DFA6" opacity=".8" />
    <path d="M0 690 C 300 630 540 710 840 660 S 1320 630 1600 680 V900 H0 Z" fill="#8FCC7C" />
    {[180, 420, 980, 1240, 1460].map((x, i) => (
      <g key={x} transform={`translate(${x} ${640 - (i % 2) * 20})`}>
        <rect x="-7" y="0" width="14" height="60" rx="5" fill="#6B4F2A" />
        <circle cx="0" cy="-10" r="48" fill="#5DAF4F" />
        <circle cx="-30" cy="10" r="34" fill="#4E9E43" />
        <circle cx="32" cy="6" r="36" fill="#67B95A" />
      </g>
    ))}
    <path d="M0 790 C 380 750 800 810 1200 772 S 1500 780 1600 790 V900 H0 Z" fill="#5FA850" />
    {Array.from({ length: 26 }, (_, i) => (
      <circle key={i} cx={40 + i * 61} cy={815 + ((i * 37) % 50)} r={5 + (i % 3)} fill={i % 3 ? '#FFFFFF' : '#F9A8D4'} opacity=".9" />
    ))}
    <g className="bd-sway" style={{ transformOrigin: '0% 100%' }}>
      <Leaf x={-20} y={920} r={-38} s={1.9} fill="#2F855A" />
      <Leaf x={-30} y={900} r={-62} s={1.6} fill="#38A169" />
      <Leaf x={10} y={930} r={-14} s={1.5} fill="#48BB78" />
      <Leaf x={-10} y={880} r={-84} s={1.3} fill="#276749" />
    </g>
    <g className="bd-sway bd-sway-alt" style={{ transformOrigin: '100% 0%' }}>
      <Leaf x={1640} y={-30} r={150} s={1.7} fill="#2F855A" />
      <Leaf x={1650} y={-20} r={125} s={1.4} fill="#48BB78" />
      <Leaf x={1620} y={-40} r={172} s={1.3} fill="#38A169" />
    </g>
  </Svg>
);

const AutumnTree: React.FC<{ x: number; y: number; s: number; colors: string[] }> = ({ x, y, s, colors }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-8 0 L-5 -90 L5 -90 L8 0 Z" fill="#5B3418" />
    <circle cx="0" cy="-120" r="58" fill={colors[0]} />
    <circle cx="-42" cy="-96" r="40" fill={colors[1]} />
    <circle cx="44" cy="-98" r="42" fill={colors[2]} />
    <circle cx="10" cy="-160" r="36" fill={colors[1]} />
  </g>
);

const AutumnScene = () => (
  <Svg>
    <circle cx="1180" cy="420" r="260" fill="#FFE8B0" opacity=".55" />
    <circle cx="1180" cy="420" r="90" fill="#FFD27A" opacity=".8" />
    <path d="M0 560 C 300 480 520 560 800 520 S 1300 470 1600 540 V900 H0 Z" fill="#EFB27A" opacity=".75" />
    <AutumnTree x={160} y={620} s={1.1} colors={['#E8590C', '#F59F00', '#D9480F']} />
    <AutumnTree x={420} y={600} s={0.9} colors={['#C92A2A', '#E8590C', '#F08C00']} />
    <AutumnTree x={1340} y={610} s={1.15} colors={['#F59F00', '#E8590C', '#FFB347']} />
    <AutumnTree x={1540} y={640} s={0.85} colors={['#D9480F', '#C92A2A', '#F59F00']} />
    <path d="M0 660 C 320 600 560 690 880 640 S 1360 600 1600 650 V900 H0 Z" fill="#D9843F" />
    <AutumnTree x={760} y={700} s={0.7} colors={['#F08C00', '#C92A2A', '#E8590C']} />
    <path d="M0 780 C 400 740 820 800 1220 760 S 1520 770 1600 780 V900 H0 Z" fill="#B8612A" />
    <g className="bd-sway" style={{ transformOrigin: '0% 100%' }}>
      <Leaf x={-20} y={920} r={-40} s={1.7} fill="#C2410C" />
      <Leaf x={-20} y={900} r={-66} s={1.4} fill="#EA580C" />
      <Leaf x={20} y={930} r={-16} s={1.3} fill="#F59E0B" />
    </g>
    <g className="bd-sway bd-sway-alt" style={{ transformOrigin: '100% 0%' }}>
      <Leaf x={1640} y={-30} r={148} s={1.6} fill="#B45309" />
      <Leaf x={1640} y={-20} r={124} s={1.3} fill="#EA580C" />
      <Leaf x={1620} y={-40} r={172} s={1.2} fill="#DC2626" />
    </g>
  </Svg>
);

const Blossoms: React.FC<{ points: Array<[number, number]> }> = ({ points }) => (
  <>
    {points.map(([x, y], i) => (
      <g key={i} transform={`translate(${x} ${y})`}>
        <circle r={18 + (i % 3) * 5} fill={['#F9A8D4', '#FBCFE8', '#F472B6'][i % 3]} opacity=".92" />
        <circle r="5" fill="#FFF1F2" />
      </g>
    ))}
  </>
);

const SakuraScene = () => (
  <Svg>
    <path d="M520 640 L800 330 L870 380 L940 330 L1220 640 Z" fill="#F3C4D6" opacity=".7" />
    <path d="M800 330 L870 380 L940 330 L900 300 L840 300 Z" fill="#FFFFFF" opacity=".85" />
    <path d="M0 700 C 360 650 620 720 960 680 S 1400 660 1600 700 V900 H0 Z" fill="#F7C6D9" />
    <path d="M0 800 C 420 760 860 820 1260 785 S 1540 790 1600 800 V900 H0 Z" fill="#F1AFC8" />
    <g className="bd-sway" style={{ transformOrigin: '0% 0%' }}>
      <path d="M-20 60 C 160 90 300 160 460 150 C 560 144 640 190 720 240" stroke="#5B3A3A" strokeWidth="16" fill="none" strokeLinecap="round" />
      <path d="M260 120 C 300 200 360 240 420 280" stroke="#5B3A3A" strokeWidth="9" fill="none" strokeLinecap="round" />
      <Blossoms points={[[120, 70], [200, 110], [300, 150], [380, 150], [460, 150], [540, 170], [620, 200], [700, 230], [330, 210], [410, 275], [250, 90]]} />
    </g>
    <g className="bd-sway bd-sway-alt" style={{ transformOrigin: '100% 0%' }}>
      <path d="M1620 120 C 1460 140 1360 210 1240 220 C 1160 226 1100 270 1040 320" stroke="#5B3A3A" strokeWidth="14" fill="none" strokeLinecap="round" />
      <Blossoms points={[[1540, 125], [1460, 150], [1380, 190], [1300, 215], [1220, 225], [1150, 255], [1080, 300], [1420, 240]]} />
    </g>
  </Svg>
);

const WAVE = (y: number, amp: number) => {
  let d = `M-400 ${y}`;
  for (let x = -400; x < 2000; x += 200) d += ` q 50 ${-amp} 100 0 t 100 0`;
  return `${d} V900 H-400 Z`;
};

const SeaScene = () => (
  <Svg>
    <circle cx="380" cy="200" r="190" fill="#FFF7D1" opacity=".6" />
    <circle cx="380" cy="200" r="70" fill="#FFE89A" />
    <g className="bd-drift">
      <ellipse cx="900" cy="170" rx="150" ry="34" fill="#FFFFFF" opacity=".85" />
      <ellipse cx="980" cy="150" rx="90" ry="30" fill="#FFFFFF" opacity=".85" />
      <ellipse cx="1360" cy="260" rx="120" ry="26" fill="#FFFFFF" opacity=".7" />
    </g>
    <g stroke="#3F5873" strokeWidth="4" fill="none" strokeLinecap="round">
      <path d="M1100 300 q 14 -12 28 0 q 14 -12 28 0" />
      <path d="M1180 260 q 10 -9 20 0 q 10 -9 20 0" />
      <path d="M640 330 q 12 -10 24 0 q 12 -10 24 0" />
    </g>
    <rect x="0" y="560" width="1600" height="340" fill="#7CC4E4" />
    <path className="bd-wave" d={WAVE(600, 18)} fill="#5DB2DD" />
    <path className="bd-wave bd-wave-slow" d={WAVE(680, 22)} fill="#3B9BD0" />
    <path className="bd-wave" d={WAVE(770, 26)} fill="#2183BE" />
  </Svg>
);

const MountainScene = () => (
  <Svg>
    <circle cx="800" cy="520" r="260" fill="#FFE4B5" opacity=".5" />
    <circle cx="800" cy="520" r="96" fill="#FDE68A" opacity=".9" />
    <g className="bd-drift">
      <ellipse cx="420" cy="200" rx="160" ry="30" fill="#FFFFFF" opacity=".7" />
      <ellipse cx="1220" cy="160" rx="190" ry="34" fill="#FFFFFF" opacity=".65" />
    </g>
    <path d="M0 600 L200 420 L360 540 L560 360 L760 520 L940 400 L1140 560 L1320 380 L1600 560 V900 H0 Z" fill="#C4B5FD" opacity=".8" />
    <path d="M560 360 L520 396 L560 388 L598 400 Z M1320 380 L1282 414 L1322 406 L1360 418 Z M200 420 L172 446 L204 440 L230 450 Z" fill="#FFFFFF" opacity=".9" />
    <path d="M0 680 L240 520 L420 640 L640 480 L860 650 L1080 500 L1300 660 L1600 520 V900 H0 Z" fill="#A5B4FC" />
    <path d="M0 780 L300 640 L520 760 L760 620 L1000 760 L1260 640 L1600 760 V900 H0 Z" fill="#818CF8" opacity=".9" />
    <path d="M0 850 C 400 800 800 870 1200 830 S 1500 840 1600 850 V900 H0 Z" fill="#6366F1" opacity=".75" />
  </Svg>
);

const Pine: React.FC<{ x: number; y: number; h: number; fill: string }> = ({ x, y, h, fill }) => (
  <path
    d={`M${x} ${y - h} L${x - h * 0.22} ${y - h * 0.55} L${x - h * 0.12} ${y - h * 0.55} L${x - h * 0.32} ${y - h * 0.18} L${x - h * 0.08} ${y - h * 0.18} L${x - h * 0.08} ${y} L${x + h * 0.08} ${y} L${x + h * 0.08} ${y - h * 0.18} L${x + h * 0.32} ${y - h * 0.18} L${x + h * 0.12} ${y - h * 0.55} L${x + h * 0.22} ${y - h * 0.55} Z`}
    fill={fill}
  />
);

const ForestNightScene = () => {
  const stars = useMemo(() => {
    const rnd = seeded(4242);
    return Array.from({ length: 46 }, (_, i) => ({ i, x: rnd() * 1600, y: rnd() * 420, r: 1 + rnd() * 2.2, d: -rnd() * 6 }));
  }, []);
  return (
    <Svg>
      {stars.map((s) => (
        <circle key={s.i} className="bd-twinkle" cx={s.x} cy={s.y} r={s.r} fill="#F8FAFC" style={{ animationDelay: `${s.d}s` }} />
      ))}
      <circle cx="1250" cy="170" r="160" fill="#E2E8F0" opacity=".08" />
      <circle cx="1250" cy="170" r="62" fill="#F1F5F9" opacity=".92" />
      {Array.from({ length: 22 }, (_, i) => (
        <Pine key={`a${i}`} x={i * 78 - 20} y={700} h={220 + ((i * 53) % 90)} fill="#123234" />
      ))}
      {Array.from({ length: 16 }, (_, i) => (
        <Pine key={`b${i}`} x={i * 110 + 30} y={790} h={280 + ((i * 71) % 110)} fill="#0C2522" />
      ))}
      <path d="M0 780 C 400 760 800 800 1200 770 S 1500 780 1600 780 V900 H0 Z" fill="#071812" />
      {Array.from({ length: 10 }, (_, i) => (
        <Pine key={`c${i}`} x={i * 180 - 40} y={920} h={360 + ((i * 41) % 120)} fill="#06140F" />
      ))}
    </Svg>
  );
};
