import type * as admin from 'firebase-admin';
import { CONTRACT_DEFINITIONS, GAME_CONSTANTS, STICKER_DEFINITIONS } from './constants';
import { GameEngine } from './game-engine';
import {
  CURRENT_MECHANICS_VERSION,
  compareMechanicsVersions,
  getMechanicsSpec,
  listMechanicsVersions,
  resolveMechanicsVersion,
} from './mechanics-registry';
import type { ResearchEngagementMetrics } from './types';

export interface PublicResearchPlayer {
  uid: string;
  displayName: string;
  isAi: boolean;
  aiLevel?: 'elementary' | 'middle' | 'high';
  playerNumber: number;
  capital: number;
  currentRound: number;
  avgSoil: number;
  avgNutrition: number;
  sustainabilityScore: number;
  history: any[];
}

export interface PublicResearchGame {
  id: string;
  name: string;
  status: 'finished';
  currentRoundNumber: number;
  settings: {
    length: number;
    difficulty: 'easy' | 'normal' | 'hard';
    playerLabel: string;
  };
  config: {
    numPlayers: number;
    numRounds: number;
    numAi: number;
    advancedPricingEnabled: boolean;
  };
  sourceType: 'cloud' | 'local';
  mechanicsVersion: number;
  createdAt: string;
  updatedAt: string;
  players: Record<string, PublicResearchPlayer>;
  engagement: ResearchEngagementMetrics;
  isLowEngagement: boolean;
}

export interface PublicResearchSummary {
  totalGames: number;
  totalHumanPlayers: number;
  totalAiPlayers: number;
  totalRoundsPlayed: number;
  avgFinalCapital: number;
  avgFinalSoil: number;
  avgFinalNutrition: number;
  avgSustainabilityScore: number;
  organicDecisionShare: number;
  fertilizerDecisionShare: number;
  pesticideDecisionShare: number;
  organismsDecisionShare: number;
  cropShares: Record<string, number>;
  difficultyBreakdown: {
    easy: number;
    normal: number;
    hard: number;
  };
  sourceBreakdown: {
    local: number;
    cloud: number;
  };
  versionBreakdown: Record<string, number>;
  lowEngagementGames: number;
}

export interface PublicResearchDatasetOptions {
  page?: number;
  pageSize?: number;
  difficulty?: 'easy' | 'normal' | 'hard';
  sourceType?: 'local' | 'cloud';
  organicOnly?: boolean;
  mechanicsVersion?: number;
  excludeLowEngagement?: boolean;
  maxSampleSize?: number;
}

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}

export function checkPublicRateLimit(
  ip: string,
  limit = 60,
  windowMs = 60_000,
): { allowed: boolean; remaining: number; resetAt: number } {
  const key = ip || 'unknown';
  const now = Date.now();
  const entry = rateLimitStore.get(key);

  if (!entry || now >= entry.resetAt) {
    const resetAt = now + windowMs;
    rateLimitStore.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
  }

  entry.count += 1;
  const allowed = entry.count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - entry.count),
    resetAt: entry.resetAt,
  };
}

export function toIsoString(val: any): string {
  if (!val) return new Date(0).toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val.toDate === 'function') {
    try {
      return val.toDate().toISOString();
    } catch {
      return new Date(0).toISOString();
    }
  }
  if (typeof val.seconds === 'number') {
    return new Date(val.seconds * 1000).toISOString();
  }
  return String(val);
}

/**
 * Strictly sanitizes a `research_games` document for public consumption.
 * Explicitly strips internal provenance fields (`migratedFrom`) and enforces schema limits.
 */
function resolveResearchSourceType(
  gameDoc: any,
  rawId: string,
  rawMigratedFrom: string,
  numPlayers: number,
): 'cloud' | 'local' {
  if (gameDoc?.sourceType === 'local' || gameDoc?.sourceType === 'cloud') {
    return gameDoc.sourceType;
  }
  if (rawMigratedFrom) {
    return rawMigratedFrom.startsWith('local-') ? 'local' : 'cloud';
  }
  if (rawId.startsWith('research_local-') || rawId.startsWith('local-')) {
    return 'local';
  }
  return numPlayers > 1 ? 'cloud' : 'local';
}

function sanitizeResearchExpenses(exp: any): any {
  if (!exp) return undefined;
  return {
    seeds: Number(exp.seeds || 0),
    labor: Number(exp.labor || 0),
    running: Number(exp.running || 0),
    investments: Number(exp.investments || 0),
    total: Number(exp.total || 0),
  };
}

function sanitizeResearchEvents(events: any): { weather: string; vermin: string[] } {
  if (!events) return { weather: 'Normal', vermin: [] };
  return {
    weather: String(events.weather || 'Normal'),
    vermin: Array.isArray(events.vermin) ? events.vermin.slice(0, 10) : [],
  };
}

function sanitizeResearchHistoryResult(res: any): any {
  if (!res) return undefined;
  return {
    profit: Number(res.profit || 0),
    capital: Number(res.capital || 0),
    income: Number(res.income || 0),
    subsidies: Number(res.subsidies || 0),
    expenses: sanitizeResearchExpenses(res.expenses),
    events: sanitizeResearchEvents(res.events),
    harvestSummary: typeof res.harvestSummary === 'object' && res.harvestSummary ? res.harvestSummary : {},
    ...(typeof res.machineRealLevel === 'number' && Number.isFinite(res.machineRealLevel)
      ? { machineRealLevel: Number(res.machineRealLevel) }
      : {}),
  };
}

function sanitizeResearchHistoryEntry(h: any): any {
  const dec = h?.decision;
  return {
    number: Number(h?.number ?? 0),
    avgSoil: Number(h?.avgSoil ?? 0),
    avgNutrition: Number(h?.avgNutrition ?? 0),
    decision: dec
      ? {
          machines: Number(dec.machines || 0),
          organic: !!dec.organic,
          fertilizer: !!dec.fertilizer,
          pesticide: !!dec.pesticide,
          organisms: !!dec.organisms,
          parcels: typeof dec.parcels === 'object' && dec.parcels ? dec.parcels : {},
        }
      : undefined,
    result: sanitizeResearchHistoryResult(h?.result),
    parcelsSnapshot: Array.isArray(h?.parcelsSnapshot)
      ? h.parcelsSnapshot.slice(0, 100).map((p: any) => ({
          index: Number(p.index),
          crop: String(p.crop),
          soil: Number(p.soil || 0),
          nutrition: Number(p.nutrition || 0),
          yield: Number(p.yield || 0),
          ...(p.harvestRating ? { harvestRating: p.harvestRating } : {}),
        }))
      : [],
  };
}

