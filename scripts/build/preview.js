/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The live preview: an unsaved character actor built from a plan. It is never written to the world.
 *
 * Constructing an actor runs sf2e's full data preparation, rule elements included, but none of the
 * work sf2e does when items are created on a real actor: ChoiceSet prompts, GrantItem children and
 * the class's own feature grants. The preview does that part itself:
 * - the class features up to the level and the other ABC `system.items`, as
 *   `ABCItemPF2e#createGrantedItems` would add them;
 * - every ChoiceSet answered from the plan, but only with a value the ChoiceSet itself offers
 *   (`#getPreselection` would open the prompt for anything else);
 * - every GrantItem target, found by reading the GrantItem rule elements of the prepared actor and
 *   building again until the granted set no longer changes.
 * No ChoiceSet `preCreate` is ever called, so no prompt can open.
 */

import { clearOnRebuild, loadCatalogue } from "./catalogue.js";
import { lineSource, priceLine } from "../gear/price.js";
import { startLevelOf } from "../gear/wealth.js";
import { BOOST_SETS, gradualBoosts, systemBoosts } from "./boosts.js";
import { bonusSlot, timesTakable } from "./feat-slots.js";
import { extraFeatures, extraFeats } from "./extra-slots.js";
import { rankTable } from "./ranks.js";
import { canObserve } from "../helpers.js";

const ABC_TYPES = ["ancestry", "heritage", "background", "class"];
const MAX_PASSES = 6;
// sf2e 1.7.2 PHYSICAL_ITEM_TYPES (item/physical/values.ts): a granted physical item detaches from its granter.
const PHYSICAL_TYPES = new Set(["ammo", "armor", "backpack", "book", "consumable", "equipment", "shield", "treasure", "weapon"]);

/** What a preview was built from, for the validators. */
const previewData = new WeakMap();

/**
 * @typedef {object} PreviewInfo
 * @property {number} level
 * @property {ChoiceEntry[]} choices        Every ChoiceSet met on the way, answered or not.
 * @property {Record<string, number>} levelOneRanks  Skill and lore ranks at level 1, before any increase.
 * @property {GrantEntry[]} grants         Every item a GrantItem rule element of the preview adds.
 * @property {{lines: GearLine[], spent: number}} gear  The Equipment step's cart as sf2e prices it.
 */

/**
 * @typedef {object} GearLine
 * @property {number} index     The line's position in `plan.gear.lines`.
 * @property {string} uuid
 * @property {boolean} missing  The uuid no longer resolves (a pack was removed).
 * @property {number} credits   The whole line, quantity and grade included.
 * @property {number} level
 * @property {string} name      As sf2e prepares it ("Tactical Semi-Auto Pistol"), its answers included.
 * @property {string} rarity
 * @property {string} type
 * @property {LineChoice[]} choices  Its ChoiceSets, whose prompt creating it would open unanswered.
 */

/**
 * @typedef {object} LineChoice  A ChoiceEntry's own fields, with its options: the cart asks it.
 * @property {string} flag      The key of the answer in the line's `choices`.
 * @property {string} [prompt]
 * @property {"ok"|"missing"|"invalid"|"optional"|"inactive"} status
 * @property {*} answer
 * @property {string} [label]   The answer's label.
 * @property {boolean} preset   Answered by the pack.
 * @property {{value: *, label: string}[]} options
 */

/**
 * @typedef {object} GrantEntry
 * @property {string} key      "<granter key>><rule index>".
 * @property {string} granter  The granter's key: a plan key, or another grant's key when the granter
 *                             was itself granted.
 * @property {string} uuid     The granted item.
 * @property {string} id       The granted item's id in the preview.
 */

/**
 * @typedef {object} ChoiceEntry
 * @property {string} key       The plan's `choices` key.
 * @property {string} flag
 * @property {string} itemName
 * @property {string} step      The builder step that asks it.
 * @property {number} level     The level the item arrives at.
 * @property {*} answer         The plan's answer, or the granter's preselection.
 * @property {"ok"|"missing"|"invalid"|"optional"|"inactive"} status
 * @property {string} [prompt]  The rule's prompt, a localization key.
 * @property {string} [itemUuid] The UUID of the item that holds the rule, in a pack or the world.
 * @property {boolean} [preset]  Answered by the pack or by a granter's `preselectChoices`, not by the plan.
 */

/** @returns {PreviewInfo|undefined} */
export function previewInfo(preview) {
  return previewData.get(preview);
}

/**
 * The values a ChoiceSet met by a preview offers, as `ChoiceSetRuleElement#inflateChoices` gives
 * them: `{ value, label, img?, group? }`.
 * @param {ChoiceEntry} choice  One of `previewInfo(preview).choices`.
 * @returns {Promise<object[]>}
 */
export function choiceOptions(choice) {
  return choiceLoaders.get(choice)?.() ?? Promise.resolve([]);
}

/** How each ChoiceEntry inflates its options; kept off the entry so it stays plain data. */
const choiceLoaders = new WeakMap();

/**
 * Build the preview actor for a plan at a level.
 * @param {object} plan
 * @param {object} [options]
 * @param {number} [options.level=1]
 * @param {string} [options.name]
 * @param {string} [options.img]
 * @returns {Promise<Actor>}  A prepared, unsaved character.
 */
