/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { MODULE_ID, FLAG_PLAN, PLAN_VERSION } from "../constants.js";

/**
 * The only reader and writer of the plan flag (`flags.<module id>.plan`). Nothing else touches it.
 *
 * The plan is plain JSON. Documents are referenced by compendium UUID, or by world Item UUID
 * (`Item.<id>`) for the GM's homebrew outside any pack, never by the actor's item ids:
 * {
 *   v, ancestry, heritage, background, class,
 *   choices: { "<source uuid>#<flag>" | "<feat uuid>@<slot id>#<flag>": <inflated ChoiceSet value> },
 *            (a granted item the character already had from an earlier level: "<source uuid>@<level>#<flag>")
 *   boosts: { ancestry: { "<slot>": attr }, ancestryFlaws: { "<slot>": attr }, ancestryAlternate: [attr, attr] | null,
 *             voluntaryFlaws: [attr],
 *             background: { "<slot>": attr }, keyAbility: attr | null, levels: { "1"|"5"|"10"|"15"|"20": [attr] } },
 *           (with Gradual Attribute Boosts a set's index is the level it was taken at, and an
 *            unpicked boost is null: build/boosts.js)
 *   languages: [slug],
 *   levels: { "<n>": { skills: { <slug>: rank }, lores: [name], languages: [slug], feats: { "<slot id>": uuid }, increases: [slug],
 *                      spells: { cantrips: [uuid], ranks: { "<rank>": [uuid] }, prepared: { cantrips, ranks } },
 *                      signature: { "<rank>": uuid },
 *                      companions: { familiar|pet: { name?, img?, abilities: [uuid] } },
 *                      bonusFeats: [{ uuid, note }],
 *                      extra: { "<feature slug>": { increase: slug|null, feat: uuid|null } } } }
 * `skills` and `lores` are the free picks of a level, at rank 1. Above level 1 they, and `languages`
 * (level 1's own are the plan's `languages`), are what a higher Intelligence or a feat gives there
 * (build/skills.js); an absent key reads as nothing picked.
 * `spells` and `signature` (optional) are read in build/spellcasting.js, `companions` (optional) in
 * build/companions.js.
 * `bonusFeats` (optional) are feats a GM grants outside the slots: written with no location, so
 * sf2e files them under Bonus Feats, and their ChoiceSet answers keyed by `<uuid>@bonus-<level>-<index>`.
 * `extra` (optional) holds what a class feature's text adds at a level (Mechanic's Ingenuity: one
 * skill increase, one skill feat), read in build/extra-slots.js; an absent key reads as nothing picked.
 *   gear: { lines: [{ uuid, qty, grade, worn?, slot?, choices?: { "<flag>": value } }], startLevel?, applied? }
 *                (optional; absent reads as an empty cart)
 *   companions: { drone: { name, img, chassis, choices, customizations, path, specializations } }
 *                (optional; the Mechanic's drone, by slug of this module's pack: build/drone.js)
 * }
 * A gear line's `choices` answer the ChoiceSets of its own item; absent reads as nothing answered.
 * `gear.applied` is set once the cart and the credstick were written to the created character.
 * Skill increases name a skill slug or a lore's slug ("underworld-lore").
 */

/** A plan with nothing chosen yet. */
export function createPlan() {
  return {
    v: PLAN_VERSION,
    ancestry: null,
    heritage: null,
    background: null,
    class: null,
    choices: {},
    boosts: {
      ancestry: {},
      ancestryFlaws: {},
      ancestryAlternate: null,
      voluntaryFlaws: [],
      background: {},
      keyAbility: null,
      levels: { 1: [], 5: [], 10: [], 15: [], 20: [] }
    },
    languages: [],
    levels: {}
  };
}

/**
 * Read the plan stored on an actor.
 * @param {Actor} actor
 * @returns {object|null}  A copy the caller may change freely, or null when the actor holds none.
 */
export function readPlan(actor) {
  const stored = actor.getFlag(MODULE_ID, FLAG_PLAN);
  if (!stored) return null;
  const plan = foundry.utils.deepClone(stored);
  plan.choices = Object.fromEntries(plan.choices ?? []);
  return plan;
}

/**
 * Store a plan on an actor, replacing the stored one whole.
 * Foundry merges object updates, so a plain update would keep every key the new plan lost (the
 * `connection` answer after Mystic → Soldier). ForcedReplacement writes the object as given.
 * Choice keys hold UUIDs, and Foundry expands a dotted key inside document data into nested
 * objects, so `choices` is stored as [key, value] pairs; readPlan turns it back.
 * @param {Actor} actor
 * @param {object} plan
 * @returns {Promise<Actor>}
 */
export function savePlan(actor, plan) {
  const { ForcedReplacement } = foundry.data.operators;
  return actor.update({ [`flags.${MODULE_ID}.${FLAG_PLAN}`]: ForcedReplacement.create(storedPlan(plan)) });
}

/**
 * The flags a new actor is created with to hold a plan.
 * @param {object} plan
 * @returns {object}
 */
export function planFlags(plan) {
  return { [MODULE_ID]: { [FLAG_PLAN]: storedPlan(plan) } };
}

function storedPlan(plan) {
  return { ...plan, choices: Object.entries(plan.choices ?? {}) };
}