function sanitizeResearchPlayer(key: string, idx: number, p: any, gameId: string): PublicResearchPlayer {
  const playerNumber = Number(p.playerNumber || idx + 1);
  const safeUid = key.startsWith('player-') ? key : `player-${gameId}-${playerNumber}`;
  const capital = Number(p.capital || 0);
  const avgSoil = Number(p.avgSoil ?? 0);
  const avgNutrition = Number(p.avgNutrition ?? 0);
  const sustainabilityScore =
    typeof p.sustainabilityScore === 'number'
      ? Math.round(p.sustainabilityScore * 10) / 10
      : GameEngine.calculateSustainabilityScore(capital, avgSoil);

  const history = Array.isArray(p.history) ? p.history.slice(0, 101).map(sanitizeResearchHistoryEntry) : [];

  const playerObj: PublicResearchPlayer = {
    uid: safeUid,
    displayName: `Team ${playerNumber}`,
    isAi: !!p.isAi,
    playerNumber,
    capital,
    currentRound: Number(p.currentRound || 0),
    avgSoil,
    avgNutrition,
    sustainabilityScore,
    history,
  };
  if (p.aiLevel === 'elementary' || p.aiLevel === 'middle' || p.aiLevel === 'high') {
    playerObj.aiLevel = p.aiLevel;
  }
  return playerObj;
}

function normalizeResearchId(rawId: string): string {
  if (!rawId) return 'research_unknown';
  return rawId.startsWith('research_') ? rawId : `research_${rawId}`;
}

function normalizeDifficulty(rawDiff: string): 'easy' | 'normal' | 'hard' {
  return rawDiff === 'easy' || rawDiff === 'normal' || rawDiff === 'hard' ? rawDiff : 'normal';
}

function extractSortedParcelCrops(parcels: unknown): string[] {
  if (Array.isArray(parcels)) {
    return parcels.map((crop) => String(crop || 'Fallow'));
  }
  if (parcels && typeof parcels === 'object') {
    const record = parcels as Record<string, unknown>;
    return Object.keys(record)
      .sort((a, b) => Number(a) - Number(b))
      .map((key) => String(record[key] || 'Fallow'));
  }
  return [];
}

function buildDecisionSignature(parcelKey: string, dec: any): string {
  const machinesVal = typeof dec?.machines === 'boolean' ? (dec.machines ? 1 : 0) : Number(dec?.machines || 0);
  return `${parcelKey}|b:${Boolean(dec?.organic)}|f:${Boolean(dec?.fertilizer ?? dec?.fertilize)}|p:${Boolean(dec?.pesticide ?? dec?.pesticides)}|a:${Boolean(dec?.organisms ?? dec?.animals)}|m:${machinesVal}`;
}

function getSortedPlayerRounds(player: any): any[] {
  const rawRounds = Array.isArray(player?.history)
    ? player.history
    : Array.isArray(player?.rounds)
      ? player.rounds
      : [];
  return rawRounds
    .filter((r: any) => r && Number(r.number ?? r.roundNumber ?? 0) >= 1)
    .sort((a: any, b: any) => Number(a.number ?? a.roundNumber ?? 0) - Number(b.number ?? b.roundNumber ?? 0));
}

function countChangedSlots(prevCrops: string[], curCrops: string[]): number {
  const slotCount = Math.max(prevCrops.length, curCrops.length);
  let changed = 0;
  for (let i = 0; i < slotCount; i++) {
    if (curCrops[i] !== prevCrops[i]) {
      changed += 1;
    }
  }
  return changed;
}

export function evaluateIsLowEngagement(metrics: Omit<ResearchEngagementMetrics, 'isLowEngagement'>): boolean {
  if (metrics.roundsPlayed < 3) return false;
  if (metrics.parcelChangeRounds <= 1) return true;
  if (
    metrics.parcelChangeRounds <= 2 &&
    (metrics.decisionChangeRounds <= 2 || metrics.totalChangedSlots < 40 || metrics.changeRate < 0.3)
  ) {
    return true;
  }
  if (metrics.roundsPlayed >= 8 && metrics.changeRate < 0.25) return true;
  if (metrics.totalChangedSlots < 15) return true;
  return false;
}

function computePlayerEngagement(player: any): ResearchEngagementMetrics {
  const rounds = getSortedPlayerRounds(player);
  const roundsPlayed = rounds.length;
  let parcelChangeRounds = 0;
  let decisionChangeRounds = 0;
  let totalChangedSlots = 0;

  let prevCrops: string[] | null = null;
  let prevParcelKey = '';
  let prevDecisionKey = '';

  for (const round of rounds) {
    const dec = round?.decision || {};
    const curCrops = extractSortedParcelCrops(dec.parcels);
    const curParcelKey = curCrops.join(',');
    const curDecisionKey = buildDecisionSignature(curParcelKey, dec);

    if (prevCrops !== null) {
      if (curParcelKey !== prevParcelKey) parcelChangeRounds += 1;
      if (curDecisionKey !== prevDecisionKey) decisionChangeRounds += 1;
      totalChangedSlots += countChangedSlots(prevCrops, curCrops);
    }

    prevCrops = curCrops;
    prevParcelKey = curParcelKey;
    prevDecisionKey = curDecisionKey;
  }

  const changeRate = roundsPlayed > 1 ? Number((parcelChangeRounds / (roundsPlayed - 1)).toFixed(3)) : 0;
  const isLowEngagement = evaluateIsLowEngagement({
    roundsPlayed,
    parcelChangeRounds,
    decisionChangeRounds,
    totalChangedSlots,
    changeRate,
  });

  return {
    roundsPlayed,
    parcelChangeRounds,
    decisionChangeRounds,
    totalChangedSlots,
    changeRate,
    isLowEngagement,
  };
}

export function computeResearchEngagement(game: any): ResearchEngagementMetrics {
  const allPlayers = Object.values(game?.players || {});
  const humanPlayers = allPlayers.filter((p: any) => !p?.isAi);
  const evaluatedPlayers = humanPlayers.length > 0 ? humanPlayers : allPlayers;

  if (evaluatedPlayers.length === 0) {
    return {
      roundsPlayed: 0,
      parcelChangeRounds: 0,
      decisionChangeRounds: 0,
      totalChangedSlots: 0,
      changeRate: 0,
      isLowEngagement: false,
    };
  }

  const playerStats = evaluatedPlayers.map((p) => computePlayerEngagement(p));
  return {
    roundsPlayed: Math.max(...playerStats.map((s) => s.roundsPlayed)),
    parcelChangeRounds: Math.max(...playerStats.map((s) => s.parcelChangeRounds)),
    decisionChangeRounds: Math.max(...playerStats.map((s) => s.decisionChangeRounds)),
    totalChangedSlots: Math.max(...playerStats.map((s) => s.totalChangedSlots)),
    changeRate: Math.max(...playerStats.map((s) => s.changeRate)),
    isLowEngagement: playerStats.length > 0 && playerStats.every((s) => s.isLowEngagement),
  };
}