export async function buildPreview(plan, { level = 1, name, img } = {}) {
  // The catalogue's indexes hold the fields sf2e's ChoiceSet queries ask for; loading it first keeps
  // those queries from refetching every feat pack.
  await loadCatalogue();
  const ctx = {
    plan,
    level,
    ids: new Map(),
    abcKey: JSON.stringify(ABC_TYPES.map(type => plan[type] ?? null)),
    // Read when a choice's options are inflated, which can come after the plan has changed.
    abcUuids: ABC_TYPES.map(type => plan[type]).filter(Boolean),
    idFor(key) {
      let id = this.ids.get(key);
      if (!id) this.ids.set(key, id = foundry.utils.randomID());
      return id;
    }
  };

  const levelOneRanks = ctx.levelOneRanks = (level > 1) ? await baseRanks(plan) : null;
  const gear = await gearEntries(plan, level);
  const top = await topLevelEntries(ctx);
  const lores = loreSources(ctx, top, levelOneRanks);
  const system = actorSystem(ctx, levelOneRanks);

  let grants = seedGrants(level, top);
  let actor;
  let choices;
  let gearItems;
  let entriesById;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const answered = await answeredEntries(ctx, top, grants);
    choices = answered.flatMap(e => e.choices);
    const entries = answered.map(e => ({ ...e, source: foundry.utils.deepClone(e.source) }));
    linkGrants(entries, grants);
    gearItems = await answeredGear(ctx, gear.entries, answered);
    entriesById = new Map(entries.map(e => [e.source._id, e]));
    actor = new CONFIG.Actor.documentClass({
      name: name ?? game.i18n.localize("SF2E_BUILDER.Preview.DefaultName"),
      img,
      type: "character",
      // Construction cleans the given data in place and keeps it as the source: no pass shares it.
      system: foundry.utils.deepClone(system),
      items: [...entries.map(e => e.source), ...foundry.utils.deepClone(lores), ...gearItems.map(e => foundry.utils.deepClone(e.source))]
    });
    const expected = expectedGrants(actor, entriesById);
    if (sameGrants(expected, grants)) break;
    grants = expected;
  }
  lastGrants.set(level, grants);

  markInactiveChoices(actor, [...choices, ...gearItems.flatMap(e => e.choices)]);
  const lines = await gearLines(plan, level, gear.lines, gearItems, actor);
  previewData.set(actor, {
    level,
    choices,
    levelOneRanks: levelOneRanks ?? ranksOf(actor),
    grants: [...grants].map(([key, grant]) => ({ key, granter: grant.granter, uuid: grant.uuid, id: ctx.idFor(key) })),
    gear: { lines, spent: lines.reduce((sum, line) => sum + line.credits, 0) }
  });
  return actor;
}

/**
 * The cart's items, as entries whose ChoiceSets are not answered yet, and its lines with their
 * prices. A line whose item no longer resolves adds nothing. `given` holds the line's own answers,
 * which are never in the plan's `choices`: a cart may hold one item twice with two answers.
 */
async function gearEntries(plan, level) {
  const lines = plan.gear?.lines ?? [];
  const results = await Promise.all(lines.map(async (line, index) => {
    try {
      const [source, price] = await Promise.all([lineSource(line), priceLine(line)]);
      const entry = { key: `gear:${index}`, index, step: "equipment", level, source, given: line.choices ?? {}, choices: [] };
      return { entry, line: { index, uuid: line.uuid, missing: false, ...price, choices: [] } };
    } catch {
      return { entry: null, line: { index, uuid: line.uuid, missing: true, credits: 0, level: 0, name: "", rarity: "common", type: "", traits: [], choices: [] } };
    }
  }));
  return { entries: results.map(r => r.entry).filter(Boolean), lines: results.map(r => r.line) };
}

/** Whether an item's source asks a choice when it is created. */
const holdsChoice = source => (source.system.rules ?? []).some(rule => rule.key === "ChoiceSet");

/** The cart's entries with their ChoiceSets answered, each a copy, on a character that holds `answered`. */
async function answeredGear(ctx, entries, answered) {
  const result = [];
  for (const entry of entries) {
    const copy = holdsChoice(entry.source) ? { ...entry, source: foundry.utils.deepClone(entry.source) } : entry;
    if (copy !== entry) await answerChoices(ctx, copy, answered);
    result.push(copy);
  }
  return result;
}

/**
 * The cart's lines with what their items ask. The gear is written once the character stands at its
 * start level, so its choices are read there whatever level the preview is of: a Solarian's "twin
 * solar weapon" needs a feat that a level-1 preview does not hold.
 */
async function gearLines(plan, level, lines, entries, actor) {
  const asking = entries.filter(entry => entry.choices.length);
  if (!asking.length) return lines;
  const start = startLevelOf(plan);
  if (level !== start) return previewInfo(await buildPreview(plan, { level: start })).gear.lines;
  const result = [...lines];
  for (const { index, source, choices } of asking) {
    result[index] = {
      ...lines[index],
      name: actor.items.get(source._id)?.name ?? lines[index].name,
      choices: await Promise.all(choices.map(async choice => ({
        flag: choice.flag, prompt: choice.prompt, status: choice.status, answer: choice.answer, label: choice.label, preset: !!choice.preset,
        options: (await choiceOptions(choice)).map(({ value, label }) => ({ value, label }))
      })))
    };
  }
  return result;
}

/**
 * What creating a character from a plan writes, before sf2e's own creation work: the ancestry,
 * heritage, background and class with their attribute choices; the ABC `system.items` and the
 * slotted and bonus feats up to the level, each ChoiceSet holding only its `selection`; the lore items; and
 * the actor's system data at the level. Unlike the preview, nothing sf2e's ChoiceSet `preCreate`
 * writes is written here (the roll option's slug, the adjusted name), since sf2e writes it again
 * during creation. GrantItem targets are left to sf2e. Levelling up takes the entries of its level
 * from the same list. Which answers hold is read from the plan's preview: an option may depend on an
 * item another one grants, which this list leaves out.
 * @param {object} plan
 * @param {object} [options]
 * @param {number} [options.level=1]
 * @returns {Promise<{entries: {key: string, step: string, level: number, source: object}[], lores: object[], system: object}>}
 */
