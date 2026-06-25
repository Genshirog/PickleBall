// server/infra/StateStore.ts
// Holds all 4 Court instances. Simple map, no fancy patterns needed.

import { Court } from '../domain/Court';

const MAX_COURTS = 4;

const courts = new Map<number, Court>();
for (let i = 1; i <= MAX_COURTS; i++) {
  courts.set(i, new Court(i));
}

export function getCourt(id: number): Court {
  const court = courts.get(id);
  if (!court) throw new Error(`Court ${id} does not exist (valid: 1–${MAX_COURTS})`);
  return court;
}

export function allCourts(): Court[] {
  return Array.from(courts.values());
}