function isValidPersistedEngagement(val: any): val is ResearchEngagementMetrics {
  return (
    !!val &&
    typeof val === 'object' &&
    typeof val.roundsPlayed === 'number' &&
    typeof val.parcelChangeRounds === 'number' &&
    typeof val.decisionChangeRounds === 'number' &&
    typeof val.totalChangedSlots === 'number' &&
    typeof val.changeRate === 'number' &&
    typeof val.isLowEngagement === 'boolean'
  );
}

function resolveResearchEngagement(gameDoc: any): ResearchEngagementMetrics {
  if (gameDoc?.players && typeof gameDoc.players === 'object' && Object.keys(gameDoc.players).length > 0) {
    return computeResearchEngagement(gameDoc);
  }
  if (isValidPersistedEngagement(gameDoc?.engagement)) {
    const e = gameDoc.engagement;
    return {
      roundsPlayed: e.roundsPlayed,
      parcelChangeRounds: e.parcelChangeRounds,
      decisionChangeRounds: e.decisionChangeRounds,
      totalChangedSlots: e.totalChangedSlots,
      changeRate: e.changeRate,
      isLowEngagement: evaluateIsLowEngagement(e),
    };
  }
  return computeResearchEngagement(gameDoc);
}

/**
 * Strictly sanitizes a `research_games` document for public consumption.
 * Explicitly strips internal provenance fields (`migratedFrom`) and enforces schema limits.
 */
export function sanitizeResearchGameForPublic(gameDoc: any): PublicResearchGame {
  const rawId = String(gameDoc?.id || '');
  const id = normalizeResearchId(rawId);

  const rawMigratedFrom = String(gameDoc?.migratedFrom || '');
  const rawPlayers = gameDoc?.players && typeof gameDoc.players === 'object' ? gameDoc.players : {};
  const numPlayers = Math.min(
    20,
    Math.max(1, Number(gameDoc?.config?.numPlayers || Object.keys(rawPlayers).length || 1)),
  );
  const numRounds = Math.min(
    100,
    Math.max(1, Number(gameDoc?.config?.numRounds || gameDoc?.settings?.length || GAME_CONSTANTS.DEFAULT_ROUNDS)),
  );
  const numAi = Math.min(20, Math.max(0, Number(gameDoc?.config?.numAi || 0)));
  const sourceType = resolveResearchSourceType(gameDoc, rawId, rawMigratedFrom, numPlayers);
  const difficulty = normalizeDifficulty(String(gameDoc?.settings?.difficulty || 'normal'));

  const sanitizedPlayers: Record<string, PublicResearchPlayer> = {};
  Object.keys(rawPlayers).forEach((key, idx) => {
    const playerObj = sanitizeResearchPlayer(key, idx, rawPlayers[key] || {}, id);
    sanitizedPlayers[playerObj.uid] = playerObj;
  });

  const createdAt = toIsoString(gameDoc?.createdAt);
  const updatedAt = toIsoString(gameDoc?.updatedAt || gameDoc?.createdAt);
  const mechanicsVersion = resolveMechanicsVersion(
    gameDoc?.mechanicsVersion,
    gameDoc?.createdAt ? createdAt : undefined,
  );
  const engagement = resolveResearchEngagement(gameDoc);

  return {
    id,
    name: 'Anonymized Game',
    status: 'finished',
    currentRoundNumber: Math.min(100, Math.max(0, Number(gameDoc?.currentRoundNumber || 0))),
    settings: {
      length: Math.min(100, Math.max(1, Number(gameDoc?.settings?.length || numRounds))),
      difficulty,
      playerLabel: String(gameDoc?.settings?.playerLabel || 'Player').substring(0, 50),
    },
    config: {
      numPlayers,
      numRounds,
      numAi,
      advancedPricingEnabled: !!gameDoc?.config?.advancedPricingEnabled,
    },
    sourceType,
    mechanicsVersion,
    createdAt,
    updatedAt,
    players: sanitizedPlayers,
    engagement,
    isLowEngagement: engagement.isLowEngagement,
  };
}

export function isPredominantlyOrganicGame(game: PublicResearchGame): boolean {
  let humanDecisionCount = 0;
  let organicDecisionCount = 0;

  const humanPlayers = Object.values(game.players || {}).filter((p) => !p.isAi);
  for (const player of humanPlayers) {
    for (const round of player.history || []) {
      if (!round || round.number <= 0 || !round.decision) continue;
      humanDecisionCount += 1;
      if (round.decision.organic) organicDecisionCount += 1;
    }
  }

  return humanDecisionCount > 0 && organicDecisionCount / humanDecisionCount >= 0.5;
}

interface SummaryAccumulator {
  difficultyBreakdown: { easy: number; normal: number; hard: number };
  sourceBreakdown: { local: number; cloud: number };
  versionBreakdown: Record<string, number>;
  cropCounts: Record<string, number>;
  totalHumanPlayers: number;
  totalAiPlayers: number;
  totalRoundsPlayed: number;
  sumHumanCapital: number;
  sumHumanSoil: number;
  sumHumanNutrition: number;
  sumHumanSustainability: number;
  totalHumanRoundDecisions: number;
  organicRoundDecisions: number;
  fertilizerRoundDecisions: number;
  pesticideRoundDecisions: number;
  organismsRoundDecisions: number;
  totalParcelDecisions: number;
}

function accumulateHumanHistoryDecision(acc: SummaryAccumulator, h: any): void {
  if (!h || Number(h.number || 0) <= 0 || !h.decision) return;
  acc.totalHumanRoundDecisions += 1;
  if (h.decision.organic) acc.organicRoundDecisions += 1;
  if (h.decision.fertilizer) acc.fertilizerRoundDecisions += 1;
  if (h.decision.pesticide) acc.pesticideRoundDecisions += 1;
  if (h.decision.organisms) acc.organismsRoundDecisions += 1;

  for (const crop of Object.values(h.decision.parcels || {})) {
    const cropKey = String(crop || 'Fallow');
    acc.cropCounts[cropKey] = (acc.cropCounts[cropKey] || 0) + 1;
    acc.totalParcelDecisions += 1;
  }
}