export async function creationSources(plan, { level = 1 } = {}) {
  await loadCatalogue();
  const ctx = {
    plan,
    level,
    ids: new Map(),
    abcKey: JSON.stringify(ABC_TYPES.map(type => plan[type] ?? null)),
    abcUuids: ABC_TYPES.map(type => plan[type]).filter(Boolean),
    idFor(key) {
      let id = this.ids.get(key);
      if (!id) this.ids.set(key, id = foundry.utils.randomID());
      return id;
    }
  };
  const levelOneRanks = ctx.levelOneRanks = (level > 1) ? await baseRanks(plan) : null;
  const entries = await topLevelEntries(ctx);
  const { choices } = previewInfo(await buildPreview(plan, { level }));
  for (const { key, source } of entries) {
    for (const rule of source.system.rules ?? []) {
      if (rule.key !== "ChoiceSet") continue;
      const choice = choices.find(c => c.key === `${key}#${choiceFlag(rule, source)}`);
      if ((choice?.status === "ok") && !choice.preset) rule.selection = choice.answer;
    }
  }
  return { entries, lores: loreSources(ctx, entries, levelOneRanks), system: actorSystem(ctx, levelOneRanks) };
}

/* -------------------------------------------- */
/*  Sources                                     */
/* -------------------------------------------- */

const sourceCache = new Map();
clearOnRebuild(() => sourceCache.clear());

/**
 * An item's source from its compendium or the world, copied so the caller may change it. A world
 * Item the user may not observe does not resolve, as the catalogue leaves it out.
 */
async function sourceOf(uuid) {
  let promise = sourceCache.get(uuid);
  if (!promise) {
    promise = foundry.utils.fromUuid(uuid).then(doc => {
      if (!canObserve(doc)) throw new Error(`No item at ${uuid}`);
      const source = doc.toObject();
      source._stats.compendiumSource = uuid;
      // sf2e reads an item's origin (`sourceId`) from `duplicateSource` first: a world Item that is
      // a duplicate of another holds one, which would hide the UUID the plan names.
      source._stats.duplicateSource = null;
      return source;
    });
    promise.catch(() => sourceCache.delete(uuid));
    sourceCache.set(uuid, promise);
  }
  return foundry.utils.deepClone(await promise);
}

/**
 * The ABC items with their attribute choices, their `system.items` up to the level, and the
 * planned feats in their slots, and the bonus feats, their ChoiceSets not answered yet. Each entry:
 * { key, step, level, source, bonus? }.
 */
async function topLevelEntries(ctx) {
  const { plan, level } = ctx;
  const entries = [];

  // An origin whose pack is gone is left out, and `validate` asks for it again; the actor a
  // ChoiceSet's options are inflated on leaves it out too.
  const abc = await Promise.all(ABC_TYPES.map(type => plan[type] ? sourceOf(plan[type]).catch(() => null) : null));
  ctx.abcUuids = ABC_TYPES.filter((type, index) => abc[index]).map(type => plan[type]);
  for (const [index, type] of ABC_TYPES.entries()) {
    const source = abc[index];
    if (!source) continue;
    source._id = ctx.idFor(plan[type]);
    applyAttributeChoices(source, plan.boosts ?? {});
    entries.push({ key: plan[type], step: (type === "heritage") ? "ancestry" : type, level: 1, source });
  }

  // As ABCItemPF2e#createGrantedItems: class features take the level the class lists them at,
  // and a feature above the actor's level is not granted yet. Unlike the plan's own picks below, a
  // feature whose item no longer resolves still stops the preview (`sourceOf` throws).
  const listed = entries.flatMap(abcEntry => Object.values(abcEntry.source.system.items ?? {})
    .filter(item => item.uuid)
    .map(item => ({ abcEntry, item })));
  const listedSources = await Promise.all(listed.map(({ item }) => sourceOf(item.uuid)));
  for (const [index, { abcEntry, item }] of listed.entries()) {
    const source = listedSources[index];
    if (source.type !== "feat") continue;
    if (source.system.category === "classfeature") source.system.level.value = item.level;
    if (level < source.system.level.value) continue;
    source._id = ctx.idFor(item.uuid);
    source.system.location = abcEntry.source._id;
    entries.push({ key: item.uuid, step: abcEntry.step, level: source.system.level.value, source });
  }

  // A planned feat whose pack or world Item is gone, or that the user may not observe, is left out
  // like a missing origin: its slot reads as open, and `validate` asks for it again. Its UUID stays
  // in the plan, ignored rather than dropped, so the pick comes back by itself when its module, pack
  // or item does, which a plan saved without it could never undo; another pick replaces it.
  const featSources = list => Promise.all(list.map(({ uuid }) => sourceOf(uuid).catch(() => null)));
  const slotted = Object.entries(plan.levels ?? {})
    .filter(([taken]) => Number(taken) <= level)
    .flatMap(([taken, data]) => Object.entries(data.feats ?? {}).map(([slot, uuid]) => ({ taken: Number(taken), slot, uuid })));
  const slottedSources = await featSources(slotted);
  for (const [index, { taken, slot, uuid }] of slotted.entries()) {
    const source = slottedSources[index];
    if (!source) continue;
    const key = `${uuid}@${slot}`;
    source._id = ctx.idFor(key);
    source.system.location = slot;
    source.system.level.taken = taken;
    entries.push({ key, step: "feats", level: taken, source });
  }

  // Bonus feats: no location, so CharacterFeats files them under Bonus Feats.
  const bonus = Object.entries(plan.levels ?? {})
    .filter(([taken]) => Number(taken) <= level)
    .flatMap(([taken, data]) => (data.bonusFeats ?? []).map(({ uuid }, index) => ({ taken: Number(taken), index, uuid })))
    .filter(({ uuid }) => uuid);
  const bonusSources = await featSources(bonus);
  for (const [i, { taken, index, uuid }] of bonus.entries()) {
    const source = bonusSources[i];
    if (!source) continue;
    const key = `${uuid}@${bonusSlot(taken, index).id}`;
    source._id = ctx.idFor(key);
    source.system.location = null;
    source.system.level.taken = taken;
    entries.push({ key, step: "feats", level: taken, source, bonus: true });
  }

  // The feats of a class feature's extra slots (extra-slots.js): written as bonus feats, since sf2e
  // has no slot for them. The features listed so far say which extras the class gives.
  ctx.features = extraFeatures(entries.map(e => e.source), entries.find(e => e.source.type === "class")?.source ?? null);
  const extra = extraFeats(plan, ctx.features, level);
  const extraSources = await featSources(extra);
  for (const [i, { level: taken, slot, uuid }] of extra.entries()) {
    const source = extraSources[i];
    if (!source) continue;
    const key = `${uuid}@${slot.id}`;
    source._id = ctx.idFor(key);
    source.system.location = null;
    source.system.level.taken = taken;
    entries.push({ key, step: "feats", level: taken, source, bonus: true });
  }

  ctx.top = entries;
  return entries;
}

