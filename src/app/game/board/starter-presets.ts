import type { CropType } from '../../types';

export interface StarterPreset {
  id: string;
  label: string;
  parcels: Record<number, CropType>;
}

const GRID_ROWS = 5;
const GRID_COLS = 8;

function buildParcelsFromRows(rows: readonly (readonly CropType[])[]): Record<number, CropType> {
  const parcels: Record<number, CropType> = {};
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      parcels[row * GRID_COLS + col] = rows[row][col];
    }
  }
  return parcels;
}

function rowOf(crop: CropType): readonly CropType[] {
  return Array.from({ length: GRID_COLS }, () => crop);
}

function splitRow(left: CropType, right: CropType): readonly CropType[] {
  return [left, left, left, left, right, right, right, right];
}

function quarterRow(c1: CropType, c2: CropType, c3: CropType, c4: CropType): readonly CropType[] {
  return [c1, c1, c2, c2, c3, c3, c4, c4];
}

/**
 * Five roughly equivalent Round-1 starter layouts on the 5x8 (40 ha) field grid.
 * Each variant combines 16 ha cereals, 8 ha legumes, 8 ha broad-leaf/cash crop,
 * 4 ha grass (animals), and 4 ha fallow (green strip) in clear geometric strips or
 * blocks so players can easily inspect and rotate crops in subsequent years.
 */
export const ROUND_ONE_STARTER_PRESETS: readonly StarterPreset[] = [
  {
    id: 'klassisch-weizen',
    label: 'Klassische Streifen',
    parcels: buildParcelsFromRows([
      rowOf('Wheat'),
      rowOf('Barley'),
      rowOf('Fieldbean'),
      rowOf('Rapeseed'),
      splitRow('Grass', 'Fallow'),
    ]),
  },
  {
    id: 'hackfrucht-mix',
    label: 'Hackfrucht-Fruchtfolge',
    parcels: buildParcelsFromRows([
      splitRow('Wheat', 'Beet'),
      splitRow('Wheat', 'Beet'),
      splitRow('Fieldbean', 'Rye'),
      splitRow('Fieldbean', 'Rye'),
      splitRow('Grass', 'Fallow'),
    ]),
  },
  {
    id: 'kartoffel-roggen',
    label: 'Kartoffel & Roggen',
    parcels: buildParcelsFromRows([
      rowOf('Potato'),
      rowOf('Rye'),
      splitRow('Fallow', 'Grass'),
      rowOf('Pea'),
      rowOf('Oat'),
    ]),
  },
  {
    id: 'mais-leguminosen',
    label: 'Mais & Leguminosen',
    parcels: buildParcelsFromRows([
      splitRow('Corn', 'Wheat'),
      splitRow('Corn', 'Wheat'),
      splitRow('Barley', 'Fieldbean'),
      splitRow('Barley', 'Fieldbean'),
      splitRow('Fallow', 'Grass'),
    ]),
  },
  {
    id: 'vielfalt-bloecke',
    label: 'Vielfalt-Blöcke',
    parcels: buildParcelsFromRows([
      quarterRow('Wheat', 'Beet', 'Pea', 'Oat'),
      quarterRow('Wheat', 'Beet', 'Pea', 'Oat'),
      quarterRow('Wheat', 'Beet', 'Pea', 'Oat'),
      quarterRow('Wheat', 'Beet', 'Pea', 'Oat'),
      splitRow('Grass', 'Fallow'),
    ]),
  },
];

export function pickRandomStarterPreset(rng: () => number = Math.random): StarterPreset {
  const raw = rng();
  const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
  const index = Math.floor(clamped * ROUND_ONE_STARTER_PRESETS.length);
  return ROUND_ONE_STARTER_PRESETS[index];
}
