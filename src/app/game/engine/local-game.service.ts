import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, take } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { GAME_CONSTANTS } from '../../game-constants';
import { CURRENT_MECHANICS_VERSION } from '../../mechanics-registry';
import { getQuickGameRoundEventName, TelemetryService } from '../../shared/telemetry.service';
import type { Game, PlayerState, Round, RoundDecision, WeatherType } from '../../types';
import { AiAgent } from './ai-agent';
import { GameEngine } from './game-engine';

export interface LocalGameState {
  game: Game;
  playerState: PlayerState;
  lastRound?: Round;
  allRounds: Record<string, Round[]>; // playerUid -> Round[]
  deleteTelemetrySent?: boolean;
  telemetrySlot?: string;
}

export interface LocalCreateResponse {
  gameId: string;
  password?: string;
}

@Injectable({
  providedIn: 'root',
})
export class LocalGameService {
  private stateSubject = new BehaviorSubject<LocalGameState | null>(null);
  private auth = inject(AuthService);
  private telemetry = inject(TelemetryService);
  state$ = this.stateSubject.asObservable();

  get activeGameId(): string | null {
    return this.stateSubject.value?.game?.id ?? null;
  }

  constructor() {
    // biome-ignore lint/suspicious/noConsole: Debug mode
    console.log('LocalGameService initialized (Debug Mode)');
  }