/** Ancestry and background boosts, the ancestry's free flaws, voluntary flaws, the class's key attribute. */
function applyAttributeChoices(source, boosts) {
  const { system } = source;
  if (source.type === "ancestry") {
    for (const [slot, attribute] of Object.entries(boosts.ancestry ?? {})) {
      if (system.boosts[slot]) system.boosts[slot].selected = attribute;
    }
    for (const [slot, attribute] of Object.entries(boosts.ancestryFlaws ?? {})) {
      if (system.flaws[slot]) system.flaws[slot].selected = attribute;
    }
    system.alternateAncestryBoosts = boosts.ancestryAlternate ?? null;
    system.voluntary.flaws = [...(boosts.voluntaryFlaws ?? [])];
  } else if (source.type === "background") {
    for (const [slot, attribute] of Object.entries(boosts.background ?? {})) {
      if (system.boosts[slot]) system.boosts[slot].selected = attribute;
    }
  } else if ((source.type === "class") && boosts.keyAbility) {
    system.keyAbility.selected = boosts.keyAbility;
  }
}

/**
 * Lore items: the background's lores and the free picks of every level up to this one, each
 * trained, raised by the planned increases up to the level.
 */
function loreSources(ctx, top, levelOneRanks) {
  const { plan, level } = ctx;
  const { sluggify } = game.pf2e.system;
  const background = top.find(e => e.source.type === "background")?.source;
  const names = [...(background?.system.trainedSkills?.lore ?? []), ...(plan.levels?.[1]?.lores ?? [])];
  const base = { ...Object.fromEntries(names.map(name => [sluggify(name), 1])), ...levelOneRanks };
  for (let at = 2; at <= level; at++) names.push(...(plan.levels?.[at]?.lores ?? []));
  const ranks = rankTable(plan, base, ctx.features)[level];
  // One item per slug: a Lore a level trains again is the same Lore.
  const seen = new Set();
  return names.flatMap(name => {
    const slug = sluggify(name);
    if (seen.has(slug)) return [];
    seen.add(slug);
    return [{ _id: ctx.idFor(`lore:${slug}`), name, type: "lore", system: { proficient: { value: ranks[slug] } } }];
  });
}

/** Level, languages, attribute boosts by level, skill ranks. */
function actorSystem(ctx, levelOneRanks) {
  const { plan, level } = ctx;
  const gradual = gradualBoosts();
  const levelBoosts = { 1: [...(plan.boosts?.levels?.[1] ?? [])] };
  for (const set of BOOST_SETS) levelBoosts[set] = systemBoosts(plan.boosts?.levels?.[set], gradual);

  // A skill's stored rank is what the player would have written on the sheet: its level-1 rank
  // (picked, or trained by class, background or a rule) plus what the levels since trained and raised.
  const skills = {};
  const ranks = rankTable(plan, levelOneRanks ?? plan.levels?.[1]?.skills ?? {}, ctx.features)[level];
  for (const slug of Object.keys(CONFIG.PF2E.skills)) {
    if (ranks[slug] > 0) skills[slug] = { rank: ranks[slug] };
  }
  const languages = [...(plan.languages ?? [])];
  for (let at = 2; at <= level; at++) languages.push(...(plan.levels?.[at]?.languages ?? []));

  return {
    details: { level: { value: level }, languages: { value: [...new Set(languages)] } },
    build: { attributes: { boosts: levelBoosts } },
    skills
  };
}

/* -------------------------------------------- */
/*  Level-1 ranks                               */
/* -------------------------------------------- */

let rankCache = { key: null, ranks: null };

/**
 * Skill and lore ranks at level 1. A level-N preview needs them to stack increases on: a skill the
 * class trains is rank 1 before its first increase, though the stored rank is 0.
 */
