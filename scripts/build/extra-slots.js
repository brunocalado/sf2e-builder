/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Slots a class feature's text gives and its item has no rules for (`EXTRA_SLOTS`). Mechanic's
 * Ingenuity gives one more skill increase and one more skill feat at 3, 7 and 15, but the item holds
 * no rule element, so the class's `skillIncreaseLevels` and `skillFeatLevels` never show them and
 * sf2e's `CharacterFeats` builds no slot for the feat.
 *
 * A table, not an engine reading rule elements or description text: the feature has no rules to
 * read, and one row is all the data there is. A second text-only feature is a second row.
 *
 * Stored in the plan as `levels["<n>"].extra["<slug>"] = { increase: slug|null, feat: uuid|null }`.
 * The feat is written like a bonus feat, with no `system.location` (sf2e files it under Bonus
 * Feats), at the level it was taken; its ChoiceSet answers are keyed `<uuid>@<slug>-<level>#<flag>`.
 */

import { EXTRA_SLOTS } from "../constants.js";

/**
 * The features of `EXTRA_SLOTS` the class itself lists, by slug, with the level each arrives at.
 * Only a feature the class's `system.items` lists and no item granted counts: the archetype feat
 * of the same name grants the same feature, with benefits at other levels (6 and 14), which the
 * builder does not cover. The feature's `system.location` can't tell them apart: a feature the
 * builder adds at a level-up holds the class id of the build that wrote it, not the actor's.
 * @param {Iterable<object>} items  Items or item sources.
 * @param {object|null} cls         The class item or its source.
 * @returns {Map<string, number>}
 */
export function extraFeatures(items, cls) {
  const features = new Map();
  const listed = new Set(Object.values(cls?.system?.items ?? {}).map(entry => entry.uuid));
  for (const item of items) {
    const slug = item.system?.slug;
    if (!Object.hasOwn(EXTRA_SLOTS, slug ?? "") || !listed.has(item._stats?.compendiumSource)) continue;
    if (item.flags?.[game.system.id]?.grantedBy) continue;
    features.set(slug, item.system.level?.value ?? 1);
  }
  return features;
}

/** The extra features of an actor or a preview. */
export function actorExtras(actor) {
  return extraFeatures(actor.itemTypes.feat, actor.class);
}

/**
 * The extras a level gives: one per feature held by then whose table lists the level.
 * @param {Map<string, number>} features  From extraFeatures or actorExtras.
 * @returns {{key: string, level: number, skills: string[]}[]}
 */
export function extrasAt(features, level) {
  return [...features]
    .filter(([key, from]) => (from <= level) && EXTRA_SLOTS[key].levels.includes(level))
    .map(([key]) => ({ key, level, skills: EXTRA_SLOTS[key].skills }));
}

/**
 * An extra's feat as a slot: a skill feat of the level or lower whose prerequisites name one of the
 * extra's skills. `extra` tells it from the slots sf2e builds; the group is the feature's slug.
 */
export function extraFeatSlot(key, level) {
  return { id: `${key}-${level}`, groupId: key, extra: key, level, filter: { categories: ["skill"], skills: EXTRA_SLOTS[key].skills }, feat: null };
}

/** What the plan holds for an extra at a level: `{ increase, feat }`, either null. */
export function extraPicks(plan, key, level) {
  const entry = plan.levels?.[level]?.extra?.[key];
  return { increase: entry?.increase ?? null, feat: entry?.feat ?? null };
}

/**
 * A level's skill increases: the class schedule's, then each extra's. Every reader that stacks
 * increases into ranks goes through here, so an extra increase counts wherever the class's does.
 * @param {Map<string, number>} features
 * @returns {string[]}  Skill or lore slugs, one per increase.
 */
export function increasesAt(plan, level, features) {
  const extra = extrasAt(features, level).map(({ key }) => extraPicks(plan, key, level).increase).filter(Boolean);
  return [...(plan.levels?.[level]?.increases ?? []), ...extra];
}

/** The extra feats the plan holds up to a level: `{ level, slot, uuid }`. */
export function extraFeats(plan, features, upTo) {
  const feats = [];
  for (let level = 2; level <= upTo; level++) {
    for (const { key } of extrasAt(features, level)) {
      const uuid = extraPicks(plan, key, level).feat;
      if (uuid) feats.push({ level, slot: extraFeatSlot(key, level), uuid });
    }
  }
  return feats;
}
