import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADULT_GATED_OUTFITS,
  MELISSA_DEFAULT_PREFERENCES_PATCH,
  OUTFIT_OPTIONS,
} from '../constants/avatarCreator';
import {
  clampAvatarConfigForAgeGate,
  computeAvatarGeometry,
  createDefaultAvatarConfig,
  createHistory,
  exportAvatarsJson,
  parseImportedAvatarsJson,
  pushHistory,
  randomizeAvatarConfig,
  redoHistory,
  sanitizeAvatarConfig,
  sanitizeAvatarCrop,
  undoHistory,
} from './avatarConfig';
import type { SavedAvatar } from '../types';

test('Reset to Melissa patch restores exact unmodified Melissa defaults', () => {
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.assistantName, 'Melissa');
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.avatarId, 'melissa_classic');
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.voiceName, 'Kore');
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.personalityTone, 'tsundere_warm');
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.persona, 'peer');
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.voicePitch, 1.0);
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.voiceRate, 1.0);
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.activeCustomAvatarId, '');
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.activeSavedAvatarId, '');
  assert.equal(MELISSA_DEFAULT_PREFERENCES_PATCH.activeCustomVoiceId, '');
});

test('Age gate strictly locks adult outfits, legwear, heels, and amplified sliders when disabled', () => {
  const adultAttempt = {
    ...createDefaultAvatarConfig(),
    bustSize: 98,
    chestWidth: 96,
    armSize: 95,
    glamLevel: 90,
    lipstickIntensity: 95,
    eyelinerIntensity: 90,
    outfitFit: 100,
    outfitStyle: 'swimwear_style' as const,
    legwear: 'thigh_highs' as const,
    footwear: 'heels' as const,
  };

  const locked = clampAvatarConfigForAgeGate(adultAttempt, false);
  assert.equal(ADULT_GATED_OUTFITS.has(locked.outfitStyle), false);
  assert.equal(locked.outfitStyle, 'hoodie');
  assert.equal(locked.legwear, 'none');
  assert.equal(locked.footwear, 'boots');
  assert.ok(locked.bustSize <= 32);
  assert.ok(locked.glamLevel <= 25);
  assert.ok(locked.outfitFit <= 60);

  const unlocked = clampAvatarConfigForAgeGate(adultAttempt, true);
  assert.equal(unlocked.outfitStyle, 'swimwear_style');
  assert.equal(unlocked.legwear, 'thigh_highs');
  assert.equal(unlocked.footwear, 'heels');
  assert.equal(unlocked.bustSize, 98);
});

test('Undo and redo history works cleanly and ignores duplicate pushes', () => {
  const initial = createDefaultAvatarConfig();
  let h = createHistory(initial);
  const step1 = { ...initial, hairColorPrimary: '#28569e' };
  const step2 = { ...step1, glasses: 'round' as const };

  h = pushHistory(h, initial);
  assert.equal(h.past.length, 0);

  h = pushHistory(h, step1);
  h = pushHistory(h, step2);
  assert.equal(h.past.length, 2);
  assert.equal(h.present.glasses, 'round');

  h = undoHistory(h);
  assert.equal(h.present.glasses, 'none');
  assert.equal(h.present.hairColorPrimary, '#28569e');

  h = undoHistory(h);
  assert.equal(h.present.hairColorPrimary, initial.hairColorPrimary);

  h = redoHistory(h);
  assert.equal(h.present.hairColorPrimary, '#28569e');
});

test('Randomize respects age gate across 50 deterministic rolls', () => {
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 50; i += 1) {
    const cfg = randomizeAvatarConfig(false, rng);
    assert.equal(ADULT_GATED_OUTFITS.has(cfg.outfitStyle), false);
    assert.equal(cfg.legwear, 'none');
    assert.notEqual(cfg.footwear, 'heels');
  }
});