async function baseRanks(plan) {
  const key = JSON.stringify({ ...plan, levels: { 1: plan.levels?.[1] ?? null } });
  if (rankCache.key !== key) {
    // Without the cart, which gives no rank and may be read at the start level, whose preview needs
    // these ranks.
    const preview = await buildPreview({ ...plan, gear: null }, { level: 1 });
    rankCache = { key, ranks: ranksOf(preview) };
  }
  return rankCache.ranks;
}

function ranksOf(actor) {
  return Object.fromEntries(Object.entries(actor.skills).map(([slug, skill]) => [slug, skill.rank ?? 0]));
}

/* -------------------------------------------- */
/*  ChoiceSets                                  */
/* -------------------------------------------- */

/**
 * The plan's items and the items `grants` adds, each a copy with its ChoiceSets answered (`choices`,
 * and `answers` by flag). They are answered in the order the character gets them, level by level and
 * each item's grants right after it, because an option may depend on an item held by then or on its
 * answer. An item still to come at the same level counts as held, unanswered: the two may be picked
 * in either order. The result keeps the order of `top`, then of `grants`.
 */
async function answeredEntries(ctx, top, grants) {
  const byGranter = Map.groupBy(grants, ([, grant]) => grant.granter);
  const answered = new Map();
  const arrive = async (entry, later) => {
    await answerChoices(ctx, entry, [...answered.values(), ...later]);
    answered.set(entry.key, entry);
    for (const [key, grant] of byGranter.get(entry.key) ?? []) {
      const granted = await grantedEntry(ctx, key, grant, entry);
      if (granted) await arrive(granted, later);
    }
  };
  const order = [...top].sort((a, b) => a.level - b.level);
  for (const [index, entry] of order.entries()) {
    const later = order.slice(index + 1).filter(e => e.level === entry.level);
    await arrive({ ...entry, source: foundry.utils.deepClone(entry.source) }, later);
  }
  return [...top.map(e => e.key), ...grants.keys()].map(key => answered.get(key)).filter(Boolean);
}

/**
 * Write the plan's answers into an entry's ChoiceSet rules, with what sf2e's ChoiceSet preCreate
 * would write alongside: the roll option's item slug and the adjusted name.
 * @param {object} ctx
 * @param {{key: string, step: string, level: number, source: object, grant?: object, given?: object}} entry
 *   `given` holds a cart line's own answers, by flag.
 * @param {object[]} others  The entries on the character when this one arrives.
 */
async function answerChoices(ctx, entry, others) {
  const { source } = entry;
  const rules = source.system.rules ?? [];
  // A granter's `preselectChoices`, by flag.
  const preselected = entry.grant?.preselectChoices ?? {};
  const priorSelections = entry.answers = {};
  const priorLabels = {};
  entry.choices = [];

  for (const [index, rule] of rules.entries()) {
    if (rule.key !== "ChoiceSet") continue;
    const state = { ...planState(ctx, entry), held: heldItems(ctx, source, rule.choices, others) };
    const flag = choiceFlag(rule, source);
    const plain = `${entry.grant?.uuid ?? entry.key}#${flag}`;
    // The dedication of one's own class grants a class feature the class already gave (a second
    // Paradox): each of the two needs an answer of its own.
    const asked = entry.grant && others.some(other => other.choices?.some(({ key }) => key === plain));
    const key = asked ? `${secondCopy(entry.grant.uuid, entry.level)}#${flag}` : plain;
    const choice = {
      key, flag, itemName: source.name, step: entry.step, level: entry.level, sourceId: source._id, ruleIndex: index,
      prompt: rule.prompt, itemUuid: source._stats.compendiumSource
    };
    entry.choices.push(choice);
    const snapshot = foundry.utils.deepClone(source);
    const prior = { ...priorSelections };
    const taken = answersOfCopies(entry, others, flag);
    const offered = options => withoutHeldFeats(options, rule.choices, [entry, ...others]);
    const offeredAgain = options => offered(options).filter(option => !taken.some(value => sameValue(value, option.value)));
    choiceLoaders.set(choice, async () => offeredAgain(await inflatedChoices(ctx, state, snapshot, index, prior)));

    // A selection the pack itself holds is the system's own answer.
    if ((rule.selection !== undefined) && (rule.selection !== null)) {
      Object.assign(choice, { answer: rule.selection, status: "ok", preset: true });
      priorSelections[flag] = rule.selection;
      continue;
    }

    // A granter's preselection is the system's own answer, and it wins: GrantItem writes it over
    // whatever selection the granted item holds. Nobody is asked for it.
    const preset = preselected[flag];
    const isPreset = (preset !== undefined) && (preset !== null);
    let answer = isPreset ? preset : entry.given ? entry.given[flag] : ctx.plan.choices?.[key];
    if (entry.given && !isPreset) {
      // As sf2e's own prompt does: the only option left is the answer, and nobody is asked. A cart
      // line shows no choice then, so no answer could be stored for it.
      const options = offeredAgain(await inflatedChoices(ctx, state, source, index, priorSelections));
      if (options.length === 1) answer = options[0].value;
    }
    choice.answer = answer;
    if (isPreset) choice.preset = true;
    if ((answer === undefined) || (answer === null)) {
      choice.status = rule.allowNoSelection ? "optional" : "missing";
      continue;
    }

    // sf2e does not check a preselection against the ChoiceSet's predicates (From the Shadows
    // preselects Stealth for Assurance before its own training in Stealth applies), only that it
    // is one of the choices.
    // A preselection stands even when another copy gave the same answer: sf2e asks nothing then.
    const options = (isPreset ? offered : offeredAgain)(await inflatedChoices(ctx, state, source, index, priorSelections, isPreset ? answer : undefined));
    const picked = options.find(option => sameValue(option.value, answer));
    if (!picked) {
      choice.status = "invalid";
      continue;
    }

    choice.status = "ok";
    choice.label = picked.label;
    rule.selection = answer;
    priorSelections[flag] = answer;
    if (Array.isArray(rule.choices)) priorLabels[flag] = picked.label;
    if ((typeof rule.rollOption === "string") && isItemUuid(answer)) {
      const selected = await sourceOf(answer);
      rule.rollOption = `${rule.rollOption}:${selected.system.slug ?? game.pf2e.system.sluggify(selected.name)}`;
    }
    source.name = adjustedName(source.name, rule, flag, picked.label, priorLabels);
  }
}

