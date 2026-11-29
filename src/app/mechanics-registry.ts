/**
 * @fileoverview Declarative, versioned game mechanics specification registry and programmatic diff utilities.
 *
 * Invariants:
 * - `CURRENT_MECHANICS_VERSION` matches the Major version of `package.json`.
 * - Entries in `MECHANICS_SPECS` are strictly declarative (state-only): they describe each version's
 *   constants, scaling, contracts, and subsystem rules without historical rationale or changelog prose.
 * - Cross-version release notes live separately in `MECHANICS_CHANGELOG`.
 * - Symlinked into `functions/src/mechanics-registry.ts` so frontend and Cloud Functions share one source of truth.
 */
import { CONTRACT_DEFINITIONS, GAME_CONSTANTS } from './game-constants';
import type {
  MechanicsChangelogEntry,
  MechanicsDiffDomain,
  MechanicsDiffItem,
  MechanicsDiffResult,
  MechanicsVersionListResponse,
  MechanicsVersionSpec,
  MechanicsVersionSummary,
} from './types';

export const CURRENT_MECHANICS_VERSION = 3;

export const V3_RELEASE_CUTOFF_ISO = '2026-10-27T00:00:00.000Z';

const V3_RELEASE_CUTOFF_MS = Date.parse(V3_RELEASE_CUTOFF_ISO);

/**
 * Infers the mechanics major version for legacy games without an explicit `mechanicsVersion` field.
 * Games with a valid timestamp prior to the v3 release cutoff map to `2`; all others default to `3`.
 */
export function inferLegacyMechanicsVersion(createdAtIso?: string | null): number {
  if (!createdAtIso || typeof createdAtIso !== 'string') {
    return CURRENT_MECHANICS_VERSION;
  }
  const parsedMs = Date.parse(createdAtIso);
  if (Number.isNaN(parsedMs) || parsedMs <= 0) {
    return CURRENT_MECHANICS_VERSION;
  }
  return parsedMs < V3_RELEASE_CUTOFF_MS ? 2 : CURRENT_MECHANICS_VERSION;
}

/**
 * Resolves a positive integer mechanics version or falls back to timestamp-based legacy inference.
 */
export function resolveMechanicsVersion(rawVersion: unknown, createdAtIso?: string | null): number {
  if (typeof rawVersion === 'number' && Number.isInteger(rawVersion) && rawVersion >= 1) {
    return rawVersion;
  }
  return inferLegacyMechanicsVersion(createdAtIso);
}