function accumulatePlayerIntoSummary(acc: SummaryAccumulator, p: PublicResearchPlayer): void {
  if (p.isAi) {
    acc.totalAiPlayers += 1;
    return;
  }
  acc.totalHumanPlayers += 1;
  acc.sumHumanCapital += Number(p.capital || 0);
  acc.sumHumanSoil += Number(p.avgSoil || 0);
  acc.sumHumanNutrition += Number(p.avgNutrition || 0);
  acc.sumHumanSustainability += Number(
    typeof p.sustainabilityScore === 'number'
      ? p.sustainabilityScore
      : GameEngine.calculateSustainabilityScore(Number(p.capital || 0), Number(p.avgSoil || 0)),
  );
  for (const h of p.history || []) {
    accumulateHumanHistoryDecision(acc, h);
  }
}

function accumulateGameIntoSummary(acc: SummaryAccumulator, g: PublicResearchGame): number {
  const diff = g.settings?.difficulty || 'normal';
  const validDiff = diff === 'easy' || diff === 'normal' || diff === 'hard' ? diff : 'normal';
  acc.difficultyBreakdown[validDiff] += 1;
  acc.sourceBreakdown[g.sourceType === 'cloud' ? 'cloud' : 'local'] += 1;
  const versionKey = `v${g.mechanicsVersion || CURRENT_MECHANICS_VERSION}`;
  acc.versionBreakdown[versionKey] = (acc.versionBreakdown[versionKey] || 0) + 1;
  acc.totalRoundsPlayed += Number(g.currentRoundNumber || 0);

  for (const p of Object.values(g.players || {})) {
    accumulatePlayerIntoSummary(acc, p);
  }
  return g.isLowEngagement ? 1 : 0;
}

export function computeResearchSummary(games: PublicResearchGame[]): PublicResearchSummary {
  const cropCounts: Record<string, number> = {};
  Object.keys(GAME_CONSTANTS.CROPS).forEach((crop) => {
    cropCounts[crop] = 0;
  });

  const acc: SummaryAccumulator = {
    difficultyBreakdown: { easy: 0, normal: 0, hard: 0 },
    sourceBreakdown: { local: 0, cloud: 0 },
    versionBreakdown: {},
    cropCounts,
    totalHumanPlayers: 0,
    totalAiPlayers: 0,
    totalRoundsPlayed: 0,
    sumHumanCapital: 0,
    sumHumanSoil: 0,
    sumHumanNutrition: 0,
    sumHumanSustainability: 0,
    totalHumanRoundDecisions: 0,
    organicRoundDecisions: 0,
    fertilizerRoundDecisions: 0,
    pesticideRoundDecisions: 0,
    organismsRoundDecisions: 0,
    totalParcelDecisions: 0,
  };

  let lowEngagementGames = 0;
  for (const g of games) {
    lowEngagementGames += accumulateGameIntoSummary(acc, g);
  }

  const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);
  const avg = (sum: number, den: number, decimals = 1) => {
    if (den <= 0) return 0;
    const factor = 10 ** decimals;
    return Math.round((sum / den) * factor) / factor;
  };

  const cropShares: Record<string, number> = {};
  for (const [crop, count] of Object.entries(acc.cropCounts)) {
    cropShares[crop] = pct(count, acc.totalParcelDecisions);
  }

  return {
    totalGames: games.length,
    totalHumanPlayers: acc.totalHumanPlayers,
    totalAiPlayers: acc.totalAiPlayers,
    totalRoundsPlayed: acc.totalRoundsPlayed,
    avgFinalCapital: avg(acc.sumHumanCapital, acc.totalHumanPlayers, 0),
    avgFinalSoil: avg(acc.sumHumanSoil, acc.totalHumanPlayers, 1),
    avgFinalNutrition: avg(acc.sumHumanNutrition, acc.totalHumanPlayers, 1),
    avgSustainabilityScore: avg(acc.sumHumanSustainability, acc.totalHumanPlayers, 1),
    organicDecisionShare: pct(acc.organicRoundDecisions, acc.totalHumanRoundDecisions),
    fertilizerDecisionShare: pct(acc.fertilizerRoundDecisions, acc.totalHumanRoundDecisions),
    pesticideDecisionShare: pct(acc.pesticideRoundDecisions, acc.totalHumanRoundDecisions),
    organismsDecisionShare: pct(acc.organismsRoundDecisions, acc.totalHumanRoundDecisions),
    cropShares,
    difficultyBreakdown: acc.difficultyBreakdown,
    sourceBreakdown: acc.sourceBreakdown,
    versionBreakdown: acc.versionBreakdown,
    lowEngagementGames,
  };
}

async function fetchLatestSystemInsight(db: admin.firestore.Firestore): Promise<any> {
  try {
    const insightCollection = db.collection('system_insights');
    if (!insightCollection || typeof insightCollection.orderBy !== 'function') return null;
    const insightSnap = await insightCollection.orderBy('createdAt', 'desc').limit(1).get();
    if (!insightSnap || insightSnap.empty || !insightSnap.docs?.length) return null;
    const d = insightSnap.docs[0].data() || {};
    return {
      strategies: Array.isArray(d.strategies) ? d.strategies : [],
      balancingReport: d.balancingReport || null,
      gameCount: Number(d.gameCount || 0),
      createdAt: toIsoString(d.createdAt),
    };
  } catch {
    return null;
  }
}

export async function buildPublicResearchDataset(
  db: admin.firestore.Firestore,
  options: PublicResearchDatasetOptions = {},
) {
  const page = Math.max(1, Number(options.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(options.pageSize || 20)));
  const maxSampleSize = Math.min(500, Math.max(pageSize, Number(options.maxSampleSize || 200)));

  const gamesQuery = db.collection('research_games').orderBy('updatedAt', 'desc').limit(maxSampleSize);
  const gamesSnap = await gamesQuery.get();

  const allSanitized: PublicResearchGame[] = (gamesSnap.docs || []).map((doc) => {
    const raw = doc.data() || {};
    return sanitizeResearchGameForPublic({ id: doc.id || raw.id, ...raw });
  });

  const filtered = allSanitized.filter(
    (g) =>
      (!options.difficulty || g.settings.difficulty === options.difficulty) &&
      (!options.sourceType || g.sourceType === options.sourceType) &&
      (!options.organicOnly || isPredominantlyOrganicGame(g)) &&
      (!options.mechanicsVersion || g.mechanicsVersion === options.mechanicsVersion) &&
      (!options.excludeLowEngagement || !g.isLowEngagement),
  );

  const summary = computeResearchSummary(filtered);
  const offset = (page - 1) * pageSize;
  const pagedGames = filtered.slice(offset, offset + pageSize);
  const latestInsight = await fetchLatestSystemInsight(db);

  return {
    games: pagedGames,
    total: filtered.length,
    pagination: {
      page,
      pageSize,
      total: filtered.length,
      totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    },
    summary,
    latestInsight,
  };
}