/**
 * What the copies of a feat answered before this one, for one flag. Every feat sf2e 1.7.2 lets a
 * character take more than once with a ChoiceSet says to choose something different each time
 * (Assurance, Terrain Expertise, Molecular Modification…), and sf2e does not hold the player to it:
 * the second copy's options would otherwise still hold the first one's answer.
 */
function answersOfCopies(entry, others, flag) {
  const uuid = entry.source._stats?.compendiumSource;
  if ((entry.source.type !== "feat") || !uuid) return [];
  return others.filter(other => (other.source._stats?.compendiumSource === uuid) && other.answers)
    .map(other => other.answers[flag])
    .filter(value => (value !== undefined) && (value !== null));
}

/** What stands for a granted item in its `choices` keys when an earlier copy of it holds the plain UUID. */
export function secondCopy(uuid, level) {
  return `${uuid}@${level}`;
}

/** ChoiceSetRuleElement#setDefaultFlag. */
export function choiceFlag(rule, source) {
  if ((typeof rule.flag === "string") && rule.flag.length) return rule.flag.replace(/[^-a-z0-9]/gi, "");
  return game.pf2e.system.sluggify(rule.slug ?? source.system.slug ?? source.name, { camel: "dromedary" });
}

/** ChoiceSetRuleElement#adjustName. `adjustName` defaults to true. */
function adjustedName(original, rule, flag, label, priorLabels) {
  const adjust = rule.adjustName ?? true;
  if (adjust === true) {
    const escaped = RegExp.escape(label);
    return `${original} (${label})`.replace(new RegExp(`\\(${escaped}\\) \\(${escaped}\\)$`), `(${label})`);
  }
  if (typeof adjust === "string") return game.i18n.format(adjust, { ...priorLabels, [flag]: label });
  return original;
}

const choiceCache = new Map();
// The options a ChoiceSet offers come from the packs: a new pack's feats are offered too.
clearOnRebuild(() => choiceCache.clear());

/**
 * The plan's own data at the level an item arrives at, for the actor its choices are inflated on:
 * a predicate on a choice reads skill ranks (Assurance, Skill Training), which the ABC items alone
 * do not hold. At level 1 it is the level-1 picks without `levelOneRanks`, which hold what the
 * level-1 choices themselves train: an answer would hide itself. Built with the preview rather than
 * when a page asks for the options, since the plan may have changed by then.
 *
 * The choices of the ancestry, heritage, background and class themselves come before the free skill
 * picks, as they do in sf2e, so they don't see them: Magitech Specialist trains Arcana or Occultism,
 * and with both picked it would offer nothing. A pick it trains again is a conflict the Skills step
 * asks to undo.
 * @returns {{level: number, system: object, lores: object[], key: string}}  `key` stands for the rest in the cache.
 */
function planState(ctx, { level, source }) {
  const origin = ABC_TYPES.includes(source.type);
  const id = origin ? "origin" : level;
  ctx.states ??= new Map();
  let state = ctx.states.get(id);
  if (!state) {
    const at = { ...ctx, level, plan: origin ? { ...ctx.plan, levels: {} } : ctx.plan };
    const ranks = (level > 1) ? ctx.levelOneRanks : null;
    const system = actorSystem(at, ranks);
    const lores = loreSources(at, ctx.top, ranks);
    state = { level, system, lores, key: JSON.stringify([system, lores.map(lore => [lore.name, lore.system])]) };
    ctx.states.set(id, state);
  }
  return state;
}

/**
 * The plan's other items a ChoiceSet's options are inflated with: a predicate may read another feat
 * (Persistent Tactics), a rank a feat gave (a second Armor Proficiency, Assurance in what Skill
 * Training trained) or an answer made before (Molecular Modification). Null for what is inflated on
 * the ABC items alone:
 * - the choices of the ancestry, heritage, background and class, asked before anything else is held;
 * - a list without predicates, which reads nothing;
 * - a compendium query, which would have to run again after every feat picked (over a second on a
 *   level-20 plan). The feats sf2e leaves out of it are taken off its result (`withoutHeldFeats`).
 *
 * Preparing the actor takes time with every item on it, so an item that can't change what the
 * predicates read is left out, and picking one doesn't inflate the options again.
 * @returns {{sources: object[], key: string}|null}  `key` stands for the sources in the cache.
 */
function heldItems(ctx, source, choices, others) {
  if (ABC_TYPES.includes(source.type) || Array.isArray(choices?.filter) || isPlainList(choices)) return null;
  const { sluggify } = game.pf2e.system;
  const read = terms(choices);
  const canMatter = ({ source: { type, name, system } }) => ABC_TYPES.includes(type)
    || system.rules?.some(rule => !ROLL_RULES.has(rule.key))
    || !foundry.utils.isEmpty(system.subfeatures?.proficiencies)
    || system.subfeatures?.suppressedFeatures?.length
    || read.some(term => term.includes(system.slug ?? sluggify(name)));
  // Choices looked up on the actor (a path, its items, its attacks) don't show here what they read.
  const held = (Array.isArray(choices) || choices?.config) ? others.filter(canMatter) : others;
  const { levels, ...originBoosts } = ctx.plan.boosts ?? {};
  return {
    sources: held.map(e => e.source),
    key: JSON.stringify([originBoosts, held.map(e => [e.key, e.grant?.uuid, e.answers])])
  };
}

