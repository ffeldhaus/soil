import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../auth/auth.service';
import { GameService } from '../../game/game.service';
import type { SystemStats } from '../../types';
import { SuperAdminResearchComponent } from './components/super-admin-research';
import { SuperAdminRoundDistributionComponent } from './components/super-admin-round-distribution';
import { SuperAdminStatsComponent } from './components/super-admin-stats';
import { SuperAdminComponent } from './super-admin';

const SAMPLE_STATS_WITH_SERIES: SystemStats = {
  games: { total: 42, active: 18, deleted: 4 },
  users: { total: 29, admins: 24, banned: 1 },
  telemetry: {
    viewsToday: 19,
    viewsLast24h: 27,
    viewsLast7d: 94,
    viewsLast30d: 182,
    viewsTotal: 420,
    webViewsTotal: 360,
    pwaViewsTotal: 60,
    routes: { '/': 210, '/game': 110, '/manual': 55, '/trailer': 25, '/research': 20 },
    events: { quick_game_started: 64, trailer_opened: 28, research_export: 7 },
    referrers: { direct: 240, 'bpb.de': 95, pwa_launch: 60, 'facebook.com': 25 },
    firstRecordedDate: '2026-11-05',
    firstRecordedHour: '2026-11-15T14',
    hourlySeries: [
      {
        // Outside 24h window when referenceHour = '2026-11-16T11' (start is '2026-11-15T12')
        hour: '2026-11-15T10',
        totalViews: 50,
        webViews: 50,
        pwaViews: 0,
        routes: { '/': 50 },
        events: { quick_game_started: 12 },
        referrers: { direct: 50 },
      },
      {
        hour: '2026-11-15T14',
        totalViews: 11,
        webViews: 9,
        pwaViews: 2,
        routes: { '/': 6, '/manual': 3, '/trailer': 2 },
        events: { quick_game_started: 3, trailer_opened: 1 },
        referrers: { 'bildungsserver.de': 5, direct: 6 },
      },
      {
        hour: '2026-11-16T08',
        totalViews: 10,
        webViews: 8,
        pwaViews: 2,
        routes: { '/': 5, '/game': 4, '/research': 1 },
        events: { quick_game_started: 2, research_export: 1 },
        referrers: { 'bpb.de': 4, direct: 6 },
      },
      {
        hour: '2026-11-16T11',
        totalViews: 6,
        webViews: 5,
        pwaViews: 1,
        routes: { '/': 3, '/trailer': 3 },
        events: { trailer_opened: 2 },
        referrers: { 'bpb.de': 3, pwa_launch: 1, direct: 2 },
      },
    ],
    dailySeries: [
      {
        date: '2026-11-05',
        totalViews: 48,
        webViews: 42,
        pwaViews: 6,
        routes: { '/': 30, '/manual': 12, '/trailer': 6 },
        events: { quick_game_started: 10, trailer_opened: 4 },
        referrers: { 'bpb.de': 22, direct: 26 },
      },
      {
        date: '2026-11-12',
        totalViews: 32,
        webViews: 28,
        pwaViews: 4,
        routes: { '/': 18, '/game': 10, '/trailer': 4 },
        events: { quick_game_started: 8, trailer_opened: 3 },
        referrers: { 'facebook.com': 12, direct: 20 },
      },
      {
        date: '2026-11-16',
        totalViews: 19,
        webViews: 15,
        pwaViews: 4,
        routes: { '/': 9, '/game': 6, '/trailer': 4 },
        events: { quick_game_started: 5, trailer_opened: 2 },
        referrers: { 'bpb.de': 7, direct: 12 },
      },
    ],
  },
};

