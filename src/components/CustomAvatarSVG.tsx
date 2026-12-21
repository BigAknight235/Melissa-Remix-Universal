import { useEffect, useId, useMemo, useState } from 'react';
import { computeAvatarGeometry, sanitizeAvatarConfig } from '../utils/avatarConfig';
import type { AvatarAppearanceConfig, MelissaExpression } from '../types';

interface CustomAvatarSVGProps {
  config: AvatarAppearanceConfig;
  expressionOverride?: MelissaExpression;
  isSpeaking?: boolean;
  isThinking?: boolean;
  paused?: boolean;
  reducedMotion?: boolean;
  className?: string;
  label?: string;
}

function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, parseInt(clean.slice(0, 2), 16) + amount));
  const g = Math.max(0, Math.min(255, parseInt(clean.slice(2, 4), 16) + amount));
  const b = Math.max(0, Math.min(255, parseInt(clean.slice(4, 6), 16) + amount));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/** Short deterministic hash of config colors so SSR or multi-root instances never share gradient IDs. */
function shortColorHash(c: AvatarAppearanceConfig): string {
  const raw = `${c.hairColorPrimary}${c.hairColorSecondary}${c.hairColorMode}${c.eyeColorLeft}${c.eyeColorRight}${c.skinTone}${c.backgroundColorA}${c.backgroundColorB}${c.backgroundStyle}`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function CustomAvatarSVG({
  config,
  expressionOverride,
  isSpeaking = false,
  isThinking = false,
  paused = false,
  reducedMotion = false,
  className = '',
  label = 'Custom avatar',
}: CustomAvatarSVGProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [isBlinking, setIsBlinking] = useState(false);
  const [mouthPhase, setMouthPhase] = useState(0);

  const c = useMemo(() => sanitizeAvatarConfig(config), [config]);
  const g = useMemo(() => computeAvatarGeometry(c), [c]);
  const uid = `${reactId}_${shortColorHash(c)}`;

  const effectiveMood = useMemo(() => {
    if (paused) return 'concerned';
    if (isThinking) return 'focused';
    if (expressionOverride) {
      if (expressionOverride === 'teasing') return 'tsundere';
      if (expressionOverride === 'thinking') return 'focused';
      return expressionOverride;
    }
    return c.expression;
  }, [paused, isThinking, expressionOverride, c.expression]);

  // Natural blinking loop (respects reducedMotion & paused)
  useEffect(() => {
    if (paused || reducedMotion) {
      setIsBlinking(false);
      return;
    }
    let blinkTimeout: number | undefined;
    let closeTimeout: number | undefined;
    const schedule = () => {
      const wait = 2800 + Math.random() * 2400;
      blinkTimeout = window.setTimeout(() => {
        setIsBlinking(true);
        closeTimeout = window.setTimeout(() => {
          setIsBlinking(false);
          schedule();
        }, 145);
      }, wait);
    };
    schedule();
    return () => {
      if (blinkTimeout) window.clearTimeout(blinkTimeout);
      if (closeTimeout) window.clearTimeout(closeTimeout);
    };
  }, [paused, reducedMotion]);

  // Talking mouth cadence synced to speech state
  useEffect(() => {
    if (!isSpeaking || paused) {
      setMouthPhase(0);
      return;
    }
    setMouthPhase(1);
    const id = window.setInterval(() => {
      setMouthPhase((p) => (p === 1 ? 2 : p === 2 ? 3 : 1));
    }, 145);
    return () => window.clearInterval(id);
  }, [isSpeaking, paused]);

  const skinDark = shadeHex(c.skinTone, -28);
  const skinLight = shadeHex(c.skinTone, 14);
  const hairDark = shadeHex(c.hairColorPrimary, -34);
  const hairLight = shadeHex(c.hairColorPrimary, 36);
  const outfitDark = shadeHex(c.outfitColorPrimary, -28);
  const outfitLight = shadeHex(c.outfitColorPrimary, 22);

  const bgId = `bg-${uid}`;
  const hairGradId = `hair-${uid}`;
  const hairBackGradId = `hairb-${uid}`;
  const eyeLeftGradId = `eyel-${uid}`;
  const eyeRightGradId = `eyer-${uid}`;
  const skinGradId = `skin-${uid}`;

  const hairFillFront =
    c.hairColorMode === 'solid' ? c.hairColorPrimary : `url(#${hairGradId})`;
  const hairFillBack =
    c.hairColorMode === 'solid' ? hairDark : `url(#${hairBackGradId})`;

  const rightEyeColor = c.heterochromia ? c.eyeColorRight : c.eyeColorLeft;

  const {
    cx,
    headY,
    headRx,
    headRy,
    chinY,
    neckHalfW,
    neckTopY,
    neckBotY,
    shoulderHalfW,
    shoulderY,
    armW,
    armBotY,
    chestY,
    chestHalfW,
    bustDepth,
    bustY,
    waistY,
    waistHalfW,
    hipY,
    hipHalfW,
    crotchY,
    legTopHalfW,
    kneeY,
    ankleY,
    footY,
    eyeOffsetX,
    eyeY,
    eyeScale,
    browY,
    noseY,
    mouthY,
    hairBackLen,
    fitEase,
    torsoFillPath,
    leftArmX,
    rightArmX,
  } = g;

  // Rounded organic torso path with natural trapezius slope
  const shoulderOutL = cx - shoulderHalfW;
  const shoulderOutR = cx + shoulderHalfW;
  const smoothTorsoPath = [
    `M ${cx - neckHalfW} ${neckBotY - 2}`,
    `Q ${cx - neckHalfW - 8} ${shoulderY - 6} ${shoulderOutL + 4} ${shoulderY + 2}`,
    `Q ${shoulderOutL - 2} ${shoulderY + 8} ${cx - chestHalfW - bustDepth * 0.14} ${chestY}`,
    `Q ${cx - waistHalfW - 1} ${(chestY + waistY) / 2} ${cx - waistHalfW} ${waistY}`,
    `Q ${cx - hipHalfW - 1} ${(waistY + hipY) / 2 + 2} ${cx - hipHalfW} ${hipY}`,
    `Q ${cx - hipHalfW + 1} ${crotchY + 4} ${cx - hipHalfW + 6} ${crotchY + 6}`,
    `L ${cx + hipHalfW - 6} ${crotchY + 6}`,
    `Q ${cx + hipHalfW - 1} ${crotchY + 4} ${cx + hipHalfW} ${hipY}`,
    `Q ${cx + hipHalfW + 1} ${(waistY + hipY) / 2 + 2} ${cx + waistHalfW} ${waistY}`,
    `Q ${cx + waistHalfW + 1} ${(chestY + waistY) / 2} ${cx + chestHalfW + bustDepth * 0.14} ${chestY}`,
    `Q ${shoulderOutR + 2} ${shoulderY + 8} ${shoulderOutR - 4} ${shoulderY + 2}`,
    `Q ${cx + neckHalfW + 8} ${shoulderY - 6} ${cx + neckHalfW} ${neckBotY - 2}`,
    'Z',
  ].join(' ');

  // Face path derived strictly from faceShape & jawline
  const jawTight = (c.jawline / 100) * 6;
  const facePath = (() => {
    const top = headY - headRy;
    const leftX = cx - headRx;
    const rightX = cx + headRx;
    if (c.faceShape === 'square') {
      return `M ${leftX} ${headY - 8} Q ${leftX} ${top} ${cx} ${top} Q ${rightX} ${top} ${rightX} ${headY - 8} L ${rightX - 1.5} ${headY + headRy * 0.56} Q ${rightX - 4} ${chinY - 4} ${cx + 12 - jawTight * 0.35} ${chinY - 1} Q ${cx} ${chinY + 2} ${cx - 12 + jawTight * 0.35} ${chinY - 1} Q ${leftX + 4} ${chinY - 4} ${leftX + 1.5} ${headY + headRy * 0.56} Z`;
    }
    if (c.faceShape === 'sharp') {
      return `M ${leftX} ${headY - 4} Q ${leftX} ${top} ${cx} ${top} Q ${rightX} ${top} ${rightX} ${headY - 4} Q ${rightX - 1} ${headY + 18} ${cx + 15 - jawTight * 0.5} ${headY + headRy * 0.65} Q ${cx + 4} ${chinY} ${cx} ${chinY + 1.5} Q ${cx - 4} ${chinY} ${cx - 15 + jawTight * 0.5} ${headY + headRy * 0.65} Q ${leftX + 1} ${headY + 18} ${leftX} ${headY - 4} Z`;
    }
    if (c.faceShape === 'heart') {
      return `M ${leftX} ${headY - 4} Q ${leftX + 2} ${top} ${cx} ${top} Q ${rightX - 2} ${top} ${rightX} ${headY - 4} Q ${rightX - 2} ${headY + 19} ${cx + 15} ${headY + headRy * 0.64} Q ${cx + 5} ${chinY + 1} ${cx} ${chinY + 1} Q ${cx - 5} ${chinY + 1} ${cx - 15} ${headY + headRy * 0.64} Q ${leftX + 2} ${headY + 19} ${leftX} ${headY - 4} Z`;
    }
    return `M ${leftX} ${headY - 2} Q ${leftX} ${top} ${cx} ${top} Q ${rightX} ${top} ${rightX} ${headY - 2} Q ${rightX} ${chinY - 3} ${cx} ${chinY} Q ${leftX} ${chinY - 3} ${leftX} ${headY - 2} Z`;
  })();

  const accScale = c.accessorySize / 100;
  const accOy = c.accessoryOffsetY;

  const renderEye = (side: -1 | 1) => {
    const ex = cx + side * eyeOffsetX;
    const rx = 10.2 * eyeScale;
    const ryBase =
      c.eyeShape === 'round'
        ? 9.6
        : c.eyeShape === 'sharp'
        ? 6.4
        : c.eyeShape === 'cat'
        ? 7.5
        : c.eyeShape === 'droopy'
        ? 8.2
        : 7.9;
    const ry = ryBase * eyeScale;
    const irisR = Math.min(rx, ry) * 0.72;
    const gradId = side === -1 ? eyeLeftGradId : eyeRightGradId;
    const pupilShiftY = effectiveMood === 'focused' ? 0.5 : 0;
    const lashW = 1.65 + (c.eyelashIntensity / 100) * 2.1;
    const linerW = (c.eyelinerIntensity / 100) * 1.9;

    if (isBlinking) {
      return (
        <g key={`eye-${side}`}>
          <path
            d={`M ${ex - rx} ${eyeY + 1} Q ${ex} ${eyeY + 5} ${ex + rx} ${eyeY + 1}`}
            fill="none"
            stroke="#241b24"
            strokeWidth={lashW}
            strokeLinecap="round"
          />
        </g>
      );
    }

    const catLift = c.eyeShape === 'cat' ? side * -2.2 : c.eyeShape === 'droopy' ? side * 1.6 : 0;
    const lowerSmileOffset =
      effectiveMood === 'happy' ? -2.2 : effectiveMood === 'caring' ? -1.4 : 0;

    return (
      <g key={`eye-${side}`}>
        <path
          d={`M ${ex - rx} ${eyeY + (side === -1 ? -catLift * 0.4 : catLift * 0.4)} Q ${ex} ${eyeY - ry * 1.15} ${ex + rx} ${eyeY + catLift * 0.5} Q ${ex} ${eyeY + ry + lowerSmileOffset} ${ex - rx} ${eyeY + (side === -1 ? -catLift * 0.4 : catLift * 0.4)} Z`}
          fill="#fffdfb"
          stroke={shadeHex(c.skinTone, -42)}
          strokeWidth="0.6"
        />
        <ellipse
          cx={ex}
          cy={eyeY + 0.5 + pupilShiftY}
          rx={irisR * 0.92}
          ry={irisR * 1.02}
          fill={`url(#${gradId})`}
        />
        <ellipse
          cx={ex}
          cy={eyeY + 0.8 + pupilShiftY}
          rx={irisR * 0.42}
          ry={irisR * 0.5}
          fill="#1b1524"
        />
        <circle cx={ex - irisR * 0.34} cy={eyeY - irisR * 0.28} r={Math.max(1.5, irisR * 0.28)} fill="#ffffff" opacity="0.95" />
        <circle cx={ex + irisR * 0.34} cy={eyeY + irisR * 0.32} r={Math.max(0.9, irisR * 0.14)} fill="#ffffff" opacity="0.72" />
        {c.glamLevel > 5 && (
          <path
            d={`M ${ex - rx - 1} ${eyeY - 1} Q ${ex} ${eyeY - ry * 1.42} ${ex + rx + 1} ${eyeY + catLift * 0.5 - 1}`}
            fill="none"
            stroke={c.lipstickColor}
            strokeWidth={2.5 + (c.glamLevel / 100) * 2.5}
            opacity={(c.glamLevel / 100) * 0.3}
            strokeLinecap="round"
          />
        )}
        <path
          d={`M ${ex - rx - (side === -1 ? linerW : 0)} ${eyeY + (side === -1 ? -linerW * 0.7 : 0)} Q ${ex} ${eyeY - ry * 1.18} ${ex + rx + (side === 1 ? linerW : 0)} ${eyeY + catLift * 0.5 - (side === 1 ? linerW * 0.7 : 0)}`}
          fill="none"
          stroke="#1f1722"
          strokeWidth={lashW}
          strokeLinecap="round"
        />
        {c.eyelashIntensity > 45 && (
          <path
            d={`M ${ex + side * rx} ${eyeY + (side === 1 ? catLift * 0.5 : 0)} L ${ex + side * (rx + 2.6 + (c.eyelashIntensity / 100) * 1.8)} ${eyeY - 2.8}`}
            stroke="#1f1722"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        )}
      </g>
    );
  };

  const renderBrow = (side: -1 | 1) => {
    const bx = cx + side * eyeOffsetX;
    const bw = 11.5;
    const tilt =
      effectiveMood === 'tsundere'
        ? side * -3
        : effectiveMood === 'concerned'
        ? side * 3.5
        : effectiveMood === 'focused'
        ? side * -2
        : c.eyebrowStyle === 'arched'
        ? side * -1.4
        : 0;
    const arch = c.eyebrowStyle === 'arched' ? -4.5 : c.eyebrowStyle === 'straight' ? -0.5 : -2.5;
    const strokeW = c.eyebrowStyle === 'bold' ? 3.2 : c.eyebrowStyle === 'short' ? 2.1 : 1.9;
    return (
      <path
        key={`brow-${side}`}
        d={`M ${bx - side * (bw * 0.9)} ${browY - tilt * 0.6} Q ${bx} ${browY + arch} ${bx + side * bw} ${browY + tilt}`}
        fill="none"
        stroke={shadeHex(c.hairColorPrimary, -40)}
        strokeWidth={strokeW}
        strokeLinecap="round"
      />
    );
  };

  const renderMouth = () => {
    const lipAlpha = (c.lipstickIntensity / 100) * 0.72;
    if (isSpeaking && !paused && mouthPhase > 0) {
      const openRy = mouthPhase === 1 ? 4.2 : mouthPhase === 2 ? 6.2 : 3.2;
      const openRx = mouthPhase === 2 ? 8.2 : 6.8;
      return (
        <g>
          {lipAlpha > 0.05 && (
            <ellipse
              cx={cx}
              cy={mouthY + 1}
              rx={openRx + 2.2}
              ry={openRy + 2}
              fill={c.lipstickColor}
              opacity={lipAlpha}
            />
          )}
          <ellipse cx={cx} cy={mouthY + 1} rx={openRx} ry={openRy} fill="#7d2b3b" />
          <path
            d={`M ${cx - openRx * 0.65} ${mouthY + 1 - openRy * 0.45} Q ${cx} ${mouthY + 1 - openRy * 0.15} ${cx + openRx * 0.65} ${mouthY + 1 - openRy * 0.45}`}
            stroke="#fff7f7"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      );
    }

    const mouthW = effectiveMood === 'happy' || effectiveMood === 'playful' ? 9.5 : 7.5;
    let d = `M ${cx - mouthW} ${mouthY} Q ${cx} ${mouthY + 3.5} ${cx + mouthW} ${mouthY}`;
    if (effectiveMood === 'happy') {
      d = `M ${cx - mouthW} ${mouthY - 1} Q ${cx} ${mouthY + 7} ${cx + mouthW} ${mouthY - 1}`;
    } else if (effectiveMood === 'playful') {
      d = `M ${cx - mouthW} ${mouthY + 0.5} Q ${cx + 2} ${mouthY + 6} ${cx + mouthW + 1} ${mouthY - 2}`;
    } else if (effectiveMood === 'tsundere') {
      d = `M ${cx - mouthW * 0.85} ${mouthY + 1.5} Q ${cx} ${mouthY - 0.8} ${cx + mouthW * 0.8} ${mouthY + 2}`;
    } else if (effectiveMood === 'concerned') {
      d = `M ${cx - mouthW * 0.8} ${mouthY + 3} Q ${cx} ${mouthY - 1.5} ${cx + mouthW * 0.8} ${mouthY + 3}`;
    } else if (effectiveMood === 'caring') {
      d = `M ${cx - mouthW * 0.9} ${mouthY} Q ${cx} ${mouthY + 5} ${cx + mouthW * 0.9} ${mouthY}`;
    } else if (effectiveMood === 'focused') {
      d = `M ${cx - mouthW * 0.72} ${mouthY + 1} L ${cx + mouthW * 0.72} ${mouthY + 1}`;
    }

    return (
      <g>
        {lipAlpha > 0.05 && (
          <path
            d={d}
            fill="none"
            stroke={c.lipstickColor}
            strokeWidth={4.2}
            strokeLinecap="round"
            opacity={lipAlpha}
          />
        )}
        <path
          d={d}
          fill="none"
          stroke={lipAlpha > 0.25 ? shadeHex(c.lipstickColor, -34) : '#7c3f49'}
          strokeWidth={1.85}
          strokeLinecap="round"
        />
      </g>
    );
  };

  const renderHairBack = () => {
    const endY = Math.min(285, headY + hairBackLen);
    if (c.hairStyle === 'short_crop' || c.hairStyle === 'undercut' || c.hairStyle === 'messy_short') {
      return null;
    }
    if (c.hairStyle === 'messy_bun') {
      return (
        <g>
          <circle cx={cx} cy={headY - headRy - 6} r={19} fill={hairFillBack} />
          <path
            d={`M ${cx - headRx - 5} ${headY - 8} Q ${cx} ${headY - headRy - 12} ${cx + headRx + 5} ${headY - 8} L ${cx + headRx + 4} ${headY + 26} Q ${cx} ${headY + 34} ${cx - headRx - 4} ${headY + 26} Z`}
            fill={hairFillBack}
          />
        </g>
      );
    }
    if (c.hairStyle === 'ponytail') {
      return (
        <path
          d={`M ${cx + 12} ${headY - 22} Q ${cx + headRx + 28} ${headY + 8} ${cx + headRx + 20} ${Math.min(275, headY + hairBackLen * 0.85)} Q ${cx + headRx + 6} ${Math.min(284, headY + hairBackLen * 0.94)} ${cx + headRx + 2} ${headY + 30} Z`}
          fill={hairFillBack}
        />
      );
    }
    if (c.hairStyle === 'twin_tails') {
      const tailEnd = Math.min(272, headY + hairBackLen * 0.92);
      return (
        <g>
          <path
            d={`M ${cx - headRx + 4} ${headY - 12} Q ${cx - headRx - 26} ${headY + 25} ${cx - headRx - 18} ${tailEnd} Q ${cx - headRx - 2} ${tailEnd + 8} ${cx - headRx + 4} ${headY + 38} Z`}
            fill={hairFillBack}
          />
          <path
            d={`M ${cx + headRx - 4} ${headY - 12} Q ${cx + headRx + 26} ${headY + 25} ${cx + headRx + 18} ${tailEnd} Q ${cx + headRx + 2} ${tailEnd + 8} ${cx + headRx - 4} ${headY + 38} Z`}
            fill={hairFillBack}
          />
        </g>
      );
    }
    if (c.hairStyle === 'bob') {
      const bobEnd = Math.min(148, headY + 38 + (c.hairLength / 100) * 34);
      return (
        <path
          d={`M ${cx - headRx - 10} ${headY - 6} Q ${cx - headRx - 17} ${bobEnd - 16} ${cx - headRx - 1} ${bobEnd} L ${cx + headRx + 1} ${bobEnd} Q ${cx + headRx + 17} ${bobEnd - 16} ${cx + headRx + 10} ${headY - 6} Z`}
          fill={hairFillBack}
        />
      );
    }
    if (c.hairStyle === 'long_waves') {
      return (
        <path
          d={`M ${cx - headRx - 11} ${headY - 10} Q ${cx - headRx - 24} ${headY + 55} ${cx - headRx - 12} ${headY + hairBackLen * 0.55} Q ${cx - headRx - 28} ${endY - 22} ${cx - headRx - 4} ${endY} Q ${cx} ${endY + 14} ${cx + headRx + 4} ${endY} Q ${cx + headRx + 28} ${endY - 22} ${cx + headRx + 12} ${headY + hairBackLen * 0.55} Q ${cx + headRx + 24} ${headY + 55} ${cx + headRx + 11} ${headY - 10} Z`}
          fill={hairFillBack}
        />
      );
    }
    return (
      <path
        d={`M ${cx - headRx - 10} ${headY - 8} Q ${cx - headRx - 20} ${endY * 0.65} ${cx - headRx - 6} ${endY} Q ${cx} ${endY + 12} ${cx + headRx + 6} ${endY} Q ${cx + headRx + 20} ${endY * 0.65} ${cx + headRx + 10} ${headY - 8} Z`}
        fill={hairFillBack}
      />
    );
  };

  const renderHairFront = () => {
    const capTop = headY - headRy - 6;
    if (c.hairStyle === 'undercut') {
      return (
        <g>
          {/* Tapered buzzed sides */}
          <path
            d={`M ${cx - headRx - 1} ${headY - 12} L ${cx - headRx + 3} ${headY + 6} L ${cx - headRx + 7} ${headY - 6} Z`}
            fill={shadeHex(c.hairColorPrimary, -22)}
          />
          <path
            d={`M ${cx + headRx + 1} ${headY - 12} L ${cx + headRx - 3} ${headY + 6} L ${cx + headRx - 7} ${headY - 6} Z`}
            fill={shadeHex(c.hairColorPrimary, -22)}
          />
          {/* Sculpted swept top quiff */}
          <path
            d={`M ${cx - headRx + 1} ${headY - 12} Q ${cx - headRx - 4} ${capTop - 4} ${cx + 6} ${capTop - 7} Q ${cx + headRx + 6} ${capTop - 1} ${cx + headRx - 1} ${headY - 14} Q ${cx + 20} ${headY - 24} ${cx + 4} ${headY - 21} Q ${cx - 12} ${headY - 27} ${cx - 24} ${headY - 15} Z`}
            fill={hairFillFront}
          />
          <path
            d={`M ${cx - 16} ${headY - 27} Q ${cx + 4} ${headY - 35} ${cx + 20} ${headY - 24}`}
            fill="none"
            stroke={hairLight}
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.42"
          />
        </g>
      );
    }
    if (c.hairStyle === 'short_crop' || c.hairStyle === 'messy_short') {
      const messy = c.hairStyle === 'messy_short' ? 1 : 0;
      return (
        <g>
          <path
            d={`M ${cx - headRx - 3} ${headY + 2} Q ${cx - headRx - 6} ${capTop - 1} ${cx} ${capTop - 5 - messy * 3} Q ${cx + headRx + 6} ${capTop - 1} ${cx + headRx + 3} ${headY + 2} L ${cx + headRx - 3} ${headY - 8} L ${cx + 18} ${headY - 20 + messy * 4} L ${cx + 9} ${headY - 11} L ${cx + 2} ${headY - 23 + messy * 3} L ${cx - 10} ${headY - 10} L ${cx - 20} ${headY - 21 + messy * 3} L ${cx - headRx + 3} ${headY - 7} Z`}
            fill={hairFillFront}
          />
          <path
            d={`M ${cx - 18} ${headY - 25} Q ${cx} ${headY - 32} ${cx + 18} ${headY - 25}`}
            fill="none"
            stroke={hairLight}
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.38"
          />
        </g>
      );
    }

    const sideLen =
      c.hairStyle === 'layered_default' || c.hairStyle === 'long_waves' || c.hairStyle === 'long_straight'
        ? Math.min(182, chinY + 26 + (c.hairLength / 100) * 34)
        : chinY + 12;

    return (
      <g>
        <path
          d={`M ${cx - headRx - 6} ${headY + 6} Q ${cx - headRx - 9} ${capTop + 2} ${cx} ${capTop - 5} Q ${cx + headRx + 9} ${capTop + 2} ${cx + headRx + 6} ${headY + 6} L ${cx + headRx + 2} ${headY - 2} L ${cx + 22} ${headY - 16} L ${cx + 15} ${headY - 3} L ${cx + 4} ${headY - 21} L ${cx - 4} ${headY - 4} L ${cx - 16} ${headY - 19} L ${cx - 24} ${headY - 3} L ${cx - headRx - 2} ${headY + 2} Z`}
          fill={hairFillFront}
        />
        <path
          d={`M ${cx - headRx - 6} ${headY - 2} Q ${cx - headRx - 8} ${(headY + sideLen) / 2} ${cx - headRx + 3} ${sideLen} Q ${cx - headRx + 11} ${chinY + 4} ${cx - headRx + 5} ${headY + 2} Z`}
          fill={hairFillFront}
        />
        <path
          d={`M ${cx + headRx + 6} ${headY - 2} Q ${cx + headRx + 8} ${(headY + sideLen) / 2} ${cx + headRx - 3} ${sideLen} Q ${cx + headRx - 11} ${chinY + 4} ${cx + headRx - 5} ${headY + 2} Z`}
          fill={hairFillFront}
        />
        <path
          d={`M ${cx - 22} ${headY - 26} Q ${cx} ${headY - 35} ${cx + 22} ${headY - 26}`}
          fill="none"
          stroke={hairLight}
          strokeWidth="3.2"
          strokeLinecap="round"
          opacity="0.48"
        />
      </g>
    );
  };

  const renderOutfit = () => {
    const p = c.outfitColorPrimary;
    const s = c.outfitColorSecondary;
    const ease = fitEase;

    const topShoulderL = cx - shoulderHalfW - ease * 0.35;
    const topShoulderR = cx + shoulderHalfW + ease * 0.35;
    const topWaistL = cx - waistHalfW - ease;
    const topWaistR = cx + waistHalfW + ease;
    const topHipL = cx - hipHalfW - ease;
    const topHipR = cx + hipHalfW + ease;

    const renderSleeves = (lengthRatio: number, color: string) => {
      const sy2 = shoulderY + (armBotY - shoulderY) * lengthRatio;
      return (
        <g>
          <rect
            x={leftArmX - armW * 0.5 - ease * 0.25}
            y={shoulderY + 2}
            width={armW + ease * 0.5}
            height={Math.max(20, sy2 - shoulderY)}
            rx={armW * 0.5}
            fill={color}
          />
          <rect
            x={rightArmX - armW * 0.5 - ease * 0.25}
            y={shoulderY + 2}
            width={armW + ease * 0.5}
            height={Math.max(20, sy2 - shoulderY)}
            rx={armW * 0.5}
            fill={color}
          />
        </g>
      );
    };

    const skirtHemY = hipY + 36;

    if (c.outfitStyle === 'elegant_dress') {
      return (
        <g>
          <rect x={cx - 19} y={shoulderY + 1} width="3.8" height="22" rx="1.9" fill={s} />
          <rect x={cx + 15.2} y={shoulderY + 1} width="3.8" height="22" rx="1.9" fill={s} />
          <path
            d={`M ${cx - chestHalfW - ease * 0.4} ${chestY - 12} Q ${cx} ${chestY - 2} ${cx + chestHalfW + ease * 0.4} ${chestY - 12} L ${topWaistR} ${waistY} Q ${topHipR + 18} ${skirtHemY + 10} ${topHipR + 14} ${skirtHemY + 28} Q ${cx} ${skirtHemY + 38} ${topHipL - 14} ${skirtHemY + 28} Q ${topHipL - 18} ${skirtHemY + 10} ${topWaistL} ${waistY} Z`}
            fill={p}
          />
          <path d={`M ${topWaistL} ${waistY} Q ${cx} ${waistY + 6} ${topWaistR} ${waistY}`} fill="none" stroke={s} strokeWidth="3.5" />
        </g>
      );
    }

    if (c.outfitStyle === 'swimwear_style') {
      return (
        <g>
          <path
            d={`M ${cx - neckHalfW - 1} ${neckBotY + 2} L ${cx - 16} ${chestY - 10} M ${cx + neckHalfW + 1} ${neckBotY + 2} L ${cx + 16} ${chestY - 10}`}
            stroke={p}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d={`M ${cx - chestHalfW} ${chestY - 8} Q ${cx} ${chestY + 2} ${cx + chestHalfW} ${chestY - 8} L ${cx + chestHalfW - 1} ${chestY + 15} Q ${cx} ${chestY + 21} ${cx - chestHalfW + 1} ${chestY + 15} Z`}
            fill={p}
          />
          <path d={`M ${cx - chestHalfW + 1} ${chestY + 15} Q ${cx} ${chestY + 20} ${cx + chestHalfW - 1} ${chestY + 15}`} fill="none" stroke={s} strokeWidth="2.4" />
          <path
            d={`M ${cx - waistHalfW} ${waistY + 7} L ${cx + waistHalfW} ${waistY + 7} Q ${cx + hipHalfW + 3} ${crotchY} ${cx + hipHalfW + 1} ${crotchY + 9} L ${cx + 3} ${crotchY + 11} L ${cx} ${crotchY + 2} L ${cx - 3} ${crotchY + 11} L ${cx - hipHalfW - 1} ${crotchY + 9} Q ${cx - hipHalfW - 3} ${crotchY} ${cx - waistHalfW} ${waistY + 7} Z`}
            fill={p}
          />
          <path d={`M ${cx - waistHalfW} ${waistY + 9} Q ${cx} ${waistY + 14} ${cx + waistHalfW} ${waistY + 9}`} fill="none" stroke={s} strokeWidth="2.2" />
        </g>
      );
    }

    if (c.outfitStyle === 'maid_inspired') {
      return (
        <g>
          {renderSleeves(0.32, p)}
          <path
            d={`M ${topShoulderL + 4} ${shoulderY + 2} L ${topShoulderR - 4} ${shoulderY + 2} L ${topWaistR} ${waistY} L ${topHipR + 12} ${skirtHemY} Q ${cx} ${skirtHemY + 10} ${topHipL - 12} ${skirtHemY} L ${topWaistL} ${waistY} Z`}
            fill={p}
          />
          <path
            d={`M ${cx - 19} ${neckBotY + 2} Q ${cx} ${neckBotY + 16} ${cx + 19} ${neckBotY + 2} L ${cx + 14} ${neckBotY + 18} Q ${cx} ${neckBotY + 24} ${cx - 14} ${neckBotY + 18} Z`}
            fill="#f8fafc"
          />
          <path
            d={`M ${cx - waistHalfW * 0.7} ${waistY} L ${cx + waistHalfW * 0.7} ${waistY} L ${cx + hipHalfW * 0.9} ${skirtHemY + 2} Q ${cx} ${skirtHemY + 9} ${cx - hipHalfW * 0.9} ${skirtHemY + 2} Z`}
            fill="#f8fafc"
          />
          <path d={`M ${cx - 6} ${neckBotY + 14} L ${cx + 6} ${neckBotY + 14} L ${cx} ${neckBotY + 22} Z`} fill={s} />
        </g>
      );
    }

    if (c.outfitStyle === 'suit') {
      return (
        <g>
          {renderSleeves(0.9, p)}
          <path
            d={`M ${cx - hipHalfW} ${waistY + 12} L ${cx + hipHalfW} ${waistY + 12} L ${cx + legTopHalfW + 8} ${ankleY + 2} L ${cx + 3} ${ankleY + 2} L ${cx + 2} ${crotchY + 4} L ${cx - 2} ${crotchY + 4} L ${cx - 3} ${ankleY + 2} L ${cx - legTopHalfW - 8} ${ankleY + 2} Z`}
            fill={outfitDark}
          />
          <path d={smoothTorsoPath} fill={p} />
          <path d={`M ${cx - 13} ${neckBotY - 1} L ${cx + 13} ${neckBotY - 1} L ${cx} ${chestY + 16} Z`} fill="#f8fafc" />
          <path d={`M ${cx - 3} ${neckBotY + 3} L ${cx + 3} ${neckBotY + 3} L ${cx + 4.5} ${chestY + 12} L ${cx} ${chestY + 20} L ${cx - 4.5} ${chestY + 12} Z`} fill={s} />
          <path d={`M ${cx - 15} ${neckBotY} L ${cx - 2} ${chestY + 18} L ${cx - 22} ${chestY + 6} Z`} fill={outfitLight} />
          <path d={`M ${cx + 15} ${neckBotY} L ${cx + 2} ${chestY + 18} L ${cx + 22} ${chestY + 6} Z`} fill={outfitLight} />
        </g>
      );
    }

    if (c.outfitStyle === 'fantasy_armor') {
      return (
        <g>
          {renderSleeves(0.76, outfitDark)}
          <path
            d={`M ${cx - hipHalfW} ${waistY + 12} L ${cx + hipHalfW} ${waistY + 12} L ${cx + legTopHalfW + 8} ${ankleY + 2} L ${cx + 4} ${ankleY + 2} L ${cx} ${crotchY + 4} L ${cx - 4} ${ankleY + 2} L ${cx - legTopHalfW - 8} ${ankleY + 2} Z`}
            fill={outfitDark}
          />
          <path d={smoothTorsoPath} fill={p} stroke={s} strokeWidth="2.2" />
          <ellipse cx={topShoulderL + 7} cy={shoulderY + 9} rx="14" ry="10.5" fill={p} stroke={s} strokeWidth="2" />
          <ellipse cx={topShoulderR - 7} cy={shoulderY + 9} rx="14" ry="10.5" fill={p} stroke={s} strokeWidth="2" />
          <path d={`M ${cx} ${neckBotY + 10} L ${cx + 10} ${chestY + 2} L ${cx} ${chestY + 18} L ${cx - 10} ${chestY + 2} Z`} fill={s} />
          <rect x={topWaistL} y={waistY - 4} width={topWaistR - topWaistL} height="8" rx="3" fill={s} />
        </g>
      );
    }

    if (c.outfitStyle === 'casual_cute' || c.outfitStyle === 'office' || c.outfitStyle === 'fantasy') {
      const hasSkirt = c.outfitStyle !== 'office' || c.presentation !== 'masculine';
      return (
        <g>
          {renderSleeves(c.outfitStyle === 'casual_cute' ? 0.45 : 0.85, c.outfitStyle === 'office' ? s : p)}
          {hasSkirt ? (
            <path
              d={`M ${topWaistL} ${waistY} L ${topWaistR} ${waistY} Q ${topHipR + 12} ${hipY + 14} ${topHipR + 11} ${skirtHemY} Q ${cx} ${skirtHemY + 8} ${topHipL - 11} ${skirtHemY} Q ${topHipL - 12} ${hipY + 14} ${topWaistL} ${waistY} Z`}
              fill={c.outfitStyle === 'office' ? p : s}
            />
          ) : (
            <path
              d={`M ${cx - hipHalfW} ${waistY + 6} L ${cx + hipHalfW} ${waistY + 6} L ${cx + legTopHalfW + 8} ${ankleY} L ${cx + 4} ${ankleY} L ${cx} ${crotchY + 4} L ${cx - 4} ${ankleY} L ${cx - legTopHalfW - 8} ${ankleY} Z`}
              fill={outfitDark}
            />
          )}
          <path
            d={`M ${cx - neckHalfW} ${neckBotY - 1} Q ${topShoulderL + 10} ${shoulderY - 2} ${topShoulderL + 4} ${shoulderY + 4} Q ${cx - chestHalfW - ease} ${chestY} ${topWaistL} ${waistY + 4} L ${topWaistR} ${waistY + 4} Q ${cx + chestHalfW + ease} ${chestY} ${topShoulderR - 4} ${shoulderY + 4} Q ${topShoulderR - 10} ${shoulderY - 2} ${cx + neckHalfW} ${neckBotY - 1} Z`}
            fill={c.outfitStyle === 'office' ? s : p}
          />
          {c.outfitStyle === 'fantasy' && (
            <path d={`M ${cx} ${neckBotY + 8} L ${cx} ${waistY + 4}`} stroke={s} strokeWidth="2.5" strokeDasharray="4 4" />
          )}
          {c.outfitStyle === 'office' && (
            <path d={`M ${cx - 10} ${neckBotY} L ${cx} ${chestY - 4} L ${cx + 10} ${neckBotY}`} fill="none" stroke={p} strokeWidth="2.5" />
          )}
        </g>
      );
    }

    const isHoodie = c.outfitStyle === 'hoodie' || c.outfitStyle === 'streetwear';
    const isAthletic = c.outfitStyle === 'athletic';
    return (
      <g>
        {renderSleeves(isAthletic ? 0.34 : 0.88, p)}
        <path
          d={`M ${cx - hipHalfW} ${waistY + 12} L ${cx + hipHalfW} ${waistY + 12} L ${cx + legTopHalfW + 8} ${isAthletic ? crotchY + 22 : ankleY + 2} L ${cx + 4} ${isAthletic ? crotchY + 22 : ankleY + 2} L ${cx + 2} ${crotchY + 4} L ${cx - 2} ${crotchY + 4} L ${cx - 4} ${isAthletic ? crotchY + 22 : ankleY + 2} L ${cx - legTopHalfW - 8} ${isAthletic ? crotchY + 22 : ankleY + 2} Z`}
          fill={outfitDark}
        />
        <path d={smoothTorsoPath} fill={p} />
        {isHoodie && (
          <>
            <path
              d={`M ${cx - neckHalfW - 8} ${neckBotY} Q ${cx} ${neckBotY + 15} ${cx + neckHalfW + 8} ${neckBotY} L ${cx + neckHalfW + 12} ${shoulderY + 7} Q ${cx} ${shoulderY + 20} ${cx - neckHalfW - 12} ${shoulderY + 7} Z`}
              fill={outfitLight}
              opacity="0.88"
            />
            <line x1={cx} y1={neckBotY + 12} x2={cx} y2={crotchY + 2} stroke={s} strokeWidth="2.2" />
            <line x1={cx - 8} y1={neckBotY + 12} x2={cx - 8} y2={chestY + 14} stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
            <line x1={cx + 8} y1={neckBotY + 12} x2={cx + 8} y2={chestY + 14} stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
        {c.outfitStyle === 'tomboy' && (
          <path d={`M ${cx - 10} ${neckBotY + 2} L ${cx + 10} ${neckBotY + 2} L ${cx + 12} ${waistY} L ${cx - 12} ${waistY} Z`} fill={s} />
        )}
        {isAthletic && (
          <rect x={cx - chestHalfW + 4} y={chestY + 8} width={(chestHalfW - 4) * 2} height="6" rx="3" fill={s} />
        )}
      </g>
    );
  };

  const renderLegsAndFootwear = () => {
    const legLX = cx - hipHalfW * 0.48;
    const legRX = cx + hipHalfW * 0.48;
    const lw = legTopHalfW * 1.15;

    return (
      <g>
        <path
          d={`M ${legLX - lw * 0.52} ${crotchY} L ${legLX + lw * 0.52} ${crotchY} L ${legLX + lw * 0.36} ${ankleY} L ${legLX - lw * 0.36} ${ankleY} Z`}
          fill={c.skinTone}
        />
        <path
          d={`M ${legRX - lw * 0.52} ${crotchY} L ${legRX + lw * 0.52} ${crotchY} L ${legRX + lw * 0.36} ${ankleY} L ${legRX - lw * 0.36} ${ankleY} Z`}
          fill={c.skinTone}
        />
        {c.legwear !== 'none' && (
          <g opacity={c.legwear === 'stockings' ? 0.52 : 0.92}>
            <path
              d={`M ${legLX - lw * 0.48} ${c.legwear === 'stockings' ? crotchY : kneeY - 18} L ${legLX + lw * 0.48} ${c.legwear === 'stockings' ? crotchY : kneeY - 18} L ${legLX + lw * 0.36} ${ankleY} L ${legLX - lw * 0.36} ${ankleY} Z`}
              fill="#1c1c28"
            />
            <path
              d={`M ${legRX - lw * 0.48} ${c.legwear === 'stockings' ? crotchY : kneeY - 18} L ${legRX + lw * 0.48} ${c.legwear === 'stockings' ? crotchY : kneeY - 18} L ${legRX + lw * 0.36} ${ankleY} L ${legRX - lw * 0.36} ${ankleY} Z`}
              fill="#1c1c28"
            />
          </g>
        )}
        {(() => {
          const footColor =
            c.footwear === 'heels'
              ? c.outfitColorSecondary
              : c.footwear === 'boots'
              ? '#1e1b22'
              : c.footwear === 'loafers'
              ? '#3f2e28'
              : '#f1f5f9';
          const h = c.footwear === 'boots' ? 22 : c.footwear === 'heels' ? 14 : 11;
          return (
            <g>
              <rect x={legLX - lw * 0.44} y={footY - h} width={lw * 0.96} height={h} rx={c.footwear === 'heels' ? 3 : 5} fill={footColor} />
              <rect x={legRX - lw * 0.52} y={footY - h} width={lw * 0.96} height={h} rx={c.footwear === 'heels' ? 3 : 5} fill={footColor} />
            </g>
          );
        })()}
      </g>
    );
  };

  const renderGlasses = () => {
    if (c.glasses === 'none') return null;
    const isDark = c.glasses === 'sunglasses';
    const gw = 13.8 * accScale;
    const gh = (c.glasses === 'round' ? 13 : isDark ? 11.4 : 10) * accScale;
    const gy = eyeY + accOy;
    const stroke = isDark ? '#0f172a' : '#334155';
    const fill = isDark ? 'rgba(15,23,42,0.86)' : 'rgba(255,255,255,0.14)';
    const lensRx = c.glasses === 'cat_eye' ? 5.5 : isDark ? 5 : 3.5;
    return (
      <g>
        <g stroke={stroke} strokeWidth={isDark ? '2.4' : '2.1'} fill={fill}>
          <line x1={cx - headRx + 1} y1={gy - 1} x2={cx - eyeOffsetX - gw + 1} y2={gy - 1} />
          <line x1={cx + eyeOffsetX + gw - 1} y1={gy - 1} x2={cx + headRx - 1} y2={gy - 1} />
          {c.glasses === 'round' ? (
            <>
              <circle cx={cx - eyeOffsetX} cy={gy} r={gw * 0.85} />
              <circle cx={cx + eyeOffsetX} cy={gy} r={gw * 0.85} />
            </>
          ) : (
            <>
              <rect x={cx - eyeOffsetX - gw} y={gy - gh * 0.56} width={gw * 2} height={gh * 1.12} rx={lensRx} />
              <rect x={cx + eyeOffsetX - gw} y={gy - gh * 0.56} width={gw * 2} height={gh * 1.12} rx={lensRx} />
            </>
          )}
          <line x1={cx - eyeOffsetX + gw * 0.92} y1={gy - 1} x2={cx + eyeOffsetX - gw * 0.92} y2={gy - 1} />
        </g>
        {isDark && (
          <g fill="rgba(255,255,255,0.18)" pointerEvents="none">
            <path d={`M ${cx - eyeOffsetX - gw + 4} ${gy - gh * 0.42} L ${cx - eyeOffsetX - gw + 9} ${gy - gh * 0.42} L ${cx - eyeOffsetX - gw + 3} ${gy + gh * 0.42} L ${cx - eyeOffsetX - gw + 1} ${gy + gh * 0.25} Z`} />
            <path d={`M ${cx + eyeOffsetX - gw + 4} ${gy - gh * 0.42} L ${cx + eyeOffsetX - gw + 9} ${gy - gh * 0.42} L ${cx + eyeOffsetX - gw + 3} ${gy + gh * 0.42} L ${cx + eyeOffsetX - gw + 1} ${gy + gh * 0.25} Z`} />
          </g>
        )}
      </g>
    );
  };

  const renderEarrings = () => {
    if (c.earrings === 'none') return null;
    const r = 3.2 * accScale;
    const ey = eyeY + 12 + accOy;
    const lx = cx - headRx - 1.5;
    const rx = cx + headRx + 1.5;
    if (c.earrings === 'studs') {
      return (
        <g fill="#facc15" stroke="#a16207" strokeWidth="0.6">
          <circle cx={lx} cy={ey} r={r * 0.78} />
          <circle cx={rx} cy={ey} r={r * 0.78} />
        </g>
      );
    }
    if (c.earrings === 'hoops') {
      return (
        <g fill="none" stroke="#eab308" strokeWidth="2">
          <circle cx={lx} cy={ey + 3} r={r * 1.35} />
          <circle cx={rx} cy={ey + 3} r={r * 1.35} />
        </g>
      );
    }
    return (
      <g fill="#fbbf24" stroke="#b45309" strokeWidth="0.6">
        <line x1={lx} y1={ey} x2={lx} y2={ey + 7} stroke="#b45309" strokeWidth="1.2" />
        <line x1={rx} y1={ey} x2={rx} y2={ey + 7} stroke="#b45309" strokeWidth="1.2" />
        <circle cx={lx} cy={ey + 9} r={r} />
        <circle cx={rx} cy={ey + 9} r={r} />
      </g>
    );
  };

  const renderHairAccessory = () => {
    if (c.hairAccessory === 'none') return null;
    const ay = headY - headRy + 4 + accOy;
    const s = accScale;
    if (c.hairAccessory === 'ribbon') {
      return (
        <g transform={`translate(${cx + 18}, ${ay - 1}) scale(${s})`}>
          <path d="M 0 0 L -11 -7 L -10 6 Z M 0 0 L 11 -7 L 10 6 Z" fill={c.outfitColorSecondary} />
          <circle cx="0" cy="0" r="3.5" fill={shadeHex(c.outfitColorSecondary, -24)} />
        </g>
      );
    }
    if (c.hairAccessory === 'clips') {
      return (
        <g transform={`translate(${cx - 21}, ${headY - 24 + accOy}) rotate(-14) scale(${s})`}>
          <rect x="-8" y="-2" width="16" height="3.2" rx="1.6" fill={c.outfitColorSecondary} />
          <rect x="-6" y="3" width="15" height="2.8" rx="1.4" fill="#f8fafc" />
        </g>
      );
    }
    if (c.hairAccessory === 'headband') {
      return (
        <path
          d={`M ${cx - headRx + 2} ${headY - 14 + accOy} Q ${cx} ${headY - headRy - 12 + accOy} ${cx + headRx - 2} ${headY - 14 + accOy}`}
          fill="none"
          stroke={c.outfitColorSecondary}
          strokeWidth={5 * s}
          strokeLinecap="round"
        />
      );
    }
    if (c.hairAccessory === 'tiara') {
      return (
        <path
          d={`M ${cx - 18 * s} ${ay + 4} L ${cx - 10 * s} ${ay - 8 * s} L ${cx - 4 * s} ${ay + 1} L ${cx} ${ay - 12 * s} L ${cx + 4 * s} ${ay + 1} L ${cx + 10 * s} ${ay - 8 * s} L ${cx + 18 * s} ${ay + 4} Z`}
          fill="#facc15"
          stroke="#a16207"
          strokeWidth="1"
        />
      );
    }
    return (
      <g transform={`translate(${cx + 21}, ${headY - 22 + accOy}) scale(${s})`}>
        {[0, 72, 144, 216, 288].map((deg) => (
          <circle
            key={deg}
            cx={Math.cos((deg * Math.PI) / 180) * 5.2}
            cy={Math.sin((deg * Math.PI) / 180) * 5.2}
            r="4.2"
            fill="#fbcfe8"
          />
        ))}
        <circle cx="0" cy="0" r="3.4" fill="#f59e0b" />
      </g>
    );
  };

  const renderJewelry = () => {
    if (c.jewelry === 'none') return null;
    const ny = neckBotY + 3 + accOy * 0.4;
    const hasChain = c.jewelry === 'chain' || c.jewelry === 'watch_and_chain';
    const hasWatch = c.jewelry === 'watch' || c.jewelry === 'watch_and_chain';
    return (
      <g>
        {c.jewelry === 'choker' && (
          <rect x={cx - neckHalfW - 0.5} y={neckTopY + 12} width={(neckHalfW + 0.5) * 2} height={5} rx={2} fill="#1f1b24" />
        )}
        {c.jewelry === 'necklace' && (
          <g>
            <path d={`M ${cx - neckHalfW + 1} ${ny + 1} Q ${cx} ${ny + 16} ${cx + neckHalfW - 1} ${ny + 1}`} fill="none" stroke="#eab308" strokeWidth="1.5" />
            <circle cx={cx} cy={ny + 12} r={3 * accScale} fill="#facc15" stroke="#a16207" strokeWidth="0.6" />
          </g>
        )}
        {hasChain && (
          <path d={`M ${cx - neckHalfW - 1} ${ny} Q ${cx} ${ny + 22} ${cx + neckHalfW + 1} ${ny}`} fill="none" stroke="#d4d4d8" strokeWidth="2.8" strokeDasharray="3 1.5" />
        )}
        {hasWatch && (
          <rect x={leftArmX - armW * 0.5 - 1} y={armBotY - 14} width={armW + 2} height={6} rx={2} fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />
        )}
      </g>
    );
  };

  const renderFacialHair = () => {
    if (c.facialHair === 'none') return null;
    const fhColor = shadeHex(c.hairColorPrimary, -24);
    if (c.facialHair === 'stubble') {
      return (
        <path
          d={`M ${cx - headRx + 7} ${headY + 16} Q ${cx - headRx + 4} ${chinY - 2} ${cx} ${chinY} Q ${cx + headRx - 4} ${chinY - 2} ${cx + headRx - 7} ${headY + 16} Q ${cx} ${mouthY - 2} ${cx - headRx + 7} ${headY + 16} Z`}
          fill={fhColor}
          opacity="0.22"
        />
      );
    }
    if (c.facialHair === 'goatee') {
      return (
        <g fill={fhColor} opacity="0.72">
          <path d={`M ${cx - 10} ${mouthY - 5} Q ${cx} ${mouthY - 8} ${cx + 10} ${mouthY - 5} L ${cx + 8} ${mouthY - 3} Q ${cx} ${mouthY - 5} ${cx - 8} ${mouthY - 3} Z`} />
          <ellipse cx={cx} cy={chinY - 4} rx={8} ry={5.5} />
        </g>
      );
    }
    if (c.facialHair === 'short_beard') {
      return (
        <g fill={fhColor} opacity="0.64">
          <path
            d={`M ${cx - headRx + 4} ${headY + 11} Q ${cx - headRx + 4} ${chinY - 2} ${cx} ${chinY + 1} Q ${cx + headRx - 4} ${chinY - 2} ${cx + headRx - 4} ${headY + 11} L ${cx + headRx - 10} ${headY + 13} Q ${cx + headRx - 10} ${mouthY + 11} ${cx} ${mouthY + 12} Q ${cx - headRx + 10} ${mouthY + 11} ${cx - headRx + 10} ${headY + 13} Z`}
          />
          <path d={`M ${cx - 10} ${mouthY - 5} Q ${cx} ${mouthY - 8} ${cx + 10} ${mouthY - 5} L ${cx + 8} ${mouthY - 3} Q ${cx} ${mouthY - 5} ${cx - 8} ${mouthY - 3} Z`} />
        </g>
      );
    }
    return (
      <g fill={fhColor} opacity="0.8">
        <path
          d={`M ${cx - headRx + 2} ${headY + 9} Q ${cx - headRx + 2} ${chinY + 2} ${cx} ${chinY + 5} Q ${cx + headRx - 2} ${chinY + 2} ${cx + headRx - 2} ${headY + 9} L ${cx + headRx - 9} ${headY + 11} Q ${cx + headRx - 9} ${mouthY + 10} ${cx} ${mouthY + 11} Q ${cx - headRx + 9} ${mouthY + 10} ${cx - headRx + 9} ${headY + 11} Z`}
        />
        <path d={`M ${cx - 11} ${mouthY - 5} Q ${cx} ${mouthY - 9} ${cx + 11} ${mouthY - 5} L ${cx + 9} ${mouthY - 2.5} Q ${cx} ${mouthY - 5.5} ${cx - 9} ${mouthY - 2.5} Z`} />
      </g>
    );
  };

  return (
    <div
      className={`relative w-full h-full overflow-hidden ${className}`}
      role="img"
      aria-label={label}
    >
      <svg
        viewBox={`0 0 ${g.viewBoxW} ${g.viewBoxH}`}
        preserveAspectRatio="xMidYMid slice"
        className={`w-full h-full block ${paused ? 'grayscale opacity-75' : ''}`}
      >
        <defs>
          <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={c.backgroundColorA} />
            <stop offset="100%" stopColor={c.backgroundStyle === 'solid' ? c.backgroundColorA : c.backgroundColorB} />
          </linearGradient>

          <linearGradient id={hairGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            {c.hairColorMode === 'two_tone' ? (
              <>
                <stop offset="0%" stopColor={c.hairColorPrimary} />
                <stop offset="56%" stopColor={c.hairColorPrimary} />
                <stop offset="68%" stopColor={c.hairColorSecondary} />
                <stop offset="100%" stopColor={c.hairColorSecondary} />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor={c.hairColorPrimary} />
                <stop offset="100%" stopColor={c.hairColorSecondary} />
              </>
            )}
          </linearGradient>

          <linearGradient id={hairBackGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={hairDark} />
            <stop offset="100%" stopColor={c.hairColorSecondary} />
          </linearGradient>

          <radialGradient id={eyeLeftGradId} cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor={shadeHex(c.eyeColorLeft, 36)} />
            <stop offset="68%" stopColor={c.eyeColorLeft} />
            <stop offset="100%" stopColor={shadeHex(c.eyeColorLeft, -42)} />
          </radialGradient>
          <radialGradient id={eyeRightGradId} cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor={shadeHex(rightEyeColor, 36)} />
            <stop offset="68%" stopColor={rightEyeColor} />
            <stop offset="100%" stopColor={shadeHex(rightEyeColor, -42)} />
          </radialGradient>

          <linearGradient id={skinGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={skinLight} />
            <stop offset="72%" stopColor={c.skinTone} />
            <stop offset="100%" stopColor={skinDark} />
          </linearGradient>
        </defs>

        <rect x="0" y="0" width={g.viewBoxW} height={g.viewBoxH} fill={`url(#${bgId})`} />
        {c.backgroundStyle === 'cyber_grid' && (
          <g stroke="rgba(147,197,253,0.18)" strokeWidth="1">
            {[40, 80, 120, 160, 200].map((x) => (
              <line key={`gx-${x}`} x1={x} y1="0" x2={x} y2="320" />
            ))}
            {[60, 120, 180, 240, 300].map((y) => (
              <line key={`gy-${y}`} x1="0" y1={y} x2="240" y2={y} />
            ))}
          </g>
        )}
        {c.backgroundStyle === 'midnight_nebula' && (
          <g fill="#f8fafc" opacity="0.65">
            <circle cx="34" cy="42" r="1.4" />
            <circle cx="196" cy="54" r="1.8" />
            <circle cx="52" cy="110" r="1" />
            <circle cx="212" cy="138" r="1.2" />
            <circle cx="28" cy="210" r="1.5" />
          </g>
        )}

        <g
          className={
            paused || reducedMotion
              ? ''
              : isSpeaking
              ? 'melissa-talk-cadence'
              : 'melissa-breathe'
          }
          style={{ transformOrigin: `${cx}px ${footY}px` }}
        >
          {renderHairBack()}
          {renderLegsAndFootwear()}

          {/* Rounded Skin Arms + subtle hands */}
          <rect x={leftArmX - armW * 0.5} y={shoulderY + 2} width={armW} height={armBotY - shoulderY - 4} rx={armW * 0.5} fill={c.skinTone} />
          <ellipse cx={leftArmX} cy={armBotY - 1} rx={armW * 0.44} ry={5.5} fill={c.skinTone} />
          <rect x={rightArmX - armW * 0.5} y={shoulderY + 2} width={armW} height={armBotY - shoulderY - 4} rx={armW * 0.5} fill={c.skinTone} />
          <ellipse cx={rightArmX} cy={armBotY - 1} rx={armW * 0.44} ry={5.5} fill={c.skinTone} />

          {/* Base organic torso */}
          <path d={torsoFillPath ? smoothTorsoPath : ''} fill={c.skinTone} />

          {/* Outfit Layer */}
          {renderOutfit()}

          {/* Tasteful depth shading for feminine bust / masculine chest */}
          {bustDepth > 1 && (
            <g opacity="0.16" pointerEvents="none">
              <path
                d={`M ${cx - chestHalfW * 0.72} ${bustY + 4} Q ${cx - chestHalfW * 0.36} ${bustY + 12 + bustDepth * 0.4} ${cx - 2} ${bustY + 6}`}
                fill="none"
                stroke="#0f172a"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <path
                d={`M ${cx + 2} ${bustY + 6} Q ${cx + chestHalfW * 0.36} ${bustY + 12 + bustDepth * 0.4} ${cx + chestHalfW * 0.72} ${bustY + 4}`}
                fill="none"
                stroke="#0f172a"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </g>
          )}
          {c.presentation === 'masculine' && c.chestWidth > 45 && (
            <path
              d={`M ${cx - chestHalfW * 0.6} ${chestY + 6} Q ${cx - chestHalfW * 0.2} ${chestY + 12} ${cx} ${chestY + 8} Q ${cx + chestHalfW * 0.2} ${chestY + 12} ${cx + chestHalfW * 0.6} ${chestY + 6}`}
              fill="none"
              stroke="#0f172a"
              strokeWidth="1.4"
              opacity="0.2"
              pointerEvents="none"
            />
          )}

          {/* Neck + Under-chin Shadow */}
          <rect x={cx - neckHalfW} y={neckTopY} width={neckHalfW * 2} height={neckBotY - neckTopY + 5} rx={5} fill={c.skinTone} />
          <ellipse cx={cx} cy={chinY - 2} rx={neckHalfW + 1} ry={6} fill={skinDark} opacity="0.45" />

          {renderJewelry()}

          {/* Ears */}
          <ellipse cx={cx - headRx + 1} cy={headY + 4} rx="5" ry="7.5" fill={c.skinTone} />
          <ellipse cx={cx + headRx - 1} cy={headY + 4} rx="5" ry="7.5" fill={c.skinTone} />
          {renderEarrings()}

          {/* Face */}
          <path d={facePath} fill={`url(#${skinGradId})`} stroke={shadeHex(c.skinTone, -34)} strokeWidth="0.7" />

          {/* Blush */}
          {c.blushIntensity > 0 && (
            <g fill={c.blushColor} opacity={(c.blushIntensity / 100) * 0.52}>
              <ellipse cx={cx - eyeOffsetX - 3} cy={eyeY + 12} rx="9" ry="4.5" />
              <ellipse cx={cx + eyeOffsetX + 3} cy={eyeY + 12} rx="9" ry="4.5" />
            </g>
          )}

          {/* Freckles */}
          {c.freckles !== 'none' && (
            <g fill={shadeHex(c.skinTone, -58)} opacity="0.65">
              {[-1, 1].map((side) => (
                <g key={`fr-${side}`}>
                  <circle cx={cx + side * (eyeOffsetX + 2)} cy={eyeY + 12} r="0.9" />
                  <circle cx={cx + side * (eyeOffsetX + 6)} cy={eyeY + 13.5} r="0.85" />
                  <circle cx={cx + side * (eyeOffsetX - 1)} cy={eyeY + 14} r="0.8" />
                  {c.freckles === 'scattered' && (
                    <>
                      <circle cx={cx + side * (eyeOffsetX + 9)} cy={eyeY + 11.5} r="0.85" />
                      <circle cx={cx + side * (eyeOffsetX + 4)} cy={eyeY + 16} r="0.75" />
                    </>
                  )}
                </g>
              ))}
            </g>
          )}

          {renderFacialHair()}
          {renderEye(-1)}
          {renderEye(1)}
          {renderBrow(-1)}
          {renderBrow(1)}

          {c.noseStyle === 'button' ? (
            <circle cx={cx} cy={noseY} r="1.4" fill={skinDark} opacity="0.55" />
          ) : (
            <path
              d={
                c.noseStyle === 'classic'
                  ? `M ${cx} ${eyeY + 5} L ${cx - 1.5} ${noseY} Q ${cx} ${noseY + 1.5} ${cx + 2} ${noseY}`
                  : c.noseStyle === 'refined'
                  ? `M ${cx - 1} ${noseY - 4} L ${cx + 1} ${noseY + 1}`
                  : `M ${cx - 2} ${noseY} Q ${cx} ${noseY + 1.6} ${cx + 2} ${noseY}`
              }
              fill="none"
              stroke={skinDark}
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          )}

          {renderMouth()}
          {renderGlasses()}
          {renderHairFront()}
          {renderHairAccessory()}
        </g>
      </svg>
    </div>
  );
}