const V3_MECHANICS_SPEC: MechanicsVersionSpec = {
  version: 3,
  releasedAt: '2026-10-27',
  label: 'v3',
  summary:
    'Agrar-Simulationsmodell für 40 Parzellen mit skalierbarer Rundenlänge, Fruchtfolge-Matrix, Boden- und Nährstoffdynamik, Witterungs- und Schädlingsereignissen, Öko-Prämien, Regionalverträgen sowie Zukunftsfähigkeits-Score.',
  scaling: {
    defaultRounds: GAME_CONSTANTS.DEFAULT_ROUNDS,
    parcelsPerFarm: 40,
    startingCapital: 100000,
    timeScaleFormula: 'DEFAULT_ROUNDS / totalRounds',
    costScaleFormula: 'totalRounds / DEFAULT_ROUNDS',
    effectiveCostScaleFormula: 'min(1, totalRounds / DEFAULT_ROUNDS)',
    minRounds: 5,
    maxRounds: 50,
  },
  constants: {
    ...GAME_CONSTANTS,
    organicYieldFactor: 0.4,
  },
  contracts: CONTRACT_DEFINITIONS,
  rules: {
    soil: {
      initialByDifficulty: {
        easy: [100],
        normal: [88, 94, 100, 106, 112],
        hard: [76, 88, 100, 112, 124],
      },
      bounds: { min: 0, max: 300 },
      plantationGainDiminishing: [
        { aboveRatio: 1.5, multiplier: 0.2 },
        { aboveRatio: 1.2, multiplier: 0.5 },
        { defaultMultiplier: 1.0 },
      ],
      rotationBonusDiminishing: {
        aboveRatio: 1.2,
        multiplier: 0.5,
      },
      fallowRecoveryFormula: '((SOIL.START - soil) / SOIL.START) * FALLOW_RECOVERY * 10 * timeScale',
      fallowCapWithoutOrganisms: GAME_CONSTANTS.SOIL.START,
      excessNutrientPressure: {
        threshold: GAME_CONSTANTS.SOIL.NUTRITION_OVER_PENALTY_START,
        factor: GAME_CONSTANTS.SOIL.NUTRITION_OVER_PENALTY_FACTOR,
        triggers: ['decision.fertilizer === true', 'grassParcels > 40 * ANIMALS_REQUIRED_RATIO'],
      },
      syntheticBurn: {
        threshold: GAME_CONSTANTS.SOIL.SYNTHETIC_BURN_THRESHOLD,
        penalty: GAME_CONSTANTS.SOIL.SYNTHETIC_BURN_PENALTY,
        requiresSyntheticFertilizer: true,
      },
      organismsBonus: GAME_CONSTANTS.SOIL.ORGANISMS_SOIL_BONUS,
    },
    nutrition: {
      initialByDifficulty: {
        easy: [100],
        normal: [90, 95, 100, 105, 110],
        hard: [80, 90, 100, 110, 120],
      },
      bounds: { min: 0, max: GAME_CONSTANTS.NUTRITION.MAX },
      syntheticFertilizerGain: GAME_CONSTANTS.NUTRITION.FERTILIZER_SYNTHETIC,
      organicFertilizerFormula: 'FERTILIZER_ORGANIC * ((animalParcels / numParcels) / ANIMALS_REQUIRED_RATIO)',
      fieldbeanFixationBonus: GAME_CONSTANTS.NUTRITION.FIELDBEAN_BONUS,
      uptakeEfficiencyFormula: 'clamp(newSoil / SOIL.START, 0.2, 1.2)',
      fallowAndGrassRecovery: {
        aboveStartDecayRatePerRound: 0.1,
        atOrBelowStartGainPerRound: 5,
      },
      harvestDepletionFormula: '(yield / baseYield) * BASE_DECLINE * NUTRITION.START * timeScale',
    },
    yield: {
      formula:
        'baseYield * soilEffect * nutritionEffect * weatherEffect * pestImpact * (1 + machineYieldBonus) * organicFactor',
      soilEffectFormula: 'min(1.2, (max(0, prevSoil) / SOIL.START) ^ soilSensitivity)',
      nutritionEffectFormula: 'min(1.2, (max(0, prevNutrition) / NUTRITION.START) ^ nutritionSensitivity)',
      organicFactor: 0.4,
      nonHarvestCrops: ['Fallow', 'Grass'],
      advancedMarketPriceFactorBounds: { min: 0.7, max: 1.3 },
      priceFixingDiscountOnCustomMarket: 0.95,
    },
    organic: {
      bioSiegelCondition: 'decision.organic && !decision.fertilizer && !decision.pesticide',
      yieldFactor: 0.4,
      annualControlFee: GAME_CONSTANTS.EXPENSES.RUNNING.ORGANIC_CONTROL,
      subsidyPerEligibleParcel: GAME_CONSTANTS.SUBSIDIES.BIO,
      eligibleSubsidyCrops: 'all crops except Fallow',
      pestPenaltyMultiplier: GAME_CONSTANTS.PEST_INTENSITY.ORGANIC_MULTIPLIER,
    },
    subsidies: {
      basePerRegularParcel: GAME_CONSTANTS.SUBSIDIES.BASE,
      greenStripPerParcel: GAME_CONSTANTS.SUBSIDIES.GREEN_STRIP,
      greenStripMaxParcels: GAME_CONSTANTS.SUBSIDIES.GREEN_STRIP_MAX_PARCELS,
      greenStripEligibleCrops: ['Fallow', 'Grass'],
      bioPerCultivatedParcel: GAME_CONSTANTS.SUBSIDIES.BIO,
      contractBonusIncluded: true,
    },
    expenses: {
      personnelOverhead: GAME_CONSTANTS.MACHINE_FACTORS.PERSONNEL_COST,
      laborCostPerHour: GAME_CONSTANTS.MACHINE_FACTORS.LABOR_COST_PER_HOUR,
      fallowLaborHours: 2,
      batchLaborEfficiencyFormula: 'max(0.7, 1.0 - (count - 1) * 0.0077)',
      machineLevelDynamics: {
        decayRateFormula: '0.1 + (prevRealLevel / 4) * 0.15',
        investmentGainFormula: 'clamp(investment, 0, 4) * 0.25',
        bounds: { min: 0, max: 4 },
        investmentCostScale: 'min(1, costScale)',
      },
      suppliesPerParcel: {
        fertilizer: GAME_CONSTANTS.EXPENSES.RUNNING.FERTILIZE,
        pesticide: GAME_CONSTANTS.EXPENSES.RUNNING.PESTICIDE,
        organisms: GAME_CONSTANTS.EXPENSES.RUNNING.ORGANISMS,
      },
      animalMaintenancePerParcel: GAME_CONSTANTS.EXPENSES.RUNNING.ANIMALS,
      swineFeverMaintenanceMultiplier: 2.0,
      overdraftInterestRateByDifficulty: {
        easy: 0,
        normal: 0.06,
        hard: 0.1,
      },
    },
    weather: {
      calmInitialRounds: 2,
      baseProbabilitiesFromRound3: {
        Normal: 0.35,
        Drought: 0.2,
        HeatWave: 0.15,
        LateFrost: 0.12,
        Storm: 0.1,
        Flood: 0.08,
      },
      hardModeClimateEscalation: {
        minNormalProb: 0.1,
        maxSeverityMultiplier: 1.35,
      },
      sensitivityMultipliers: {
        Stark: 1.0,
        Mäßig: 0.6,
        Gering: 0.3,
        Keine: 0,
      },
      forecastConfidenceByDifficulty: {
        easy: 'exact',
        normal: 'tendency',
        hard: 'uncertain',
      },
      deterministicPrng: 'FNV-1a 32-bit hash when game config seed is set',
    },
    pests: {
      pestFreeInitialRounds: 2,
      outbreakCountProbabilitiesFromRound3: {
        zero: 0.2,
        one: 0.4,
        two: 0.4,
      },
      diversityIntensityScaling: {
        diverseThresholdShare: GAME_CONSTANTS.PEST_INTENSITY.DIVERSITY_THRESHOLD_SHARE,
        monocultureThresholdShare: GAME_CONSTANTS.PEST_INTENSITY.MONOCULTURE_THRESHOLD_SHARE,
        diverseMultiplier: GAME_CONSTANTS.PEST_INTENSITY.DIVERSE_INTENSITY_MULTIPLIER,
        monocultureMultiplier: GAME_CONSTANTS.PEST_INTENSITY.MONOCULTURE_INTENSITY_MULTIPLIER,
      },
      pesticideYieldFactor: GAME_CONSTANTS.PEST_INTENSITY.PESTICIDE_YIELD_FACTOR,
      organismsYieldFactor: GAME_CONSTANTS.PEST_INTENSITY.ORGANISMS_YIELD_FACTOR,
      organismsDiversityBonus: GAME_CONSTANTS.PEST_INTENSITY.ORGANISMS_DIVERSITY_BONUS,
      unprotectedYieldFormula: 'max(0, 1 - BASE_PENALTY * organicMultiplier * intensityMultiplier)',
    },
    contracts: {
      startRound: 2,
      intervalRounds: {
        upTo20Rounds: 2,
        above20Rounds: 3,
      },
      rewardScaling: 'round(baseReward * timeScale)',
      fulfillmentConditions: {
        'legume-initiative': 'count(Fieldbean | Pea) >= 6',
        'humus-steward': 'avgSoil >= 100 && count(Grass | Fallow) >= 5 && count(crop !== Fallow) >= 20',
        'regional-grain': 'count(Rye | Wheat | Barley | Oat) >= 12 && distinctGrainTypes >= 2 && avgSoil >= 95',
        'eco-pioneer': '!decision.pesticide && count(crop !== Fallow) >= 30 && avgSoil >= 95',
      },
    },
    scoring: {
      formula: 'round((financialPoints + soilPoints) * soilViability * capitalViability)',
      financialPoints: {
        negativeCapital: 'max(0, 350 + capital / 150)',
        upTo100k: '350 + (capital / 100000) * 150',
        above100k: '500 + sqrt((capital - 100000) / (1000 * max(0.25, totalRounds / 20))) * 15',
      },
      soilPoints: {
        upTo100: 'max(0, (avgSoil - 50) * 10)',
        above100: '500 + (avgSoil - 100) * 18',
      },
      soilViabilityMultiplier: [
        { condition: 'avgSoil < 75', value: 0.45 },
        { condition: 'avgSoil < 85', value: 0.7 },
        { condition: 'avgSoil < 95', formula: '0.85 + ((avgSoil - 85) / 10) * 0.15' },
        { condition: 'avgSoil >= 95', value: 1.0 },
      ],
      capitalViabilityMultiplier: [
        { condition: 'capital < -50000', value: 0.35 },
        { condition: 'capital < 0', value: 0.65 },
        { condition: 'capital < 50000', formula: '0.85 + (capital / 50000) * 0.15' },
        { condition: 'capital >= 50000', value: 1.0 },
      ],
    },
    insolvency: {
      capitalThreshold: -50000,
      activeDifficulties: ['normal', 'hard'],
      easyModeExempt: true,
    },
    ai: {
      levels: ['elementary', 'middle', 'high', 'perfect'],
      deterministicPersonalitySeed: 'aiId hash per player and round',
      strategies: {
        elementary: 'Single or dual preferred main crops with stochastic fertilizer and pesticide usage.',
        middle: 'Rotation-aware crop selection with labor cost filter below 10.000 € capital.',
        high: 'Soil/nutrition recovery thresholds, eco vs. industrialist personality split, and adaptive organic/organisms usage.',
        perfect: 'Profit-ranked rotation candidates with strict soil recovery below 75 and fallow recovery below 65.',
      },
    },
  },
};