describe('SuperAdminComponent', () => {
  let component: SuperAdminComponent;
  let fixture: ComponentFixture<SuperAdminComponent>;
  let authServiceMock: { user$: any; authStateReady$?: any; logout: any };
  let gameServiceMock: {
    getAllAdmins: any;
    getSystemStats: any;
    getAllFeedback: any;
    getResearchGames?: any;
    getSystemInsights?: any;
    checkBacklinkStatus?: any;
    manageAdmin?: any;
    deleteGames?: any;
    getAdminGames?: any;
    manageFeedback?: any;
  };

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    authServiceMock = {
      user$: of({ uid: 'admin', displayName: 'Florian Feldhaus', photoURL: null }),
      logout: vi.fn().mockResolvedValue(undefined),
    };
    gameServiceMock = {
      getAllAdmins: vi.fn().mockResolvedValue([]),
      getSystemStats: vi
        .fn()
        .mockResolvedValue({ games: { total: 0, active: 0, deleted: 0 }, users: { total: 0, admins: 0, banned: 0 } }),
      getAllFeedback: vi.fn().mockResolvedValue([]),
      getResearchGames: vi.fn().mockResolvedValue({ games: [], total: 0 }),
      getSystemInsights: vi.fn().mockResolvedValue([]),
    };

    await TestBed.configureTestingModule({
      imports: [SuperAdminComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceMock },
        { provide: GameService, useValue: gameServiceMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SuperAdminComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and render initials badge when user.photoURL is null', () => {
    expect(component).toBeTruthy();
    const initialsEl = fixture.nativeElement.querySelector('[data-testid="hud-avatar-initials"]') as HTMLElement;
    expect(initialsEl).toBeTruthy();
    expect(initialsEl.textContent?.trim()).toBe('FF');
    expect(fixture.nativeElement.querySelector('header img')).toBeNull();
  });

  it('should only fetch getSystemStats on initial load, display server KPI counts immediately, and lazy-load tabs on demand', async () => {
    gameServiceMock.getSystemStats.mockResolvedValue({
      ...SAMPLE_STATS_WITH_SERIES,
      research: { total: 47 },
      feedback: { total: 12 },
    } as any);

    const lazyFixture = TestBed.createComponent(SuperAdminComponent);
    const lazyComp = lazyFixture.componentInstance;
    gameServiceMock.getAllAdmins.mockClear();
    gameServiceMock.getSystemStats.mockClear();
    gameServiceMock.getAllFeedback.mockClear();
    gameServiceMock.getResearchGames.mockClear();
    gameServiceMock.getSystemInsights.mockClear();

    lazyFixture.detectChanges();
    await lazyFixture.whenStable();
    lazyFixture.detectChanges();

    expect(gameServiceMock.getSystemStats).toHaveBeenCalledTimes(1);
    expect(gameServiceMock.getAllAdmins).not.toHaveBeenCalled();
    expect(gameServiceMock.getResearchGames).not.toHaveBeenCalled();
    expect(gameServiceMock.getAllFeedback).not.toHaveBeenCalled();
    expect(gameServiceMock.getSystemInsights).not.toHaveBeenCalled();

    // Header KPIs and tab badges immediately show server counts from stats
    expect(
      (lazyFixture.nativeElement.querySelector('[data-testid="superadmin-kpi-admins"]') as HTMLElement).textContent,
    ).toContain('24');
    expect(
      (lazyFixture.nativeElement.querySelector('[data-testid="superadmin-kpi-research"]') as HTMLElement).textContent,
    ).toContain('47');
    expect(
      (lazyFixture.nativeElement.querySelector('[data-testid="superadmin-kpi-feedback"]') as HTMLElement).textContent,
    ).toContain('12');
    expect(lazyComp.tabCount('users')).toBe(24);
    expect(lazyComp.tabCount('research')).toBe(47);
    expect(lazyComp.tabCount('feedback')).toBe(12);

    // Switching to 'users' lazily loads admins + insights and shows inline loading state while pending
    let resolveAdmins!: (val: any[]) => void;
    gameServiceMock.getAllAdmins.mockReturnValueOnce(
      new Promise((res) => {
        resolveAdmins = res;
      }),
    );
    lazyComp.selectTab('users');
    lazyFixture.detectChanges();
    expect(lazyFixture.nativeElement.querySelector('[data-testid="superadmin-users-loading"]')).toBeTruthy();
    expect(gameServiceMock.getAllAdmins).toHaveBeenCalledTimes(1);
    expect(gameServiceMock.getSystemInsights).toHaveBeenCalledTimes(1);
    resolveAdmins([]);
    await lazyFixture.whenStable();
    lazyFixture.detectChanges();
    expect(lazyFixture.nativeElement.querySelector('[data-testid="superadmin-users-loading"]')).toBeNull();

    // Switching away and back does not re-fetch already-loaded 'users' tab
    lazyComp.selectTab('analytics');
    lazyComp.selectTab('users');
    await lazyFixture.whenStable();
    expect(gameServiceMock.getAllAdmins).toHaveBeenCalledTimes(1);

    // Switching to 'research' lazily calls getResearchGames(1, 20, undefined)
    lazyComp.selectTab('research');
    await lazyFixture.whenStable();
    lazyFixture.detectChanges();
    expect(gameServiceMock.getResearchGames).toHaveBeenCalledWith(1, 20, undefined);

    // Keyboard navigation to 'feedback' lazily calls getAllFeedback()
    lazyComp.onTabKeydown(new KeyboardEvent('keydown', { key: 'ArrowRight' }), 2);
    await lazyFixture.whenStable();
    lazyFixture.detectChanges();
    expect(lazyComp.activeTab).toBe('feedback');
    expect(gameServiceMock.getAllFeedback).toHaveBeenCalledTimes(1);
  });

  it('should wait for authStateReady$ before redirecting unauthenticated sessions and show skeleton while loading', async () => {
    const userSubj = new BehaviorSubject<any>(null);
    const readySubj = new BehaviorSubject<boolean>(false);
    let resolveStats!: (val: SystemStats) => void;
    const delayedStats = new Promise<SystemStats>((res) => {
      resolveStats = res;
    });

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [SuperAdminComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            user$: userSubj.asObservable(),
            authStateReady$: readySubj.asObservable(),
            logout: vi.fn(),
          },
        },
        {
          provide: GameService,
          useValue: {
            ...gameServiceMock,
            getSystemStats: vi.fn().mockReturnValue(delayedStats),
          },
        },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const coldFixture = TestBed.createComponent(SuperAdminComponent);
    coldFixture.detectChanges();

    // Before authStateReady$ emits true: must NOT redirect and MUST render accessible skeleton + spinner
    expect(navSpy).not.toHaveBeenCalled();
    expect(coldFixture.nativeElement.querySelector('[data-testid="superadmin-loading-skeleton"]')).toBeTruthy();
    expect(coldFixture.nativeElement.querySelector('progress.soil-spinner')).toBeTruthy();

    // Hydrate authenticated user: triggers loadData(), keeps skeleton until stats resolve
    userSubj.next({ uid: 'sa-1', email: 'florian@soil.app', photoURL: null });
    readySubj.next(true);
    coldFixture.detectChanges();
    expect(navSpy).not.toHaveBeenCalled();
    expect(coldFixture.nativeElement.querySelector('[data-testid="superadmin-loading-skeleton"]')).toBeTruthy();

    resolveStats(SAMPLE_STATS_WITH_SERIES);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    coldFixture.detectChanges();

    expect(coldFixture.nativeElement.querySelector('[data-testid="superadmin-loading-skeleton"]')).toBeNull();
    expect(coldFixture.nativeElement.querySelector('[data-testid="telemetry-svg-chart"]')).toBeTruthy();

    // If user logs out after authStateReady$ is true: redirects to /admin/login
    userSubj.next(null);
    expect(navSpy).toHaveBeenCalledWith(['/admin/login']);
  });

  it('should switch tabs cleanly and preserve hidden="until-found" on inactive tabpanels', async () => {
    await component.loadData();
    fixture.detectChanges();

    const analyticsPanel = fixture.nativeElement.querySelector('#superadmin-panel-analytics') as HTMLElement;
    const usersPanel = fixture.nativeElement.querySelector('#superadmin-panel-users') as HTMLElement;

    expect(component.activeTab).toBe('analytics');
    expect(analyticsPanel.getAttribute('hidden')).toBeNull();
    expect(usersPanel.getAttribute('hidden')).toBe('until-found');

    component.selectTab('users');
    fixture.detectChanges();

    expect(component.activeTab).toBe('users');
    expect(analyticsPanel.getAttribute('hidden')).toBe('until-found');
    expect(usersPanel.getAttribute('hidden')).toBeNull();
  });

  it('should call deleteGames when confirming delete', async () => {
    const mockGame = { id: 'game123', status: 'active' } as any;
    gameServiceMock.deleteGames = vi.fn().mockResolvedValue({});
    component.selectedAdmin = { uid: 'admin123' } as any;
    gameServiceMock.getAdminGames = vi.fn().mockResolvedValue({ games: [], total: 0 });

    await component.deleteGame(mockGame);
    await component.confirmDelete();

    expect(gameServiceMock.deleteGames).toHaveBeenCalledWith(['game123'], false);
  });

  it('should handle feedback management', async () => {
    gameServiceMock.manageFeedback = vi.fn().mockResolvedValue({});
    const mockFeedback = { id: 'fb1' };
    component.initiateFeedbackAction(mockFeedback as any, 'resolve');
    await component.confirmFeedbackAction();
    expect(gameServiceMock.manageFeedback).toHaveBeenCalledWith('fb1', 'resolve', { externalReference: '' });
  });

  it('should handle quota update', async () => {
    gameServiceMock.manageAdmin = vi.fn().mockResolvedValue({});
    const mockUser = { uid: 'a1', email: 'a@ex.com', quota: 10 };

    component.setQuota(mockUser as any);
    component.newQuotaValue = 50;

    await component.saveQuota();

    expect(gameServiceMock.manageAdmin).toHaveBeenCalledWith('a1', 'setQuota', 50);
  });

  it('should sort admins newest-first by createdAt and render registration dates', async () => {
    gameServiceMock.getAllAdmins.mockResolvedValue([
      {
        uid: 'older-admin',
        email: 'older@example.com',
        role: 'admin',
        status: 'active',
        gameCount: 1,
        quota: 10,
        createdAt: { _seconds: 1700000000, _nanoseconds: 0 },
      },
      {
        uid: 'newest-admin',
        email: 'newest@example.com',
        displayName: 'Neuer Admin',
        role: 'admin',
        status: 'active',
        gameCount: 2,
        quota: 10,
        createdAt: '2026-04-01T10:30:00.000Z',
      },
      {
        uid: 'missing-date-admin',
        email: 'nodate@example.com',
        role: 'admin',
        status: 'active',
        gameCount: 0,
        quota: 10,
        createdAt: {},
      },
    ]);

    await component.loadData();
    component.selectTab('users');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.admins.map((a) => a.uid)).toEqual(['newest-admin', 'older-admin', 'missing-date-admin']);

    const dateCells = Array.from(
      fixture.nativeElement.querySelectorAll('[data-testid="admin-registered-date"]'),
    ) as HTMLElement[];
    expect(dateCells.length).toBe(3);
    expect(dateCells[0].textContent?.trim()).toContain('01.04.2026');
    expect(dateCells[1].textContent?.trim()).toContain('14.11.2023');
    expect(dateCells[2].textContent?.trim()).toBe('–');
  });

  it('should distinguish local vs cloud research games even when id is prefixed with research_local-', () => {
    expect(component.isCloudResearchGame({ id: 'research_local-n23w0wzpw' } as any)).toBe(false);
    expect(component.isCloudResearchGame({ id: 'local-abc' } as any)).toBe(false);
    expect(component.isCloudResearchGame({ id: 'research_EAn8r0Hme5qpawaYT2GQ' } as any)).toBe(true);
  });

  it('filters GSC chart series, custom date ranges, integer Y-axis ticks, and breakdown tables including /trailer', async () => {
    gameServiceMock.getSystemStats.mockResolvedValue(SAMPLE_STATS_WITH_SERIES);
    await component.loadData();
    fixture.detectChanges();

    const statsDebug = fixture.debugElement.query(By.directive(SuperAdminStatsComponent));
    const statsComp = statsDebug.componentInstance as SuperAdminStatsComponent;
    statsComp.referenceDate = '2026-11-16';
    fixture.detectChanges(false);

    // Default preset is 24h; switch to 28d preset (20.10.2026 – 16.11.2026): sums all 3 daily docs (48 + 32 + 19 = 99)
    expect(statsComp.selectedRange).toBe('24h');
    const btn28d = fixture.nativeElement.querySelector('[data-testid="range-preset-28d"]') as HTMLButtonElement;
    btn28d.click();
    fixture.detectChanges();
    expect(statsComp.selectedRange).toBe('28d');
    expect(statsComp.chartDays.length).toBe(28);
    expect(statsComp.formattedFirstDateNote).toBe('05.11.2026');
    expect(statsComp.metricTiles.find((t) => t.key === 'total')?.count).toBe(99);
    expect(statsComp.yTicks.every((t) => Number.isInteger(t.value))).toBe(true);

    // Click 7d preset button (10.11.2026 – 16.11.2026): includes 2026-11-12 (32) + 2026-11-16 (19) = 51
    const btn7d = fixture.nativeElement.querySelector('[data-testid="range-preset-7d"]') as HTMLButtonElement;
    btn7d.click();
    fixture.detectChanges();
    expect(statsComp.chartDays.length).toBe(7);
    expect(statsComp.metricTiles.find((t) => t.key === 'total')?.count).toBe(51);
    expect(statsComp.routeRows.find((r) => r.key === '/trailer')?.count).toBe(8);
    expect(statsComp.referrerRows.find((r) => r.key === 'facebook.com')?.count).toBe(12);

    // Hover last day column to verify dark tooltip rendering
    const hitRects = fixture.nativeElement.querySelectorAll('[data-testid="chart-day-hit"]');
    expect(hitRects.length).toBe(7);
    hitRects[6].dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    const tooltip = fixture.nativeElement.querySelector('[data-testid="chart-tooltip"]') as HTMLElement;
    expect(tooltip).toBeTruthy();
    expect(tooltip.textContent).toContain('Mo., 16.11.2026');

    // Click custom preset button and set custom range (2026-11-05 .. 2026-11-06)
    const btnCustom = fixture.nativeElement.querySelector('[data-testid="range-preset-custom"]') as HTMLButtonElement;
    btnCustom.click();
    fixture.detectChanges();
    const startInput = fixture.nativeElement.querySelector('[data-testid="custom-range-start"]') as HTMLInputElement;
    const endInput = fixture.nativeElement.querySelector('[data-testid="custom-range-end"]') as HTMLInputElement;
    startInput.value = '2026-11-05';
    startInput.dispatchEvent(new Event('input'));
    endInput.value = '2026-11-06';
    endInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(statsComp.chartDays.length).toBe(2);
    expect(statsComp.metricTiles.find((t) => t.key === 'total')?.count).toBe(48);
    expect(statsComp.routeRows.find((r) => r.key === '/trailer')?.count).toBe(6);

    // Click 'all' preset button: reads global totals from stats.telemetry (420 views, /trailer = 25)
    const btnAll = fixture.nativeElement.querySelector('[data-testid="range-preset-all"]') as HTMLButtonElement;
    btnAll.click();
    fixture.detectChanges();
    expect(statsComp.metricTiles.find((t) => t.key === 'total')?.count).toBe(420);
    expect(statsComp.routeRows.find((r) => r.key === '/trailer')?.count).toBe(25);

    // Toggle series visibility via clickable GSC metric tiles and ensure at least 1 series stays active
    expect(statsComp.isSeriesActive('pwa')).toBe(true);
    (fixture.nativeElement.querySelector('[data-testid="metric-tile-pwa"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(statsComp.isSeriesActive('pwa')).toBe(false);
    (fixture.nativeElement.querySelector('[data-testid="metric-tile-web"]') as HTMLButtonElement).click();
    (fixture.nativeElement.querySelector('[data-testid="metric-tile-interactions"]') as HTMLButtonElement).click();
    (fixture.nativeElement.querySelector('[data-testid="metric-tile-total"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(statsComp.isSeriesActive('total')).toBe(true);
  });

  it('renders 24-hour hourly chart points, 24h metric sums, breakdown tables, and empty-series note when selecting 24 Std.', async () => {
    gameServiceMock.getSystemStats.mockResolvedValue(SAMPLE_STATS_WITH_SERIES);
    await component.loadData();
    fixture.detectChanges();

    const statsDebug = fixture.debugElement.query(By.directive(SuperAdminStatsComponent));
    const statsComp = statsDebug.componentInstance as SuperAdminStatsComponent;
    statsComp.referenceDate = '2026-11-16';
    statsComp.referenceHour = '2026-11-16T11';
    fixture.detectChanges(false);

    expect(statsComp.rangePresets[0]).toEqual({ id: '24h', label: '24 Std.' });
    const kpi24h = fixture.nativeElement.querySelector('[data-testid="telemetry-kpi-24h"]') as HTMLElement;
    expect(kpi24h.textContent).toContain('Letzte 24h: 27');

    // Click '24h' preset button ("24 Std.")
    const btn24h = fixture.nativeElement.querySelector('[data-testid="range-preset-24h"]') as HTMLButtonElement;
    expect(btn24h.textContent?.trim()).toBe('24 Std.');
    btn24h.click();
    fixture.detectChanges();

    expect(statsComp.selectedRange).toBe('24h');
    expect(statsComp.chartDays.length).toBe(24);
    expect(statsComp.chartDays[0].date).toBe('2026-11-15T12');
    expect(statsComp.chartDays[23].date).toBe('2026-11-16T11');
    // Missing hours are zero-filled
    expect(statsComp.chartDays[0].total).toBe(0);
    expect(statsComp.chartDays[2].total).toBe(11);
    expect(statsComp.chartDays[20].total).toBe(10);
    expect(statsComp.chartDays[23].total).toBe(6);

    // X-axis ticks at 4-hour intervals + final hour, formatted as HH:00
    expect(statsComp.xTicks.length).toBe(7);
    expect(statsComp.xTicks.every((t) => /^\d{2}:\d{2}$/.test(t.label))).toBe(true);

    // Metric tiles sum only the 24 hourly buckets in window (11 + 10 + 6 = 27; excludes 2026-11-15T10)
    expect(statsComp.metricTiles.find((t) => t.key === 'total')?.count).toBe(27);
    expect(statsComp.metricTiles.find((t) => t.key === 'web')?.count).toBe(22);
    expect(statsComp.metricTiles.find((t) => t.key === 'pwa')?.count).toBe(5);
    expect(statsComp.metricTiles.find((t) => t.key === 'interactions')?.count).toBe(8);

    // Breakdown tables are synchronized to the 24h window
    expect(statsComp.routeRows.find((r) => r.key === '/')?.count).toBe(14);
    expect(statsComp.routeRows.find((r) => r.key === '/trailer')?.count).toBe(5);
    expect(statsComp.eventRows.find((e) => e.key === 'quick_game_started')?.count).toBe(5);
    expect(statsComp.eventRows.find((e) => e.key === 'research_export')?.count).toBe(1);
    expect(statsComp.referrerRows.find((r) => r.key === 'bildungsserver.de')?.count).toBe(5);
    expect(statsComp.referrerRows.find((r) => r.key === 'bpb.de')?.count).toBe(7);

    // Subtitle & resolution caption reflect local hourly values
    expect(statsComp.formattedDateRange).toContain('Letzte 24 Stunden');
    const caption = fixture.nativeElement.querySelector('[data-testid="telemetry-resolution-caption"]') as HTMLElement;
    expect(caption.textContent).toContain('Stundenwerte (lokale Uhrzeit)');

    // Hover last hour column to verify hourly tooltip range label ("Uhr")
    const hitRects = fixture.nativeElement.querySelectorAll('[data-testid="chart-day-hit"]');
    expect(hitRects.length).toBe(24);
    hitRects[23].dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    const tooltip = fixture.nativeElement.querySelector('[data-testid="chart-tooltip"]') as HTMLElement;
    expect(tooltip).toBeTruthy();
    expect(tooltip.textContent).toContain('Uhr');

    // Graceful zero-state when hourlySeries has not recorded its first hour yet
    gameServiceMock.getSystemStats.mockResolvedValue({
      ...SAMPLE_STATS_WITH_SERIES,
      telemetry: {
        ...SAMPLE_STATS_WITH_SERIES.telemetry!,
        viewsLast24h: 0,
        hourlySeries: [],
        firstRecordedHour: null,
      },
    });
    await component.loadData();
    fixture.detectChanges();
    expect(statsComp.chartDays.length).toBe(24);
    expect(statsComp.metricTiles.find((t) => t.key === 'total')?.count).toBe(0);
    expect(statsComp.referrerRows.length).toBe(0);
    const statusNote = fixture.nativeElement.querySelector(
      '[data-testid="telemetry-hourly-status-note"]',
    ) as HTMLElement;
    expect(statusNote?.textContent).toContain('Stundenreihe aktiv ab erstem Aufruf');
  });

  it('renders known backlinks table, noreferrer hints, and live verification results via Live-Status prüfen', async () => {
    gameServiceMock.getSystemStats.mockResolvedValue({
      ...SAMPLE_STATS_WITH_SERIES,
      telemetry: {
        ...SAMPLE_STATS_WITH_SERIES.telemetry!,
        referrers: { direct: 240, 'hubbs.schule': 14, 'github.com': 8 },
      },
    });
    gameServiceMock.checkBacklinkStatus = vi.fn().mockResolvedValue({
      checkedAt: '2026-11-16T18:30:00.000Z',
      results: [
        { id: 'bpb', ok: true, httpStatus: 200, linksToSoil: true, checkedAt: '2026-11-16T18:30:00.000Z' },
        { id: 'globaleslernen', ok: true, httpStatus: 200, linksToSoil: true, checkedAt: '2026-11-16T18:30:00.000Z' },
        { id: 'hubbs', ok: true, httpStatus: 200, linksToSoil: true, checkedAt: '2026-11-16T18:30:00.000Z' },
        { id: 'mundo', ok: true, httpStatus: 200, linksToSoil: true, checkedAt: '2026-11-16T18:30:00.000Z' },
        { id: 'github', ok: false, httpStatus: 404, linksToSoil: false, checkedAt: '2026-11-16T18:30:00.000Z' },
        { id: 'youtube', ok: false, httpStatus: 200, linksToSoil: false, checkedAt: '2026-11-16T18:30:00.000Z' },
      ],
    });

    await component.loadData();
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('[data-testid="superadmin-backlinks-card"]') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain('Bekannte Verlinkungen & Bildungsportale');
    expect(card.textContent).toContain('bpb.de');
    expect(card.textContent).toContain('globaleslernen.de');
    expect(card.textContent).toContain('hubbs.schule');
    expect(card.textContent).toContain('mundo.schule');
    expect(card.textContent).toContain('bne-portal.de');
    expect(card.textContent).toContain('Unterdrückt (noreferrer → Direktaufruf)');

    const bpbCount = fixture.nativeElement.querySelector('[data-testid="backlink-referrer-count-bpb"]') as HTMLElement;
    expect(bpbCount.textContent?.trim()).toBe('0 (via Direktaufruf)');

    const hubbsCount = fixture.nativeElement.querySelector(
      '[data-testid="backlink-referrer-count-hubbs"]',
    ) as HTMLElement;
    expect(hubbsCount.textContent?.trim()).toBe('14');

    expect(
      (fixture.nativeElement.querySelector('[data-testid="backlink-live-status-bpb"]') as HTMLElement).textContent,
    ).toContain('Live gelistet');
    expect(
      (fixture.nativeElement.querySelector('[data-testid="backlink-live-status-bne-portal"]') as HTMLElement)
        .textContent,
    ).toContain('Redaktionsprüfung');

    const checkBtn = fixture.nativeElement.querySelector('[data-testid="backlinks-check-btn"]') as HTMLButtonElement;
    checkBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(gameServiceMock.checkBacklinkStatus).toHaveBeenCalledTimes(1);
    expect(
      (fixture.nativeElement.querySelector('[data-testid="backlink-live-status-bpb"]') as HTMLElement).textContent,
    ).toContain('HTTP 200 · Link aktiv');
    expect(
      (fixture.nativeElement.querySelector('[data-testid="backlink-live-status-mundo"]') as HTMLElement).textContent,
    ).toContain('HTTP 200 · Link aktiv');
    expect(
      (fixture.nativeElement.querySelector('[data-testid="backlink-live-status-youtube"]') as HTMLElement).textContent,
    ).toContain('HTTP 200 · Link nicht im HTML');
    expect(
      (fixture.nativeElement.querySelector('[data-testid="backlink-live-status-github"]') as HTMLElement).textContent,
    ).toContain('Fehler / HTTP 404');
    expect(
      (fixture.nativeElement.querySelector('[data-testid="backlinks-checked-timestamp"]') as HTMLElement).textContent,
    ).toContain('Geprüft:');
  });

  it('renders Cloud + KI active game counts and the stacked active round distribution with Round 4 remaining-rounds breakdown and source filter', async () => {
    gameServiceMock.getSystemStats.mockResolvedValue({
      ...SAMPLE_STATS_WITH_SERIES,
      games: {
        total: 42,
        active: 18,
        deleted: 4,
        localActive: 7,
        localPlayedTotal: 65,
        localFinishedTotal: 25,
        roundDistribution: {
          buckets: [
            { round: 1, remaining: 5, roundLimit: 6, count: 2, source: 'local' },
            { round: 4, remaining: 6, roundLimit: 10, count: 2, source: 'local' },
            { round: 4, remaining: 6, roundLimit: 10, count: 1, source: 'cloud' },
            { round: 4, remaining: 16, roundLimit: 20, count: 1, source: 'local' },
            { round: 4, remaining: 16, roundLimit: 20, count: 1, source: 'cloud' },
            { round: 8, remaining: 2, roundLimit: 10, count: 2, source: 'local' },
            { round: 12, remaining: 8, roundLimit: 20, count: 1, source: 'cloud' },
          ],
          localActiveSessions: 7,
          cloudActiveInProgress: 3,
          hasLocalSessionDocs: true,
          localFinished30dByLength: [
            { roundLimit: 6, count: 10 },
            { roundLimit: 10, count: 6 },
            { roundLimit: 20, count: 9 },
          ],
          cloudFinishedByLength: [
            { roundLimit: 6, count: 8 },
            { roundLimit: 10, count: 4 },
            { roundLimit: 20, count: 8 },
          ],
        },
      },
      telemetry: {
        ...SAMPLE_STATS_WITH_SERIES.telemetry!,
        events: {
          quick_game_started: 100,
          quick_game_round_1: 65,
          quick_game_finished: 25,
          trailer_opened: 28,
          research_export: 7,
        },
      },
    });

    const localFixture = TestBed.createComponent(SuperAdminComponent);
    const localComp = localFixture.componentInstance;
    localFixture.detectChanges();
    await localFixture.whenStable();
    localFixture.detectChanges();

    const activeKpi = localFixture.nativeElement.querySelector(
      '[data-testid="superadmin-kpi-active-games"]',
    ) as HTMLElement;
    expect(activeKpi).toBeTruthy();
    expect(activeKpi.textContent).toContain('25');
    expect(activeKpi.textContent).toContain('18 Cloud · 7 KI');

    localComp.selectTab('users');
    await localFixture.whenStable();
    localFixture.detectChanges();
    const usersGamesCard = localFixture.nativeElement.querySelector(
      '[data-testid="superadmin-users-games-card"]',
    ) as HTMLElement;
    expect(usersGamesCard).toBeTruthy();
    expect(usersGamesCard.textContent).toContain('25');
    expect(usersGamesCard.textContent).toContain('18 aktiv');
    expect(usersGamesCard.textContent).toContain('7 aktiv (7T)');

    localComp.selectTab('analytics');
    localFixture.detectChanges();

    const statsDebug = localFixture.debugElement.query(By.directive(SuperAdminStatsComponent));
    const statsComp = statsDebug.componentInstance as SuperAdminStatsComponent;
    statsComp.selectRange('all');
    localFixture.detectChanges();

    expect(statsComp.eventRows.map((e) => e.key)).toEqual([
      'quick_game_started',
      'quick_game_starter_applied',
      'quick_game_round_1',
      'trailer_opened',
      'research_export',
      'feedback_opened',
      'feedback_submitted',
    ]);

    const distDebug = localFixture.debugElement.query(By.directive(SuperAdminRoundDistributionComponent));
    const distComp = distDebug.componentInstance as SuperAdminRoundDistributionComponent;
    const distEl = localFixture.nativeElement.querySelector(
      '[data-testid="superadmin-round-distribution"]',
    ) as HTMLElement;
    expect(distEl).toBeTruthy();

    // Continuous columns R1..R12 (never skipping empty rounds like R2, R3, R11)
    expect(distComp.columns.length).toBe(12);
    expect(distComp.columns.map((c) => c.shortLabel)).toEqual([
      'R1',
      'R2',
      'R3',
      'R4',
      'R5',
      'R6',
      'R7',
      'R8',
      'R9',
      'R10',
      'R11',
      'R12',
    ]);
    expect(distComp.totalActive).toBe(10);
    expect(distComp.totalFinished).toBe(45);
    expect(distEl.querySelector('[data-testid="round-dist-started"]')?.textContent).toContain('Gestartet (Gesamt):');
    expect(distEl.querySelector('[data-testid="round-dist-started"]')?.textContent).toContain('100');
    expect(distEl.querySelector('[data-testid="round-dist-active"]')?.textContent).toContain('10');
    expect(distEl.querySelector('[data-testid="round-dist-finished"]')?.textContent).toContain(
      '18× 6 Rd. · 10× 10 Rd. · 17× 20 Rd.',
    );

    // Florian's exact Round 4 example: 5 active games (3× 6 remaining [10er] + 2× 16 remaining [20er])
    const col4 = distComp.columns[3];
    expect(col4.round).toBe(4);
    expect(col4.total).toBe(5);
    expect(col4.localCount).toBe(3);
    expect(col4.cloudCount).toBe(2);
    expect(col4.segments.map((s) => ({ band: s.band, count: s.count }))).toEqual([
      { band: 'medium', count: 3 },
      { band: 'extended', count: 2 },
    ]);

    const col4El = distEl.querySelector('[data-testid="round-dist-col-4"]') as HTMLElement;
    expect(col4El.querySelector('[data-testid="round-dist-seg-medium"]')).toBeTruthy();
    expect(col4El.querySelector('[data-testid="round-dist-seg-extended"]')).toBeTruthy();
    col4El.dispatchEvent(new Event('mouseenter'));
    localFixture.detectChanges();

    const detailStrip = distEl.querySelector('[data-testid="round-dist-detail-strip"]') as HTMLElement;
    expect(detailStrip.textContent).toContain('Runde 4');
    expect(detailStrip.textContent).toContain('5 aktive Spiele');
    expect(detailStrip.textContent).toContain('3× noch 6 Runden (10er) · 2× noch 16 Runden (20er)');
    expect(detailStrip.textContent).toContain('3 KI · 2 Cloud');

    // Switch source filter to 'local' (Mensch vs. KI): R12 cloud disappears -> columns contract to R1..R8
    (distEl.querySelector('[data-testid="round-dist-source-local"]') as HTMLButtonElement).click();
    localFixture.detectChanges();
    expect(distComp.selectedSource).toBe('local');
    expect(distComp.columns.length).toBe(8);
    expect(distComp.totalActive).toBe(7);
    expect(distComp.columns[3].total).toBe(3);
    expect(distComp.columns[3].details).toEqual([
      { remaining: 6, roundLimit: 10, count: 2, band: 'medium' },
      { remaining: 16, roundLimit: 20, count: 1, band: 'extended' },
    ]);

    // Switch source filter to 'cloud': only Cloud active games remain (R4: 2, R12: 1)
    (distEl.querySelector('[data-testid="round-dist-source-cloud"]') as HTMLButtonElement).click();
    localFixture.detectChanges();
    expect(distComp.selectedSource).toBe('cloud');
    expect(distComp.columns.length).toBe(12);
    expect(distComp.totalActive).toBe(3);
    expect(distComp.columns[3].total).toBe(2);
    expect(distComp.columns[11].total).toBe(1);
    expect(distComp.columns[11].segments[0].band).toBe('long');
  });

  it('shows clean empty state and v3.5.7 local tracking note when no active round distribution buckets exist', async () => {
    gameServiceMock.getSystemStats.mockResolvedValue({
      ...SAMPLE_STATS_WITH_SERIES,
      games: {
        total: 10,
        active: 0,
        deleted: 1,
        localActive: 0,
        roundDistribution: {
          buckets: [],
          localActiveSessions: 0,
          cloudActiveInProgress: 0,
          hasLocalSessionDocs: false,
          localFinished30dByLength: [],
          cloudFinishedByLength: [],
        },
      },
    });

    const emptyFixture = TestBed.createComponent(SuperAdminComponent);
    emptyFixture.detectChanges();
    await emptyFixture.whenStable();
    emptyFixture.detectChanges();

    const emptyState = emptyFixture.nativeElement.querySelector('[data-testid="round-dist-empty"]') as HTMLElement;
    expect(emptyState).toBeTruthy();
    expect(emptyState.textContent).toContain('Aktuell keine laufenden Spiele');
    expect(emptyState.textContent).toContain('ab v3.5.7');
  });

  it('displays German labels for feedback_opened and feedback_submitted telemetry events', () => {
    const statsFixture = TestBed.createComponent(SuperAdminStatsComponent);
    const statsComp = statsFixture.componentInstance;
    statsComp.stats = {
      ...SAMPLE_STATS_WITH_SERIES,
      telemetry: {
        ...SAMPLE_STATS_WITH_SERIES.telemetry!,
        events: {
          ...SAMPLE_STATS_WITH_SERIES.telemetry!.events,
          feedback_opened: 14,
          feedback_submitted: 6,
        },
        dailySeries: undefined,
      },
    };
    statsComp.selectRange('all');
    statsFixture.detectChanges();

    const rows = statsComp.eventRows;
    expect(rows.find((r) => r.key === 'feedback_opened')).toMatchObject({
      label: 'Feedback geöffnet',
      count: 14,
    });
    expect(rows.find((r) => r.key === 'feedback_submitted')).toMatchObject({
      label: 'Feedback abgesendet',
      count: 6,
    });
  });

  it('filters unfinished and finished games in round distribution by the selected time range', () => {
    const statsFixture = TestBed.createComponent(SuperAdminStatsComponent);
    const statsComp = statsFixture.componentInstance;
    statsComp.referenceDate = '2026-11-16';
    statsComp.referenceHour = '2026-11-16T11';
    statsComp.stats = {
      ...SAMPLE_STATS_WITH_SERIES,
      games: {
        total: 10,
        active: 4,
        deleted: 0,
        roundDistribution: {
          buckets: [],
          localActiveSessions: 2,
          cloudActiveInProgress: 2,
          hasLocalSessionDocs: true,
          localFinished30dByLength: [],
          cloudFinishedByLength: [],
          items: [
            // Active within 24h (2026-11-16T09:00Z)
            {
              round: 3,
              remaining: 3,
              roundLimit: 6,
              source: 'local',
              status: 'in_progress',
              startedAtMs: null,
              lastActivityMs: Date.parse('2026-11-16T09:00:00.000Z'),
            },
            // Active within 7d (2026-11-12T10:00Z), outside 24h
            {
              round: 2,
              remaining: 4,
              roundLimit: 6,
              source: 'cloud',
              status: 'in_progress',
              startedAtMs: Date.parse('2026-11-11T08:00:00.000Z'),
              lastActivityMs: Date.parse('2026-11-12T10:00:00.000Z'),
            },
            // Spanning game: started 2026-11-01, last active 2026-11-16T08:00Z -> active in 24h, 7d, 28d, and custom [Nov 5..6]
            {
              round: 5,
              remaining: 1,
              roundLimit: 6,
              source: 'cloud',
              status: 'in_progress',
              startedAtMs: Date.parse('2026-11-01T08:00:00.000Z'),
              lastActivityMs: Date.parse('2026-11-16T08:00:00.000Z'),
            },
            // Stale game from 45 days ago -> only included in 3m/12m/all
            {
              round: 4,
              remaining: 6,
              roundLimit: 10,
              source: 'local',
              status: 'in_progress',
              startedAtMs: null,
              lastActivityMs: Date.parse('2026-10-01T12:00:00.000Z'),
            },
            // Finished within 24h
            {
              round: 6,
              remaining: 0,
              roundLimit: 6,
              source: 'local',
              status: 'finished',
              startedAtMs: null,
              lastActivityMs: Date.parse('2026-11-16T07:00:00.000Z'),
            },
            // Finished 60 days ago -> outside 28d, inside 3m/all
            {
              round: 12,
              remaining: 0,
              roundLimit: 12,
              source: 'cloud',
              status: 'finished',
              startedAtMs: Date.parse('2026-09-15T10:00:00.000Z'),
              lastActivityMs: Date.parse('2026-09-17T10:00:00.000Z'),
            },
            // Timestamp-less legacy finished game -> only included in 'all'
            {
              round: 20,
              remaining: 0,
              roundLimit: 20,
              source: 'cloud',
              status: 'finished',
              startedAtMs: null,
              lastActivityMs: 0,
            },
          ],
        },
      },
    };
    statsFixture.detectChanges();

    const distComp = statsFixture.debugElement.query(By.directive(SuperAdminRoundDistributionComponent))
      .componentInstance as SuperAdminRoundDistributionComponent;

    // Default 24h (2026-11-15T12:00Z .. 2026-11-16T11:59:59.999Z): 2 active (Nov 16 local + spanning cloud), 1 finished
    expect(statsComp.selectedRange).toBe('24h');
    expect(distComp.totalActive).toBe(2);
    expect(distComp.totalFinished).toBe(1);
    expect(statsFixture.nativeElement.querySelector('[data-testid="round-dist-active"]')?.textContent).toContain(
      'Aktiv (24 Std.):',
    );

    // Switch to 28d (2026-10-20 .. 2026-11-16): 3 active (excludes Oct 1), 1 finished (6 Rd.)
    statsComp.selectRange('28d');
    statsFixture.detectChanges();
    expect(distComp.totalActive).toBe(3);
    expect(distComp.maxRound).toBe(6);
    expect(distComp.totalFinished).toBe(1);
    expect(distComp.formattedFinishedBreakdown).toBe('1× 6 Rd.');

    // Switch to 3m: includes Oct 1 active (4 total) and Sep 17 finished (2 total), still excludes timestamp-less
    statsComp.selectRange('3m');
    statsFixture.detectChanges();
    expect(distComp.totalActive).toBe(4);
    expect(distComp.totalFinished).toBe(2);

    // Switch to 'all': includes all 4 active and all 3 finished (including timestamp-less legacy game)
    statsComp.selectRange('all');
    statsFixture.detectChanges();
    expect(distComp.totalActive).toBe(4);
    expect(distComp.totalFinished).toBe(3);
    expect(distComp.formattedFinishedBreakdown).toBe('1× 6 Rd. · 1× 12 Rd. · 1× 20 Rd.');
  });

  it('displays resolved mechanics versions on research rows, filters by version, and opens the spec & comparison modal without toggling expansion', async () => {
    const researchFixture = TestBed.createComponent(SuperAdminResearchComponent);
    const researchComp = researchFixture.componentInstance;
    const expandSpy = vi.fn();
    researchComp.toggleGameExpansion.subscribe(expandSpy);

    researchComp.researchGames = [
      {
        id: 'research_v3_explicit',
        name: 'Forschung v3 Explizit',
        hostUid: 'host-1',
        status: 'finished',
        mechanicsVersion: 3,
        currentRoundNumber: 10,
        settings: { length: 10, difficulty: 'normal', playerLabel: 'Team' },
        config: {} as any,
        players: {
          p1: {
            uid: 'p1',
            displayName: 'Team 1',
            isAi: false,
            capital: 120000,
            avgSoil: 102,
            submittedRound: 10,
          } as any,
        },
        createdAt: '2026-11-10T10:00:00.000Z' as any,
        updatedAt: '2026-11-10T11:00:00.000Z' as any,
        sourceType: 'cloud',
      },
      {
        id: 'research_local-v3_inferred',
        name: 'Forschung v3 Lokal',
        hostUid: 'host-2',
        status: 'finished',
        currentRoundNumber: 6,
        settings: { length: 6, difficulty: 'easy', playerLabel: 'Team' },
        config: {} as any,
        players: {},
        createdAt: '2026-11-15T12:00:00.000Z' as any,
        updatedAt: '2026-11-15T13:00:00.000Z' as any,
        sourceType: 'local',
      },
      {
        id: 'research_legacy_v2',
        name: 'Altbestand v2',
        hostUid: 'host-3',
        status: 'finished',
        currentRoundNumber: 20,
        settings: { length: 20, difficulty: 'hard', playerLabel: 'Team' },
        config: {} as any,
        players: {},
        createdAt: '2026-06-15T09:00:00.000Z' as any,
        updatedAt: '2026-06-15T10:00:00.000Z' as any,
        sourceType: 'cloud',
      },
    ];
    researchFixture.detectChanges();

    // 1. Each row renders its resolved mechanics version (v3 and legacy v2)
    const versionBtns = Array.from(
      researchFixture.nativeElement.querySelectorAll('[data-testid="superadmin-research-version-btn"]'),
    ) as HTMLButtonElement[];
    expect(versionBtns.map((btn) => btn.textContent?.trim())).toEqual(['v3', 'v3', 'v2']);
    expect(researchComp.availableMechanicsVersions).toEqual([
      { version: 3, count: 2 },
      { version: 2, count: 1 },
    ]);

    const countEl = researchFixture.nativeElement.querySelector(
      '[data-testid="superadmin-research-count"]',
    ) as HTMLElement;
    expect(countEl.textContent?.trim()).toBe('3 Datensätze');

    // 2. Filtering by version updates rows and dataset counter cleanly
    const filterSelect = researchFixture.nativeElement.querySelector(
      '[data-testid="superadmin-research-version-filter"]',
    ) as HTMLSelectElement;
    filterSelect.value = '2';
    filterSelect.dispatchEvent(new Event('change'));
    researchFixture.detectChanges();
    await researchFixture.whenStable();
    researchFixture.detectChanges();

    expect(researchComp.selectedMechanicsVersion).toBe(2);
    const filteredRowsV2 = researchFixture.nativeElement.querySelectorAll('[data-testid="superadmin-research-row"]');
    expect(filteredRowsV2.length).toBe(1);
    expect(filteredRowsV2[0].textContent).toContain('Altbestand v2');
    expect(countEl.textContent?.trim()).toBe('1 / 3 Datensätze');

    // Reset filter to all versions
    filterSelect.value = '';
    filterSelect.dispatchEvent(new Event('change'));
    researchFixture.detectChanges();
    expect(researchComp.selectedMechanicsVersion).toBeNull();
    expect(researchFixture.nativeElement.querySelectorAll('[data-testid="superadmin-research-row"]').length).toBe(3);

    // 3. Clicking v3 button opens modal with declarative spec without toggling row expansion
    const firstV3Btn = researchFixture.nativeElement.querySelector(
      '[data-testid="superadmin-research-version-btn"]',
    ) as HTMLButtonElement;
    firstV3Btn.click();
    researchFixture.detectChanges();

    expect(expandSpy).not.toHaveBeenCalled();
    const modal = researchFixture.nativeElement.querySelector(
      '[data-testid="superadmin-mechanics-modal"]',
    ) as HTMLElement;
    expect(modal).toBeTruthy();
    expect(modal.textContent).toContain('Spielmechanik v3');
    expect(modal.textContent).toContain('DEFAULT_ROUNDS / totalRounds');
    expect(modal.textContent).toContain('totalRounds / DEFAULT_ROUNDS');
    expect(modal.querySelector('[data-testid="superadmin-mechanics-download-btn"]')).toBeTruthy();
    expect(modal.querySelectorAll('[data-testid="superadmin-mechanics-rule-section"]').length).toBe(12);

    // 4. Selecting comparison version renders identical v3 <-> v3 and legacy v2 graceful notice
    const compareSelect = modal.querySelector(
      '[data-testid="superadmin-mechanics-compare-select"]',
    ) as HTMLSelectElement;
    compareSelect.value = '3';
    compareSelect.dispatchEvent(new Event('change'));
    researchFixture.detectChanges();

    const identicalEl = modal.querySelector('[data-testid="superadmin-mechanics-diff-identical"]') as HTMLElement;
    expect(identicalEl).toBeTruthy();
    expect(identicalEl.textContent).toContain('Identische Version – keine Unterschiede.');

    compareSelect.value = '2';
    compareSelect.dispatchEvent(new Event('change'));
    researchFixture.detectChanges();

    const unavailableEl = modal.querySelector('[data-testid="superadmin-mechanics-diff-unavailable"]') as HTMLElement;
    expect(unavailableEl).toBeTruthy();
    expect(unavailableEl.textContent).toContain('ab v3 verfügbar');

    // Escape dismisses modal
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    researchFixture.detectChanges();
    expect(researchFixture.nativeElement.querySelector('[data-testid="superadmin-mechanics-modal"]')).toBeNull();

    // Opening legacy v2 shows fallback notice and close button dismisses modal
    const refreshedVersionBtns = Array.from(
      researchFixture.nativeElement.querySelectorAll('[data-testid="superadmin-research-version-btn"]'),
    ) as HTMLButtonElement[];
    refreshedVersionBtns[2].click();
    researchFixture.detectChanges();

    const legacyModal = researchFixture.nativeElement.querySelector(
      '[data-testid="superadmin-mechanics-modal"]',
    ) as HTMLElement;
    expect(legacyModal).toBeTruthy();
    expect(legacyModal.querySelector('[data-testid="superadmin-mechanics-legacy-notice"]')).toBeTruthy();
    expect(legacyModal.querySelector('[data-testid="superadmin-mechanics-download-btn"]')).toBeNull();

    const closeBtn = legacyModal.querySelector('[data-testid="superadmin-mechanics-close-btn"]') as HTMLButtonElement;
    closeBtn.click();
    researchFixture.detectChanges();
    expect(researchFixture.nativeElement.querySelector('[data-testid="superadmin-mechanics-modal"]')).toBeNull();
  });

  it('paginates research games server-side, displays full totalCount (55), and preserves full versionBreakdown when filtering by version', async () => {
    const makeResearchGame = (idx: number, version = 3) => ({
      id: `research_game_${idx}`,
      name: `Forschungsspiel ${idx}`,
      hostUid: `host-${idx}`,
      status: 'finished',
      mechanicsVersion: version,
      currentRoundNumber: 10,
      settings: { length: 10, difficulty: 'normal', playerLabel: 'Team' },
      config: {} as any,
      players: {},
      createdAt: '2026-11-15T10:00:00.000Z' as any,
      updatedAt: '2026-11-15T11:00:00.000Z' as any,
      sourceType: 'cloud',
    });

    const page1Games = Array.from({ length: 20 }, (_, i) => makeResearchGame(i + 1, 3));
    const page2Games = Array.from({ length: 20 }, (_, i) => makeResearchGame(i + 21, 3));
    const v2Games = [makeResearchGame(55, 2)];

    gameServiceMock.getSystemStats.mockResolvedValue({
      ...SAMPLE_STATS_WITH_SERIES,
      research: { total: 55 },
    } as any);
    gameServiceMock.getResearchGames.mockImplementation(
      async (page: number, pageSize: number, filters?: { mechanicsVersion?: number }) => {
        if (filters?.mechanicsVersion === 2) {
          return {
            games: v2Games,
            total: 1,
            pagination: { page: 1, pageSize, total: 1, totalPages: 1 },
            summary: { versionBreakdown: { v2: 1 } } as any,
          };
        }
        return {
          games: page === 2 ? page2Games : page1Games,
          total: 55,
          pagination: { page, pageSize, total: 55, totalPages: 3 },
          summary: { versionBreakdown: { v3: 54, v2: 1 } } as any,
        };
      },
    );

    const pagFixture = TestBed.createComponent(SuperAdminComponent);
    const pagComp = pagFixture.componentInstance;
    pagFixture.detectChanges();
    await pagFixture.whenStable();
    pagFixture.detectChanges();

    pagComp.selectTab('research');
    await pagFixture.whenStable();
    pagFixture.detectChanges();

    expect(gameServiceMock.getResearchGames).toHaveBeenCalledWith(1, 20, undefined);

    const countEl = pagFixture.nativeElement.querySelector('[data-testid="superadmin-research-count"]') as HTMLElement;
    expect(countEl.textContent?.trim()).toBe('55 Datensätze');
    expect(pagFixture.nativeElement.querySelectorAll('[data-testid="superadmin-research-row"]').length).toBe(20);

    const paginationEl = pagFixture.nativeElement.querySelector(
      '[data-testid="superadmin-research-pagination"]',
    ) as HTMLElement;
    expect(paginationEl.textContent).toContain('Zeige 1–20 von 55');
    expect(paginationEl.textContent).toContain('Seite 1 / 3');

    const prevBtn = pagFixture.nativeElement.querySelector(
      '[data-testid="superadmin-research-prev-btn"]',
    ) as HTMLButtonElement;
    const nextBtn = pagFixture.nativeElement.querySelector(
      '[data-testid="superadmin-research-next-btn"]',
    ) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    // Navigate to page 2
    nextBtn.click();
    await pagFixture.whenStable();
    pagFixture.detectChanges();

    expect(gameServiceMock.getResearchGames).toHaveBeenCalledWith(2, 20, undefined);
    expect(paginationEl.textContent).toContain('Zeige 21–40 von 55');
    expect(paginationEl.textContent).toContain('Seite 2 / 3');
    expect(
      (pagFixture.nativeElement.querySelector('[data-testid="superadmin-research-row"]') as HTMLElement).textContent,
    ).toContain('Forschungsspiel 21');

    // Filter by version 2 -> resets to page 1, sends server-side filter, retains full versionBreakdown options
    const filterSelect = pagFixture.nativeElement.querySelector(
      '[data-testid="superadmin-research-version-filter"]',
    ) as HTMLSelectElement;
    filterSelect.value = '2';
    filterSelect.dispatchEvent(new Event('change'));
    await pagFixture.whenStable();
    pagFixture.detectChanges();

    expect(gameServiceMock.getResearchGames).toHaveBeenCalledWith(1, 20, { mechanicsVersion: 2 });
    expect(pagComp.researchPage).toBe(1);
    expect(pagFixture.nativeElement.querySelectorAll('[data-testid="superadmin-research-row"]').length).toBe(1);
    expect(countEl.textContent?.trim()).toBe('1 / 55 Datensätze');
    expect(paginationEl.textContent).toContain('Zeige 1–1 von 1');
    expect(paginationEl.textContent).toContain('Seite 1 / 1');

    const optionTexts = Array.from(filterSelect.options).map((o) => o.textContent?.trim());
    expect(optionTexts).toEqual(['Alle Versionen', 'v3 (54)', 'v2 (1)']);
  });

  it('paginates the teachers table client-side with 15 rows on page 1 and 7 rows on page 2 for 22 admins', async () => {
    const admins22 = Array.from({ length: 22 }, (_, i) => ({
      uid: `admin-${i + 1}`,
      email: `teacher${i + 1}@schule.de`,
      role: 'admin' as const,
      status: 'active' as const,
      gameCount: i,
      quota: 10,
      createdAt: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
    }));
    gameServiceMock.getAllAdmins.mockResolvedValue(admins22);

    await component.loadData();
    component.selectTab('users');
    await fixture.whenStable();
    fixture.detectChanges();

    const paginationEl = fixture.nativeElement.querySelector(
      '[data-testid="superadmin-users-pagination"]',
    ) as HTMLElement;
    expect(paginationEl).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="superadmin-user-row"]').length).toBe(15);
    expect(paginationEl.textContent).toContain('Zeige 1–15 von 22');
    expect(paginationEl.textContent).toContain('Seite 1 / 2');

    const prevBtn = fixture.nativeElement.querySelector(
      '[data-testid="superadmin-users-prev-btn"]',
    ) as HTMLButtonElement;
    const nextBtn = fixture.nativeElement.querySelector(
      '[data-testid="superadmin-users-next-btn"]',
    ) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    // Go to page 2 -> 7 remaining rows
    nextBtn.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('[data-testid="superadmin-user-row"]').length).toBe(7);
    expect(paginationEl.textContent).toContain('Zeige 16–22 von 22');
    expect(paginationEl.textContent).toContain('Seite 2 / 2');
    expect(prevBtn.disabled).toBe(false);
    expect(nextBtn.disabled).toBe(true);

    // Return to page 1
    prevBtn.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="superadmin-user-row"]').length).toBe(15);
    expect(paginationEl.textContent).toContain('Zeige 1–15 von 22');
  });

  it('displays low-engagement badge with tooltip and filters low-engagement research games on toggle', async () => {
    const lowGame: any = {
      id: 'research_local-low',
      name: 'Anonymized Game',
      status: 'finished',
      sourceType: 'local',
      mechanicsVersion: 3,
      currentRoundNumber: 8,
      settings: { length: 8, difficulty: 'normal' },
      updatedAt: new Date('2026-11-10T10:00:00Z'),
      isLowEngagement: true,
      engagement: {
        roundsPlayed: 8,
        parcelChangeRounds: 1,
        decisionChangeRounds: 1,
        totalChangedSlots: 12,
        changeRate: 0.143,
        isLowEngagement: true,
      },
      players: {
        p1: { uid: 'p1', displayName: 'Team 1', isAi: false, capital: 90000, avgSoil: 80, submittedRound: 8 },
      },
    };
    const activeGame: any = {
      id: 'research_local-active',
      name: 'Anonymized Game',
      status: 'finished',
      sourceType: 'local',
      mechanicsVersion: 3,
      currentRoundNumber: 8,
      settings: { length: 8, difficulty: 'normal' },
      updatedAt: new Date('2026-11-11T10:00:00Z'),
      isLowEngagement: false,
      engagement: {
        roundsPlayed: 8,
        parcelChangeRounds: 7,
        decisionChangeRounds: 7,
        totalChangedSlots: 120,
        changeRate: 1,
        isLowEngagement: false,
      },
      players: {
        p1: { uid: 'p1', displayName: 'Team 1', isAi: false, capital: 130000, avgSoil: 105, submittedRound: 8 },
      },
    };

    gameServiceMock.getResearchGames.mockImplementation(
      async (page: number, pageSize: number, filters?: { excludeLowEngagement?: boolean }) => {
        if (filters?.excludeLowEngagement) {
          return {
            games: [activeGame],
            total: 1,
            pagination: { page, pageSize, total: 1, totalPages: 1 },
            summary: { versionBreakdown: { v3: 1 }, lowEngagementGames: 0 } as any,
          };
        }
        return {
          games: [lowGame, activeGame],
          total: 2,
          pagination: { page, pageSize, total: 2, totalPages: 1 },
          summary: { versionBreakdown: { v3: 2 }, lowEngagementGames: 1 } as any,
        };
      },
    );

    const engFixture = TestBed.createComponent(SuperAdminComponent);
    const engComp = engFixture.componentInstance;
    engFixture.detectChanges();
    await engFixture.whenStable();
    engFixture.detectChanges();

    engComp.selectTab('research');
    await engFixture.whenStable();
    engFixture.detectChanges();

    expect(gameServiceMock.getResearchGames).toHaveBeenCalledWith(1, 20, undefined);
    const badges = engFixture.nativeElement.querySelectorAll(
      '[data-testid="superadmin-research-low-engagement-badge"]',
    );
    expect(badges.length).toBe(1);
    expect(badges[0].textContent?.trim()).toBe('Wenig Interaktion');
    expect(badges[0].getAttribute('title')).toBe('1 Parzellenwechsel, 12 geänderte Felder');

    const toggle = engFixture.nativeElement.querySelector(
      '[data-testid="superadmin-research-exclude-low-engagement"]',
    ) as HTMLInputElement;
    expect(toggle).toBeTruthy();
    toggle.click();
    await engFixture.whenStable();
    engFixture.detectChanges();

    expect(gameServiceMock.getResearchGames).toHaveBeenCalledWith(1, 20, { excludeLowEngagement: true });
    expect(engFixture.nativeElement.querySelectorAll('[data-testid="superadmin-research-row"]').length).toBe(1);
    expect(
      engFixture.nativeElement.querySelectorAll('[data-testid="superadmin-research-low-engagement-badge"]').length,
    ).toBe(0);
  });

  it('should render star-only feedback entries cleanly without an empty comment box', async () => {
    gameServiceMock.getAllFeedback.mockResolvedValue([
      {
        id: 'rating_abc123',
        category: 'other',
        rating: 5,
        comment: '',
        status: 'new',
        createdAt: { seconds: 1710000000, nanoseconds: 0 },
        updatedAt: { seconds: 1710000000, nanoseconds: 0 },
      },
      {
        id: 'fb_with_comment',
        category: 'mechanics',
        rating: 4,
        comment: 'Sehr hilfreich im Unterricht!',
        status: 'new',
        createdAt: { seconds: 1710000000, nanoseconds: 0 },
        updatedAt: { seconds: 1710000000, nanoseconds: 0 },
      },
    ]);

    const fbFixture = TestBed.createComponent(SuperAdminComponent);
    const fbComp = fbFixture.componentInstance;
    fbFixture.detectChanges();
    await fbFixture.whenStable();
    fbFixture.detectChanges();

    fbComp.selectTab('feedback');
    await fbFixture.whenStable();
    fbFixture.detectChanges();

    const starOnlyPlaceholder = fbFixture.nativeElement.querySelector(
      '[data-testid="feedback-star-only"]',
    ) as HTMLElement;
    expect(starOnlyPlaceholder).toBeTruthy();
    expect(starOnlyPlaceholder.textContent?.trim()).toBe('Nur Sterne-Bewertung (ohne Kommentar)');
    expect(fbFixture.nativeElement.textContent).toContain('Sehr hilfreich im Unterricht!');
  });
});
