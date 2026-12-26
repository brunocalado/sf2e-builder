/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The feat pages: one per slot, a list over the catalogue index (no documents) with each feat's
 * prerequisites checked against the plan at the slot's level. Descriptions come from the shared
 * details panel (`details.js`).
 */

import { bonusSlot, fitsSlot, timesTakable } from "../build/feat-slots.js";
import { extraPicks } from "../build/extra-slots.js";
import { checkPrerequisites } from "../build/prerequisites.js";
import { pluralText } from "../helpers.js";

const RARITIES = new Set(["common", "uncommon", "rare", "unique"]);

/**
 * The catalogue feats that fit a slot. A feat the build already holds elsewhere is left out
 * unless it may be taken again (`timesTakable`). Elsewhere includes the later levels: a level-1 slot
 * must not offer the feat a level-2 slot already took. The planner's preview holds them; before the
 * level plan is first opened there is none, and the plan's own picks at those levels stand in.
 * @returns {{value: string, label: string, entry: object}[]}
 */
export function featOptions(state, slot, preview = state.preview) {
  const { catalogue } = state;
  const held = new Map();
  const count = uuid => held.set(uuid, (held.get(uuid) ?? 0) + 1);
  for (const feat of (state.planner ?? preview).itemTypes.feat) {
    if (feat.system.location !== slot.id) count(feat.sourceId);
  }
  if (!state.planner) {
    for (const [level, data] of Object.entries(state.plan.levels ?? {})) {
      if (Number(level) <= 1) continue;
      Object.values(data.feats ?? {}).forEach(count);
      (data.bonusFeats ?? []).forEach(feat => count(feat.uuid));
    }
  }
  // A bonus or extra feat has no location to tell it apart: the one this slot holds is taken off by its uuid.
  const own = ((slot.groupId === "bonus") || slot.extra) ? plannedFeat(state.plan, slot) : null;
  if (own && held.has(own)) held.set(own, held.get(own) - 1);
  const categories = slot.filter.categories?.length ? slot.filter.categories : [...catalogue.featsByCategory.keys()];
  return categories
    .flatMap(category => catalogue.featsByCategory.get(category) ?? [])
    .filter(entry => fitsSlot(entry, slot) && ((held.get(entry.uuid) ?? 0) < timesTakable(entry.system)))
    .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
    .map(entry => ({ value: entry.uuid, label: entry.name, entry }));
}

/**
 * What a feat costs to use, in words: "Reaction", "Free action", "2 actions", or null for a passive
 * feat (which has nothing to spend). Words, not action glyphs: sf2e does not expose its glyph helper
 * (`game.pf2e.system.getActionGlyph` is undefined, 1.7.2), and a first-time player reads "Reaction"
 * sooner than a symbol. Read from the index fields `actionType` and `actions`, which a world feat
 * holds in its whole `system` too.
 */
export function featCost(system) {
  switch (system.actionType?.value) {
    case "reaction": return game.i18n.localize("SF2E_BUILDER.Feats.Cost.reaction");
    case "free": return game.i18n.localize("SF2E_BUILDER.Feats.Cost.free");
    case "action": {
      const count = system.actions?.value;
      return count ? pluralText("SF2E_BUILDER.Feats.Cost.action", count) : null;
    }
    default: return null;
  }
}

/** A feat's meta line: "Level 1 · Reaction · Android". Shared by the row and the suggestions. */
export function featMeta(level, cost, traits) {
  return [game.i18n.format("SF2E_BUILDER.Feats.Level", { level }), cost, traits].filter(Boolean).join(" · ");
}

/**
 * One row of the feat list.
 * @param {object} [check]  The row's checkPrerequisites result.
 */
export function featRow(option, index, selected, check) {
  const system = option.entry.system;
  const traits = system.traits?.value ?? [];
  const rarity = system.traits?.rarity ?? "common";
  const prerequisites = (system.prerequisites?.value ?? []).map(p => p.value).filter(Boolean);
  return {
    index,
    uuid: option.value,
    name: option.label,
    // The filter matches the name, every trait as its label and its slug, and the prerequisites.
    // Not the description: the index would have to hold every feat's text, which cost about half
    // a second more on the window's cold open (measured 2026-12-12).
    search: [
      option.label,
      ...traits.flatMap(trait => [trait, game.i18n.localize(CONFIG.PF2E.featTraits[trait] ?? trait)]),
      ...prerequisites
    ].join(" ").toLowerCase(),
    selected,
    level: system.level?.value ?? 0,
    // Not in `search`: the filter matches names, traits and prerequisites, and a cost is not one.
    cost: featCost(system),
    rarity: (rarity !== "common") ? game.i18n.localize(CONFIG.PF2E.rarityTraits[rarity]) : null,
    traits: traits
      .filter(trait => !RARITIES.has(trait))
      .map(trait => game.i18n.localize(CONFIG.PF2E.featTraits[trait] ?? trait))
      .join(", "),
    prerequisites: check?.results ?? prerequisites.map(text => ({ text, state: "unknown", reason: "" })),
    prereqState: check?.state ?? null
  };
}

