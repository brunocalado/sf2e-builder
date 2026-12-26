/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The companion a plan's feats give: the Technomancer's Familiar and the Pet general feat. Both
 * make one `familiar` actor linked to the character. sf2e keeps a single familiar reference per
 * character (`CharacterPF2e#familiar`), and Tech Core makes a familiar a pet with special
 * abilities, so a plan with both feats has one companion: the later feat changes it.
 *
 * A level whose feat slot holds Familiar, Pet, Enhanced Familiar or Incredible Familiar has a
 * companion card, stored under the companion's kind:
 *   levels: { "<n>": { companions: { familiar|pet: { name, img, abilities: [uuid] } } } }
 * The first card names the companion and creates it; a later card holds only `abilities`, the
 * companion's abilities from that level on. A familiar's abilities are chosen each day, so its
 * cards hold the first day's picks; the familiar's sheet changes them afterwards.
 *
 * Level 1 has no card: no class gives a class feat at 1 that these fit (the Technomancer's start at
 * 2) and general feats start at 3.
 */

import { COMPANION_FEATS, PET_ABILITIES } from "../constants.js";
import { requestActor, discardActor } from "../gm/request.js";
import { familiarOf, masterAbility } from "../gm/sources.js";

const KINDS = ["familiar", "pet"];
const SLUGS = new Set(Object.values(COMPANION_FEATS));

/**
 * @typedef {object} CompanionCard
 * @property {number} level
 * @property {"familiar"|"pet"} kind   Familiar once the plan holds it at or before this level.
 * @property {number} count            Abilities: 2, or 4 and 6 with Enhanced and Incredible Familiar.
 * @property {string} slot             The slot holding the feat that makes this card.
 * @property {boolean} first           The card that creates the companion.
 * @property {boolean} both            The plan holds both Pet and Familiar by this level.
 * @property {string[]} feats          The names of the feats behind the count.
 */

/**
 * The companion cards of a plan, in level order.
 * @param {object} plan
 * @param {import("./catalogue.js").Catalogue} catalogue
 * @returns {CompanionCard[]}
 */
export function companionCards(plan, catalogue) {
  const cards = [];
  const held = new Map();
  const levels = Object.keys(plan.levels ?? {}).map(Number).filter(level => level > 1).sort((a, b) => a - b);
  for (const level of levels) {
    let slot = null;
    for (const [id, uuid] of Object.entries(plan.levels[level].feats ?? {})) {
      const entry = catalogue.byUuid.get(uuid);
      const slug = entry?.system?.slug;
      if (!SLUGS.has(slug)) continue;
      held.set(slug, entry.name);
      slot ??= id;
    }
    if (!slot) continue;
    const familiar = held.has(COMPANION_FEATS.familiar);
    const counted = familiar
      ? [COMPANION_FEATS.familiar, COMPANION_FEATS.enhanced, COMPANION_FEATS.incredible].filter(slug => held.has(slug))
      : [COMPANION_FEATS.pet];
    cards.push({
      level,
      kind: familiar ? "familiar" : "pet",
      count: 2 * counted.length,
      slot,
      first: !cards.length,
      both: familiar && held.has(COMPANION_FEATS.pet),
      feats: counted.map(slug => held.get(slug)).filter(Boolean)
    });
  }
  return cards;
}

/**
 * The companion card a level stores, under either kind.
 * @returns {{name?: string, img?: string|null, abilities: string[]}|null}
 */
export function companionEntry(plan, level) {
  const companions = plan.levels?.[level]?.companions;
  return companions?.familiar ?? companions?.pet ?? null;
}

/**
 * The abilities a card may take: every familiar ability for a familiar, the Pet feat's for a pet.
 * @param {CompanionCard} card
 * @param {import("./catalogue.js").Catalogue} catalogue
 */
export function abilityOptions(card, catalogue) {
  if (card.kind === "familiar") return catalogue.familiarAbilities;
  return catalogue.familiarAbilities.filter(entry => PET_ABILITIES.includes(entry.system?.slug));
}

/**
 * Keep the stored cards in step with the plan's feats: a card is stored under its kind, a level
 * that no longer holds a companion feat loses its card, and a new later card starts from the card
 * before it, since it is the same companion.
 * @param {object} plan  Changed in place.
 */
export function syncCompanions(plan, catalogue) {
  const cards = companionCards(plan, catalogue);
  const levels = new Set(cards.map(card => card.level));
  for (const [level, data] of Object.entries(plan.levels ?? {})) {
    if (!data.companions || levels.has(Number(level))) continue;
    for (const kind of KINDS) delete data.companions[kind];
    if (!Object.keys(data.companions).length) delete data.companions;
  }
  let previous = null;
  for (const card of cards) {
    const data = plan.levels[card.level];
    const entry = companionEntry(plan, card.level)
      ?? (previous ? { abilities: [...previous.abilities] } : { name: "", img: null, abilities: [] });
    data.companions ??= {};
    for (const kind of KINDS) delete data.companions[kind];
    data.companions[card.kind] = entry;
    previous = entry;
  }
}

/**
 * The card of a level, stored or not; `create` stores an empty one for the first edit.
 * @returns {{card: CompanionCard, entry: object}|null}
 */