export const MECHANICS_SPECS: Record<number, MechanicsVersionSpec> = {
  3: V3_MECHANICS_SPEC,
};

const LEGACY_VERSION_SUMMARIES: readonly MechanicsVersionSummary[] = [
  {
    version: 2,
    releasedAt: '2026-01-01',
    label: 'v2 (Legacy)',
    summary:
      'Frühere Modellgeneration vor Einführung der deklarativen v3-Spezifikation (Spiele vor dem 27.10.2026 ohne vollständiges Parameter-Archiv).',
    hasFullSpec: false,
  },
];

export const MECHANICS_CHANGELOG: readonly MechanicsChangelogEntry[] = [
  {
    version: 3,
    releasedAt: '2026-10-27',
    label: 'v3',
    title: 'SOIL v3 – Standardisierte Spielmechanik (Baseline)',
    summary:
      'Erste vollständig deklarativ spezifizierte Modellgeneration mit 40-Parzellen-Agrarökonomie, Fruchtfolge-Matrix, Regionalverträgen, Witterungseskalation, ökologischer Schädlingsintensität und Zukunftsfähigkeits-Score.',
    highlights: [
      'Deklarative Spezifikation aller 12 Teilsysteme (Boden, Nährstoffe, Ertrag, Bio, Förderung, Kosten, Wetter, Schädlinge, Verträge, Score, Insolvenz, KI).',
      'Wissenschaftliche Verifikation aller Spielkonstanten gegen sources.json.',
      'Maschinenlesbare Versionierung für reproduzierbare Forschungsanalysen über REST-API und MCP.',
    ],
  },
];

