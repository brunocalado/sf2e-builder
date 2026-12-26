/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The plan's skill and Lore ranks, level by level. The preview, the prerequisites and the read-back
 * stack the same picks through here, so a skill trained at level 5 is untrained at 4 for all three.
 */

import { MAX_LEVEL } from "../constants.js";
import { increasesAt } from "./extra-slots.js";

/** The skills and Lores the player trains at a level above 1 (`levels[n].skills` and `lores`), as slugs. */
export function trainedAt(plan, level) {
  const { skills = {}, lores = [] } = plan.levels?.[level] ?? {};
  return [
    ...Object.entries(skills).filter(([, rank]) => rank >= 1).map(([slug]) => slug),
    ...lores.map(name => game.pf2e.system.sluggify(name))
  ];
}

/**
 * Every planned rank, by level and slug. At each level its training comes first, then its increases,
 * so one level can train a skill and raise it.
 * @param {object} plan
 * @param {Record<string, number>} base   The ranks at level 1.
 * @param {Map<string, number>} features  From extraFeatures or actorExtras, for the extra increases.
 * @returns {Record<string, number>[]}    `table[level][slug]`; a slug never trained is absent.
 */
export function rankTable(plan, base, features) {
  const table = [{}, { ...base }];
  for (let level = 2; level <= MAX_LEVEL; level++) {
    const ranks = table[level] = { ...table[level - 1] };
    for (const slug of trainedAt(plan, level)) ranks[slug] = Math.max(ranks[slug] ?? 0, 1);
    for (const slug of increasesAt(plan, level, features)) ranks[slug] = Math.min((ranks[slug] ?? 0) + 1, 4);
  }
  return table;
}