export async function getPublicResearchGameWithRounds(
  db: admin.firestore.Firestore,
  gameId: string,
  includeRounds = true,
): Promise<{ game: PublicResearchGame; rounds: any[] } | null> {
  const cleanId = String(gameId || '').trim();
  if (!cleanId) return null;

  let gameRef = db.collection('research_games').doc(cleanId);
  let gameSnap = await gameRef.get();

  if (!gameSnap.exists && !cleanId.startsWith('research_')) {
    gameRef = db.collection('research_games').doc(`research_${cleanId}`);
    gameSnap = await gameRef.get();
  }

  if (!gameSnap.exists) return null;

  const rawGame = gameSnap.data() || {};
  const game = sanitizeResearchGameForPublic({ id: gameSnap.id || rawGame.id || cleanId, ...rawGame });

  let rounds: any[] = [];
  if (includeRounds && typeof gameRef.collection === 'function') {
    const roundsSnap = await gameRef.collection('rounds').get();
    rounds = (roundsSnap.docs || [])
      .map((doc) => {
        const d = doc.data() || {};
        return {
          number: Number(d.number ?? 0),
          events: d.events
            ? {
                weather: String(d.events.weather || 'Normal'),
                vermin: Array.isArray(d.events.vermin) ? d.events.vermin : [],
              }
            : { weather: 'Normal', vermin: [] },
          playerData: d.playerData || {},
        };
      })
      .sort((a, b) => a.number - b.number);
  }

  return { game, rounds };
}

function escapeCsvField(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const CSV_COLUMNS = [
  'gameId',
  'mechanicsVersion',
  'sourceType',
  'difficulty',
  'totalRounds',
  'playerUid',
  'displayName',
  'isAi',
  'roundNumber',
  'organic',
  'fertilizer',
  'pesticide',
  'organisms',
  'profit',
  'capital',
  'income',
  'subsidies',
  'expensesTotal',
  'avgSoil',
  'avgNutrition',
  'weather',
  'vermin',
  'wheatParcels',
  'cornParcels',
  'potatoParcels',
  'beetParcels',
  'barleyParcels',
  'oatParcels',
  'ryeParcels',
  'fieldbeanParcels',
  'rapeseedParcels',
  'peaParcels',
  'grassParcels',
  'fallowParcels',
  'is_low_engagement',
  'parcel_change_rounds',
  'total_changed_slots',
] as const;

function countParcelsByCrop(parcels: Record<string, unknown>): Record<string, number> {
  const cropCounts: Record<string, number> = {
    Wheat: 0,
    Corn: 0,
    Potato: 0,
    Beet: 0,
    Barley: 0,
    Oat: 0,
    Rye: 0,
    Fieldbean: 0,
    Rapeseed: 0,
    Pea: 0,
    Grass: 0,
    Fallow: 0,
  };

  for (const crop of Object.values(parcels)) {
    const c = String(crop || 'Fallow');
    cropCounts[c] = (cropCounts[c] || 0) + 1;
  }
  return cropCounts;
}

function formatHistoryEntryCsvRow(
  game: PublicResearchGame,
  player: PublicResearchPlayer,
  h: any,
  engagement: ResearchEngagementMetrics,
): string {
  const cropCounts = countParcelsByCrop(h?.decision?.parcels || {});
  const verminList = Array.isArray(h?.result?.events?.vermin) ? h.result.events.vermin.join(';') : '';
  const decision = h?.decision;
  const result = h?.result;

  const rowValues = [
    game.id,
    game.mechanicsVersion || CURRENT_MECHANICS_VERSION,
    game.sourceType,
    game.settings?.difficulty || 'normal',
    game.currentRoundNumber,
    player.uid,
    player.displayName,
    player.isAi,
    Number(h?.number ?? 0),
    Boolean(decision?.organic),
    Boolean(decision?.fertilizer),
    Boolean(decision?.pesticide),
    Boolean(decision?.organisms),
    Number(result?.profit ?? 0),
    Number(result?.capital ?? player.capital ?? 0),
    Number(result?.income ?? 0),
    Number(result?.subsidies ?? 0),
    Number(result?.expenses?.total ?? 0),
    Number(h?.avgSoil ?? 0),
    Number(h?.avgNutrition ?? 0),
    String(result?.events?.weather || 'Normal'),
    verminList,
    cropCounts.Wheat,
    cropCounts.Corn,
    cropCounts.Potato,
    cropCounts.Beet,
    cropCounts.Barley,
    cropCounts.Oat,
    cropCounts.Rye,
    cropCounts.Fieldbean,
    cropCounts.Rapeseed,
    cropCounts.Pea,
    cropCounts.Grass,
    cropCounts.Fallow,
    Boolean(engagement.isLowEngagement),
    Number(engagement.parcelChangeRounds ?? 0),
    Number(engagement.totalChangedSlots ?? 0),
  ];

  return rowValues.map(escapeCsvField).join(',');
}

export function formatResearchGamesAsCsv(rawGames: any[]): string {
  const lines: string[] = [CSV_COLUMNS.join(',')];

  for (const rawGame of rawGames || []) {
    const game = rawGame?.sourceType ? (rawGame as PublicResearchGame) : sanitizeResearchGameForPublic(rawGame);
    const engagement = resolveResearchEngagement(game);
    for (const player of Object.values(game.players || {})) {
      const sortedHistory = [...(player.history || [])].sort((a, b) => Number(a.number || 0) - Number(b.number || 0));
      for (const h of sortedHistory) {
        lines.push(formatHistoryEntryCsvRow(game, player, h, engagement));
      }
    }
  }

  return lines.join('\n');
}

export const MCP_TOOLS = [
  {
    name: 'get_research_summary',
    description:
      'Returns aggregated telemetry statistics, crop share percentages, organic/conventional input shares, and latest AI strategy clusters across all anonymized SOIL games.',
    inputSchema: {
      type: 'object',
      properties: {
        difficulty: {
          type: 'string',
          enum: ['easy', 'normal', 'hard'],
          description: 'Optional filter by game difficulty.',
        },
        sourceType: {
          type: 'string',
          enum: ['local', 'cloud'],
          description: 'Optional filter by game origin (local single-player vs. cloud multiplayer).',
        },
        organicOnly: {
          type: 'boolean',
          description: 'If true, only include games where human players farmed organically in >=50% of rounds.',
        },
        mechanicsVersion: {
          type: 'integer',
          description: 'Optional filter by game mechanics major version (e.g. 2 or 3).',
        },
        excludeLowEngagement: {
          type: 'boolean',
          description: 'If true, excludes games flagged as low-engagement (minimal parcel changes across rounds).',
        },
      },
    },
  },
  {
    name: 'list_research_games',
    description:
      'Lists anonymized finished SOIL games with summary player outcomes and optional filters for difficulty, sourceType, organic farming, mechanicsVersion, and low-engagement exclusion.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'number',
          description: 'Maximum number of games to return (1-100, default 20).',
        },
        offset: {
          type: 'number',
          description: 'Zero-based pagination offset (default 0).',
        },
        difficulty: {
          type: 'string',
          enum: ['easy', 'normal', 'hard'],
        },
        sourceType: {
          type: 'string',
          enum: ['local', 'cloud'],
        },
        organicOnly: {
          type: 'boolean',
        },
        mechanicsVersion: {
          type: 'integer',
          description: 'Optional filter by game mechanics major version (e.g. 2 or 3).',
        },
        excludeLowEngagement: {
          type: 'boolean',
          description: 'If true, excludes games flagged as low-engagement (minimal parcel changes across rounds).',
        },
      },
    },
  },
  {
    name: 'get_research_game_trajectory',
    description:
      'Returns full round-by-round decisions, yields, soil/nutrition trajectories, and parcel snapshots for a specific anonymized research gameId.',
    inputSchema: {
      type: 'object',
      properties: {
        gameId: {
          type: 'string',
          description: 'The anonymized game ID (e.g. "research_local-123").',
        },
      },
      required: ['gameId'],
    },
  },
  {
    name: 'get_game_constants_and_sources',
    description:
      'Returns SOIL scientific agronomic simulation constants (crop parameters, soil/nutrition formulas, weather/vermin effects, subsidies, and regional contracts).',
    inputSchema: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: ['all', 'crops', 'soil', 'nutrition', 'weather', 'vermin', 'contracts'],
          description: 'Optional section of GAME_CONSTANTS to retrieve (default: "all").',
        },
      },
    },
  },
  {
    name: 'list_mechanics_versions',
    description:
      'Lists all SOIL game mechanics major versions, their release metadata, specification availability, and version changelog.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_mechanics_spec',
    description:
      'Returns the complete declarative specification (scaling, constants, contracts, and subsystem rules) for a specific SOIL mechanics major version (defaults to current version).',
    inputSchema: {
      type: 'object',
      properties: {
        version: {
          type: 'integer',
          description: 'Optional mechanics major version number (defaults to current version).',
        },
      },
    },
  },
  {
    name: 'compare_mechanics_versions',
    description:
      'Programmatically diffs two SOIL mechanics major versions across scaling, constants, contracts, and subsystem rules, including numeric deltas and percentage changes.',
    inputSchema: {
      type: 'object',
      properties: {
        fromVersion: {
          type: 'integer',
          description: 'Baseline mechanics major version number.',
        },
        toVersion: {
          type: 'integer',
          description: 'Target mechanics major version number.',
        },
      },
      required: ['fromVersion', 'toVersion'],
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: 'soil://research/summary',
    name: 'SOIL Public Research Summary',
    description:
      'Aggregated telemetry metrics, crop distribution, and AI strategy clusters across anonymized SOIL games.',
    mimeType: 'application/json',
  },
  {
    uri: 'soil://research/constants',
    name: 'SOIL Agronomic Simulation Constants',
    description:
      'Complete scientific simulation parameters, crop yields, soil/nutrition dynamics, and regional contracts.',
    mimeType: 'application/json',
  },
  {
    uri: 'soil://research/mechanics/versions',
    name: 'SOIL Mechanics Versions & Changelog',
    description: 'Overview of all SOIL mechanics major versions, specification availability, and changelog entries.',
    mimeType: 'application/json',
  },
  {
    uri: 'soil://research/mechanics/current',
    name: 'SOIL Current Mechanics Specification',
    description:
      'Complete declarative specification for the active SOIL mechanics major version (scaling, constants, contracts, rules).',
    mimeType: 'application/json',
  },
];

