import { describe, expect, it } from 'vitest';
import packageJson from '../../package.json';
import { CONTRACT_DEFINITIONS, GAME_CONSTANTS } from './game-constants';
import {
  CURRENT_MECHANICS_VERSION,
  compareMechanicsVersions,
  getMechanicsSpec,
  inferLegacyMechanicsVersion,
  listMechanicsVersions,
  MECHANICS_CHANGELOG,
  MECHANICS_SPECS,
  resolveMechanicsVersion,
  V3_RELEASE_CUTOFF_ISO,
} from './mechanics-registry';
import type { MechanicsVersionSpec } from './types';

describe('mechanics-registry', () => {
  it('aligns CURRENT_MECHANICS_VERSION with the major version in package.json', () => {
    const majorFromPackage = Number(packageJson.version.split('.')[0]);
    expect(CURRENT_MECHANICS_VERSION).toBe(3);
    expect(CURRENT_MECHANICS_VERSION).toBe(majorFromPackage);
  });

  it('derives MECHANICS_SPECS[CURRENT_MECHANICS_VERSION] 100% from GAME_CONSTANTS and CONTRACT_DEFINITIONS', () => {
    const currentSpec = getMechanicsSpec();
    expect(currentSpec).toBeTruthy();
    expect(currentSpec).toBe(MECHANICS_SPECS[CURRENT_MECHANICS_VERSION]);

    const { organicYieldFactor, ...specGameConstants } = currentSpec!.constants;
    expect(organicYieldFactor).toBe(0.4);
    expect(specGameConstants).toEqual(GAME_CONSTANTS);
    expect(currentSpec!.contracts).toEqual(CONTRACT_DEFINITIONS);
  });

  it('keeps MECHANICS_SPECS[3] strictly state-only without changelog or bugfix rationale prose', () => {
    const serialized = JSON.stringify(MECHANICS_SPECS[3]).toLowerCase();
    const forbiddenPatterns = [
      'geändert von',
      'geandert von',
      'vorher',
      'früher',
      'bugfix',
      'changed from',
      'previously',
      'because of bug',
    ];
    for (const pattern of forbiddenPatterns) {
      expect(serialized).not.toContain(pattern);
    }

    // Changelog lives separately in MECHANICS_CHANGELOG
    expect(MECHANICS_CHANGELOG.length).toBeGreaterThanOrEqual(1);
    expect(MECHANICS_CHANGELOG[0].version).toBe(3);
  });

  it('lists available versions with hasFullSpec flags and returns null for unknown specs', () => {
    const overview = listMechanicsVersions();
    expect(overview.currentVersion).toBe(3);
    const v3 = overview.versions.find((v) => v.version === 3);
    const v2 = overview.versions.find((v) => v.version === 2);
    expect(v3?.hasFullSpec).toBe(true);
    expect(v2?.hasFullSpec).toBe(false);
    expect(getMechanicsSpec(3)?.label).toBe('v3');
    expect(getMechanicsSpec(2)).toBeNull();
    expect(getMechanicsSpec(99)).toBeNull();
    expect(getMechanicsSpec(0)).toBeNull();
  });

  it('reports identical diff for compareMechanicsVersions(3, 3) and accurately diffs v3 vs mock v4', () => {
    const sameDiff = compareMechanicsVersions(3, 3);
    expect(sameDiff).toBeTruthy();
    expect(sameDiff!.identical).toBe(true);
    expect(sameDiff!.summary.totalChanges).toBe(0);
    expect(sameDiff!.changes).toEqual([]);
    expect(sameDiff!.changelog).toEqual([]);

    expect(compareMechanicsVersions(2, 3)).toBeNull();

    const v3 = MECHANICS_SPECS[3];
    const v4Mock: MechanicsVersionSpec = structuredClone(v3);
    v4Mock.version = 4;
    v4Mock.label = 'v4';
    v4Mock.releasedAt = '2027-01-15';
    v4Mock.constants.organicYieldFactor = 0.5; // +0.1 (+25%)
    v4Mock.constants.SUBSIDIES.BASE = 240; // +20 (+9.09%)
    v4Mock.constants.SOIL.NEW_HUMUS_CAP = 250; // added
    v4Mock.rules.insolvency.easyModeExempt = undefined; // removed
    v4Mock.rules.insolvency.capitalThreshold = -40000; // +10000 (+20%)
    v4Mock.contracts[0].reward = 4200; // +700 (+20%)

    const diff = compareMechanicsVersions(3, 4, { 3: v3, 4: v4Mock });
    expect(diff).toBeTruthy();
    expect(diff!.identical).toBe(false);
    expect(diff!.summary.totalChanges).toBe(6);
    expect(diff!.summary.added).toBe(1);
    expect(diff!.summary.removed).toBe(1);
    expect(diff!.summary.changed).toBe(4);
    expect(diff!.summary.byDomain).toEqual({
      scaling: 0,
      constants: 3,
      contracts: 1,
      rules: 2,
    });

    const organicChange = diff!.changes.find((c) => c.path === 'constants.organicYieldFactor');
    expect(organicChange).toEqual({
      domain: 'constants',
      path: 'constants.organicYieldFactor',
      kind: 'changed',
      before: 0.4,
      after: 0.5,
      delta: 0.1,
      percentChange: 25,
    });

    const addedField = diff!.changes.find((c) => c.path === 'constants.SOIL.NEW_HUMUS_CAP');
    expect(addedField).toEqual({
      domain: 'constants',
      path: 'constants.SOIL.NEW_HUMUS_CAP',
      kind: 'added',
      before: undefined,
      after: 250,
    });

    const removedRule = diff!.changes.find((c) => c.path === 'rules.insolvency.easyModeExempt');
    expect(removedRule).toEqual({
      domain: 'rules',
      path: 'rules.insolvency.easyModeExempt',
      kind: 'removed',
      before: true,
      after: undefined,
    });

    const contractChange = diff!.changes.find((c) => c.path === 'contracts.legume-initiative.reward');
    expect(contractChange).toEqual({
      domain: 'contracts',
      path: 'contracts.legume-initiative.reward',
      kind: 'changed',
      before: 3500,
      after: 4200,
      delta: 700,
      percentChange: 20,
    });
  });

  it('infers legacy mechanics version from createdAt timestamps relative to V3_RELEASE_CUTOFF_ISO', () => {
    expect(V3_RELEASE_CUTOFF_ISO).toBe('2026-10-27T00:00:00.000Z');
    expect(inferLegacyMechanicsVersion('2026-05-10T00:00:00Z')).toBe(2);
    expect(inferLegacyMechanicsVersion('2026-10-26T23:59:59.999Z')).toBe(2);
    expect(inferLegacyMechanicsVersion('2026-10-27T00:00:00Z')).toBe(3);
    expect(inferLegacyMechanicsVersion('2026-11-29T12:00:00Z')).toBe(3);
    expect(inferLegacyMechanicsVersion(undefined)).toBe(3);
    expect(inferLegacyMechanicsVersion(null)).toBe(3);
    expect(inferLegacyMechanicsVersion('')).toBe(3);
    expect(inferLegacyMechanicsVersion('not-a-date')).toBe(3);
    expect(inferLegacyMechanicsVersion('1970-01-01T00:00:00.000Z')).toBe(3);

    expect(resolveMechanicsVersion(4, '2026-05-10T00:00:00Z')).toBe(4);
    expect(resolveMechanicsVersion(undefined, '2026-05-10T00:00:00Z')).toBe(2);
    expect(resolveMechanicsVersion(0, '2026-11-01T00:00:00Z')).toBe(3);
  });
});
