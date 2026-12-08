import { CommonModule } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  CURRENT_MECHANICS_VERSION,
  compareMechanicsVersions,
  getMechanicsSpec,
  listMechanicsVersions,
  resolveMechanicsVersion,
} from '../../../mechanics-registry';
import type {
  Game,
  MechanicsDiffDomain,
  MechanicsDiffItem,
  MechanicsDiffResult,
  MechanicsVersionSpec,
  MechanicsVersionSummary,
  PlayerState,
} from '../../../types';

interface MechanicsRuleSection {
  key: string;
  label: string;
  entries: { key: string; value: string }[];
}

interface MechanicsCoreConstantRow {
  label: string;
  value: string;
}

const RULE_SECTION_LABELS: Record<string, string> = {
  soil: 'Bodenqualität',
  nutrition: 'Nährstoffhaushalt',
  yield: 'Ertrag & Markt',
  organic: 'Ökologischer Landbau (Bio)',
  subsidies: 'Förderungen & Prämien',
  expenses: 'Kosten, Maschinen & Zinsen',
  weather: 'Witterung & Klima',
  pests: 'Schädlinge & Pflanzenschutz',
  contracts: 'Regionalverträge',
  scoring: 'Zukunftsfähigkeits-Score',
  insolvency: 'Insolvenzregeln',
  ai: 'KI-Betriebe',
};

const DIFF_DOMAIN_LABELS: Record<MechanicsDiffDomain, string> = {
  scaling: 'Skalierung',
  constants: 'Konstanten',
  contracts: 'Verträge',
  rules: 'Regeln',
};

@Component({
  selector: 'app-super-admin-research',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './super-admin-research.html',
})
export class SuperAdminResearchComponent {
  @Input() researchGames: Game[] = [];
  @Input() expandedGames = new Set<string>();
  @Input() totalCount: number | null = null;
  @Input() currentPage = 1;
  @Input() pageSize = 20;
  @Input() totalPages = 1;
  @Input() versionBreakdown: Record<string, number> | null = null;
  @Input() selectedMechanicsVersion: number | null = null;
  @Input() excludeLowEngagement = false;
  @Input() isLoading = false;

  @Output() toggleGameExpansion = new EventEmitter<string>();
  @Output() viewAsPlayer = new EventEmitter<{ gameId: string; playerUid: string }>();
  @Output() pageChange = new EventEmitter<number>();
  @Output() versionFilterChange = new EventEmitter<number | null>();
  @Output() excludeLowEngagementChange = new EventEmitter<boolean>();

  readonly currentMechanicsVersion = CURRENT_MECHANICS_VERSION;
  readonly mechanicsRegistry = listMechanicsVersions();

