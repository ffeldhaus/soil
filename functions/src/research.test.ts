import { expect } from 'chai';
import * as sinon from 'sinon';
import {
  db,
  internalAnonymizeAndUploadForResearch,
  internalGetGameState,
  internalGetResearchGames,
  internalGetRoundData,
} from './index';
import {
  buildPublicResearchDataset,
  CSV_COLUMNS,
  checkPublicRateLimit,
  computeResearchEngagement,
  computeResearchSummary,
  formatResearchGamesAsCsv,
  handleResearchApiHttpRequest,
  handleResearchMcpHttpRequest,
  processMcpJsonRpc,
  resetRateLimitStore,
  sanitizeResearchGameForPublic,
} from './research.service';

describe('Public Research Service, API & MCP Server', () => {
  let sandbox: sinon.SinonSandbox;

  const sampleRawResearchGames = [
    {
      id: 'research_local-101',
      name: 'Original Secret Name',
      status: 'finished',
      currentRoundNumber: 2,
      migratedFrom: 'local-101',
      hostUid: 'secret-host-uid',
      hostEmail: 'secret@university.edu',
      settings: { length: 10, difficulty: 'normal', playerLabel: 'Team' },
      config: { numPlayers: 1, numRounds: 10, numAi: 1, advancedPricingEnabled: false },
      createdAt: '2026-03-01T10:00:00.000Z',
      updatedAt: '2026-03-01T11:00:00.000Z',
      players: {
        'player-research_local-101-1': {
          uid: 'player-research_local-101-1',
          displayName: 'Team 1',
          isAi: false,
          playerNumber: 1,
          capital: 120000,
          currentRound: 2,
          avgSoil: 102,
          avgNutrition: 98,
          history: [
            {
              number: 1,
              avgSoil: 101,
              avgNutrition: 99,
              decision: {
                machines: 1,
                organic: true,
                fertilizer: false,
                pesticide: false,
                organisms: true,
                parcels: { 0: 'Wheat', 1: 'Wheat', 2: 'Fieldbean', 3: 'Potato' },
              },
              result: {
                profit: 10000,
                capital: 110000,
                income: 25000,
                subsidies: 4000,
                expenses: { seeds: 5000, labor: 4000, running: 4000, investments: 2000, total: 15000 },
                events: { weather: 'Normal', vermin: [] },
              },
            },
            {
              number: 2,
              avgSoil: 102,
              avgNutrition: 98,
              decision: {
                machines: 1,
                organic: true,
                fertilizer: false,
                pesticide: false,
                organisms: false,
                parcels: { 0: 'Fieldbean', 1: 'Barley', 2: 'Wheat', 3: 'Oat' },
              },
              result: {
                profit: 10000,
                capital: 120000,
                income: 26000,
                subsidies: 4000,
                expenses: { seeds: 5000, labor: 5000, running: 4000, investments: 2000, total: 16000 },
                events: { weather: 'Drought', vermin: ['aphid', 'beetle'] },
              },
            },
          ],
        },
        'player-research_local-101-2': {
          uid: 'player-research_local-101-2',
          displayName: 'Team 2',
          isAi: true,
          aiLevel: 'middle',
          playerNumber: 2,
          capital: 95000,
          currentRound: 2,
          avgSoil: 94,
          avgNutrition: 90,
          history: [],
        },
      },
    },
    {
      id: 'research_cloud-202',
      name: 'Classroom Game',
      status: 'finished',
      currentRoundNumber: 1,
      mechanicsVersion: 3,
      migratedFrom: 'cloud-202',
      settings: { length: 15, difficulty: 'hard', playerLabel: 'Group' },
      config: { numPlayers: 2, numRounds: 15, numAi: 0, advancedPricingEnabled: true },
      createdAt: '2026-03-02T10:00:00.000Z',
      updatedAt: '2026-03-02T12:00:00.000Z',
      players: {
        'player-research_cloud-202-1': {
          uid: 'player-research_cloud-202-1',
          displayName: 'Team 1',
          isAi: false,
          playerNumber: 1,
          capital: 80000,
          currentRound: 1,
          avgSoil: 90,
          avgNutrition: 85,
          sustainabilityScore: 810,
          history: [
            {
              number: 1,
              avgSoil: 90,
              avgNutrition: 85,
              decision: {
                machines: 2,
                organic: false,
                fertilizer: true,
                pesticide: true,
                organisms: false,
                parcels: { 0: 'Corn', 1: 'Corn', 2: 'Beet', 3: 'Rapeseed' },
              },
              result: {
                profit: -20000,
                capital: 80000,
                income: 18000,
                subsidies: 1000,
                expenses: { seeds: 8000, labor: 10000, running: 10000, investments: 10000, total: 38000 },
                events: { weather: 'Flood', vermin: [] },
              },
            },
          ],
        },
      },
    },
  ];

  function stubResearchFirestore(games = sampleRawResearchGames) {
    const collectionStub = sandbox.stub(db, 'collection');

    const docs = games.map((g) => ({
      id: g.id,
      exists: true,
      data: () => g,
    }));

    const queryMock = {
      orderBy: sandbox.stub().returnsThis(),
      limit: sandbox.stub().returnsThis(),
      get: sandbox.stub().resolves({ empty: docs.length === 0, docs }),
    };

    const docStub = sandbox.stub().callsFake((docId: string) => {
      const found = games.find((g) => g.id === docId);
      return {
        id: docId,
        get: sandbox.stub().resolves({
          id: docId,
          exists: !!found,
          data: () => found,
        }),
        collection: sandbox
          .stub()
          .withArgs('rounds')
          .returns({
            get: sandbox.stub().resolves({
              docs: found
                ? [
                    {
                      data: () => ({
                        number: 1,
                        events: { weather: 'Normal', vermin: [] },
                        playerData: {
                          [Object.keys(found.players)[0]]: found.players[Object.keys(found.players)[0]].history[0],
                        },
                      }),
                    },
                  ]
                : [],
            }),
            doc: sandbox.stub().callsFake((roundDocId: string) => {
              const rNum = Number(String(roundDocId).replace('round_', ''));
              const firstPlayer = found ? found.players[Object.keys(found.players)[0]] : null;
              const roundObj = firstPlayer?.history?.find((h: any) => h.number === rNum) || firstPlayer?.history?.[0];
              return {
                get: sandbox.stub().resolves({
                  exists: !!roundObj,
                  data: () => ({
                    number: rNum,
                    playerData: firstPlayer ? { [firstPlayer.uid]: roundObj } : {},
                  }),
                }),
              };
            }),
          }),
      };
    });

    collectionStub.withArgs('research_games').returns({
      ...queryMock,
      doc: docStub,
    } as any);

    collectionStub.withArgs('system_insights').returns({
      orderBy: sandbox.stub().returns({
        limit: sandbox.stub().returns({
          get: sandbox.stub().resolves({
            empty: false,
            docs: [
              {
                data: () => ({
                  strategies: [{ name: 'Organic Right', description: 'Diverse rotation with legumes' }],
                  balancingReport: { summary: 'Balanced economy', issues: [], cropAnalysis: [] },
                  gameCount: 42,
                  createdAt: '2026-03-03T00:00:00.000Z',
                }),
              },
            ],
          }),
        }),
      }),
    } as any);

    return { collectionStub, docStub };
  }

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    resetRateLimitStore();
  });

  afterEach(() => {
    sandbox.restore();
    resetRateLimitStore();
  });

  describe('sanitizeResearchGameForPublic', () => {
    it('strips migratedFrom and internal fields while deriving sourceType and sustainabilityScore', () => {
      const sanitized = sanitizeResearchGameForPublic(sampleRawResearchGames[0]);

      expect(sanitized.id).to.equal('research_local-101');
      expect(sanitized.name).to.equal('Anonymized Game');
      expect(sanitized.sourceType).to.equal('local');
      expect(sanitized).to.not.have.property('migratedFrom');
      expect(sanitized).to.not.have.property('hostUid');
      expect(sanitized).to.not.have.property('hostEmail');

      const p1 = sanitized.players['player-research_local-101-1'];
      expect(p1.displayName).to.equal('Team 1');
      expect(p1.sustainabilityScore).to.be.a('number');
      expect(p1.sustainabilityScore).to.be.greaterThan(1000);
    });

    it('derives cloud sourceType for multiplayer or cloud-migrated games and preserves mechanicsVersion', () => {
      const legacySanitized = sanitizeResearchGameForPublic(sampleRawResearchGames[0]);
      expect(legacySanitized.mechanicsVersion).to.equal(2); // inferred from pre-cutoff 2026-03-01 createdAt

      const sanitized = sanitizeResearchGameForPublic(sampleRawResearchGames[1]);
      expect(sanitized.sourceType).to.equal('cloud');
      expect(sanitized.mechanicsVersion).to.equal(3);
      expect(sanitized).to.not.have.property('migratedFrom');

      const postCutoffSanitized = sanitizeResearchGameForPublic({
        ...sampleRawResearchGames[0],
        mechanicsVersion: undefined,
        createdAt: '2026-11-10T10:00:00.000Z',
      });
      expect(postCutoffSanitized.mechanicsVersion).to.equal(3);
    });
  });

  describe('computeResearchSummary & buildPublicResearchDataset', () => {
    it('computes accurate aggregate statistics, crop shares, and versionBreakdown across games', () => {
      const sanitizedGames = sampleRawResearchGames.map(sanitizeResearchGameForPublic);
      const summary = computeResearchSummary(sanitizedGames);

      expect(summary.totalGames).to.equal(2);
      expect(summary.totalHumanPlayers).to.equal(2);
      expect(summary.totalAiPlayers).to.equal(1);
      expect(summary.totalRoundsPlayed).to.equal(3);
      expect(summary.avgFinalCapital).to.equal(100000);
      expect(summary.avgFinalSoil).to.equal(96);
      expect(summary.avgFinalNutrition).to.equal(91.5);
      // 2 of 3 human round decisions were organic (66.7%)
      expect(summary.organicDecisionShare).to.equal(66.7);
      expect(summary.fertilizerDecisionShare).to.equal(33.3);
      expect(summary.pesticideDecisionShare).to.equal(33.3);
      expect(summary.organismsDecisionShare).to.equal(33.3);
      // 3 of 12 total human parcels were Wheat (25%)
      expect(summary.cropShares.Wheat).to.equal(25);
      expect(summary.difficultyBreakdown).to.deep.equal({ easy: 0, normal: 1, hard: 1 });
      expect(summary.sourceBreakdown).to.deep.equal({ local: 1, cloud: 1 });
      expect(summary.versionBreakdown).to.deep.equal({ v2: 1, v3: 1 });
    });

    it('filters dataset by difficulty, sourceType, organicOnly, and mechanicsVersion', async () => {
      stubResearchFirestore();

      const allData = await buildPublicResearchDataset(db, { page: 1, pageSize: 10 });
      expect(allData.total).to.equal(2);
      expect(allData.latestInsight?.gameCount).to.equal(42);

      const organicData = await buildPublicResearchDataset(db, { organicOnly: true });
      expect(organicData.total).to.equal(1);
      expect(organicData.games[0].id).to.equal('research_local-101');

      const hardCloudData = await buildPublicResearchDataset(db, { difficulty: 'hard', sourceType: 'cloud' });
      expect(hardCloudData.total).to.equal(1);
      expect(hardCloudData.games[0].id).to.equal('research_cloud-202');

      const v3Only = await buildPublicResearchDataset(db, { mechanicsVersion: 3 });
      expect(v3Only.total).to.equal(1);
      expect(v3Only.games[0].id).to.equal('research_cloud-202');
      expect(v3Only.summary.versionBreakdown).to.deep.equal({ v3: 1 });

      const v2Only = await buildPublicResearchDataset(db, { mechanicsVersion: 2 });
      expect(v2Only.total).to.equal(1);
      expect(v2Only.games[0].id).to.equal('research_local-101');
    });
  });

  describe('formatResearchGamesAsCsv', () => {
    it('formats games into RFC-4180 CSV with expected columns and values including mechanicsVersion', () => {
      const csv = formatResearchGamesAsCsv(sampleRawResearchGames);
      const lines = csv.split('\n');

      expect(lines[0]).to.equal(CSV_COLUMNS.join(','));
      expect(CSV_COLUMNS[0]).to.equal('gameId');
      expect(CSV_COLUMNS[1]).to.equal('mechanicsVersion');
      // 2 rounds from game 1 + 1 round from game 2 = 3 data rows + 1 header row
      expect(lines.length).to.equal(4);
      expect(lines[1]).to.include(
        'research_local-101,2,local,normal,2,player-research_local-101-1,Team 1,false,1,true',
      );
      expect(lines[2]).to.include('Drought,aphid;beetle');
      expect(lines[3]).to.include('research_cloud-202,3,cloud,hard,1,player-research_cloud-202-1,Team 1,false,1,false');
    });
  });

  describe('Unauthenticated Read Access for research_games in getGameState & getRoundData', () => {
    it('allows unauthenticated getGameState and getRoundData for research_games while stripping migratedFrom', async () => {
      stubResearchFirestore();

      const stateResult = await internalGetGameState({
        data: { gameId: 'research_local-101' },
        auth: undefined,
      });

      expect(stateResult.game.id).to.equal('research_local-101');
      expect(stateResult.game).to.not.have.property('migratedFrom');
      expect(stateResult.playerState?.displayName).to.equal('Team 1');

      const roundResult = await internalGetRoundData({
        data: { gameId: 'research_local-101', roundNumber: 1 },
        auth: undefined,
      });
      expect(roundResult.number).to.equal(1);
      expect(roundResult.decision.organic).to.be.true;
    });

    it('rejects unauthenticated getGameState for normal games in the games collection', async () => {
      const { collectionStub } = stubResearchFirestore([]);
      collectionStub.withArgs('games').returns({
        doc: sandbox.stub().returns({
          get: sandbox.stub().resolves({ exists: true, data: () => ({ id: 'normal-game-1', players: {} }) }),
        }),
      } as any);

      try {
        await internalGetGameState({
          data: { gameId: 'normal-game-1' },
          auth: undefined,
        });
        expect.fail('Should have thrown unauthenticated error');
      } catch (err: any) {
        expect(err.code).to.equal('unauthenticated');
      }
    });

    it('prevents non-host players from reading another player targetUid or seeing other players pendingDecisions', async () => {
      const { collectionStub } = stubResearchFirestore([]);
      collectionStub.withArgs('users').returns({
        doc: sandbox.stub().returns({
          get: sandbox.stub().resolves({ exists: false }),
        }),
      } as any);
      collectionStub.withArgs('games').returns({
        doc: sandbox.stub().returns({
          get: sandbox.stub().resolves({
            exists: true,
            data: () => ({
              id: 'normal-game-1',
              hostUid: 'teacher-uid',
              currentRoundNumber: 0,
              players: {
                'player-normal-game-1-1': {
                  uid: 'player-normal-game-1-1',
                  displayName: 'Team 1',
                  submittedRound: 0,
                  pendingDecisions: { parcels: { 0: 'Potato' } },
                },
                'player-normal-game-1-2': {
                  uid: 'player-normal-game-1-2',
                  displayName: 'Team 2',
                  submittedRound: 0,
                  pendingDecisions: { parcels: { 0: 'Wheat' } },
                },
              },
            }),
          }),
          collection: sandbox.stub().returns({
            doc: sandbox.stub().returns({
              get: sandbox.stub().resolves({ exists: false }),
            }),
          }),
        }),
      } as any);

      // Player 1 trying to pass targetUid of Player 2 must be denied
      try {
        await internalGetGameState({
          data: { gameId: 'normal-game-1', targetUid: 'player-normal-game-1-2' },
          auth: { uid: 'player-normal-game-1-1', token: {} },
        });
        expect.fail('Should have thrown permission-denied');
      } catch (err: any) {
        expect(err.code).to.equal('permission-denied');
      }

      try {
        await internalGetRoundData({
          data: { gameId: 'normal-game-1', roundNumber: 0, targetUid: 'player-normal-game-1-2' },
          auth: { uid: 'player-normal-game-1-1', token: {} },
        });
        expect.fail('Should have thrown permission-denied');
      } catch (err: any) {
        expect(err.code).to.equal('permission-denied');
      }

      // Player 1 fetching their own state should see their own pendingDecisions but NOT Player 2's pendingDecisions
      const p1State = await internalGetGameState({
        data: { gameId: 'normal-game-1' },
        auth: { uid: 'player-normal-game-1-1', token: {} },
      });
      expect(p1State.game.players['player-normal-game-1-1'].pendingDecisions).to.exist;
      expect(p1State.game.players['player-normal-game-1-2'].pendingDecisions).to.be.undefined;
      expect(p1State.game.players['player-normal-game-1-2'].submittedRound).to.equal(0);

      // Host teacher can inspect Player 2 via targetUid
      const hostView = await internalGetGameState({
        data: { gameId: 'normal-game-1', targetUid: 'player-normal-game-1-2' },
        auth: { uid: 'teacher-uid', token: {} },
      });
      expect(hostView.playerState?.displayName).to.equal('Team 2');
    });

    it('allows unauthenticated getResearchGames callable with rate limiting', async () => {
      stubResearchFirestore();
      const res = await internalGetResearchGames({ data: { page: 1, pageSize: 10 } });
      expect(res.total).to.equal(2);
      expect(res.games[0]).to.not.have.property('migratedFrom');
      expect(res.summary.totalGames).to.equal(2);
    });
  });

  describe('Public Read-Only HTTP API (handleResearchApiHttpRequest)', () => {
    function createMockRes() {
      const headers: Record<string, string> = {};
      const res: any = {
        statusCode: 200,
        headers,
        body: undefined as any,
        setHeader(k: string, v: string) {
          headers[k] = v;
        },
        status(code: number) {
          res.statusCode = code;
          return res;
        },
        json(payload: any) {
          res.body = payload;
          return res;
        },
        send(payload: any) {
          res.body = payload;
          return res;
        },
      };
      return res;
    }

    it('serves JSON summary, single game trajectory, CSV export, and rejects non-GET requests', async () => {
      stubResearchFirestore();

      // 1. Non-GET rejected with 405
      const postRes = createMockRes();
      await handleResearchApiHttpRequest(db, { method: 'POST', query: {} }, postRes);
      expect(postRes.statusCode).to.equal(405);

      // 2. GET summary
      const summaryRes = createMockRes();
      await handleResearchApiHttpRequest(db, { method: 'GET', query: { difficulty: 'normal' } }, summaryRes);
      expect(summaryRes.statusCode).to.equal(200);
      expect(summaryRes.body.total).to.equal(1);
      expect(summaryRes.body.summary.totalGames).to.equal(1);

      // 3. GET single game with rounds
      const gameRes = createMockRes();
      await handleResearchApiHttpRequest(db, { method: 'GET', query: { gameId: 'research_local-101' } }, gameRes);
      expect(gameRes.statusCode).to.equal(200);
      expect(gameRes.body.game.id).to.equal('research_local-101');
      expect(gameRes.body.rounds).to.have.length(1);

      // 4. GET CSV export
      const csvRes = createMockRes();
      await handleResearchApiHttpRequest(db, { method: 'GET', query: { format: 'csv' } }, csvRes);
      expect(csvRes.statusCode).to.equal(200);
      expect(csvRes.headers['Content-Type']).to.include('text/csv');
      expect(csvRes.body).to.include('gameId,mechanicsVersion,sourceType,difficulty');

      // 5. GET filtered by mechanicsVersion (JSON & CSV)
      const v3JsonRes = createMockRes();
      await handleResearchApiHttpRequest(db, { method: 'GET', query: { mechanicsVersion: '3' } }, v3JsonRes);
      expect(v3JsonRes.statusCode).to.equal(200);
      expect(v3JsonRes.body.total).to.equal(1);
      expect(v3JsonRes.body.games[0].id).to.equal('research_cloud-202');

      const v3CsvRes = createMockRes();
      await handleResearchApiHttpRequest(
        db,
        { method: 'GET', query: { format: 'csv', mechanicsVersion: '3' } },
        v3CsvRes,
      );
      expect(v3CsvRes.statusCode).to.equal(200);
      expect(v3CsvRes.body.split('\n')).to.have.length(2);
      expect(v3CsvRes.body).to.include('research_cloud-202,3,cloud');
    });

    it('serves mechanics registry endpoints (?resource=mechanics & ?resource=mechanics-diff)', async () => {
      stubResearchFirestore();

      const versionsRes = createMockRes();
      await handleResearchApiHttpRequest(db, { method: 'GET', query: { resource: 'mechanics' } }, versionsRes);
      expect(versionsRes.statusCode).to.equal(200);
      expect(versionsRes.body.currentVersion).to.equal(3);
      expect(versionsRes.body.versions).to.be.an('array');

      const specRes = createMockRes();
      await handleResearchApiHttpRequest(
        db,
        { method: 'GET', query: { resource: 'mechanics', version: '3' } },
        specRes,
      );
      expect(specRes.statusCode).to.equal(200);
      expect(specRes.body.version).to.equal(3);
      expect(specRes.body.constants.organicYieldFactor).to.equal(0.4);

      const unknownSpecRes = createMockRes();
      await handleResearchApiHttpRequest(
        db,
        { method: 'GET', query: { resource: 'mechanics', version: '2' } },
        unknownSpecRes,
      );
      expect(unknownSpecRes.statusCode).to.equal(404);

      const badSpecRes = createMockRes();
      await handleResearchApiHttpRequest(
        db,
        { method: 'GET', query: { resource: 'mechanics', version: 'abc' } },
        badSpecRes,
      );
      expect(badSpecRes.statusCode).to.equal(400);

      const diffRes = createMockRes();
      await handleResearchApiHttpRequest(
        db,
        { method: 'GET', query: { resource: 'mechanics-diff', from: '3', to: '3' } },
        diffRes,
      );
      expect(diffRes.statusCode).to.equal(200);
      expect(diffRes.body.identical).to.be.true;
      expect(diffRes.body.summary.totalChanges).to.equal(0);

      const badDiffRes = createMockRes();
      await handleResearchApiHttpRequest(
        db,
        { method: 'GET', query: { resource: 'mechanics-diff', from: '3' } },
        badDiffRes,
      );
      expect(badDiffRes.statusCode).to.equal(400);

      const missingDiffRes = createMockRes();
      await handleResearchApiHttpRequest(
        db,
        { method: 'GET', query: { resource: 'mechanics-diff', from: '2', to: '3' } },
        missingDiffRes,
      );
      expect(missingDiffRes.statusCode).to.equal(404);
    });

    it('enforces per-IP rate limiting', () => {
      for (let i = 0; i < 60; i++) {
        expect(checkPublicRateLimit('127.0.0.1', 60, 60_000).allowed).to.be.true;
      }
      expect(checkPublicRateLimit('127.0.0.1', 60, 60_000).allowed).to.be.false;
    });
  });

  describe('Public Stateless MCP Server (processMcpJsonRpc & handleResearchMcpHttpRequest)', () => {
    it('handles initialize, tools/list, tools/call, and resources/read', async () => {
      stubResearchFirestore();

      const initRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05' },
      });
      expect(initRes.result.serverInfo.name).to.equal('soil-research-mcp');

      const toolsListRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
      });
      expect(toolsListRes.result.tools).to.have.length(7);

      const summaryCallRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_research_summary', arguments: {} },
      });
      expect(summaryCallRes.result.isError).to.be.false;
      const parsedSummary = JSON.parse(summaryCallRes.result.content[0].text);
      expect(parsedSummary.summary.totalGames).to.equal(2);
      expect(parsedSummary.summary.versionBreakdown).to.deep.equal({ v2: 1, v3: 1 });

      const v3SummaryCallRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 31,
        method: 'tools/call',
        params: { name: 'get_research_summary', arguments: { mechanicsVersion: 3 } },
      });
      expect(v3SummaryCallRes.result.isError).to.be.false;
      const parsedV3Summary = JSON.parse(v3SummaryCallRes.result.content[0].text);
      expect(parsedV3Summary.summary.totalGames).to.equal(1);

      const v2GamesListCallRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 32,
        method: 'tools/call',
        params: { name: 'list_research_games', arguments: { mechanicsVersion: 2 } },
      });
      expect(v2GamesListCallRes.result.isError).to.be.false;
      const parsedV2Games = JSON.parse(v2GamesListCallRes.result.content[0].text);
      expect(parsedV2Games.total).to.equal(1);
      expect(parsedV2Games.games[0].id).to.equal('research_local-101');

      const trajectoryCallRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'get_research_game_trajectory', arguments: { gameId: 'research_local-101' } },
      });
      expect(trajectoryCallRes.result.isError).to.be.false;
      const parsedTrajectory = JSON.parse(trajectoryCallRes.result.content[0].text);
      expect(parsedTrajectory.game.id).to.equal('research_local-101');
      expect(parsedTrajectory.game).to.not.have.property('migratedFrom');

      const constantsCallRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'get_game_constants_and_sources', arguments: { section: 'crops' } },
      });
      expect(constantsCallRes.result.isError).to.be.false;
      const parsedConstants = JSON.parse(constantsCallRes.result.content[0].text);
      expect(parsedConstants.crops).to.have.property('Wheat');

      const versionsCallRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 51,
        method: 'tools/call',
        params: { name: 'list_mechanics_versions', arguments: {} },
      });
      expect(versionsCallRes.result.isError).to.be.false;
      const parsedVersions = JSON.parse(versionsCallRes.result.content[0].text);
      expect(parsedVersions.currentVersion).to.equal(3);

      const specCallRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 52,
        method: 'tools/call',
        params: { name: 'get_mechanics_spec', arguments: { version: 3 } },
      });
      expect(specCallRes.result.isError).to.be.false;
      const parsedSpec = JSON.parse(specCallRes.result.content[0].text);
      expect(parsedSpec.version).to.equal(3);
      expect(parsedSpec.constants.organicYieldFactor).to.equal(0.4);

      const diffCallRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 53,
        method: 'tools/call',
        params: { name: 'compare_mechanics_versions', arguments: { fromVersion: 3, toVersion: 3 } },
      });
      expect(diffCallRes.result.isError).to.be.false;
      const parsedDiff = JSON.parse(diffCallRes.result.content[0].text);
      expect(parsedDiff.identical).to.be.true;

      const invalidDiffCallRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 54,
        method: 'tools/call',
        params: { name: 'compare_mechanics_versions', arguments: { fromVersion: 2, toVersion: 3 } },
      });
      expect(invalidDiffCallRes.result.isError).to.be.true;

      const resourcesListRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 60,
        method: 'resources/list',
      });
      expect(resourcesListRes.result.resources).to.have.length(4);

      const resourceReadRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 6,
        method: 'resources/read',
        params: { uri: 'soil://research/summary' },
      });
      expect(resourceReadRes.result.contents[0].uri).to.equal('soil://research/summary');

      const mechVersionsRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 61,
        method: 'resources/read',
        params: { uri: 'soil://research/mechanics/versions' },
      });
      expect(mechVersionsRes.result.contents[0].uri).to.equal('soil://research/mechanics/versions');
      expect(JSON.parse(mechVersionsRes.result.contents[0].text).currentVersion).to.equal(3);

      const mechCurrentRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 62,
        method: 'resources/read',
        params: { uri: 'soil://research/mechanics/current' },
      });
      expect(mechCurrentRes.result.contents[0].uri).to.equal('soil://research/mechanics/current');
      expect(JSON.parse(mechCurrentRes.result.contents[0].text).version).to.equal(3);

      // HTTP GET returns server metadata
      let httpStatus = 0;
      let httpBody: any = null;
      await handleResearchMcpHttpRequest(
        db,
        { method: 'GET', headers: {} },
        {
          setHeader: () => {},
          status(c: number) {
            httpStatus = c;
            return this;
          },
          json(b: any) {
            httpBody = b;
            return this;
          },
          send(b: any) {
            httpBody = b;
            return this;
          },
        },
      );
      expect(httpStatus).to.equal(200);
      expect(httpBody.name).to.equal('soil-research-mcp');
    });
  });

  describe('Low-Engagement Metrics, Retroactive Hydration & Filtering', () => {
    function makeParcels(fillCrop: string, overrides: Record<number, string> = {}): Record<string, string> {
      const parcels: Record<string, string> = {};
      for (let i = 0; i < 40; i++) {
        parcels[String(i)] = overrides[i] ?? fillCrop;
      }
      return parcels;
    }

    function makeLowEngagementGame(id: string) {
      // 5 rounds where parcels only change once (5 slots changed) -> low engagement
      const baseParcels = makeParcels('Wheat');
      const slightlyChanged = makeParcels('Wheat', { 0: 'Corn', 1: 'Corn', 2: 'Corn', 3: 'Corn', 4: 'Corn' });
      return {
        id,
        name: 'Low Engagement Game',
        status: 'finished',
        currentRoundNumber: 5,
        mechanicsVersion: 3,
        settings: { length: 5, difficulty: 'normal', playerLabel: 'Team' },
        config: { numPlayers: 1, numRounds: 5, numAi: 0, advancedPricingEnabled: false },
        createdAt: '2026-11-10T10:00:00.000Z',
        updatedAt: '2026-11-10T11:00:00.000Z',
        players: {
          [`player-${id}-1`]: {
            uid: `player-${id}-1`,
            displayName: 'Team 1',
            isAi: false,
            playerNumber: 1,
            capital: 90000,
            currentRound: 5,
            avgSoil: 80,
            avgNutrition: 85,
            history: [1, 2, 3, 4, 5].map((num) => ({
              number: num,
              avgSoil: 80,
              avgNutrition: 85,
              decision: {
                machines: 1,
                organic: false,
                fertilizer: false,
                pesticide: false,
                organisms: false,
                parcels: num >= 2 ? slightlyChanged : baseParcels,
              },
              result: {
                profit: -2000,
                capital: 90000,
                income: 10000,
                subsidies: 0,
                events: { weather: 'Normal', vermin: [] },
              },
            })),
          },
        },
      };
    }

    function makeEngagedGame(id: string) {
      // 5 rounds where 10 parcels rotate every round -> 4 parcelChangeRounds, 40 totalChangedSlots
      const crops = ['Wheat', 'Fieldbean', 'Potato', 'Barley', 'Rapeseed'];
      return {
        id,
        name: 'Engaged Game',
        status: 'finished',
        currentRoundNumber: 5,
        mechanicsVersion: 3,
        settings: { length: 5, difficulty: 'normal', playerLabel: 'Team' },
        config: { numPlayers: 1, numRounds: 5, numAi: 0, advancedPricingEnabled: false },
        createdAt: '2026-11-11T10:00:00.000Z',
        updatedAt: '2026-11-11T11:00:00.000Z',
        players: {
          [`player-${id}-1`]: {
            uid: `player-${id}-1`,
            displayName: 'Team 1',
            isAi: false,
            playerNumber: 1,
            capital: 130000,
            currentRound: 5,
            avgSoil: 104,
            avgNutrition: 100,
            history: [1, 2, 3, 4, 5].map((num) => {
              const overrides: Record<number, string> = {};
              for (let slot = 0; slot < 10; slot++) {
                overrides[slot] = crops[(num + slot) % crops.length];
              }
              return {
                number: num,
                avgSoil: 104,
                avgNutrition: 100,
                decision: {
                  machines: 1,
                  organic: true,
                  fertilizer: false,
                  pesticide: false,
                  organisms: true,
                  parcels: makeParcels('Wheat', overrides),
                },
                result: {
                  profit: 6000,
                  capital: 130000,
                  income: 22000,
                  subsidies: 3000,
                  events: { weather: 'Normal', vermin: [] },
                },
              };
            }),
          },
        },
      };
    }

    it('computes exact engagement metrics and does not flag short 1-2 round fixtures', () => {
      // Short 1-2 round games in sampleRawResearchGames should NOT be flagged
      const shortEng = computeResearchEngagement(sampleRawResearchGames[0]);
      expect(shortEng.roundsPlayed).to.equal(2);
      expect(shortEng.isLowEngagement).to.be.false;

      const lowGame = makeLowEngagementGame('research_local-low');
      const lowEng = computeResearchEngagement(lowGame);
      expect(lowEng).to.deep.equal({
        roundsPlayed: 5,
        parcelChangeRounds: 1,
        decisionChangeRounds: 1,
        totalChangedSlots: 5,
        changeRate: 0.25,
        isLowEngagement: true,
      });

      const engagedGame = makeEngagedGame('research_local-high');
      const highEng = computeResearchEngagement(engagedGame);
      expect(highEng).to.deep.equal({
        roundsPlayed: 5,
        parcelChangeRounds: 4,
        decisionChangeRounds: 4,
        totalChangedSlots: 40,
        changeRate: 1,
        isLowEngagement: false,
      });

      // Multiplayer: one engaged + one low-engagement human -> NOT low-engagement overall
      const mixedMulti = {
        players: {
          p1: Object.values(lowGame.players)[0],
          p2: Object.values(engagedGame.players)[0],
        },
      };
      const mixedEng = computeResearchEngagement(mixedMulti);
      expect(mixedEng.isLowEngagement).to.be.false;
      expect(mixedEng.parcelChangeRounds).to.equal(4);
      expect(mixedEng.totalChangedSlots).to.equal(40);

      // 6-round genuine 2-year crop-rotation strategy (2 large parcel rebuilds + bio toggle -> 3 decision changes, >=40 slots)
      const layoutA = makeParcels('Grass', Object.fromEntries([...Array(24).keys()].map((i) => [i, 'Pea'])));
      const layoutB = makeParcels('Grass', Object.fromEntries([...Array(16).keys()].map((i) => [i, 'Potato'])));
      const layoutC = makeParcels('Grass', Object.fromEntries([...Array(24).keys()].map((i) => [i, 'Potato'])));
      const twoYearRotationGame = {
        ...makeEngagedGame('research_local-rot'),
        engagement: {
          roundsPlayed: 6,
          parcelChangeRounds: 2,
          decisionChangeRounds: 3,
          totalChangedSlots: 40,
          changeRate: 0.4,
          isLowEngagement: true, // stale persisted boolean must be re-evaluated cleanly
        },
        players: {
          'player-rot-1': {
            uid: 'player-rot-1',
            displayName: 'Team 1',
            isAi: false,
            playerNumber: 1,
            capital: 301654,
            currentRound: 6,
            avgSoil: 81,
            avgNutrition: 90,
            history: [
              { number: 1, decision: { organic: false, parcels: layoutA }, result: { capital: 95000 } },
              { number: 2, decision: { organic: true, parcels: layoutA }, result: { capital: 111000 } },
              { number: 3, decision: { organic: false, parcels: layoutB }, result: { capital: 229000 } },
              { number: 4, decision: { organic: false, parcels: layoutB }, result: { capital: 217000 } },
              { number: 5, decision: { organic: false, parcels: layoutC }, result: { capital: 350000 } },
              { number: 6, decision: { organic: false, parcels: layoutC }, result: { capital: 301654 } },
            ],
          },
        },
      };
      const rotSanitized = sanitizeResearchGameForPublic(twoYearRotationGame);
      expect(rotSanitized.engagement.parcelChangeRounds).to.equal(2);
      expect(rotSanitized.engagement.decisionChangeRounds).to.equal(3);
      expect(rotSanitized.engagement.totalChangedSlots).to.equal(32);
      // 32 slots < 40 -> still flagged; with >=40 slots (e.g. 64 slots) it is NOT low-engagement
      const layoutBFull = makeParcels('Potato');
      const layoutCFull = makeParcels('Grass');
      const highSlotTwoYear = {
        ...twoYearRotationGame,
        players: {
          'player-rot-1': {
            ...twoYearRotationGame.players['player-rot-1'],
            history: [
              { number: 1, decision: { organic: false, parcels: layoutA }, result: { capital: 95000 } },
              { number: 2, decision: { organic: true, parcels: layoutA }, result: { capital: 111000 } },
              { number: 3, decision: { organic: false, parcels: layoutBFull }, result: { capital: 229000 } },
              { number: 4, decision: { organic: false, parcels: layoutBFull }, result: { capital: 217000 } },
              { number: 5, decision: { organic: false, parcels: layoutCFull }, result: { capital: 350000 } },
              { number: 6, decision: { organic: false, parcels: layoutCFull }, result: { capital: 301654 } },
            ],
          },
        },
      };
      const highSlotSanitized = sanitizeResearchGameForPublic(highSlotTwoYear);
      expect(highSlotSanitized.engagement.parcelChangeRounds).to.equal(2);
      expect(highSlotSanitized.engagement.decisionChangeRounds).to.equal(3);
      expect(highSlotSanitized.engagement.totalChangedSlots).to.equal(80);
      expect(highSlotSanitized.isLowEngagement).to.be.false;
    });

    it('hydrates engagement retroactively and filters excludeLowEngagement across callable, REST, CSV & MCP', async () => {
      const lowGame = makeLowEngagementGame('research_local-low');
      const engagedGame = makeEngagedGame('research_local-high');
      stubResearchFirestore([lowGame as any, engagedGame as any]);

      // Retroactive hydration via sanitizeResearchGameForPublic
      const sanitizedLow = sanitizeResearchGameForPublic(lowGame);
      expect(sanitizedLow.isLowEngagement).to.be.true;
      expect(sanitizedLow.engagement.parcelChangeRounds).to.equal(1);

      // Unfiltered dataset includes both and reports lowEngagementGames in summary
      const unfiltered = await internalGetResearchGames({ data: { page: 1, pageSize: 1 } });
      expect(unfiltered.total).to.equal(2);
      expect(unfiltered.pagination.totalPages).to.equal(2);
      expect(unfiltered.summary.lowEngagementGames).to.equal(1);

      // excludeLowEngagement filters BEFORE pagination so total & paging are exact
      const filtered = await internalGetResearchGames({
        data: { page: 1, pageSize: 1, excludeLowEngagement: true },
      });
      expect(filtered.total).to.equal(1);
      expect(filtered.pagination.totalPages).to.equal(1);
      expect(filtered.games).to.have.length(1);
      expect(filtered.games[0].id).to.equal('research_local-high');
      expect(filtered.summary.lowEngagementGames).to.equal(0);

      // CSV includes trailing engagement columns
      expect(CSV_COLUMNS.slice(-3)).to.deep.equal(['is_low_engagement', 'parcel_change_rounds', 'total_changed_slots']);
      const csv = formatResearchGamesAsCsv([lowGame]);
      const csvLines = csv.split('\n');
      expect(csvLines[0].endsWith('is_low_engagement,parcel_change_rounds,total_changed_slots')).to.be.true;
      expect(csvLines[1].endsWith(',true,1,5')).to.be.true;

      // REST API ?excludeLowEngagement=true (JSON & CSV)
      const createRes = () => {
        const res: any = {
          statusCode: 200,
          headers: {} as Record<string, string>,
          body: undefined as any,
          setHeader(k: string, v: string) {
            res.headers[k] = v;
          },
          status(code: number) {
            res.statusCode = code;
            return res;
          },
          json(payload: any) {
            res.body = payload;
            return res;
          },
          send(payload: any) {
            res.body = payload;
            return res;
          },
        };
        return res;
      };

      const restJsonRes = createRes();
      await handleResearchApiHttpRequest(db, { method: 'GET', query: { excludeLowEngagement: 'true' } }, restJsonRes);
      expect(restJsonRes.statusCode).to.equal(200);
      expect(restJsonRes.body.total).to.equal(1);
      expect(restJsonRes.body.games[0].id).to.equal('research_local-high');

      const restCsvRes = createRes();
      await handleResearchApiHttpRequest(
        db,
        { method: 'GET', query: { format: 'csv', excludeLowEngagement: '1' } },
        restCsvRes,
      );
      expect(restCsvRes.statusCode).to.equal(200);
      expect(restCsvRes.body).to.include('research_local-high');
      expect(restCsvRes.body).to.not.include('research_local-low');

      // MCP list_research_games & get_research_summary with excludeLowEngagement
      const mcpListRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 91,
        method: 'tools/call',
        params: { name: 'list_research_games', arguments: { excludeLowEngagement: true } },
      });
      const parsedList = JSON.parse(mcpListRes.result.content[0].text);
      expect(parsedList.total).to.equal(1);
      expect(parsedList.games[0].id).to.equal('research_local-high');

      const mcpSummaryRes = await processMcpJsonRpc(db, {
        jsonrpc: '2.0',
        id: 92,
        method: 'tools/call',
        params: { name: 'get_research_summary', arguments: { excludeLowEngagement: true } },
      });
      const parsedSummary = JSON.parse(mcpSummaryRes.result.content[0].text);
      expect(parsedSummary.summary.totalGames).to.equal(1);
    });

    it('persists engagement and isLowEngagement on internalAnonymizeAndUploadForResearch', async () => {
      const lowGame = makeLowEngagementGame('local-upload-low');
      const playerObj = Object.values(lowGame.players)[0];
      playerObj.history[0].decision.machines = 3;
      (playerObj.history[0].result as any).machineRealLevel = 2.5;
      const savedDocs: any[] = [];
      const savedRounds: Record<string, any> = {};

      const collectionStub = sandbox.stub(db, 'collection');
      const researchCollectionMock = {
        where: sandbox.stub().returns({
          limit: sandbox.stub().returns({
            get: sandbox.stub().resolves({ empty: true, docs: [] }),
          }),
        }),
        doc: sandbox.stub().callsFake((id: string) => ({
          id,
          collection: sandbox.stub().returns({
            doc: sandbox.stub().callsFake((roundId: string) => ({ id: roundId })),
          }),
        })),
      };
      collectionStub.withArgs('research_games').returns(researchCollectionMock as any);
      collectionStub.withArgs('system_metadata').returns({
        doc: sandbox.stub().returns({ id: 'analysis' }),
      } as any);

      sandbox.stub(db, 'runTransaction').callsFake(async (fn: any) => {
        const tx = {
          get: sandbox.stub().resolves({ data: () => ({ gameCount: 0 }) }),
          set: sandbox.stub().callsFake((ref: any, data: any) => {
            if (ref?.id?.startsWith('research_')) {
              savedDocs.push(data);
            } else if (ref?.id?.startsWith('round_')) {
              savedRounds[ref.id] = data;
            }
          }),
        };
        return await fn(tx);
      });

      const res = await internalAnonymizeAndUploadForResearch(lowGame, {
        [playerObj.uid]: [undefined, ...playerObj.history],
      });
      expect(res.status).to.equal('uploaded');
      expect(savedDocs).to.have.length(1);
      expect(savedDocs[0].isLowEngagement).to.be.true;
      expect(savedDocs[0].engagement).to.deep.equal({
        roundsPlayed: 5,
        parcelChangeRounds: 1,
        decisionChangeRounds: 1,
        totalChangedSlots: 5,
        changeRate: 0.25,
        isLowEngagement: true,
      });

      // Verify decision.machines and result.machineRealLevel survive anonymization & public sanitization
      const anonPlayer = Object.values(savedDocs[0].players)[0] as any;
      expect(anonPlayer.history[0].decision.machines).to.equal(3);
      expect(anonPlayer.history[0].result.machineRealLevel).to.equal(2.5);
      const round1Player = Object.values(savedRounds.round_1.playerData)[0] as any;
      expect(round1Player.decision.machines).to.equal(3);
      expect(round1Player.result.machineRealLevel).to.equal(2.5);
      const publicDoc = sanitizeResearchGameForPublic(savedDocs[0]);
      const publicPlayer = Object.values(publicDoc.players)[0];
      expect(publicPlayer.history[0].decision?.machines).to.equal(3);
      expect((publicPlayer.history[0].result as any)?.machineRealLevel).to.equal(2.5);
    });
  });
});