  async createGame(name: string, config: any): Promise<LocalCreateResponse> {
    const gameId = `local-${Math.random().toString(36).substring(2, 11)}`;
    const numPlayers = parseInt(config.numPlayers, 10) || 1;
    const numAi = parseInt(config.numAi, 10) || 0;
    const numRounds = parseInt(config.numRounds, 10) || GAME_CONSTANTS.DEFAULT_ROUNDS;
    const difficulty = (config.difficulty || 'normal') as 'easy' | 'normal' | 'hard';

    // Get current user UID for hosting
    let currentUserUid = 'local-host';
    this.auth.user$.pipe(take(1)).subscribe((u) => {
      if (u) currentUserUid = u.uid;
    });

    const players: Record<string, PlayerState> = {};
    const allRounds: Record<string, Round[]> = {};
    const playerSecrets: Record<string, { password: string }> = {};
    const initialForecast = GameEngine.generateWeatherForecast(1, 'Normal', difficulty);

    for (let i = 1; i <= numPlayers; i++) {
      const pUid = `player-${gameId}-${i}`;
      const isAi = i > numPlayers - numAi;
      const pin = Math.floor(1000 + Math.random() * 9000).toString();
      playerSecrets[String(i)] = { password: pin };

      const initialParcels = GameEngine.createInitialParcels(difficulty, i - 1);
      const startSoil = Math.round(initialParcels.reduce((sum, p) => sum + p.soil, 0) / initialParcels.length);
      const startNutrition = Math.round(
        initialParcels.reduce((sum, p) => sum + p.nutrition, 0) / initialParcels.length,
      );
      const startScore = GameEngine.calculateSustainabilityScore(100000, startSoil);

      const round0: Round = {
        number: 0,
        parcelsSnapshot: initialParcels,
        avgSoil: startSoil,
        avgNutrition: startNutrition,
        nextWeather: 'Normal',
        weatherForecast: initialForecast,
        decision: { parcels: {} } as any,
        result: {
          profit: 0,
          capital: 100000,
          harvestSummary: {} as any,
          expenses: { seeds: 0, labor: 0, running: 0, investments: 0, overdraftInterest: 0, total: 0 },
          income: 0,
          subsidies: 0,
          contractBonus: 0,
          overdraftInterest: 0,
          sustainabilityScore: startScore,
          insolvent: false,
          unlockedStickers: [],
          marketPrices: {},
          events: { weather: 'Normal', vermin: [] },
          bioSiegel: false,
          machineRealLevel: 0,
        },
      };

      players[pUid] = {
        uid: pUid,
        displayName: `${config.playerLabel || 'Team'} ${i}`,
        isAi: isAi,
        aiLevel: isAi ? config.aiLevel || 'middle' : undefined,
        playerNumber: i,
        capital: 100000,
        currentRound: 0,
        history: [{ ...round0, parcelsSnapshot: [] }], // Lightweight history
        avgSoil: startSoil,
        avgNutrition: startNutrition,
        sustainabilityScore: startScore,
        insolvent: false,
        unlockedStickers: [],
      };

      allRounds[pUid] = [round0];
    }

    const isTestEnv =
      typeof window !== 'undefined' &&
      (window.localStorage?.getItem('soil_test_mode') === 'true' || !!(window as any).Cypress);

    const seed =
      (config?.seed && String(config.seed).trim().toUpperCase().slice(0, 12)) ||
      Math.random().toString(36).substring(2, 8).toUpperCase();
    const enrichedConfig = { ...config, seed };

    const game: Game = {
      id: gameId,
      name: name,
      hostUid: currentUserUid,
      status: 'in_progress',
      currentRoundNumber: 0,
      settings: {
        length: numRounds,
        difficulty,
        playerLabel: config.playerLabel || 'Team',
      },
      config: isTestEnv ? { ...enrichedConfig, isTest: true } : enrichedConfig,
      players: players,
      playerSecrets: playerSecrets,
      mechanicsVersion: CURRENT_MECHANICS_VERSION,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    const state: LocalGameState = {
      game,
      playerState: players[`player-${gameId}-1`],
      lastRound: allRounds[`player-${gameId}-1`][0],
      allRounds,
    };

    this.saveToStorage(state);
    this.stateSubject.next(state);
    this.telemetry.trackEvent('quick_game_started');
    return { gameId, password: playerSecrets['1'].password };
  }

  async loadGame(gameId: string): Promise<LocalGameState | null> {
    const data = localStorage.getItem(`soil_game_${gameId}`);
    if (data) {
      const state: LocalGameState = JSON.parse(data);
      this.stateSubject.next(state);
      return state;
    }
    return null;
  }

  async saveDraft(gameId: string, decision: RoundDecision): Promise<void> {
    const state = this.stateSubject.value;
    if (!state || state.game.id !== gameId || state.game.status === 'finished') return;

    const playerUid = state.playerState.uid;
    state.game.players[playerUid].pendingDecisions = decision;
    state.playerState = state.game.players[playerUid];

    this.saveToStorage(state);
    this.stateSubject.next({ ...state });
  }

  private processAiDecisionsForRound(state: LocalGameState, currentRound: number): void {
    for (const uid of Object.keys(state.game.players)) {
      const p = state.game.players[uid];
      if (!p.isAi || (p.submittedRound !== undefined && p.submittedRound >= currentRound)) continue;

      const rounds = state.allRounds[uid];
      const lastRound = rounds && rounds.length > 0 ? rounds[rounds.length - 1] : undefined;
      const aiLevel = p.aiLevel || 'middle';
      try {
        p.pendingDecisions = AiAgent.makeDecision(aiLevel as any, lastRound, uid);
        p.submittedRound = currentRound;
      } catch (e) {
        console.error(`Error generating AI decision for ${uid}:`, e);
      }
    }
  }

  async submitDecision(gameId: string, decision: RoundDecision): Promise<void> {
    const state = this.stateSubject.value;
    if (!state || state.game.id !== gameId || state.game.status === 'finished') return;

    const currentRound = state.game.currentRoundNumber;
    const playerUid = state.playerState.uid;

    state.game.players[playerUid].pendingDecisions = decision;
    state.game.players[playerUid].submittedRound = currentRound;
    state.playerState = state.game.players[playerUid];

    this.processAiDecisionsForRound(state, currentRound);

    const allSubmitted = Object.values(state.game.players).every((p) => {
      const submitted = p.submittedRound === currentRound;
      if (!submitted) {
        console.warn(
          `Player ${p.uid} has not submitted. Current round: ${currentRound}, Player round: ${p.submittedRound}, Is AI: ${p.isAi}`,
        );
      }
      return submitted;
    });

    // biome-ignore lint/suspicious/noConsole: Debug mode
    console.log(`Round ${currentRound} submission status:`, { allSubmitted, players: Object.keys(state.game.players) });

    if (allSubmitted) {
      try {
        this.calculateNextRound(state);
      } catch (error) {
        console.error('Error calculating next round:', error);
        throw error;
      }
    }

    this.saveToStorage(state);
    this.stateSubject.next({ ...state });
  }

  private computeLocalAdvancedMarketPrices(
    state: LocalGameState,
    nextRoundNum: number,
    events: { weather: WeatherType; vermin: string[] },
    roundLimit: number,
    difficulty: 'easy' | 'normal' | 'hard',
    upcomingWeather: WeatherType,
  ): Record<string, { organic: number; conventional: number }> {
    const totalYields: Record<string, number> = {};
    for (const uid of Object.keys(state.game.players)) {
      const p = state.game.players[uid];
      const prevRound = state.allRounds[uid][state.game.currentRoundNumber];
      const tempRound = GameEngine.calculateRound(nextRoundNum, prevRound, p.pendingDecisions!, events, 0, roundLimit, {
        difficulty,
        nextWeather: upcomingWeather,
      });
      const harvest = tempRound.result?.harvestSummary || {};
      for (const [crop, amount] of Object.entries(harvest)) {
        totalYields[crop] = (totalYields[crop] || 0) + (amount as number);
      }
    }

    const marketPrices: Record<string, { organic: number; conventional: number }> = {};
    const numPlayers = Object.keys(state.game.players).length;
    for (const crop of Object.keys(GAME_CONSTANTS.CROPS)) {
      const cropConfig = GAME_CONSTANTS.CROPS[crop];
      if (!cropConfig || crop === 'Fallow' || crop === 'Grass') continue;

      const totalExpectedYield = cropConfig.baseYield * 40 * numPlayers;
      const actualYield = totalYields[crop] || 0;
      const rawFactor =
        totalExpectedYield > 0 && actualYield > 0 ? 1.0 + (1.0 - actualYield / totalExpectedYield) * 0.5 : 1.0;
      const priceFactor = Math.max(0.7, Math.min(1.3, rawFactor));

      marketPrices[crop] = {
        organic: Math.round(cropConfig.marketValue.organic * priceFactor * 10) / 10,
        conventional: Math.round(cropConfig.marketValue.conventional * priceFactor * 10) / 10,
      };
    }
    return marketPrices;
  }

  private calculateNextRound(state: LocalGameState) {
    // biome-ignore lint/suspicious/noConsole: Debug mode
    console.log('Calculating next round', state.game.currentRoundNumber + 1);
    const nextRoundNum = state.game.currentRoundNumber + 1;
    const roundLimit = state.game.settings?.length || GAME_CONSTANTS.DEFAULT_ROUNDS;
    const difficulty = state.game.settings?.difficulty || 'normal';

    const firstPlayerUid = Object.keys(state.game.players)[0];
    const prevRoundForWeather = firstPlayerUid
      ? state.allRounds[firstPlayerUid]?.[state.game.currentRoundNumber]
      : undefined;

    const seed = state.game.config?.seed;
    const events = GameEngine.rollRoundEvents(
      nextRoundNum,
      roundLimit,
      difficulty,
      prevRoundForWeather?.nextWeather,
      seed,
    );
    const upcomingWeather = GameEngine.rollWeather(nextRoundNum + 1, roundLimit, difficulty, undefined, seed);

    const marketPrices = state.game.config?.advancedPricingEnabled
      ? this.computeLocalAdvancedMarketPrices(state, nextRoundNum, events, roundLimit, difficulty, upcomingWeather)
      : undefined;

    for (const uid of Object.keys(state.game.players)) {
      const p = state.game.players[uid];
      const prevRound = state.allRounds[uid][state.game.currentRoundNumber];

      const newRound = GameEngine.calculateRound(
        nextRoundNum,
        prevRound,
        p.pendingDecisions!,
        events,
        p.capital,
        roundLimit,
        { marketPrices, difficulty, nextWeather: upcomingWeather },
      );

      state.allRounds[uid].push(newRound);

      p.capital = newRound.result!.capital;
      p.currentRound = nextRoundNum;
      p.avgSoil = newRound.avgSoil;
      p.avgNutrition = newRound.avgNutrition;
      p.sustainabilityScore = newRound.result?.sustainabilityScore;
      p.insolvent = newRound.result?.insolvent;
      const mergedStickers = new Set([...(p.unlockedStickers || []), ...(newRound.result?.unlockedStickers || [])]);
      p.unlockedStickers = Array.from(mergedStickers);
      p.history.push({ ...newRound, parcelsSnapshot: [] });
      p.pendingDecisions = undefined;
    }

    state.game.currentRoundNumber = nextRoundNum;
    if (nextRoundNum >= roundLimit) {
      state.game.status = 'finished';
    }
    state.game.updatedAt = new Date();
    state.playerState = state.game.players[state.playerState.uid];
    state.lastRound = state.allRounds[state.playerState.uid][nextRoundNum];

    if (state.game.id.startsWith('local-')) {
      this.emitLocalRoundTelemetry(state, nextRoundNum, roundLimit);
    }
  }

  private emitLocalRoundTelemetry(state: LocalGameState, nextRoundNum: number, roundLimit: number): void {
    const roundEvent = getQuickGameRoundEventName(nextRoundNum);
    if (roundEvent) {
      this.telemetry.trackEvent(roundEvent);
    }
    if (state.game.status === 'finished') {
      this.telemetry.trackEvent('quick_game_finished');
    }
    if (nextRoundNum >= 1) {
      this.telemetry.trackLocalSession({
        slot: this.ensureTelemetrySlot(state),
        currentRound: Math.min(nextRoundNum, roundLimit),
        roundLimit,
        status: state.game.status === 'finished' ? 'finished' : 'in_progress',
      });
    }
  }

  private emitLocalDeletedSessionTelemetry(gameId: string, state: LocalGameState | null, force: boolean): void {
    if (!gameId.startsWith('local-') || !state?.telemetrySlot) return;
    if ((state.game.currentRoundNumber || 0) < 1) return;
    if (!force && state.game.status !== 'in_progress') return;

    const roundLimit = state.game.settings?.length || state.game.config?.numRounds || GAME_CONSTANTS.DEFAULT_ROUNDS;
    this.telemetry.trackLocalSession({
      slot: state.telemetrySlot,
      currentRound: Math.min(state.game.currentRoundNumber, roundLimit),
      roundLimit,
      status: 'deleted',
    });
  }

  private ensureTelemetrySlot(state: LocalGameState): string {
    if (state.telemetrySlot && /^[a-f0-9]{12,32}$/.test(state.telemetrySlot)) {
      return state.telemetrySlot;
    }
    let slot = '';
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      slot = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    } else {
      for (let i = 0; i < 16; i++) {
        slot += Math.floor(Math.random() * 16).toString(16);
      }
    }
    state.telemetrySlot = slot;
    return slot;
  }