export function getMcpServerMetadata() {
  return {
    name: 'soil-research-mcp',
    version: '1.0.0',
    protocolVersion: '2024-11-05',
    description:
      'Public read-only Model Context Protocol (MCP) server for anonymized SOIL agricultural simulation research data.',
    capabilities: {
      tools: { listChanged: false },
      resources: { subscribe: false, listChanged: false },
    },
    tools: MCP_TOOLS,
    resources: MCP_RESOURCES,
  };
}

function buildMcpTextResult(id: any, payload: unknown, isError = false): any {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result: {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      isError,
    },
  };
}

async function handleTrajectoryToolCall(db: admin.firestore.Firestore, id: any, args: any): Promise<any> {
  const gameId = String(args.gameId || '').trim();
  if (!gameId) {
    return buildMcpTextResult(id, { error: 'Missing required argument: gameId' }, true);
  }
  const data = await getPublicResearchGameWithRounds(db, gameId, true);
  if (!data) {
    return buildMcpTextResult(id, { error: `Research game not found: ${gameId}` }, true);
  }
  return buildMcpTextResult(id, data, false);
}

function handleConstantsToolCall(id: any, args: any): any {
  const section = String(args.section || 'all');
  const sectionMap: Record<string, any> = {
    crops: { crops: GAME_CONSTANTS.CROPS },
    soil: { soil: GAME_CONSTANTS.SOIL },
    nutrition: { nutrition: GAME_CONSTANTS.NUTRITION },
    weather: { weatherEffects: GAME_CONSTANTS.WEATHER_EFFECTS },
    vermin: { verminEffects: GAME_CONSTANTS.VERMIN_EFFECTS, pestIntensity: GAME_CONSTANTS.PEST_INTENSITY },
    contracts: { contracts: CONTRACT_DEFINITIONS },
  };
  const payload = sectionMap[section] || {
    constants: GAME_CONSTANTS,
    contracts: CONTRACT_DEFINITIONS,
    stickers: STICKER_DEFINITIONS,
  };
  return buildMcpTextResult(id, payload, false);
}

function parsePositiveVersionParam(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined;
}