  modalVersion: number | null = null;
  compareWithVersion: number | null = null;

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.modalVersion !== null) {
      this.closeMechanicsModal();
    }
  }

  getPlayers(game: Game): PlayerState[] {
    return Object.values(game.players || {}).filter((p) => !p.isAi);
  }

  getMechanicsVersion(game: Game): number {
    const createdDate = this.formatDate(game.createdAt) ?? this.formatDate(game.updatedAt);
    return resolveMechanicsVersion(game.mechanicsVersion, createdDate?.toISOString());
  }

  get isServerPaginated(): boolean {
    return this.totalCount !== null;
  }

  get availableMechanicsVersions(): { version: number; count: number }[] {
    if (this.versionBreakdown && Object.keys(this.versionBreakdown).length > 0) {
      const parsedEntries: { version: number; count: number }[] = [];
      for (const [key, count] of Object.entries(this.versionBreakdown)) {
        const version = Number(key.replace(/^v/i, ''));
        if (Number.isInteger(version) && version >= 1 && typeof count === 'number' && count > 0) {
          parsedEntries.push({ version, count });
        }
      }
      if (parsedEntries.length > 0) {
        return parsedEntries.sort((a, b) => b.version - a.version);
      }
    }

    const counts = new Map<number, number>();
    for (const game of this.researchGames) {
      const version = this.getMechanicsVersion(game);
      counts.set(version, (counts.get(version) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([version, count]) => ({ version, count }))
      .sort((a, b) => b.version - a.version);
  }

  get filteredResearchGames(): Game[] {
    if (this.isServerPaginated) {
      return this.researchGames;
    }
    return this.researchGames.filter((game) => {
      if (this.selectedMechanicsVersion !== null && this.getMechanicsVersion(game) !== this.selectedMechanicsVersion) {
        return false;
      }
      if (this.excludeLowEngagement && game.isLowEngagement) {
        return false;
      }
      return true;
    });
  }

  get displayTotalCount(): number {
    if (this.isServerPaginated) {
      return this.totalCount ?? 0;
    }
    return this.filteredResearchGames.length;
  }

  get unfilteredTotalCount(): number {
    if (!this.isServerPaginated) {
      return this.researchGames.length;
    }
    if (this.versionBreakdown && Object.keys(this.versionBreakdown).length > 0) {
      return this.availableMechanicsVersions.reduce((sum, item) => sum + item.count, 0);
    }
    return this.totalCount ?? 0;
  }

  get effectiveTotalPages(): number {
    if (this.isServerPaginated) {
      return Math.max(1, this.totalPages);
    }
    return 1;
  }

  get effectiveCurrentPage(): number {
    return Math.max(1, Math.min(this.currentPage, this.effectiveTotalPages));
  }

  get rangeStart(): number {
    if (this.displayTotalCount === 0 || this.filteredResearchGames.length === 0) {
      return 0;
    }
    if (!this.isServerPaginated) {
      return 1;
    }
    return (this.effectiveCurrentPage - 1) * this.pageSize + 1;
  }

  get rangeEnd(): number {
    if (this.displayTotalCount === 0 || this.filteredResearchGames.length === 0) {
      return 0;
    }
    if (!this.isServerPaginated) {
      return this.filteredResearchGames.length;
    }
    return Math.min(this.displayTotalCount, this.rangeStart + this.filteredResearchGames.length - 1);
  }

  get comparisonVersionOptions(): { version: number; label: string }[] {
    const byVersion = new Map<number, string>();
    for (const entry of this.mechanicsRegistry.versions) {
      byVersion.set(entry.version, entry.label);
    }
    for (const item of this.availableMechanicsVersions) {
      if (!byVersion.has(item.version)) {
        byVersion.set(item.version, `v${item.version}`);
      }
    }
    for (const game of this.researchGames) {
      const version = this.getMechanicsVersion(game);
      if (!byVersion.has(version)) {
        byVersion.set(version, `v${version}`);
      }
    }
    return Array.from(byVersion.entries())
      .map(([version, label]) => ({ version, label }))
      .sort((a, b) => b.version - a.version);
  }

  get selectedSpec(): MechanicsVersionSpec | null {
    if (this.modalVersion === null) {
      return null;
    }
    return getMechanicsSpec(this.modalVersion);
  }

  get selectedVersionSummary(): MechanicsVersionSummary | null {
    if (this.modalVersion === null) {
      return null;
    }
    return this.mechanicsRegistry.versions.find((entry) => entry.version === this.modalVersion) ?? null;
  }

  get selectedScalingRows(): { label: string; value: string; monoLabel?: boolean; accent?: boolean }[] {
    const spec = this.selectedSpec;
    if (!spec) {
      return [];
    }
    const { scaling } = spec;
    return [
      { label: 'Standard-Runden', value: `${scaling.defaultRounds} (${scaling.minRounds}–${scaling.maxRounds})` },
      {
        label: 'Parzellen / Startkapital',
        value: `${scaling.parcelsPerFarm} · ${scaling.startingCapital.toLocaleString('de-DE')} €`,
      },
      { label: 'timeScale', value: scaling.timeScaleFormula, monoLabel: true, accent: true },
      { label: 'costScale', value: scaling.costScaleFormula, monoLabel: true, accent: true },
      { label: 'effectiveCostScale', value: scaling.effectiveCostScaleFormula, monoLabel: true },
    ];
  }

  get selectedCoreConstants(): MechanicsCoreConstantRow[] {
    const spec = this.selectedSpec;
    if (!spec) {
      return [];
    }
    const soil = spec.constants.SOIL;
    const nutrition = spec.constants.NUTRITION;
    const subsidies = spec.constants.SUBSIDIES;

    return [
      { label: 'Boden-Startwert', value: String(soil.START ?? '–') },
      {
        label: 'Nährstoffe (Start / Max)',
        value: `${String(nutrition.START ?? '–')} / ${String(nutrition.MAX ?? '–')}`,
      },
      {
        label: 'Förderungen (Basis / Bio / Blühstreifen)',
        value: `${String(subsidies.BASE ?? '–')} € / ${String(subsidies.BIO ?? '–')} € / ${String(subsidies.GREEN_STRIP ?? '–')} €`,
      },
      {
        label: 'Bio-Ertragsfaktor',
        value: `${spec.constants.organicYieldFactor} (${Math.round(spec.constants.organicYieldFactor * 100)} %)`,
      },
      {
        label: 'Regionalverträge',
        value: `${spec.contracts.length} Verträge`,
      },
    ];
  }

  get selectedRuleSections(): MechanicsRuleSection[] {
    const spec = this.selectedSpec;
    if (!spec) {
      return [];
    }
    return Object.entries(spec.rules).map(([key, ruleBlock]) => ({
      key,
      label: RULE_SECTION_LABELS[key] ?? key,
      entries: Object.entries(ruleBlock).map(([paramKey, paramValue]) => ({
        key: paramKey,
        value: this.formatSpecValue(paramValue),
      })),
    }));
  }

  get diffResult(): MechanicsDiffResult | null {
    if (this.modalVersion === null || this.compareWithVersion === null) {
      return null;
    }
    return compareMechanicsVersions(this.compareWithVersion, this.modalVersion);
  }

  onVersionFilterChange(rawValue: string | number | null): void {
    let nextVersion: number | null = null;
    if (rawValue !== '' && rawValue !== null && rawValue !== undefined) {
      const parsed = Number(rawValue);
      nextVersion = Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
    }
    this.selectedMechanicsVersion = nextVersion;
    this.versionFilterChange.emit(nextVersion);
  }

  onExcludeLowEngagementChange(checked: boolean): void {
    this.excludeLowEngagement = checked;
    this.excludeLowEngagementChange.emit(checked);
  }

  getLowEngagementTooltip(game: Game): string {
    const eng = game.engagement;
    if (!eng) {
      return 'Wenig Interaktion im Spielverlauf erkannt';
    }
    const slotLabel = eng.totalChangedSlots === 1 ? 'geändertes Feld' : 'geänderte Felder';
    return `${eng.parcelChangeRounds} Parzellenwechsel, ${eng.totalChangedSlots} ${slotLabel}`;
  }

  goToPage(page: number): void {
    if (this.isLoading) return;
    if (page < 1 || page > this.effectiveTotalPages || page === this.effectiveCurrentPage) {
      return;
    }
    this.pageChange.emit(page);
  }

  onCompareVersionChange(rawValue: string | number | null): void {
    if (rawValue === '' || rawValue === null || rawValue === undefined) {
      this.compareWithVersion = null;
      return;
    }
    const parsed = Number(rawValue);
    this.compareWithVersion = Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
  }

  openMechanicsModal(version: number, event?: Event): void {
    event?.stopPropagation();
    this.modalVersion = version;
    this.compareWithVersion = null;
  }

  closeMechanicsModal(): void {
    this.modalVersion = null;
    this.compareWithVersion = null;
  }

  downloadMechanicsSpec(spec: MechanicsVersionSpec): void {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return;
    }
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `soil-mechanics-v${spec.version}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  getDiffDomainLabel(domain: MechanicsDiffDomain): string {
    return DIFF_DOMAIN_LABELS[domain] ?? domain;
  }

  formatSpecValue(value: unknown): string {
    if (value === undefined || value === null) return '–';
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }
    return JSON.stringify(value);
  }

  formatDiffDelta(item: MechanicsDiffItem): string {
    if (item.delta !== undefined) {
      const sign = item.delta > 0 ? '+' : '';
      if (item.percentChange !== undefined) {
        const pctSign = item.percentChange > 0 ? '+' : '';
        return `${sign}${item.delta} (${pctSign}${item.percentChange} %)`;
      }
      return `${sign}${item.delta}`;
    }
    if (item.kind === 'added') return 'neu';
    if (item.kind === 'removed') return 'entfernt';
    return '–';
  }

  isCloudResearchGame(game: Game): boolean {
    if (game?.sourceType === 'cloud') return true;
    if (game?.sourceType === 'local') return false;
    const rawId = `${game?.id || ''} ${(game as any)?.migratedFrom || ''}`;
    return !rawId.includes('local-');
  }

  formatDate(
    d: { seconds?: number; nanoseconds?: number } | Record<string, unknown> | Date | string | number | null | undefined,
  ): Date | null {
    if (!d) return null;
    if (d instanceof Date) return Number.isNaN(d.getTime()) ? null : d;
    if (typeof d === 'number') return new Date(d);
    if (typeof d === 'string') {
      const parsed = new Date(d);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
    if (typeof (d as any).toDate === 'function') return (d as any).toDate();
    if (typeof (d as any).seconds === 'number') return new Date((d as any).seconds * 1000);
    if (typeof (d as any)._seconds === 'number') return new Date((d as any)._seconds * 1000);
    return null;
  }
}
