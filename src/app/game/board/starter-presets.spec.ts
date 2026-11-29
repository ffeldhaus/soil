import { describe, expect, it } from 'vitest';
import { GAME_CONSTANTS } from '../../game-constants';
import type { CropType, RoundDecision } from '../../types';
import { GameEngine } from '../engine/game-engine';
import { pickRandomStarterPreset, ROUND_ONE_STARTER_PRESETS } from './starter-presets';

const VALID_CROPS = new Set<CropType>([...(Object.keys(GAME_CONSTANTS.CROPS) as CropType[]), 'Fallow']);
const CEREALS = new Set<CropType>(['Wheat', 'Barley', 'Rye', 'Oat']);
const LEGUMES = new Set<CropType>(['Fieldbean', 'Pea']);
const CASH_CROPS = new Set<CropType>(['Potato', 'Beet', 'Corn', 'Rapeseed']);

function summarizePresetCrops(parcels: Record<number, CropType>) {
  const counts: Record<string, number> = {};
  let cerealCount = 0;
  let legumeCount = 0;
  let cashCropCount = 0;

  for (let i = 0; i < 40; i++) {
    const crop = parcels[i];
    expect(VALID_CROPS.has(crop), `invalid crop at parcel ${i}`).toBe(true);
    counts[crop] = (counts[crop] || 0) + 1;
    if (CEREALS.has(crop)) cerealCount++;
    if (LEGUMES.has(crop)) legumeCount++;
    if (CASH_CROPS.has(crop)) cashCropCount++;
  }

  return { counts, cerealCount, legumeCount, cashCropCount };
}

describe('ROUND_ONE_STARTER_PRESETS', () => {
  it('defines 5 distinct presets covering all 40 parcels with balanced crop categories', () => {
    expect(ROUND_ONE_STARTER_PRESETS).toHaveLength(5);

    const ids = new Set<string>();
    const signatures = new Set<string>();

    for (const preset of ROUND_ONE_STARTER_PRESETS) {
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);
      expect(preset.label.trim().length).toBeGreaterThan(0);
      expect(Object.keys(preset.parcels)).toHaveLength(40);

      const { counts, cerealCount, legumeCount, cashCropCount } = summarizePresetCrops(preset.parcels);
      const distinctCrops = Object.keys(counts);
      expect(distinctCrops.length).toBeGreaterThanOrEqual(5);
      expect(distinctCrops.length).toBeLessThanOrEqual(6);
      expect(cerealCount).toBe(16);
      expect(legumeCount).toBe(8);
      expect(cashCropCount).toBe(8);
      expect(counts.Grass).toBe(4);
      expect(counts.Fallow).toBe(4);

      const sig = Array.from({ length: 40 }, (_, i) => preset.parcels[i]).join(',');
      expect(signatures.has(sig)).toBe(false);
      signatures.add(sig);
    }
  });

  it('produces positive, roughly equivalent Round-1 profits and healthy soil across all 5 presets', () => {
    const outcomes = ROUND_ONE_STARTER_PRESETS.map((preset) => {
      const decision: RoundDecision = {
        machines: 0,
        organic: false,
        fertilizer: false,
        pesticide: false,
        organisms: false,
        parcels: { ...preset.parcels },
      };

      const round = GameEngine.calculateRound(1, undefined, decision, { weather: 'Normal', vermin: [] }, 0, 6, {
        difficulty: 'normal',
      });

      return {
        id: preset.id,
        profit: round.result?.profit ?? 0,
        avgSoil: round.avgSoil ?? 0,
        avgNutrition: round.avgNutrition ?? 0,
      };
    });

    for (const outcome of outcomes) {
      expect(outcome.profit, `${outcome.id} profit`).toBeGreaterThan(0);
      expect(outcome.avgSoil, `${outcome.id} avgSoil`).toBeGreaterThanOrEqual(98);
      expect(outcome.avgNutrition, `${outcome.id} avgNutrition`).toBeGreaterThanOrEqual(60);
    }

    const profits = outcomes.map((o) => o.profit);
    const avgProfit = profits.reduce((sum, p) => sum + p, 0) / profits.length;
    const minProfit = Math.min(...profits);
    const maxProfit = Math.max(...profits);

    // Every preset stays within ±15% of the mean Round-1 profit across the 5 variants
    expect((maxProfit - avgProfit) / avgProfit, JSON.stringify(outcomes)).toBeLessThanOrEqual(0.15);
    expect((avgProfit - minProfit) / avgProfit, JSON.stringify(outcomes)).toBeLessThanOrEqual(0.15);
  });

  it('picks across all presets cleanly depending on rng()', () => {
    expect(pickRandomStarterPreset(() => 0).id).toBe(ROUND_ONE_STARTER_PRESETS[0].id);
    expect(pickRandomStarterPreset(() => 0.21).id).toBe(ROUND_ONE_STARTER_PRESETS[1].id);
    expect(pickRandomStarterPreset(() => 0.45).id).toBe(ROUND_ONE_STARTER_PRESETS[2].id);
    expect(pickRandomStarterPreset(() => 0.65).id).toBe(ROUND_ONE_STARTER_PRESETS[3].id);
    expect(pickRandomStarterPreset(() => 0.999).id).toBe(ROUND_ONE_STARTER_PRESETS[4].id);
    expect(pickRandomStarterPreset(() => 1).id).toBe(ROUND_ONE_STARTER_PRESETS[4].id);
    expect(pickRandomStarterPreset(() => -0.5).id).toBe(ROUND_ONE_STARTER_PRESETS[0].id);
  });
});
