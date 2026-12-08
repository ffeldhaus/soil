import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  type AfterViewInit,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  type OnInit,
  PLATFORM_ID,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { GameEngine } from '../game/engine/game-engine';
import { GameService } from '../game/game.service';
import { GAME_CONSTANTS } from '../game-constants';
import {
  CURRENT_MECHANICS_VERSION,
  compareMechanicsVersions,
  getMechanicsSpec,
  listMechanicsVersions,
} from '../mechanics-registry';
import { BackButtonComponent } from '../shared/back-button/back-button';
import { TelemetryService } from '../shared/telemetry.service';
import type { Game, MechanicsDiffResult, PlayerState, PublicResearchInsight, PublicResearchSummary } from '../types';

export interface CropShareRow {
  key: string;
  label: string;
  share: number;
}

@Component({
  selector: 'app-research',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, BackButtonComponent],
  templateUrl: './research.html',
  styleUrl: './research.scss',
})
export class ResearchComponent implements OnInit, AfterViewInit {
  private platformId = inject(PLATFORM_ID);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private gameService = inject(GameService);
  private telemetry = inject(TelemetryService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  scrollContainer = viewChild<ElementRef<HTMLElement>>('scrollContainer');

  isLoading = false;
  errorMessage = '';

  filterDifficulty: '' | 'easy' | 'normal' | 'hard' = '';
  filterSourceType: '' | 'local' | 'cloud' = '';
  filterOrganicOnly = false;
  filterMechanicsVersion = '';
  filterExcludeLowEngagement = false;

  researchGames: Game[] = [];
  totalGames = 0;
  summary: PublicResearchSummary | null = null;
  latestInsight: PublicResearchInsight | null = null;

  expandedGameIds = new Set<string>();
  copiedKey: string | null = null;

  readonly apiEndpoint = 'https://soil.app/api/research';
  readonly mcpEndpoint = 'https://soil.app/api/mcp';

  readonly currentMechanicsVersion = CURRENT_MECHANICS_VERSION;
  readonly mechanicsOverview = listMechanicsVersions();
  readonly currentMechanicsSpec = getMechanicsSpec(CURRENT_MECHANICS_VERSION)!;
  readonly fullSpecVersions = this.mechanicsOverview.versions.filter((v) => v.hasFullSpec);
  compareFromVersion = CURRENT_MECHANICS_VERSION;
  compareToVersion = CURRENT_MECHANICS_VERSION;

  readonly mechanicsSummaryRows = [
    {
      label: 'Betrieb & Zeitskalierung',
      value: `${this.currentMechanicsSpec.scaling.parcelsPerFarm} Parzellen · ${this.currentMechanicsSpec.scaling.startingCapital.toLocaleString('de-DE')} € Startkapital · Referenz ${this.currentMechanicsSpec.scaling.defaultRounds} Runden`,
    },
    {
      label: 'Boden & Nährstoffe',
      value: `Boden 0–300 (Start 100) · Nährstoffe 0–${GAME_CONSTANTS.NUTRITION.MAX} (Start 100) · Boden- & Nährstoffwirkung max. 1,2×`,
    },
    {
      label: 'Bio-Landbau & Ertrag',
      value: `Bio-Ertragsfaktor ${this.currentMechanicsSpec.constants.organicYieldFactor}× · Bio-Prämie ${GAME_CONSTANTS.SUBSIDIES.BIO} €/Parzelle · Kontrollgebühr ${GAME_CONSTANTS.EXPENSES.RUNNING.ORGANIC_CONTROL.toLocaleString('de-DE')} €/Jahr`,
    },
    {
      label: 'Förderung & Verträge',
      value: `Basis ${GAME_CONSTANTS.SUBSIDIES.BASE} €/Parzelle · Blühstreifen ${GAME_CONSTANTS.SUBSIDIES.GREEN_STRIP.toLocaleString('de-DE')} € (max. ${GAME_CONSTANTS.SUBSIDIES.GREEN_STRIP_MAX_PARCELS}) · ${this.currentMechanicsSpec.contracts.length} Regionalverträge`,
    },
    {
      label: 'Wetter & Schädlinge',
      value: `Runden 1–2 ruhig · Ab Runde 3 sechs Wetterlagen & ${Object.keys(GAME_CONSTANTS.VERMIN_EFFECTS).length} Schädlinge mit Diversitäts-Skalierung`,
    },
    {
      label: 'Zukunftsfähigkeit & Insolvenz',
      value: 'Score aus Kapital- & Bodenpunkten × Tragfähigkeitsfaktoren · Insolvenz < -50.000 € (Standard/Profi)',
    },
  ];

  readonly mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        'soil-research': {
          url: 'https://soil.app/api/mcp',
        },
      },
    },
    null,
    2,
  );

  readonly mcpTools = [
    {
      name: 'get_research_summary',
      args: 'difficulty?, sourceType?, organicOnly?, mechanicsVersion?, excludeLowEngagement?',
      description:
        'Aggregierte Kennzahlen, Versionsverteilung, Anbauverteilung, Betriebsmittelquoten und empirische Strategie-Cluster.',
    },
    {
      name: 'list_research_games',
      args: 'limit?, offset?, difficulty?, sourceType?, organicOnly?, mechanicsVersion?, excludeLowEngagement?',
      description: 'Paginierte Liste anonymisierter abgeschlossener Spiele inklusive Team-Ergebnissen und Version.',
    },
    {
      name: 'get_research_game_trajectory',
      args: 'gameId (erforderlich)',
      description:
        'Vollständiger Rundenverlauf eines anonymisierten Spiels (Entscheidungen, Erträge, Boden/Nährstoffe, Parzellen).',
    },
    {
      name: 'get_game_constants_and_sources',
      args: 'section? ("all" | "crops" | "soil" | "nutrition" | "weather" | "vermin" | "contracts")',
      description: 'Wissenschaftlich hinterlegte Simulationsparameter und agronomische Modellkonstanten von SOIL.',
    },
    {
      name: 'list_mechanics_versions',
      args: 'keine',
      description: 'Übersicht aller Spielmechanik-Hauptversionen, Spezifikationsstatus und Versions-Changelog.',
    },
    {
      name: 'get_mechanics_spec',
      args: 'version? (Standard: aktuelle Version)',
      description:
        'Vollständige deklarative Spezifikation (Skalierung, Konstanten, Verträge und 12 Regel-Teilsysteme) einer Version.',
    },
    {
      name: 'compare_mechanics_versions',
      args: 'fromVersion, toVersion (erforderlich)',
      description:
        'Programmatischer Diff zweier Spielmechanik-Versionen inklusive numerischer Deltas, Prozentänderungen und Changelog.',
    },
  ];

  private readonly cropLabels: Record<string, string> = {
    Wheat: 'Weizen',
    Potato: 'Kartoffel',
    Fieldbean: 'Ackerbohne',
    Pea: 'Erbse',
    Rapeseed: 'Raps',
    Beet: 'Zuckerrübe',
    Barley: 'Gerste',
    Rye: 'Roggen',
    Oat: 'Hafer',
    Corn: 'Mais',
    Grass: 'Tiere / Grünland',
    Fallow: 'Brachland',
  };

  ngOnInit() {
    if (isPlatformBrowser(this.platformId)) {
      this.loadDataset();
    }
  }

  ngAfterViewInit() {
    if (isPlatformBrowser(this.platformId)) {
      this.route.fragment.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((fragment) => {
        if (fragment) {
          this.scrollToFragment(fragment);
        } else {
          this.scrollContainer()?.nativeElement.scrollTo?.({ top: 0, behavior: 'smooth' });
        }
      });
    }
  }

  async loadDataset() {
    this.isLoading = true;
    this.errorMessage = '';
    this.cdr.detectChanges();

    try {
      const parsedVersion = this.filterMechanicsVersion ? Number(this.filterMechanicsVersion) : undefined;
      const res = await this.gameService.getResearchGames(1, 50, {
        difficulty: this.filterDifficulty || undefined,
        sourceType: this.filterSourceType || undefined,
        organicOnly: this.filterOrganicOnly || undefined,
        mechanicsVersion: parsedVersion && Number.isInteger(parsedVersion) ? parsedVersion : undefined,
        excludeLowEngagement: this.filterExcludeLowEngagement || undefined,
      });

      this.researchGames = res.games || [];
      this.totalGames = typeof res.total === 'number' ? res.total : this.researchGames.length;
      this.summary = res.summary || this.computeFallbackSummary(this.researchGames);
      this.latestInsight = res.latestInsight || null;

      if (this.researchGames.length > 0 && this.expandedGameIds.size === 0) {
        this.expandedGameIds.add(this.researchGames[0].id);
      }
    } catch (_err) {
      this.errorMessage = 'Forschungsdaten konnten derzeit nicht geladen werden.';
    } finally {
      this.isLoading = false;
      this.cdr.detectChanges();
    }
  }

  onFilterChange() {
    this.loadDataset();
  }

  resetFilters() {
    this.filterDifficulty = '';
    this.filterSourceType = '';
    this.filterOrganicOnly = false;
    this.filterMechanicsVersion = '';
    this.filterExcludeLowEngagement = false;
    this.loadDataset();
  }

  get apiCsvDownloadUrl(): string {
    const params = new URLSearchParams({ format: 'csv' });
    if (this.filterDifficulty) params.set('difficulty', this.filterDifficulty);
    if (this.filterSourceType) params.set('sourceType', this.filterSourceType);
    if (this.filterOrganicOnly) params.set('organicOnly', 'true');
    if (this.filterMechanicsVersion) params.set('mechanicsVersion', this.filterMechanicsVersion);
    if (this.filterExcludeLowEngagement) params.set('excludeLowEngagement', 'true');
    return `${this.apiEndpoint}?${params.toString()}`;
  }

  get apiJsonDownloadUrl(): string {
    const params = new URLSearchParams();
    if (this.filterDifficulty) params.set('difficulty', this.filterDifficulty);
    if (this.filterSourceType) params.set('sourceType', this.filterSourceType);
    if (this.filterOrganicOnly) params.set('organicOnly', 'true');
    if (this.filterMechanicsVersion) params.set('mechanicsVersion', this.filterMechanicsVersion);
    if (this.filterExcludeLowEngagement) params.set('excludeLowEngagement', 'true');
    const qs = params.toString();
    return qs ? `${this.apiEndpoint}?${qs}` : this.apiEndpoint;
  }

  getLowEngagementTooltip(game: Game): string {
    const eng = game.engagement;
    if (!eng) {
      return 'Wenig Interaktion im Spielverlauf erkannt';
    }
    const slotLabel = eng.totalChangedSlots === 1 ? 'geändertes Feld' : 'geänderte Felder';
    return `${eng.parcelChangeRounds} Parzellenwechsel, ${eng.totalChangedSlots} ${slotLabel}`;
  }

  get availableFilterVersions(): number[] {
    const set = new Set<number>(this.mechanicsOverview.versions.map((v) => v.version));
    for (const key of Object.keys(this.summary?.versionBreakdown || {})) {
      const parsed = Number(key.replace(/^v/i, ''));
      if (Number.isInteger(parsed) && parsed >= 1) {
        set.add(parsed);
      }
    }
    return Array.from(set).sort((a, b) => b - a);
  }

  get mechanicsDiff(): MechanicsDiffResult | null {
    return compareMechanicsVersions(Number(this.compareFromVersion), Number(this.compareToVersion));
  }

  get mechanicsDiffCurlSnippet(): string {
    return `curl -s "${this.apiEndpoint}?resource=mechanics-diff&from=${this.compareFromVersion}&to=${this.compareToVersion}"`;
  }

  get mechanicsDiffMcpSnippet(): string {
    return JSON.stringify(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'compare_mechanics_versions',
          arguments: {
            fromVersion: Number(this.compareFromVersion),
            toVersion: Number(this.compareToVersion),
          },
        },
      },
      null,
      2,
    );
  }

  getGameMechanicsVersion(game: Game): number {
    return game.mechanicsVersion || CURRENT_MECHANICS_VERSION;
  }

  downloadMechanicsSpec() {
    this.telemetry.trackEvent('research_export');
    this.triggerDownload(
      JSON.stringify(this.currentMechanicsSpec, null, 2),
      `soil-mechanics-v${this.currentMechanicsVersion}.json`,
      'application/json',
    );
  }

  formatDiffValue(val: unknown): string {
    if (val === undefined) return '—';
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      return String(val);
    }
    return JSON.stringify(val);
  }

  get cropShareRows(): CropShareRow[] {
    const shares = this.summary?.cropShares || {};
    return Object.keys(this.cropLabels)
      .map((key) => ({
        key,
        label: this.cropLabels[key] || key,
        share: Number(shares[key] ?? 0),
      }))
      .sort((a, b) => b.share - a.share);
  }

  getCropLabel(cropKey: string): string {
    return this.cropLabels[cropKey] || cropKey;
  }

  getDifficultyLabel(difficulty?: string): string {
    if (difficulty === 'easy') return 'Einsteiger';
    if (difficulty === 'hard') return 'Profi';
    return 'Standard';
  }

  getSourceLabel(game: Game): string {
    if (game.sourceType === 'cloud') return 'Cloud';
    if (game.sourceType === 'local') return 'Lokal';
    return game.id.includes('local-') ? 'Lokal' : 'Cloud';
  }

  getHumanPlayers(game: Game): PlayerState[] {
    const all = Object.values(game.players || {});
    const humans = all.filter((p) => !p.isAi);
    return humans.length > 0 ? humans : all;
  }

  getAllPlayers(game: Game): PlayerState[] {
    return Object.values(game.players || {}).sort((a, b) => (a.playerNumber || 0) - (b.playerNumber || 0));
  }

  getGameAvgSoil(game: Game): number {
    const players = this.getHumanPlayers(game);
    if (players.length === 0) return 0;
    const sum = players.reduce((acc, p) => acc + Number(p.avgSoil ?? 0), 0);
    return Math.round((sum / players.length) * 10) / 10;
  }

  getGameAvgCapital(game: Game): number {
    const players = this.getHumanPlayers(game);
    if (players.length === 0) return 0;
    const sum = players.reduce((acc, p) => acc + Number(p.capital ?? 0), 0);
    return Math.round(sum / players.length);
  }

  getPlayerSustainabilityScore(player: PlayerState): number {
    if (typeof player.sustainabilityScore === 'number') {
      return Math.round(player.sustainabilityScore * 10) / 10;
    }
    return GameEngine.calculateSustainabilityScore(Number(player.capital || 0), Number(player.avgSoil || 0));
  }

  getPlayerOrganicShare(player: PlayerState): number {
    const rounds = (player.history || []).filter((r) => r && r.number > 0 && r.decision);
    if (rounds.length === 0) return 0;
    const organicCount = rounds.filter((r) => r.decision?.organic).length;
    return Math.round((organicCount / rounds.length) * 100);
  }

  toggleGameExpansion(gameId: string) {
    if (this.expandedGameIds.has(gameId)) {
      this.expandedGameIds.delete(gameId);
    } else {
      this.expandedGameIds.add(gameId);
    }
  }

  isGameExpanded(gameId: string): boolean {
    return this.expandedGameIds.has(gameId);
  }

  inspectGame(gameId: string, playerUid: string) {
    this.router.navigate(['/game'], {
      queryParams: {
        gameId,
        playerUid,
        viewOnly: 'true',
      },
    });
  }

  exportCsv() {
    this.telemetry.trackEvent('research_export');
    const csv = this.buildCsvString(this.researchGames);
    this.triggerDownload(csv, 'soil-research-data.csv', 'text/csv;charset=utf-8');
  }

  exportJson() {
    this.telemetry.trackEvent('research_export');
    const payload = {
      exportedAt: new Date().toISOString(),
      filters: {
        difficulty: this.filterDifficulty || 'all',
        sourceType: this.filterSourceType || 'all',
        organicOnly: this.filterOrganicOnly,
        mechanicsVersion: this.filterMechanicsVersion ? Number(this.filterMechanicsVersion) : 'all',
        excludeLowEngagement: this.filterExcludeLowEngagement,
      },
      summary: this.summary,
      latestInsight: this.latestInsight,
      total: this.totalGames,
      games: this.researchGames,
    };
    this.triggerDownload(JSON.stringify(payload, null, 2), 'soil-research-data.json', 'application/json');
  }

  async copySnippet(key: string, text: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      this.copiedKey = key;
      this.cdr.detectChanges();
      setTimeout(() => {
        if (this.copiedKey === key) {
          this.copiedKey = null;
          this.cdr.detectChanges();
        }
      }, 2000);
    }
  }

  scrollToFragment(fragment: string) {
    if (!fragment) return;
    const attemptScroll = () => {
      const element = document.getElementById(fragment);
      const container = this.scrollContainer()?.nativeElement;
      if (element && container) {
        const containerRect = container.getBoundingClientRect();
        const elementRect = element.getBoundingClientRect();
        const relativeTop = elementRect.top - containerRect.top;
        container.scrollTo?.({
          top: container.scrollTop + relativeTop - 72,
          behavior: 'smooth',
        });
        return true;
      }
      return false;
    };
    if (!attemptScroll()) {
      setTimeout(attemptScroll, 100);
    }
  }

  private escapeCsvField(val: unknown): string {
    if (val === null || val === undefined) return '';
    const str = String(val);
    return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  }

  private countCsvParcels(parcels: Record<string, unknown>): Record<string, number> {
    const counts: Record<string, number> = {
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
      counts[c] = (counts[c] || 0) + 1;
    }
    return counts;
  }

  private buildHistoryCsvRow(game: Game, sourceType: string, difficulty: string, player: any, h: any): string {
    const counts = this.countCsvParcels(h?.decision?.parcels || {});
    const vermin = Array.isArray(h?.result?.events?.vermin) ? h.result.events.vermin.join(';') : '';
    const dec = h?.decision;
    const res = h?.result;
    const row = [
      game.id,
      this.getGameMechanicsVersion(game),
      sourceType,
      difficulty,
      game.currentRoundNumber,
      player.uid,
      player.displayName,
      player.isAi,
      Number(h?.number ?? 0),
      !!dec?.organic,
      !!dec?.fertilizer,
      !!dec?.pesticide,
      !!dec?.organisms,
      Number(res?.profit ?? 0),
      Number(res?.capital ?? player.capital ?? 0),
      Number(res?.income ?? 0),
      Number(res?.subsidies ?? 0),
      Number(res?.expenses?.total ?? 0),
      Number(h?.avgSoil ?? 0),
      Number(h?.avgNutrition ?? 0),
      String(res?.events?.weather || 'Normal'),
      vermin,
      counts.Wheat,
      counts.Corn,
      counts.Potato,
      counts.Beet,
      counts.Barley,
      counts.Oat,
      counts.Rye,
      counts.Fieldbean,
      counts.Rapeseed,
      counts.Pea,
      counts.Grass,
      counts.Fallow,
      Boolean(game.isLowEngagement ?? game.engagement?.isLowEngagement ?? false),
      Number(game.engagement?.parcelChangeRounds ?? 0),
      Number(game.engagement?.totalChangedSlots ?? 0),
    ];
    return row.map((v) => this.escapeCsvField(v)).join(',');
  }

  buildCsvString(games: Game[]): string {
    const columns = [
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
    ];

    const lines = [columns.join(',')];
    for (const game of games) {
      const sourceType = this.getSourceLabel(game) === 'Lokal' ? 'local' : 'cloud';
      const difficulty = game.settings?.difficulty || 'normal';
      for (const player of this.getAllPlayers(game)) {
        const sortedHistory = [...(player.history || [])].sort((a, b) => Number(a.number || 0) - Number(b.number || 0));
        for (const h of sortedHistory) {
          lines.push(this.buildHistoryCsvRow(game, sourceType, difficulty, player, h));
        }
      }
    }
    return lines.join('\n');
  }

  private triggerDownload(content: string, filename: string, mimeType: string) {
    if (!isPlatformBrowser(this.platformId) || typeof document === 'undefined') return;
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  private accumulateFallbackHistory(
    h: any,
    stats: {
      totalDecisions: number;
      orgCount: number;
      fertCount: number;
      pestCount: number;
      orgsCount: number;
      totalParcels: number;
    },
    cropCounts: Record<string, number>,
  ) {
    if (!h || Number(h.number || 0) <= 0 || !h.decision) return;
    stats.totalDecisions += 1;
    if (h.decision.organic) stats.orgCount += 1;
    if (h.decision.fertilizer) stats.fertCount += 1;
    if (h.decision.pesticide) stats.pestCount += 1;
    if (h.decision.organisms) stats.orgsCount += 1;
    for (const crop of Object.values(h.decision.parcels || {})) {
      const c = String(crop || 'Fallow');
      cropCounts[c] = (cropCounts[c] || 0) + 1;
      stats.totalParcels += 1;
    }
  }

  private accumulateFallbackPlayer(
    p: any,
    stats: {
      totalHumans: number;
      totalAi: number;
      sumCap: number;
      sumSoil: number;
      sumNutr: number;
      sumSust: number;
      totalDecisions: number;
      orgCount: number;
      fertCount: number;
      pestCount: number;
      orgsCount: number;
      totalParcels: number;
    },
    cropCounts: Record<string, number>,
  ) {
    if (p.isAi) {
      stats.totalAi += 1;
      return;
    }
    stats.totalHumans += 1;
    stats.sumCap += Number(p.capital || 0);
    stats.sumSoil += Number(p.avgSoil || 0);
    stats.sumNutr += Number(p.avgNutrition || 0);
    stats.sumSust += this.getPlayerSustainabilityScore(p);
    for (const h of p.history || []) {
      this.accumulateFallbackHistory(h, stats, cropCounts);
    }
  }

  private computeFallbackSummary(games: Game[]): PublicResearchSummary {
    const cropCounts: Record<string, number> = {};
    Object.keys(GAME_CONSTANTS.CROPS).forEach((c) => {
      cropCounts[c] = 0;
    });

    let totalRounds = 0;
    const versionBreakdown: Record<string, number> = {};
    const stats = {
      totalHumans: 0,
      totalAi: 0,
      sumCap: 0,
      sumSoil: 0,
      sumNutr: 0,
      sumSust: 0,
      totalDecisions: 0,
      orgCount: 0,
      fertCount: 0,
      pestCount: 0,
      orgsCount: 0,
      totalParcels: 0,
    };

    for (const g of games) {
      totalRounds += Number(g.currentRoundNumber || 0);
      const vKey = `v${this.getGameMechanicsVersion(g)}`;
      versionBreakdown[vKey] = (versionBreakdown[vKey] || 0) + 1;
      for (const p of Object.values(g.players || {})) {
        this.accumulateFallbackPlayer(p, stats, cropCounts);
      }
    }

    const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);
    const avg1 = (sum: number, den: number) => (den > 0 ? Math.round((sum / den) * 10) / 10 : 0);
    const cropShares: Record<string, number> = {};
    for (const [k, v] of Object.entries(cropCounts)) {
      cropShares[k] = pct(v, stats.totalParcels);
    }

    return {
      totalGames: games.length,
      totalHumanPlayers: stats.totalHumans,
      totalAiPlayers: stats.totalAi,
      totalRoundsPlayed: totalRounds,
      avgFinalCapital: stats.totalHumans > 0 ? Math.round(stats.sumCap / stats.totalHumans) : 0,
      avgFinalSoil: avg1(stats.sumSoil, stats.totalHumans),
      avgFinalNutrition: avg1(stats.sumNutr, stats.totalHumans),
      avgSustainabilityScore: avg1(stats.sumSust, stats.totalHumans),
      organicDecisionShare: pct(stats.orgCount, stats.totalDecisions),
      fertilizerDecisionShare: pct(stats.fertCount, stats.totalDecisions),
      pesticideDecisionShare: pct(stats.pestCount, stats.totalDecisions),
      organismsDecisionShare: pct(stats.orgsCount, stats.totalDecisions),
      cropShares,
      difficultyBreakdown: { easy: 0, normal: games.length, hard: 0 },
      sourceBreakdown: { local: games.length, cloud: 0 },
      versionBreakdown,
    };
  }
}
