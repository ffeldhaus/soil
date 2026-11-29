import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'vitest';
import { CONTRACT_DEFINITIONS, GAME_CONSTANTS } from './game-constants';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sourcesPath = path.join(__dirname, '../../sources.json');
const sources = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));

function verifyLeafRule(targetVal: any, sourceVal: any, currentPath: string, effectiveUri: string): void {
  if (targetVal === undefined) {
    throw new Error(`${currentPath} is missing in GAME_CONSTANTS`);
  }

  if (!effectiveUri || typeof effectiveUri !== 'string' || effectiveUri.trim().length === 0) {
    throw new Error(`${currentPath} is missing a non-empty uri in sources.json`);
  }

  if (sourceVal.exact !== undefined && JSON.stringify(targetVal) !== JSON.stringify(sourceVal.exact)) {
    throw new Error(`${currentPath} is ${targetVal}, expected exact ${sourceVal.exact} (Ref: ${effectiveUri})`);
  }

  if (sourceVal.range !== undefined) {
    const [min, max] = sourceVal.range;
    if (targetVal < min || targetVal > max) {
      throw new Error(`${currentPath} is ${targetVal}, expected range [${min}, ${max}] (Ref: ${effectiveUri})`);
    }
  }
}

function isLeafRule(sourceVal: any): boolean {
  return Boolean(
    sourceVal && typeof sourceVal === 'object' && (sourceVal.exact !== undefined || sourceVal.range !== undefined),
  );
}

function verifyEntry(obj: any, key: string, sourceVal: any, currentPath: string, inheritedUri: string): void {
  if (key === 'uri' || key === 'description' || key === 'local_uri' || key === 'reviewed') return;
  const newPath = currentPath ? `${currentPath}.${key}` : key;
  const nextUri =
    sourceVal && typeof sourceVal === 'object' && typeof sourceVal.uri === 'string' && sourceVal.uri.trim().length > 0
      ? sourceVal.uri
      : inheritedUri;

  if (sourceVal && typeof sourceVal === 'object' && 'uri' in sourceVal) {
    if (typeof sourceVal.uri !== 'string' || sourceVal.uri.trim().length === 0) {
      throw new Error(`${newPath} has an empty uri in sources.json`);
    }
  }

  if (isLeafRule(sourceVal)) {
    verifyLeafRule(obj[key], sourceVal, newPath, nextUri);
    return;
  }
  if (sourceVal && typeof sourceVal === 'object') {
    if (obj[key] === undefined) {
      throw new Error(`${newPath} is missing in target constants`);
    }
    verify(obj[key], sourceVal, newPath, nextUri);
  }
}

function verify(obj: any, source: any, currentPath = '', inheritedUri = ''): void {
  if (!source || typeof source !== 'object') return;
  for (const key of Object.keys(source)) {
    verifyEntry(obj, key, source[key], currentPath, inheritedUri);
  }
}

describe('Game Constants Verification', () => {
  it('should match GAME_CONSTANTS values and require non-empty URIs in sources.json', () => {
    verify(GAME_CONSTANTS, sources.GAME_CONSTANTS);
  });

  it('should match CONTRACT_DEFINITIONS rewards and require non-empty URIs in sources.json', () => {
    const contractsById = Object.fromEntries(CONTRACT_DEFINITIONS.map((c) => [c.id, c]));
    verify(contractsById, sources.CONTRACT_DEFINITIONS, 'CONTRACT_DEFINITIONS');
  });
});