export function listMechanicsVersions(): MechanicsVersionListResponse {
  const specVersions: MechanicsVersionSummary[] = Object.values(MECHANICS_SPECS).map((spec) => ({
    version: spec.version,
    releasedAt: spec.releasedAt,
    label: spec.label,
    summary: spec.summary,
    hasFullSpec: true,
  }));

  const versions = [...specVersions, ...LEGACY_VERSION_SUMMARIES].sort((a, b) => b.version - a.version);

  return {
    currentVersion: CURRENT_MECHANICS_VERSION,
    versions,
    changelog: MECHANICS_CHANGELOG,
  };
}

export function getMechanicsSpec(version: number = CURRENT_MECHANICS_VERSION): MechanicsVersionSpec | null {
  if (!Number.isInteger(version) || version < 1) {
    return null;
  }
  return MECHANICS_SPECS[version] ?? null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isKeyedObjectArray(value: unknown): value is Array<Record<string, unknown> & { id: string }> {
  if (!Array.isArray(value) || value.length === 0) return false;
  const ids = new Set<string>();
  for (const item of value) {
    if (!isPlainObject(item) || typeof item.id !== 'string' || !item.id) {
      return false;
    }
    if (ids.has(item.id)) return false;
    ids.add(item.id);
  }
  return true;
}

function buildChangedDiffItem(
  domain: MechanicsDiffDomain,
  path: string,
  before: unknown,
  after: unknown,
): MechanicsDiffItem {
  const item: MechanicsDiffItem = {
    domain,
    path,
    kind: 'changed',
    before,
    after,
  };
  if (typeof before === 'number' && typeof after === 'number' && Number.isFinite(before) && Number.isFinite(after)) {
    item.delta = Number((after - before).toFixed(6));
    if (before !== 0) {
      item.percentChange = Math.round(((after - before) / Math.abs(before)) * 10000) / 100;
    }
  }
  return item;
}

function diffArrays(
  domain: MechanicsDiffDomain,
  path: string,
  before: unknown[],
  after: unknown[],
  changes: MechanicsDiffItem[],
): void {
  if (isKeyedObjectArray(before) && isKeyedObjectArray(after)) {
    const beforeMap = new Map(before.map((entry) => [entry.id, entry]));
    const afterMap = new Map(after.map((entry) => [entry.id, entry]));
    const allIds = Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()])).sort();
    for (const id of allIds) {
      diffValues(domain, `${path}.${id}`, beforeMap.get(id), afterMap.get(id), changes);
    }
    return;
  }

  const maxLen = Math.max(before.length, after.length);
  for (let i = 0; i < maxLen; i++) {
    diffValues(domain, `${path}[${i}]`, before[i], after[i], changes);
  }
}