test('Export and import JSON backup round-trips safely and re-applies age gate', () => {
  const saved: SavedAvatar = {
    id: 'sav_test_1',
    ownerId: 'u1',
    name: 'Evening Glam',
    assistantName: 'Selena',
    personalityTone: 'tsundere_warm',
    persona: 'companion',
    isAdultProfile: true,
    config: {
      ...createDefaultAvatarConfig(),
      outfitStyle: 'elegant_dress',
      legwear: 'stockings',
      footwear: 'heels',
      bustSize: 80,
      heterochromia: true,
      eyeColorRight: '#3b82c4',
    },
    voice: {
      voiceHint: 'feminine',
      voiceStyle: 'caring',
      baseVoice: 'Kore',
      pitch: 1.05,
      rate: 0.95,
      stylePrompt: 'Warm and composed',
    },
    createdAt: null,
    updatedAt: null,
  };

  const json = exportAvatarsJson([saved]);
  const adultImport = parseImportedAvatarsJson(json, true);
  assert.equal(adultImport.error, undefined);
  assert.equal(adultImport.avatars.length, 1);
  assert.equal(adultImport.avatars[0].config.outfitStyle, 'elegant_dress');
  assert.equal(adultImport.avatars[0].config.heterochromia, true);

  const safeImport = parseImportedAvatarsJson(json, false);
  assert.equal(safeImport.avatars[0].config.outfitStyle, 'hoodie');
  assert.equal(safeImport.avatars[0].config.legwear, 'none');
  assert.equal(safeImport.avatars[0].isAdultProfile, false);
});

test('Invalid JSON backup import returns friendly error', () => {
  const res = parseImportedAvatarsJson('{not valid json', false);
  assert.ok(res.error);
  assert.equal(res.avatars.length, 0);
});

test('Sanitize clamps malformed values and invalid hex colors', () => {
  const clean = sanitizeAvatarConfig({
    skinTone: 'javascript:alert(1)',
    hairLength: 999,
    eyeSize: -10,
    accessorySize: 500,
    accessoryOffsetY: -99,
  });
  assert.equal(clean.skinTone, '#f8d5c2');
  assert.equal(clean.hairLength, 100);
  assert.equal(clean.eyeSize, 65);
  assert.equal(clean.accessorySize, 130);
  assert.equal(clean.accessoryOffsetY, -10);

  const crop = sanitizeAvatarCrop({ zoom: 9, offsetX: -120, offsetY: 85 });
  assert.equal(crop.zoom, 2.6);
  assert.equal(crop.offsetX, -50);
  assert.equal(crop.offsetY, 50);
});

test('Parametric SVG geometry stays strictly inside viewBox with no clipping at min/max extremes', () => {
  const extremes = [0, 100];
  for (const presentation of ['feminine', 'masculine', 'neutral'] as const) {
    for (const s of extremes) {
      for (const w of extremes) {
        for (const h of extremes) {
          for (const b of extremes) {
            const cfg = {
              ...createDefaultAvatarConfig(),
              presentation,
              shoulderWidth: s,
              waistWidth: w,
              hipWidth: h,
              bustSize: b,
              chestWidth: b,
              armSize: s,
              legLength: w,
            };
            const g = computeAvatarGeometry(cfg);
            assert.ok(g.cx - g.shoulderHalfW >= 20, 'left shoulder in bounds');
            assert.ok(g.cx + g.shoulderHalfW <= g.viewBoxW - 20, 'right shoulder in bounds');
            assert.ok(g.cx - g.hipHalfW >= 20, 'left hip in bounds');
            assert.ok(g.cx + g.hipHalfW <= g.viewBoxW - 20, 'right hip in bounds');
            assert.ok(g.chestHalfW <= g.shoulderHalfW, 'chest fits inside shoulder');
            assert.ok(g.waistHalfW <= g.chestHalfW, 'waist fits inside chest');
            assert.ok(g.hipHalfW >= g.waistHalfW, 'hip wraps cleanly from waist');
            assert.ok(g.leftArmX - g.armW * 0.5 >= 8, 'left arm never clipped');
            assert.ok(g.rightArmX + g.armW * 0.5 <= g.viewBoxW - 8, 'right arm never clipped');
            assert.ok(g.footY <= g.viewBoxH - 4, 'feet stay in frame');
            assert.ok(g.headY - g.headRy >= 10, 'top of head stays in frame');
            assert.ok(!g.torsoFillPath.includes('NaN'), 'torso path contains no NaN');
          }
        }
      }
    }
  }
  assert.ok(OUTFIT_OPTIONS.length >= 12);
});