function handleMechanicsSpecToolCall(id: any, args: any): any {
  const hasVersionArg = args.version !== undefined && args.version !== null && args.version !== '';
  const version = hasVersionArg ? parsePositiveVersionParam(args.version) : CURRENT_MECHANICS_VERSION;
  if (version === undefined) {
    return buildMcpTextResult(id, { error: 'Invalid version argument: expected a positive integer.' }, true);
  }
  const spec = getMechanicsSpec(version);
  if (!spec) {
    return buildMcpTextResult(id, { error: `Mechanics specification not found for version: v${version}` }, true);
  }
  return buildMcpTextResult(id, spec, false);
}

function handleCompareMechanicsToolCall(id: any, args: any): any {
  const fromVersion = parsePositiveVersionParam(args.fromVersion);
  const toVersion = parsePositiveVersionParam(args.toVersion);
  if (fromVersion === undefined || toVersion === undefined) {
    return buildMcpTextResult(
      id,
      { error: 'Both "fromVersion" and "toVersion" positive integer arguments are required.' },
      true,
    );
  }
  const diff = compareMechanicsVersions(fromVersion, toVersion);
  if (!diff) {
    return buildMcpTextResult(
      id,
      { error: `Mechanics specification not available for comparison: v${fromVersion} -> v${toVersion}` },
      true,
    );
  }
  return buildMcpTextResult(id, diff, false);
}

async function executeMcpToolCall(db: admin.firestore.Firestore, id: any, params: any): Promise<any> {
  const toolName = String(params?.name || '');
  const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
  const mechanicsVersion = parsePositiveVersionParam(args.mechanicsVersion);

  if (toolName === 'get_research_summary') {
    const dataset = await buildPublicResearchDataset(db, {
      page: 1,
      pageSize: 10,
      difficulty: args.difficulty,
      sourceType: args.sourceType,
      organicOnly: !!args.organicOnly,
      mechanicsVersion,
      excludeLowEngagement: !!args.excludeLowEngagement,
    });
    return buildMcpTextResult(id, { summary: dataset.summary, latestInsight: dataset.latestInsight });
  }

  if (toolName === 'list_research_games') {
    const limit = Math.min(100, Math.max(1, Number(args.limit || 20)));
    const offset = Math.max(0, Number(args.offset || 0));
    const page = Math.floor(offset / limit) + 1;
    const dataset = await buildPublicResearchDataset(db, {
      page,
      pageSize: limit,
      difficulty: args.difficulty,
      sourceType: args.sourceType,
      organicOnly: !!args.organicOnly,
      mechanicsVersion,
      excludeLowEngagement: !!args.excludeLowEngagement,
    });
    return buildMcpTextResult(id, { total: dataset.total, limit, offset, games: dataset.games });
  }

  if (toolName === 'get_research_game_trajectory') {
    return await handleTrajectoryToolCall(db, id, args);
  }

  if (toolName === 'get_game_constants_and_sources') {
    return handleConstantsToolCall(id, args);
  }

  if (toolName === 'list_mechanics_versions') {
    return buildMcpTextResult(id, listMechanicsVersions(), false);
  }

  if (toolName === 'get_mechanics_spec') {
    return handleMechanicsSpecToolCall(id, args);
  }

  if (toolName === 'compare_mechanics_versions') {
    return handleCompareMechanicsToolCall(id, args);
  }

  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code: -32601, message: `Unknown tool: ${toolName}` },
  };
}

function buildMcpJsonResourceResult(id: any, uri: string, payload: unknown): any {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result: {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify(payload, null, 2),
        },
      ],
    },
  };
}

async function executeMcpResourceRead(db: admin.firestore.Firestore, id: any, params: any): Promise<any> {
  const uri = String(params?.uri || '');
  if (uri === 'soil://research/summary') {
    const dataset = await buildPublicResearchDataset(db, { page: 1, pageSize: 10 });
    return buildMcpJsonResourceResult(id, uri, { summary: dataset.summary, latestInsight: dataset.latestInsight });
  }
  if (uri === 'soil://research/constants') {
    return buildMcpJsonResourceResult(id, uri, { constants: GAME_CONSTANTS, contracts: CONTRACT_DEFINITIONS });
  }
  if (uri === 'soil://research/mechanics/versions') {
    return buildMcpJsonResourceResult(id, uri, listMechanicsVersions());
  }
  if (uri === 'soil://research/mechanics/current') {
    return buildMcpJsonResourceResult(id, uri, getMechanicsSpec());
  }
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code: -32602, message: `Unknown resource URI: ${uri}` },
  };
}

function buildMcpInitializeResult(id: any, params: any): any {
  const requestedVersion = String(params?.protocolVersion || '2024-11-05');
  const protocolVersion = requestedVersion === '2025-03-26' ? '2025-03-26' : '2024-11-05';
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result: {
      protocolVersion,
      capabilities: {
        tools: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
      },
      serverInfo: {
        name: 'soil-research-mcp',
        version: '1.0.0',
      },
    },
  };
}

export async function executeMcpSingleRequest(db: admin.firestore.Firestore, rpc: any): Promise<any | null> {
  if (!rpc || typeof rpc !== 'object' || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: rpc?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 Request' },
    };
  }

  const { id, method, params = {} } = rpc;
  if (method.startsWith('notifications/')) {
    return null;
  }

  try {
    switch (method) {
      case 'initialize':
        return buildMcpInitializeResult(id, params);
      case 'ping':
        return { jsonrpc: '2.0', id: id ?? null, result: {} };
      case 'tools/list':
        return { jsonrpc: '2.0', id: id ?? null, result: { tools: MCP_TOOLS } };
      case 'tools/call':
        return await executeMcpToolCall(db, id, params);
      case 'resources/list':
        return { jsonrpc: '2.0', id: id ?? null, result: { resources: MCP_RESOURCES } };
      case 'resources/read':
        return await executeMcpResourceRead(db, id, params);
      default:
        return id === undefined
          ? null
          : {
              jsonrpc: '2.0',
              id: id ?? null,
              error: { code: -32601, message: `Method not found: ${method}` },
            };
    }
  } catch (err: any) {
    return {
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code: -32603, message: err?.message || 'Internal MCP server error' },
    };
  }
}

export async function processMcpJsonRpc(db: admin.firestore.Firestore, body: any): Promise<any | null> {
  if (Array.isArray(body)) {
    if (body.length === 0) {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Empty JSON-RPC batch' },
      };
    }
    const results = await Promise.all(body.map((item) => executeMcpSingleRequest(db, item)));
    const filtered = results.filter((r) => r !== null);
    return filtered.length > 0 ? filtered : null;
  }
  return await executeMcpSingleRequest(db, body);
}