function diffValues(
  domain: MechanicsDiffDomain,
  path: string,
  before: unknown,
  after: unknown,
  changes: MechanicsDiffItem[],
): void {
  if (Object.is(before, after)) {
    return;
  }

  if (before === undefined) {
    changes.push({ domain, path, kind: 'added', before: undefined, after });
    return;
  }

  if (after === undefined) {
    changes.push({ domain, path, kind: 'removed', before, after: undefined });
    return;
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    diffArrays(domain, path, before, after, changes);
    return;
  }

  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
    for (const key of keys) {
      diffValues(domain, `${path}.${key}`, before[key], after[key], changes);
    }
    return;
  }

  changes.push(buildChangedDiffItem(domain, path, before, after));
}

export function compareMechanicsVersions(
  fromVersion: number,
  toVersion: number,
  customSpecs?: Record<number, MechanicsVersionSpec>,
): MechanicsDiffResult | null {
  const specs = customSpecs ?? MECHANICS_SPECS;
  const fromSpec = specs[fromVersion];
  const toSpec = specs[toVersion];
  if (!fromSpec || !toSpec) {
    return null;
  }

  const domains: MechanicsDiffDomain[] = ['scaling', 'constants', 'contracts', 'rules'];
  const changes: MechanicsDiffItem[] = [];

  for (const domain of domains) {
    diffValues(domain, domain, fromSpec[domain], toSpec[domain], changes);
  }

  const byDomain: Record<MechanicsDiffDomain, number> = {
    scaling: 0,
    constants: 0,
    contracts: 0,
    rules: 0,
  };
  let added = 0;
  let removed = 0;
  let changed = 0;

  for (const item of changes) {
    byDomain[item.domain] += 1;
    if (item.kind === 'added') added += 1;
    else if (item.kind === 'removed') removed += 1;
    else changed += 1;
  }

  const low = Math.min(fromVersion, toVersion);
  const high = Math.max(fromVersion, toVersion);
  const changelog =
    fromVersion === toVersion
      ? []
      : MECHANICS_CHANGELOG.filter((entry) => entry.version > low && entry.version <= high);

  return {
    fromVersion,
    toVersion,
    identical: changes.length === 0,
    summary: {
      totalChanges: changes.length,
      added,
      removed,
      changed,
      byDomain,
    },
    changes,
    changelog,
  };
}