/** The prerequisite check of every option, at the slot's level of the plan. */
export function featChecks(state, options, slot, preview) {
  const atLevel = levelPreview(state, slot.level);
  return options.map(option => checkPrerequisites(option.entry, state.plan, preview, slot.level, atLevel, slot.id));
}

/**
 * The preview built at exactly a level, when the window holds one: level 1's, or the one a level's
 * pages compare against the level before. Prerequisite checks read senses and armor and weapon ranks
 * from it; without it they read the planner's, which has the plan's later levels in it.
 */
export function levelPreview(state, level) {
  if (level <= 1) return state.preview;
  return (state.levelView?.level === level) ? state.levelView.after : null;
}

/**
 * A level's bonus feats as slots, and the place of the one being added (`state.bonusDraft`, a slot
 * id): its page exists only while the player is on it, so a feat never chosen leaves nothing behind.
 */
export function bonusSlots(state, level) {
  const count = state.plan.levels?.[level]?.bonusFeats?.length ?? 0;
  const slots = Array.fromRange(count).map(index => bonusSlot(level, index));
  if (state.bonusDraft === bonusSlot(level, count).id) slots.push(bonusSlot(level, count));
  return slots;
}

/** The feat the plan holds in a slot, or in a bonus feat's place. */
export function plannedFeat(plan, slot) {
  const data = plan.levels?.[slot.level];
  if (slot.groupId === "bonus") return data?.bonusFeats?.[slot.index]?.uuid ?? null;
  if (slot.extra) return extraPicks(plan, slot.extra, slot.level).feat;
  return data?.feats?.[slot.id] ?? null;
}

/** Pick a feat for a slot, at the slot's level. A bonus feat's place past the last one adds it. */
export function chooseFeat(plan, slot, uuid) {
  const level = (plan.levels[slot.level] ??= {});
  if (slot.extra) {
    const entry = ((level.extra ??= {})[slot.extra] ??= { increase: null, feat: null });
    if (entry.feat === uuid) return false;
    entry.feat = uuid;
    return;
  }
  if (slot.groupId === "bonus") {
    const list = (level.bonusFeats ??= []);
    if (list[slot.index]?.uuid === uuid) return false;
    if (slot.index >= list.length) list.push({ uuid, note: "" });
    else list[slot.index].uuid = uuid;
    return;
  }
  level.feats ??= {};
  if (level.feats[slot.id] === uuid) return false;
  level.feats[slot.id] = uuid;
}

/**
 * Take a bonus feat out of a level. The ChoiceSet answers of the ones after it move down with
 * them: the answer's key holds the feat's place.
 */
export function removeBonusFeat(plan, level, index) {
  const list = plan.levels?.[level]?.bonusFeats;
  if (!list?.[index]) return false;
  const keyOf = (i, uuid) => `${uuid}@${bonusSlot(level, i).id}#`;
  const moved = {};
  for (const [i, entry] of list.entries()) {
    if (i < index) continue;
    const prefix = keyOf(i, entry.uuid);
    for (const key of Object.keys(plan.choices)) {
      if (!key.startsWith(prefix)) continue;
      if (i > index) moved[keyOf(i - 1, entry.uuid) + key.slice(prefix.length)] = plan.choices[key];
      delete plan.choices[key];
    }
  }
  Object.assign(plan.choices, moved);
  list.splice(index, 1);
  if (!list.length) delete plan.levels[level].bonusFeats;
}

/** A bonus feat's note, the plan's own record of why the GM granted it. */
export function setBonusNote(plan, level, index, note) {
  const entry = plan.levels?.[level]?.bonusFeats?.[index];
  const text = String(note ?? "").trim();
  if (!entry || (entry.note === text)) return false;
  entry.note = text;
}
