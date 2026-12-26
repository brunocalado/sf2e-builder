/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Where the level plan takes an attribute boost; nothing else decides it.
 *
 * The plan keeps sf2e's four sets in both modes, `boosts.levels["5"|"10"|"15"|"20"]`. With the
 * Gradual Attribute Boosts variant sf2e allows `4 - clamp(set - level, 0, 4)` boosts of a set at a
 * level (CharacterPF2e#prepareBaseData), so the set of 5 opens one boost at each of levels 2 to 5,
 * and the index in the set is the level it was taken at: index `level - (set - 3)`. Those boosts
 * can be picked out of order, so an unpicked one holds null. A second layout (one key per level)
 * would need converting on read-back and on every switch of the variant; this one needs neither:
 * a set of four picked without the variant reads as levels 2 to 5 with it, and switched off the
 * nulls are dropped.
 */

export const BOOST_SETS = [5, 10, 15, 20];

/** Whether the world plays with Gradual Attribute Boosts. */
export function gradualBoosts() {
  return !!game.settings.get(game.system.id, "gradualBoostsVariant");
}

/**
 * The boosts a level above 1 takes: its set, its index in the set (null for the whole set) and how
 * many boosts that is. Null at a level that takes none (with the variant: 6, 11 and 16).
 * @param {number} level
 * @param {boolean} gradual
 * @returns {{set: number, index: number|null, count: number}|null}
 */
export function boostSlot(level, gradual) {
  if (level < 2) return null;
  const set = Math.ceil(level / 5) * 5;
  if (!gradual) return (level === set) ? { set, index: null, count: 4 } : null;
  return (level >= set - 3) ? { set, index: level - (set - 3), count: 1 } : null;
}

/**
 * The boosts of a set picked by a level, in order, each with the level it was taken at; an
 * unpicked boost is left out.
 * @param {object} plan
 * @param {number} set
 * @param {number} level
 * @param {boolean} gradual
 * @returns {{attribute: string, level: number}[]}
 */
export function boostsTaken(plan, set, level, gradual) {
  const list = plan.boosts?.levels?.[set] ?? [];
  const taken = [];
  for (let at = 2; at <= Math.min(level, set); at++) {
    const slot = boostSlot(at, gradual);
    if (slot?.set !== set) continue;
    const picks = (slot.index === null) ? list : [list[slot.index]];
    for (const attribute of picks) if (attribute) taken.push({ attribute, level: at });
  }
  return taken;
}

/**
 * How many boosts of a set a level has reached, picked or not.
 * @returns {number}
 */
export function boostsReached(set, level, gradual) {
  let count = 0;
  for (let at = 2; at <= Math.min(level, set); at++) {
    const slot = boostSlot(at, gradual);
    if (slot?.set === set) count += slot.count;
  }
  return count;
}

/**
 * A set as sf2e stores it. With the variant sf2e reads the first boosts of a set as the lowest
 * levels, so the list is cut at its first unpicked boost; without it the unpicked ones are dropped.
 * @param {(string|null)[]} list
 * @param {boolean} gradual
 * @returns {string[]}
 */
export function systemBoosts(list, gradual) {
  if (!gradual) return (list ?? []).filter(Boolean);
  const end = (list ?? []).findIndex(attribute => !attribute);
  return (end < 0) ? [...(list ?? [])] : list.slice(0, end);
}
