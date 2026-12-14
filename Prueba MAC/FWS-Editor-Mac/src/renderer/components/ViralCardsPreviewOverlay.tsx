import { useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import type {
  AspectRatio,
  ViralCardItem,
  ViralCardPresetStyle,
  ViralCardsConfig
} from '@engine/types';

interface ViralCardsPreviewOverlayProps {
  viralCards: ViralCardsConfig;
  aspectRatio: AspectRatio;
  currentTime: number;
}

const THEME_STYLES: Record<
  ViralCardPresetStyle,
  {
    cardBg: string;
    cardBorder: string;
    cardShadow: string;
    cardRadius: string;
    cardBlur: string;
    textPrimary: string;
    textSecondary: string;
    accent: string;
    accentPop: string;
    fontDisplay: string;
    vsBoxBg: string;
    vsBoxBorder: string;
  }
> = {
  'cyber-glass': {
    cardBg: 'rgba(17, 11, 32, 0.78)',
    cardBorder: '1.5px solid rgba(168, 85, 247, 0.55)',
    cardShadow: '0 24px 48px rgba(0, 0, 0, 0.55), 0 0 24px rgba(139, 92, 246, 0.25)',
    cardRadius: '24px',
    cardBlur: 'blur(18px)',
    textPrimary: '#F8FAFC',
    textSecondary: '#C4B5FD',
    accent: '#9333EA',
    accentPop: '#38BDF8',
    fontDisplay: '"Plus Jakarta Sans Variable", "Inter", sans-serif',
    vsBoxBg: 'rgba(255, 255, 255, 0.04)',
    vsBoxBorder: '1px solid rgba(255, 255, 255, 0.1)'
  },
  'editorial-vox': {
    cardBg: '#120D1D',
    cardBorder: '2px solid #7E22CE',
    cardShadow: '10px 10px 0px #581C87',
    cardRadius: '8px',
    cardBlur: 'none',
    textPrimary: '#F8FAFC',
    textSecondary: '#C4B5FD',
    accent: '#A855F7',
    accentPop: '#FACC15',
    fontDisplay: 'Georgia, "Times New Roman", serif',
    vsBoxBg: 'rgba(255, 255, 255, 0.04)',
    vsBoxBorder: '1px solid rgba(255, 255, 255, 0.1)'
  },
  'tactile-paper': {
    cardBg: '#F5F0FF',
    cardBorder: '1px solid rgba(88, 28, 135, 0.2)',
    cardShadow: '0 18px 35px rgba(15, 10, 30, 0.35)',
    cardRadius: '6px',
    cardBlur: 'none',
    textPrimary: '#1E1035',
    textSecondary: '#5B21B6',
    accent: '#7C3AED',
    accentPop: '#EC4899',
    fontDisplay: 'Consolas, "Space Mono", monospace',
    vsBoxBg: 'rgba(124, 58, 237, 0.06)',
    vsBoxBorder: '1px solid rgba(88, 28, 135, 0.16)'
  },
  'minimal-pro': {
    cardBg: 'rgba(10, 6, 20, 0.45)',
    cardBorder: '1px solid rgba(255, 255, 255, 0.14)',
    cardShadow: '0 12px 30px rgba(0, 0, 0, 0.4)',
    cardRadius: '36px',
    cardBlur: 'blur(12px)',
    textPrimary: '#F8FAFC',
    textSecondary: '#C4B5FD',
    accent: '#C084FC',
    accentPop: '#F472B6',
    fontDisplay: '"Plus Jakarta Sans Variable", "Inter", sans-serif',
    vsBoxBg: 'rgba(255, 255, 255, 0.04)',
    vsBoxBorder: '1px solid rgba(255, 255, 255, 0.1)'
  }
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutPower3(t: number): number {
  const p = clamp01(t);
  return 1 - (1 - p) ** 3;
}

function easeOutPower2(t: number): number {
  const p = clamp01(t);
  return 1 - (1 - p) * (1 - p);
}

function easeInPower2(t: number): number {
  const p = clamp01(t);
  return p * p;
}

function easeOutBack(t: number, overshoot = 1.4): number {
  const p = clamp01(t) - 1;
  return p * p * ((overshoot + 1) * p + overshoot) + 1;
}

function renderCardContent(
  card: ViralCardItem,
  elapsed: number,
  theme: (typeof THEME_STYLES)[ViralCardPresetStyle]
) {
  if (card.template === 'metric_hero') {
    const val = Math.round((card.data.value || 0) * easeOutPower3(elapsed / 1.1));
    return (
      <>
        <div
          style={{
            fontSize: '18px',
            fontWeight: 700,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: theme.accentPop,
            marginBottom: '10px'
          }}
        >
          {card.data.eyebrow}
        </div>
        <div
          style={{
            fontFamily: theme.fontDisplay,
            fontSize: '96px',
            fontWeight: 800,
            lineHeight: 1,
            color: theme.textPrimary,
            marginBottom: '12px'
          }}
        >
          {card.data.prefix ?? ''}
          {val}
          {card.data.suffix ?? ''}
        </div>
        <div style={{ fontSize: '24px', color: theme.textSecondary }}>
          {card.data.caption}
        </div>
      </>
    );
  }

  if (card.template === 'trend_chart') {
    const pts =
      card.data.points.length >= 2 ? card.data.points : [10, 35, 65, 95];
    const max = Math.max(...pts);
    const min = Math.min(...pts);
    const coords = pts.map((p, i) => {
      const x = (i / (pts.length - 1)) * 360 + 10;
      const y = 140 - ((p - min) / (max - min || 1)) * 110;
      return { x, y };
    });
    let totalLen = 0;
    for (let i = 1; i < coords.length; i++) {
      totalLen += Math.hypot(coords[i].x - coords[i - 1].x, coords[i].y - coords[i - 1].y);
    }
    const len = Math.max(1, totalLen);
    const drawProgress =
      elapsed <= 0.2 ? 0 : easeOutPower2((elapsed - 0.2) / 1.3);
    const pointsAttr = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

    return (
      <>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: '12px',
            marginBottom: '20px'
          }}
        >
          <div style={{ fontSize: '24px', fontWeight: 700 }}>{card.data.title}</div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: theme.accentPop }}>
            {card.data.highlight_value}
          </div>
        </div>
        <svg viewBox="0 0 380 160" style={{ width: '100%', height: '160px', overflow: 'visible', display: 'block' }}>
          <polyline
            fill="none"
            stroke={theme.accentPop}
            strokeWidth={6}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={len}
            strokeDashoffset={len * (1 - drawProgress)}
            points={pointsAttr}
          />
        </svg>
        {card.data.labels && card.data.labels.length > 0 && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: '8px',
              fontSize: '15px',
              fontWeight: 600,
              color: theme.textSecondary,
              opacity: 0.9
            }}
          >
            {card.data.labels.slice(0, 6).map((lbl, idx) => (
              <span key={`${lbl}-${idx}`}>{lbl}</span>
            ))}
          </div>
        )}
      </>
    );
  }

  if (card.template === 'vs_split') {
    const leftWinner = card.data.winner === 'left';
    const rightWinner = card.data.winner === 'right';
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          gap: '20px',
          textAlign: 'center'
        }}
      >
        <div
          style={{
            padding: '24px',
            borderRadius: '16px',
            background: leftWinner ? 'rgba(168, 85, 247, 0.18)' : theme.vsBoxBg,
            border: leftWinner ? `1px solid ${theme.accentPop}` : theme.vsBoxBorder
          }}
        >
          <div style={{ fontSize: '26px', fontWeight: 800, marginBottom: '8px' }}>
            {card.data.left_label}
          </div>
          <div style={{ fontSize: '20px', color: theme.textSecondary }}>
            {card.data.left_sub}
          </div>
        </div>
        <div
          style={{
            background: theme.accent,
            color: '#fff',
            fontWeight: 800,
            padding: '10px 16px',
            borderRadius: '99px',
            fontSize: '20px'
          }}
        >
          VS
        </div>
        <div
          style={{
            padding: '24px',
            borderRadius: '16px',
            background: rightWinner ? 'rgba(168, 85, 247, 0.18)' : theme.vsBoxBg,
            border: rightWinner ? `1px solid ${theme.accentPop}` : theme.vsBoxBorder
          }}
        >
          <div style={{ fontSize: '26px', fontWeight: 800, marginBottom: '8px' }}>
            {card.data.right_label}
          </div>
          <div style={{ fontSize: '20px', color: theme.textSecondary }}>
            {card.data.right_sub}
          </div>
        </div>
      </div>
    );
  }

  if (card.template === 'step_list') {
    return (
      <>
        <div style={{ fontSize: '26px', fontWeight: 800, marginBottom: '20px' }}>
          {card.data.title}
        </div>
        {card.data.items.slice(0, 4).map((it, idx) => {
          const delay = typeof it.at_offset === 'number' ? it.at_offset : idx * 0.4;
          const localT = elapsed - delay;
          const pLin = clamp01(localT / 0.45);
          const pBack = localT <= 0 ? 0 : easeOutBack(pLin, 1.5);
          return (
            <div
              key={`${idx}-${it.text}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                padding: '14px 18px',
                marginBottom: idx === card.data.items.length - 1 ? 0 : '12px',
                borderRadius: '14px',
                background: 'rgba(168, 85, 247, 0.12)',
                borderLeft: `4px solid ${theme.accentPop}`,
                fontSize: '22px',
                fontWeight: 600,
                opacity: localT <= 0 ? 0 : pLin,
                transform: `translateX(${localT <= 0 ? -16 : -16 * (1 - pBack)}px)`
              }}
            >
              <span>{`0${idx + 1}`}</span>
              <span>{it.text}</span>
            </div>
          );
        })}
      </>
    );
  }

  return (
    <>
      <div
        style={{
          fontSize: '18px',
          fontWeight: 700,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: theme.accentPop,
          marginBottom: '10px'
        }}
      >
        {card.data.tag}
      </div>
      <div
        style={{
          fontFamily: theme.fontDisplay,
          fontSize: '34px',
          fontWeight: 800,
          lineHeight: 1.2,
          marginBottom: '12px'
        }}
      >
        {card.data.headline}
      </div>
      <div style={{ fontSize: '22px', lineHeight: 1.4, color: theme.textSecondary }}>
        {card.data.body}
      </div>
    </>
  );
}

export const ViralCardsPreviewOverlay: FC<ViralCardsPreviewOverlayProps> = ({
  viralCards,
  aspectRatio,
  currentTime
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);

  const logicalW = aspectRatio === '9:16' ? 1080 : 1920;
  const logicalH = aspectRatio === '9:16' ? 1920 : 1080;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setScale(rect.width / logicalW);
      }
    };
    updateScale();

    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(updateScale);
      obs.observe(el);
      return () => obs.disconnect();
    }
    return undefined;
  }, [logicalW]);

  if (!viralCards.enabled || viralCards.cards.length === 0) {
    return null;
  }

  const activeCard = viralCards.cards.find(
    (c) => currentTime >= c.start_sec && currentTime <= c.start_sec + c.duration_sec
  );

  if (!activeCard) {
    return <div ref={hostRef} className="pointer-events-none absolute inset-0 z-[15]" />;
  }

  const theme = THEME_STYLES[viralCards.presetStyle] ?? THEME_STYLES['cyber-glass'];
  const elapsed = Math.max(0, currentTime - activeCard.start_sec);
  const durationSec = Math.max(1.5, activeCard.duration_sec || 3.0);
  const exitStart = Math.max(1.2, durationSec - 0.4);

  let opacity = 1;
  let translateY = 0;
  let cardScale = 1;
  if (elapsed < 0.5) {
    const pLin = clamp01(elapsed / 0.5);
    const pBack = easeOutBack(pLin, 1.4);
    opacity = pLin;
    translateY = 30 * (1 - pBack);
    cardScale = 0.94 + 0.06 * pBack;
  } else if (elapsed >= exitStart) {
    const pExit = easeInPower2((elapsed - exitStart) / 0.4);
    opacity = Math.max(0, 1 - pExit);
    translateY = -20 * pExit;
    cardScale = 1 - 0.04 * pExit;
  }

  const isVertical = aspectRatio === '9:16';
  const posStyle: CSSProperties =
    activeCard.position === 'left'
      ? {
          left: isVertical ? '64px' : '72px',
          top: isVertical ? '340px' : '140px',
          width: isVertical ? '440px' : '520px'
        }
      : activeCard.position === 'right'
        ? {
            right: isVertical ? '64px' : '72px',
            top: isVertical ? '340px' : '140px',
            width: isVertical ? '440px' : '520px'
          }
        : {
            left: isVertical ? '140px' : '360px',
            top: isVertical ? '280px' : '120px',
            width: isVertical ? '800px' : '1200px'
          };

  return (
    <div
      ref={hostRef}
      className="pointer-events-none absolute inset-0 z-[15] overflow-hidden"
    >
      <div
        style={{
          width: `${logicalW}px`,
          height: `${logicalH}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          position: 'relative',
          color: theme.textPrimary,
          fontFamily: '"Plus Jakarta Sans Variable", "Inter", sans-serif'
        }}
      >
        <div
          style={{
            position: 'absolute',
            ...posStyle,
            background: theme.cardBg,
            border: theme.cardBorder,
            boxShadow: theme.cardShadow,
            borderRadius:
              viralCards.presetStyle === 'minimal-pro' &&
              activeCard.position === 'center-back'
                ? '44px'
                : theme.cardRadius,
            backdropFilter: theme.cardBlur,
            WebkitBackdropFilter: theme.cardBlur,
            padding: '32px',
            opacity,
            transform: `translateY(${translateY}px) scale(${cardScale})`,
            wordWrap: 'break-word',
            overflowWrap: 'break-word'
          }}
        >
          {renderCardContent(activeCard, elapsed, theme)}
        </div>
      </div>
    </div>
  );
};