function extractClientIp(req: any): string {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return String(req?.ip || req?.socket?.remoteAddress || 'unknown');
}

function parseResearchFilterQuery(query: any): {
  difficulty?: 'easy' | 'normal' | 'hard';
  sourceType?: 'local' | 'cloud';
  organicOnly: boolean;
  mechanicsVersion?: number;
  excludeLowEngagement: boolean;
} {
  const rawDiff = String(query.difficulty || '');
  const difficulty =
    rawDiff === 'easy' || rawDiff === 'normal' || rawDiff === 'hard'
      ? (rawDiff as 'easy' | 'normal' | 'hard')
      : undefined;
  const rawSource = String(query.sourceType || '');
  const sourceType = rawSource === 'local' || rawSource === 'cloud' ? (rawSource as 'local' | 'cloud') : undefined;
  const organicOnly = query.organicOnly === 'true' || query.organicOnly === '1' || query.organicOnly === true;
  const mechanicsVersion = parsePositiveVersionParam(query.mechanicsVersion);
  const excludeLowEngagement =
    query.excludeLowEngagement === 'true' || query.excludeLowEngagement === '1' || query.excludeLowEngagement === true;
  return { difficulty, sourceType, organicOnly, mechanicsVersion, excludeLowEngagement };
}

function handleMechanicsResourceQuery(query: any, res: any): boolean {
  const resource = String(query.resource || '')
    .trim()
    .toLowerCase();

  if (resource === 'mechanics') {
    const hasVersion = query.version !== undefined && String(query.version).trim() !== '';
    if (!hasVersion) {
      res.status(200).json(listMechanicsVersions());
      return true;
    }
    const version = parsePositiveVersionParam(query.version);
    if (version === undefined) {
      res.status(400).json({ error: 'Invalid "version" parameter: expected a positive integer.' });
      return true;
    }
    const spec = getMechanicsSpec(version);
    if (!spec) {
      res.status(404).json({ error: `Mechanics specification not found for version: v${version}` });
      return true;
    }
    res.status(200).json(spec);
    return true;
  }

  if (resource === 'mechanics-diff') {
    const fromVersion = parsePositiveVersionParam(query.from);
    const toVersion = parsePositiveVersionParam(query.to);
    if (fromVersion === undefined || toVersion === undefined) {
      res.status(400).json({ error: 'Both "from" and "to" positive integer version parameters are required.' });
      return true;
    }
    const diff = compareMechanicsVersions(fromVersion, toVersion);
    if (!diff) {
      res
        .status(404)
        .json({ error: `Mechanics specification not available for comparison: v${fromVersion} -> v${toVersion}` });
      return true;
    }
    res.status(200).json(diff);
    return true;
  }

  return false;
}

function applyRateLimitHeaders(res: any, key: string): boolean {
  const rate = checkPublicRateLimit(key, 60, 60_000);
  if (typeof res.setHeader === 'function') {
    res.setHeader('X-RateLimit-Limit', '60');
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  }
  return rate.allowed;
}

async function executeResearchGetQuery(db: admin.firestore.Firestore, req: any, res: any): Promise<void> {
  const query = req.query || {};
  if (handleMechanicsResourceQuery(query, res)) {
    return;
  }

  const pathStr = String(req.path || req.url || '');
  const pathGameMatch = /\/games\/([^/?#]+)/.exec(pathStr);
  const gameId = String(query.gameId || pathGameMatch?.[1] || '').trim();

  if (gameId) {
    const includeRounds = query.includeRounds !== 'false' && query.includeRounds !== '0';
    const data = await getPublicResearchGameWithRounds(db, gameId, includeRounds);
    if (!data) {
      res.status(404).json({ error: `Research game not found: ${gameId}` });
      return;
    }
    res.status(200).json(data);
    return;
  }

  const { difficulty, sourceType, organicOnly, mechanicsVersion, excludeLowEngagement } =
    parseResearchFilterQuery(query);
  const isCsv = String(query.format || '').toLowerCase() === 'csv' || pathStr.endsWith('.csv');
  if (isCsv) {
    const dataset = await buildPublicResearchDataset(db, {
      page: 1,
      pageSize: 100,
      maxSampleSize: 200,
      difficulty,
      sourceType,
      organicOnly,
      mechanicsVersion,
      excludeLowEngagement,
    });
    const csv = formatResearchGamesAsCsv(dataset.games);
    if (typeof res.setHeader === 'function') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="soil-research-data.csv"');
    }
    res.status(200).send(csv);
    return;
  }

  const page = Math.max(1, Number(query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize || query.limit || 20)));
  const dataset = await buildPublicResearchDataset(db, {
    page,
    pageSize,
    difficulty,
    sourceType,
    organicOnly,
    mechanicsVersion,
    excludeLowEngagement,
  });

  res.status(200).json(dataset);
}

export async function handleResearchApiHttpRequest(db: admin.firestore.Firestore, req: any, res: any): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method Not Allowed. Only GET requests are supported.' });
    return;
  }

  if (!applyRateLimitHeaders(res, `api:${extractClientIp(req)}`)) {
    res.status(429).json({ error: 'Too Many Requests. Rate limit is 60 requests per minute.' });
    return;
  }

  if (typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'public, max-age=60');
  }

  try {
    await executeResearchGetQuery(db, req, res);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Internal Server Error' });
  }
}

export async function handleResearchMcpHttpRequest(db: admin.firestore.Firestore, req: any, res: any): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }

  const ip = extractClientIp(req);
  const rate = checkPublicRateLimit(`mcp:${ip}`, 60, 60_000);
  if (typeof res.setHeader === 'function') {
    res.setHeader('X-RateLimit-Limit', '60');
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  }
  if (!rate.allowed) {
    res.status(429).json({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32000, message: 'Rate limit exceeded (60 req/min)' },
    });
    return;
  }

  if (req.method === 'GET') {
    if (typeof res.setHeader === 'function') {
      res.setHeader('Cache-Control', 'public, max-age=60');
    }
    res.status(200).json(getMcpServerMetadata());
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Method Not Allowed. Use POST for JSON-RPC 2.0 or GET for metadata.' },
    });
    return;
  }

  let parsedBody = req.body;
  if (typeof parsedBody === 'string') {
    try {
      parsedBody = JSON.parse(parsedBody);
    } catch {
      res.status(400).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: Invalid JSON payload' },
      });
      return;
    }
  }

  const rpcResponse = await processMcpJsonRpc(db, parsedBody);
  if (rpcResponse === null) {
    res.status(202).send('');
    return;
  }

  res.status(200).json(rpcResponse);
}