/**
 * The options of a compendium query of feats without those the character has as many times as it may
 * take them, as ChoiceSetRuleElement#queryCompendium leaves them out. An answer it no longer offers
 * opens sf2e's own prompt in the middle of the creation or the level-up.
 * @param {object[]} options
 * @param {object} choices  The rule's `choices`.
 * @param {object[]} held   The entries on the character by then, the one asking included: sf2e counts
 *                          every item created together.
 */
function withoutHeldFeats(options, choices, held) {
  if (!Array.isArray(choices?.filter) || ((choices.itemType ?? "feat") !== "feat")) return options;
  const { sluggify } = game.pf2e.system;
  const slugOf = ({ name, system }) => system.slug ?? sluggify(name);
  const counts = new Map();
  for (const { source } of held) {
    if (source.type === "feat") counts.set(slugOf(source), (counts.get(slugOf(source)) ?? 0) + 1);
  }
  return options.filter(option => {
    const feat = isItemUuid(option.value) ? foundry.utils.fromUuidSync(option.value) : null;
    return !feat || ((counts.get(slugOf(feat)) ?? 0) < timesTakable(feat.system));
  });
}

// Rules that act on a roll, not on what the character is, so no predicate on a choice sees them. An
// item a GrantItem adds is held on its own.
const ROLL_RULES = new Set(["AdjustDegreeOfSuccess", "AdjustModifier", "CriticalSpecialization", "DamageDice", "FlatModifier", "GrantItem", "Note"]);

/** Every string in a predicate, however deep. */
function terms(part) {
  if (typeof part === "string") return [part];
  return (part && (typeof part === "object")) ? Object.values(part).flatMap(terms) : [];
}

/** Choices the rule itself lists, none with a predicate. */
function isPlainList(choices) {
  return Array.isArray(choices) && !choices.some(choice => choice.predicate?.length);
}

/**
 * Choices the plan's skills, boosts and languages can't change: a plain list, or a compendium query
 * whose filter reads only the candidate item, the features, and the character's ancestry, heritage
 * or class. Each query goes through every feat in every pack (over a second in all on a level-20
 * plan), so repeating them after each skill or language clicked would freeze the builder. Any other
 * term counts as reading the plan.
 */
function ignoresPlan(choices) {
  return isPlainList(choices) || (Array.isArray(choices?.filter) && terms(choices.filter).every(term => PLAN_FREE_TERM.test(term)));
}