export function cardAt(plan, catalogue, level, { create = false } = {}) {
  const card = companionCards(plan, catalogue).find(c => c.level === level);
  if (!card) return null;
  let entry = companionEntry(plan, level);
  if (!entry && create) {
    entry = card.first ? { name: "", img: null, abilities: [] } : { abilities: [] };
    ((plan.levels[level].companions ??= {}))[card.kind] = entry;
  }
  return { card, entry };
}

/**
 * Give a character the companion of its plan's card at level n: create and link it the first time
 * (through the GM's client when the user may not create actors), link the one it already has
 * otherwise, then make its familiar abilities the card's picks. A familiar its master already had
 * is never replaced: sf2e would keep only one of the two.
 *
 * Called by applyLevel on every level, once the level's feats are on the character and before its
 * level is raised: the GM's client reads those feats to tell a familiar from a pet. A failure here
 * undoes what it wrote before throwing.
 * @param {Actor} actor  The master.
 * @returns {Promise<{undo: () => Promise<void>, finish: () => Promise<void>}|null>}  null when the
 *   level has no card and the master no familiar of this user's. `undo` takes back what was
 *   written; `finish`, called once the master is at level n, starts a new companion at full HP and
 *   moves an existing one's current HP up with its maximum.
 */
export async function writeCompanion(actor, plan, n, catalogue) {
  const cards = companionCards(plan, catalogue);
  const card = cards.find(c => c.level === n);
  let familiar = familiarOf(actor);
  // sf2e raises a familiar's level with its master's but leaves its current HP where it was. The
  // builder moves it by the change in maximum, as sf2e does for the master, so a character started
  // above level 1 does not bring a familiar at a fraction of its HP.
  const maxBefore = familiar?.hitPoints.max;
  const follow = async () => {
    const gain = familiar.hitPoints.max - maxBefore;
    if (gain > 0) await familiar.update({ "system.attributes.hp.value": Math.min(familiar.hitPoints.value + gain, familiar.hitPoints.max) });
  };
  if (!card) return familiar?.isOwner ? { undo: async () => {}, finish: follow } : null;
  const entry = companionEntry(plan, n) ?? { abilities: [] };
  const named = companionEntry(plan, cards[0].level) ?? {};

  const created = !familiar;
  if (created) familiar = await requestActor({ kind: "familiar", name: named.name ?? "", masterUuid: actor.uuid });
  else if (!familiar.isOwner) throw new Error(game.i18n.format("SF2E_BUILDER.Create.Companion.NotYours", { name: familiar.name }));

  const written = { added: [], removed: [], ability: undefined };
  const undo = async () => {
    if (created) return discardActor(familiar);
    const added = written.added.filter(id => familiar.items.has(id));
    if (added.length) await familiar.deleteEmbeddedDocuments("Item", added);
    if (written.removed.length) await familiar.createEmbeddedDocuments("Item", written.removed, { keepId: true });
    if (written.ability !== undefined) await familiar.update({ "system.master.ability": written.ability });
  };

  try {
    // A pet that becomes a familiar takes its master's spellcasting attribute.
    const update = {};
    const ability = masterAbility(actor);
    if ((familiar._source.system.master?.ability ?? null) !== ability) {
      written.ability = familiar._source.system.master?.ability ?? null;
      update["system.master.ability"] = ability;
    }
    if (created && named.img) update.img = named.img;
    if (Object.keys(update).length) await familiar.update(update);

    // Only abilities from the catalogue are swapped: one a GM made by hand stays.
    const known = new Set(catalogue.familiarAbilities.map(e => e.uuid));
    const held = familiar.itemTypes.action.filter(item => known.has(item.sourceId));
    const heldIds = new Set(held.map(item => item.sourceId));
    const add = entry.abilities.filter(uuid => !heldIds.has(uuid));
    const remove = held.filter(item => !entry.abilities.includes(item.sourceId));
    const sources = await Promise.all(add.map(abilitySource));
    if (sources.length) written.added = (await familiar.createEmbeddedDocuments("Item", sources)).map(item => item.id);
    if (remove.length) {
      const removed = remove.map(item => item.toObject());
      await familiar.deleteEmbeddedDocuments("Item", remove.map(item => item.id));
      written.removed = removed;
    }
  } catch (error) {
    await undo().catch(console.error);
    throw error;
  }

  return {
    undo,
    // The system creates a familiar at 5 HP whatever its level: a new companion starts full.
    finish: async () => {
      if (created) await familiar.update({ "system.attributes.hp.value": familiar.hitPoints.max });
      else await follow();
    }
  };
}

async function abilitySource(uuid) {
  const ability = await foundry.utils.fromUuid(uuid);
  if (!ability) throw new Error(game.i18n.format("SF2E_BUILDER.Create.Companion.Missing", { uuid }));
  const source = ability.toObject();
  delete source._id;
  source._stats.compendiumSource = uuid;
  // sf2e's `sourceId`, by which the abilities held are found again, reads `duplicateSource` first:
  // a world ability that is a duplicate holds one.
  source._stats.duplicateSource = null;
  return source;
}