  private saveToStorage(state: LocalGameState) {
    localStorage.setItem(`soil_game_${state.game.id}`, JSON.stringify(state));
    // Also update games list
    const listData = localStorage.getItem('soil_local_games') || '[]';
    const list = JSON.parse(listData);
    if (!list.includes(state.game.id)) {
      list.push(state.game.id);
      localStorage.setItem('soil_local_games', JSON.stringify(list));
    }
  }

  async getLocalGames(): Promise<Game[]> {
    const listData = localStorage.getItem('soil_local_games') || '[]';
    const ids = JSON.parse(listData);
    const games: Game[] = [];
    for (const id of ids) {
      const data = localStorage.getItem(`soil_game_${id}`);
      if (data) {
        games.push(JSON.parse(data).game);
      }
    }
    return games;
  }

  async deleteGame(gameId: string, force = false, options?: { emitTelemetry?: boolean }): Promise<void> {
    const shouldEmitTelemetry = options?.emitTelemetry !== false;
    const data = localStorage.getItem(`soil_game_${gameId}`);
    const existingState: LocalGameState | null = data ? JSON.parse(data) : null;
    const emittedDeleteTelemetry =
      shouldEmitTelemetry &&
      existingState?.game.status === 'in_progress' &&
      (existingState.game.currentRoundNumber || 0) >= 1 &&
      !existingState.deleteTelemetrySent;

    if (emittedDeleteTelemetry) {
      this.telemetry.trackEvent('quick_game_deleted');
    }
    this.emitLocalDeletedSessionTelemetry(gameId, existingState, force);

    if (force) {
      localStorage.removeItem(`soil_game_${gameId}`);
      const listData = localStorage.getItem('soil_local_games') || '[]';
      const list = JSON.parse(listData).filter((id: string) => id !== gameId);
      localStorage.setItem('soil_local_games', JSON.stringify(list));
      if (this.stateSubject.value?.game?.id === gameId) {
        this.stateSubject.next(null);
      }
    } else if (existingState) {
      existingState.game.status = 'deleted';
      existingState.game.deletedAt = new Date();
      if (emittedDeleteTelemetry) {
        existingState.deleteTelemetrySent = true;
      }
      this.saveToStorage(existingState);
    }
  }

  async undeleteGame(gameId: string): Promise<void> {
    const data = localStorage.getItem(`soil_game_${gameId}`);
    if (data) {
      const state: LocalGameState = JSON.parse(data);
      state.game.status = 'finished'; // Or in_progress, but finished is safer if we don't know
      // Check if it was in_progress or finished
      // Actually, let's look at rounds to decide
      const isFinished =
        state.game.currentRoundNumber >= (state.game.config?.numRounds || GAME_CONSTANTS.DEFAULT_ROUNDS);
      state.game.status = isFinished ? 'finished' : 'in_progress';
      state.game.deletedAt = null;
      this.saveToStorage(state);
    }
  }
}