const PLAN_FREE_TERM = /^(?:item|feature):(?:[^{]|\{item\||\{actor\|system\.details\.(?:ancestry|heritage|class)\.)*$/;

/**
 * The values a ChoiceSet offers, inflated by the system's own ChoiceSetRuleElement#inflateChoices
 * rather than read here, since the packs' predicates read a dozen kinds of roll option. Its actor
 * holds the plan's own data (`planState`) at the level the item arrives at, which is when the system
 * would ask, and the plan's other items (`heldItems`) or its ABC items alone. The finished preview
 * would not do: it also holds the item being asked, what its answer grants and what later levels
 * add, and any of them can hide an option.
 */
async function inflatedChoices(ctx, state, source, ruleIndex, priorSelections, preselection) {
  const stateKey = ignoresPlan(source.system.rules[ruleIndex].choices) ? state.level : [state.key, state.held?.key];
  const key = JSON.stringify([source._stats.compendiumSource ?? source.name, ruleIndex, priorSelections, ctx.abcKey, stateKey, preselection ?? null]);
  let promise = choiceCache.get(key);
  if (!promise) {
    promise = inflate(ctx, state, source, ruleIndex, priorSelections, preselection);
    promise.catch(() => choiceCache.delete(key));
    choiceCache.set(key, promise);
  }
  return promise;
}

/** With a preselection, ChoiceSetRuleElement#inflateChoices lists the choices without validating them. */
async function inflate(ctx, state, source, ruleIndex, priorSelections, preselection) {
  const held = foundry.utils.deepClone(state.held?.sources) ?? await Promise.all(ctx.abcUuids.map(async uuid => {
    const abcSource = await sourceOf(uuid);
    abcSource._id = foundry.utils.randomID();
    return abcSource;
  }));
  const actor = new CONFIG.Actor.documentClass({
    name: "inflate",
    type: "character",
    // Construction cleans the given data in place, and the state serves every choice of its level.
    system: foundry.utils.deepClone(state.system),
    items: [...held, ...foundry.utils.deepClone(state.lores)]
  });

  const itemSource = foundry.utils.deepClone(source);
  itemSource._id = foundry.utils.randomID();
  for (const [index, rule] of itemSource.system.rules.entries()) {
    if (rule.key !== "ChoiceSet") continue;
    if (index === ruleIndex) {
      if (preselection === undefined) delete rule.selection;
      else rule.selection = preselection;
    }
    else {
      const prior = priorSelections[choiceFlag(rule, itemSource)];
      if (prior !== undefined) rule.selection = prior;
    }
  }
  const item = new CONFIG.Item.documentClass(itemSource, { parent: actor });
  item.prepareActorData?.();
  const rules = item.prepareRuleElements({ suppressWarnings: true });
  const rule = rules.find(r => r.sourceIndex === ruleIndex);
  if (!rule?.inflateChoices) return [];
  const rollOptions = new Set([actor.getRollOptions(), item.getRollOptions("parent")].flat());
  return rule.inflateChoices(rollOptions, []);
}

/** A required ChoiceSet whose predicate fails on the built actor is never asked by the system. */
function markInactiveChoices(actor, choices) {
  for (const choice of choices) {
    if (choice.status !== "missing") continue;
    const item = actor.items.get(choice.sourceId);
    const rule = item?.rules.find(r => r.sourceIndex === choice.ruleIndex);
    if (!rule?.predicate?.length) continue;
    const options = new Set([...actor.getRollOptions(), ...item.getRollOptions("parent")]);
    if (!rule.resolveInjectedProperties(rule.predicate).test(options)) choice.status = "inactive";
  }
}

/* -------------------------------------------- */
/*  GrantItem                                   */
/* -------------------------------------------- */

/** The grant set the last build at each level settled on: the first pass of the next build starts from it. */
const lastGrants = new Map();

function seedGrants(level, top) {
  const previous = lastGrants.get(level) ?? new Map();
  const keys = new Set(top.map(e => e.key));
  const seeded = new Map();
  for (const [key, grant] of previous) {
    if (keys.has(grant.granter) || seeded.has(grant.granter)) seeded.set(key, grant);
  }
  return seeded;
}

/**
 * The grants the prepared actor's GrantItem rule elements call for, by key "<granter key>><rule index>".
 * Mirrors GrantItemRuleElement#preCreate: injected UUID, predicate, and no duplicate unless allowed.
 */
function expectedGrants(actor, entriesById) {
  const grants = new Map();
  for (const item of actor.items) {
    const entry = entriesById.get(item.id);
    if (!entry) continue;
    for (const rule of item.rules) {
      if ((rule.key !== "GrantItem") || rule.ignored || rule.invalid || rule.inMemoryOnly) continue;
      const uuid = rule.resolveInjectedProperties(rule.uuid);
      if (!isItemUuid(uuid)) continue;
      if (rule.predicate.length) {
        const options = new Set([...actor.getRollOptions(), ...item.getRollOptions("parent")]);
        if (!rule.resolveInjectedProperties(rule.predicate).test(options)) continue;
      }
      const key = `${entry.key}>${rule.sourceIndex}`;
      if (!rule.allowDuplicate && actor.items.some(other =>
        (other.sourceId === uuid) && (entriesById.get(other.id)?.key !== key))) continue;
      grants.set(key, {
        granter: entry.key,
        uuid,
        flag: rule.flag ?? null,
        alterations: rule.alterations ?? [],
        preselectChoices: rule.preselectChoices
          ? rule.resolveInjectedProperties(foundry.utils.deepClone(rule.preselectChoices))
          : {},
        onDelete: rule.onDeleteActions ?? {},
        step: entry.step,
        level: entry.level
      });
    }
  }
  return grants;
}

function sameGrants(a, b) {
  if (a.size !== b.size) return false;
  for (const [key, grant] of a) {
    if (b.get(key)?.uuid !== grant.uuid) return false;
  }
  return true;
}

/** The entry of an item a GrantItem of `granter` adds, its ChoiceSets not answered yet, or null. */
async function grantedEntry(ctx, key, grant, granter) {
  // A GrantItem whose item does not resolve grants nothing in sf2e either (According to My
  // Calculations points at "Item.bbdg6JeElvGWb20A" in sf2e 1.7.2): it must not stop the preview.
  let source;
  try {
    source = await sourceOf(grant.uuid);
  } catch {
    return null;
  }
  source._id = ctx.idFor(key);

  // GrantItemRuleElement#preCreate: an item granting a copy of itself loses its grants.
  if (granter.source._stats.compendiumSource === grant.uuid) {
    source.system.rules = source.system.rules.filter(rule => rule.key !== "GrantItem");
  }
  for (const alteration of grant.alterations) {
    try { alteration.applyTo(source); } catch (error) { console.warn(error); }
  }
  return { key, step: grant.step, level: grant.level, source, grant };
}

/** The `itemGrants` / `grantedBy` flags GrantItemRuleElement#setGrantFlags writes. */
function linkGrants(entries, grants) {
  const system = game.system.id;
  const { sluggify } = game.pf2e.system;
  const byKey = new Map(entries.map(e => [e.key, e]));
  for (const [key, grant] of grants) {
    const granted = byKey.get(key);
    const granter = byKey.get(grant.granter);
    if (!granted || !granter) continue;
    // sf2e 1.7.2 numbers default flags from flags.pf2e, which is always empty in SF2e: no numbering.
    const flag = grant.flag ?? sluggify(granted.source.system.slug ?? granted.source.name, { camel: "dromedary" });
    const physical = PHYSICAL_TYPES.has(granted.source.type);
    foundry.utils.setProperty(granter.source, `flags.${system}.itemGrants.${flag}`, {
      id: granted.source._id,
      onDelete: grant.onDelete.grantee ?? "detach"
    });
    foundry.utils.setProperty(granted.source, `flags.${system}.grantedBy`, {
      id: granter.source._id,
      onDelete: grant.onDelete.granter ?? (physical ? "detach" : "cascade")
    });
  }
}

/* -------------------------------------------- */

function isItemUuid(value) {
  if (typeof value !== "string") return false;
  const parsed = foundry.utils.parseUuid(value);
  return (parsed?.type === "Item") && !parsed.embedded?.length;
}

function sameValue(a, b) {
  if ((typeof a === "object") && (typeof b === "object") && a && b) return foundry.utils.equals(a, b);
  return a === b;
}
