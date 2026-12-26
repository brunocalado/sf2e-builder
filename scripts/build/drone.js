/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The Mechanic's drone: a `character` actor built from this module's drone pack, owned as its
 * master is and flagged `companionOf` = the master's id. A `character`, so the system's rolls,
 * strikes and rule elements run on it and its numbers follow its items at every level: an `npc`
 * would hold written numbers the builder rewrites each level, a module subtype would run none of
 * the system's rules, and the `familiar` type has a familiar's fixed math (HP 5 × level, the
 * master's AC), not a robot companion's. The plan holds it under `companions.drone`:
 *   companions: { drone: {
 *     name, img,
 *     chassis: "<chassis slug>",
 *     choices: { "<flag>": value },                        the chassis's ChoiceSets (size, damage type)
 *     customizations: { "<key>": [{ slug, choice? }] },    picks of the grades that key's card gives
 *     path: "burly" | "deft" | null,                       taken with Advanced Drone
 *     specializations: { "<key>": [{ slug, choice? }] }    one for each Superior Drone
 *   } }
 * A card's key is 1 for the first one, whatever level the drone arrives at, and its level for the others.
 * A pick's `choice` answers its one ChoiceSet. Everything is by slug: the builder and the GM's
 * client look each one up in this module's pack, and nowhere else.
 *
 * What a drone gets at a level comes from the Mechanic feats that advance it, customize it or give it
 * an action (`droneCards`): read from the plan in the builder, from the master's own items on the GM's
 * client. Convertible Chassis is not among them: its second chassis is left to the sheet
 * (SHEET_REMINDERS).
 *
 * The numbers come from the items' rules: the drone stores its six attribute modifiers at
 * 0 (manual mode), and the chassis and the advancements add to them.
 */

import { DRONE, DRONE_GRADES, DRONE_PACK, DRONE_REQUIRES, MODULE_ID, FLAG_COMPANION_OF } from "../constants.js";
import { pluralText } from "../helpers.js";
import { bonusSlot } from "./feat-slots.js";

const ATTRIBUTES = ["str", "dex", "con", "int", "wis", "cha"];
export const DRONE_PATHS = ["burly", "deft"];

/**
 * What each Mechanic feat gives the drone at the level it is taken. `items`: pack slugs the feat adds
 * by itself, with nothing to pick (High Voltage and the like have no rules in sf2e 1.7.2, so nothing
 * else adds them). Coordinated Fire, Deploy Bunker, Auto-Target and the like are absent: their
 * actions are the Mechanic's own.
 *
 * The granted actions are this pack's own copies, not the system's (`sf2e.actions`): the system's
 * `@Check[reflex|against:class|basic]` reads the class DC of the actor holding the item, which on the
 * drone is the drone's own (DC 20 on a level-5 drone whose Mechanic's is 21), and copying them would
 * also make the GM's client read a second pack, when "this module's pack, and nowhere else" is what
 * keeps a player's plan flag from choosing what that client creates. Ours roll a basic Reflex save
 * with no DC, and the text names the Mechanic's. Writing the master's DC into the item when it is
 * created was weighed too: it is wrong from the master's next level on.
 */
const GRANTS = {
  [DRONE.feats.commercial]: { picks: { commercial: 1 } },
  [DRONE.feats.tacticalDrone]: { picks: { tactical: 2 }, advancement: "tactical" },
  [DRONE.feats.tactical]: { picks: { tactical: 1 } },
  [DRONE.feats.advancedDrone]: { picks: { advanced: 2 }, advancement: "advanced", path: true },
  [DRONE.feats.advanced]: { picks: { advanced: 1 } },
  // Taken again, Superior Drone adds a specialization and nothing else.
  [DRONE.feats.superiorDrone]: { picks: { superior: 2 }, advancement: "superior", specialization: true },
  [DRONE.feats.superior]: { picks: { superior: 1 } },
  [DRONE.feats.highVoltage]: { items: ["electrical-discharge"] },
  // The fly Speed is the item's rules: fly 20, and +5 when the drone already flies (Flier, High Speed
  // on fly, or the Surveillance Chassis, an ancestry item, so its roll option is `self:ancestry:`).
  [DRONE.feats.rocketBoosters]: { items: ["rocket-boosters-drone", "activate-thrusters"] },
  [DRONE.feats.spinningBlades]: { items: ["spin-to-win"] }
};

/* -------------------------------------------- */
/*  The pack                                    */
/* -------------------------------------------- */

let loading = null;

/**
 * @typedef {object} DroneContent
 * @property {Map<string, Item>} bySlug
 * @property {Item[]} chassis
 * @property {Record<string, Item[]>} customizations  By grade, sorted by name.
 * @property {Item[]} specializations
 */

/**
 * The drone pack's documents, read once per session. The pack is small (62 items) and every one of
 * them is needed whole: descriptions for the pages, rules for the drone.
 * @returns {Promise<DroneContent>}
 */
export function loadDrones() {
  loading ??= readPack().catch(error => {
    loading = null;
    throw error;
  });
  return loading;
}

async function readPack() {
  const pack = game.packs.get(DRONE_PACK);
  if (!pack) throw new Error(`${MODULE_ID} | the ${DRONE_PACK} pack is missing`);
  const docs = await pack.getDocuments();
  const tagged = (doc, tag) => (doc.system.traits?.otherTags ?? []).includes(tag);
  const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang);
  return {
    bySlug: new Map(docs.map(doc => [doc.slug, doc])),
    chassis: docs.filter(doc => tagged(doc, "drone-chassis")).sort(byName),
    customizations: Object.fromEntries(DRONE_GRADES.map(grade => [grade,
      docs.filter(doc => tagged(doc, "drone-customization") && tagged(doc, grade)).sort(byName)])),
    specializations: docs.filter(doc => tagged(doc, "drone-specialization")).sort(byName)
  };
}

/** A customization's grade, or null for anything else. */
export function gradeOf(doc) {
  const tags = doc?.system.traits?.otherTags ?? [];
  return tags.includes("drone-customization") ? (DRONE_GRADES.find(grade => tags.includes(grade)) ?? null) : null;
}

/**
 * Whether the drone holds what a customization requires at `level`: one of its required
 * customizations, taken at that level or below. Null for a customization with no requirement.
 * @returns {{met: boolean, needs: string[]}|null}  `needs`: the required customizations' names.
 */
export function droneRequirement(drone, slug, level, content) {
  const required = DRONE_REQUIRES[slug];
  if (!required) return null;
  const held = new Set();
  for (const [at, picks] of Object.entries(drone?.customizations ?? {})) {
    if (Number(at) <= level) for (const pick of picks ?? []) held.add(pick?.slug);
  }
  return {
    met: required.some(need => held.has(need)),
    needs: required.map(need => content.bySlug.get(need)?.name ?? need)
  };
}

/**
 * The picks up to `level` whose requirement is not met, for a note and never a problem.
 * @returns {{level: number, page: string, item: string, needs: string[]}[]}
 */
export function droneUnmet(drone, cards, level, content) {
  const out = [];
  for (const card of cards) {
    if (card.level > level) break;
    for (const pick of drone?.customizations?.[card.key] ?? []) {
      const need = droneRequirement(drone, pick?.slug, card.level, content);
      if (need && !need.met) out.push({ level: card.level, page: `drone:${card.level}`, item: content.bySlug.get(pick.slug)?.name ?? pick.slug, needs: need.needs });
    }
  }
  return out;
}

/** The ChoiceSet rules of a pack document, as its source holds them. */
export function choiceRules(doc) {
  return (doc?._source.system.rules ?? []).filter(rule => rule.key === "ChoiceSet");
}

/**
 * The values a drone item's ChoiceSet offers: the rule's own list, or the skills. The pack holds no
 * other kind, and an answer the system would not find among its choices would open its prompt.
 * @returns {{value: string, label: string}[]}
 */
export function choiceValues(rule) {
  if (Array.isArray(rule.choices)) return rule.choices.map(choice => ({ value: choice.value, label: game.i18n.localize(choice.label) }));
  if (rule.choices?.config === "skills") {
    return Object.entries(CONFIG.PF2E.skills).map(([value, skill]) => ({ value, label: game.i18n.localize(skill.label) }));
  }
  return [];
}

function fits(rule, value) {
  return choiceValues(rule).some(option => option.value === value);
}

/* -------------------------------------------- */
/*  Cards                                       */
/* -------------------------------------------- */

/**
 * @typedef {object} DroneCard
 * @property {number} level
 * @property {boolean} first                 The card the drone arrives with, which also asks its chassis.
 * @property {number} key                    Where the plan keeps the card's picks: 1 for the first card, so
 *   they stay when the feat that brings the drone moves to another level; its level for the others.
 * @property {Record<string, number>} picks  The customizations the level gives, by grade.
 * @property {string|null} advancement       "tactical", "advanced" or "superior": the item it adds.
 * @property {boolean} path                  Advanced Drone: burly or deft.
 * @property {number} specializations        Superior Drone: one each time it is taken.
 * @property {string[]} items                 Pack slugs the level's feats add with no pick.
 * @property {{slug: string, name: string, slot: string|null}[]} feats  The feats behind the card.
 */

/**
 * The drone's cards: three commercial customizations at the level it arrives (the one every robot
 * companion has and two from the Drone exocortex), then one per level that holds a Mechanic feat
 * advancing, customizing or giving the drone an action. Such a feat taken before the drone arrives
 * counts from its arrival. A granted item sits on one card only, the first.
 * @param {{slug: string, level: number, name?: string, slot?: string}[]} feats
 * @param {number|null} [arrival]  The level the drone arrives at (droneArrival).
 * @returns {DroneCard[]}
 */
export function droneCards(feats, arrival) {
  const start = arrival ?? 1;
  const blank = level => ({ level, first: level === start, key: (level === start) ? 1 : level, picks: {}, advancement: null, path: false, specializations: 0, items: [], feats: [] });
  const cards = new Map([[start, { ...blank(start), picks: { commercial: 3 } }]]);
  const granted = new Set();
  let specialized = false;
  for (const feat of [...feats].sort((a, b) => a.level - b.level)) {
    const grant = GRANTS[feat.slug];
    if (!grant) continue;
    const level = Math.max(feat.level, start);
    let card = cards.get(level);
    if (!card) cards.set(level, card = blank(level));
    card.feats.push({ slug: feat.slug, name: feat.name ?? feat.slug, slot: feat.slot ?? null });
    for (const slug of grant.items ?? []) {
      if (granted.has(slug)) continue;
      granted.add(slug);
      card.items.push(slug);
    }
    if (grant.path) card.path = true;
    if (grant.specialization) {
      card.specializations++;
      if (specialized) continue;
      specialized = true;
    }
    if (grant.advancement) card.advancement = grant.advancement;
    for (const [grade, count] of Object.entries(grant.picks ?? {})) card.picks[grade] = (card.picks[grade] ?? 0) + count;
  }
  return [...cards.values()].sort((a, b) => a.level - b.level);
}

/**
 * Whether a card asks the player anything: a pick, a path or a specialization. Only such a card has
 * a drone page (and a "D" chip): a card that only grants items (High Voltage) would give its page
 * nothing to show.
 * @param {DroneCard} card
 */
export function asksDrone(card) {
  return Object.values(card.picks).some(count => count > 0) || card.path || (card.specializations > 0);
}

/**
 * The plan's feats that give the drone something (GRANTS), at the levels they are taken: in a slot
 * or as a bonus feat. heldDroneFeats counts a bonus feat too, so leaving it out here let the builder
 * call a drone finished that the GM's client refuses. A class feature's extra feat is a skill feat,
 * never one of these.
 */
export function plannedDroneFeats(plan, catalogue) {
  const feats = [];
  for (const [at, data] of Object.entries(plan.levels ?? {})) {
    const level = Number(at);
    const add = (uuid, slot) => {
      const entry = catalogue.byUuid.get(uuid);
      const slug = entry?.system?.slug;
      if (slug in GRANTS) feats.push({ slug, level, name: entry.name, slot });
    };
    for (const [slot, uuid] of Object.entries(data.feats ?? {})) add(uuid, slot);
    (data.bonusFeats ?? []).forEach(({ uuid }, index) => add(uuid, bonusSlot(level, index).id));
  }
  return feats;
}

/**
 * The same feats as a character holds them: what the GM's client builds a drone from. A feat's
 * level is its slot's: the builder places feats by `location` alone, so `level.taken` is unset, and
 * a feat's own level is not the level it was taken at (Commercial Customization in a level-2 slot).
 */
export function heldDroneFeats(actor) {
  const slotLevel = slotLevels(actor);
  return actor.itemTypes.feat.filter(feat => feat.slug in GRANTS).map(feat => ({
    slug: feat.slug,
    level: slotLevel.get(feat.id) ?? feat.system.level?.taken ?? feat.system.level?.value ?? 1,
    name: feat.name,
    slot: feat.system.location ?? null
  }));
}

/** The level of the slot each feat of a character sits in, by the feat's id. */
function slotLevels(actor) {
  const levels = new Map();
  for (const group of actor.feats ?? []) {
    for (const slot of Object.values(group.slots)) if (slot?.feat) levels.set(slot.feat.id, slot.level);
  }
  return levels;
}

/**
 * The level a character's drone arrives at: 1 for a Mechanic, the level of its slot when Mechanic
 * Dedication brings the Drone exocortex. Read from a preview in the builder and from the master's own
 * items on the GM's client, whose feats hold their level in their slot alone (heldDroneFeats).
 * @param {Actor} actor
 * @returns {number|null}  null for a character without the Drone exocortex.
 */
export function droneArrival(actor) {
  const feature = actor?.itemTypes.feat.find(feat => (feat.slug === DRONE.exocortex) && (feat.system.category === "classfeature"));
  if (!feature) return null;
  const slotLevel = slotLevels(actor);
  let level = 1;
  for (let item = feature, depth = 0; item && (depth < 10); depth++) {
    level = Math.max(level, slotLevel.get(item.id) ?? item.system.level?.taken ?? 1);
    item = actor.items.get(item.flags?.[game.system.id]?.grantedBy?.id);
  }
  return level;
}

/**
 * The drone of a character, if it has one.
 * @param {Actor} master
 * @returns {Actor|undefined}
 */
export function droneOf(master) {
  return game.actors.find(actor => (actor.type === "character") && (actor.getFlag(MODULE_ID, FLAG_COMPANION_OF) === master.id));
}

/* -------------------------------------------- */
/*  Checks                                      */
/* -------------------------------------------- */

/**
 * What keeps a drone plan from being built up to a level: a missing or unknown chassis, a choice
 * not made, a card not filled, a pick of the wrong grade or taken twice. Each problem names the
 * level and the page it belongs to. None of them holds the character back (validate): the drone is an
 * actor of its own, and can be made or raised later. `stops` marks those the drone itself cannot be
 * written with: no chassis, no path for an advanced drone, an unanswered ChoiceSet, whose prompt
 * would open on the GM's client, and picks its feats do not give. A pick merely not made is not one.
 * @param {object|undefined} drone  The plan's `companions.drone`.
 * @param {DroneCard[]} cards
 * @param {number} level
 * @param {DroneContent} content
 * @returns {{level: number, page: string, text: string, stops: boolean}[]}
 */
export function droneProblems(drone, cards, level, content) {
  const problems = [];
  const add = (at, page, key, data = {}) => {
    const id = `SF2E_BUILDER.Validate.Drone.${key}`;
    const text = ("count" in data) ? pluralText(id, data.count, data) : game.i18n.format(id, data);
    problems.push({ level: at, page, text, stops: !["Open", "Specialization"].includes(key) });
  };
  const grade = key => game.i18n.localize(`SF2E_BUILDER.Drone.Grade.${key}`);

  const arrival = cards[0].level;
  if (arrival > level) return problems;
  const chassis = content.bySlug.get(drone?.chassis);
  if (!chassis || !content.chassis.includes(chassis)) add(arrival, "drone:chassis", "Chassis");
  else {
    for (const rule of choiceRules(chassis)) {
      if (!fits(rule, drone.choices?.[rule.flag])) add(arrival, `drone:${arrival}`, "Choice", { item: chassis.name, prompt: game.i18n.localize(rule.prompt) });
    }
  }

  // A customization or specialization is taken once, but some may be taken again: with another
  // answer, when they ask one (a module for another skill, panels for another damage type).
  const taken = new Map();
  const checkPick = (pick, doc, at, page) => {
    const rules = choiceRules(doc);
    for (const rule of rules) {
      if (!fits(rule, pick.choice)) add(at, page, "Choice", { item: doc.name, prompt: game.i18n.localize(rule.prompt) });
    }
    const before = taken.get(doc.slug);
    if (before && !DRONE.repeatable.includes(doc.slug)) add(at, page, "Twice", { item: doc.name });
    else if (rules.length && before?.includes(pick.choice)) add(at, page, "SameChoice", { item: doc.name });
    taken.set(doc.slug, [...(before ?? []), pick.choice]);
  };

  for (const card of cards) {
    if (card.level > level) break;
    const page = `drone:${card.level}`;
    const counts = {};
    for (const pick of drone?.customizations?.[card.key] ?? []) {
      const doc = content.bySlug.get(pick?.slug);
      const of = gradeOf(doc);
      if (!of || !card.picks[of]) {
        add(card.level, page, "Misfit", { item: doc?.name ?? String(pick?.slug), level: card.level });
        continue;
      }
      counts[of] = (counts[of] ?? 0) + 1;
      checkPick(pick, doc, card.level, page);
    }
    for (const key of DRONE_GRADES) {
      const need = card.picks[key] ?? 0;
      const have = counts[key] ?? 0;
      if (have < need) add(card.level, page, "Open", { count: need - have, grade: grade(key) });
      else if (have > need) add(card.level, page, "TooMany", { count: have - need, grade: grade(key) });
    }
    if (card.path && !DRONE_PATHS.includes(drone?.path)) add(card.level, page, "Path");

    const specializations = (card.specializations && drone?.specializations?.[card.key]) || [];
    for (const pick of specializations) {
      const doc = content.bySlug.get(pick?.slug);
      if (!doc || !content.specializations.includes(doc)) add(card.level, page, "Misfit", { item: doc?.name ?? String(pick?.slug), level: card.level });
      else checkPick(pick, doc, card.level, page);
    }
    if (specializations.length < card.specializations) add(card.level, page, "Specialization", { count: card.specializations - specializations.length });
    else if (specializations.length > card.specializations) add(card.level, page, "TooManySpecializations", { count: specializations.length - card.specializations });
  }
  return problems;
}

/* -------------------------------------------- */
/*  Items                                       */
/* -------------------------------------------- */

/**
 * The items a drone holds at a level: the class and the chassis, then what each card up to the
 * level adds (droneItemsAt). Only slugs the pack holds are read.
 * @returns {object[]}  Sources without ids, to create or to build an unsaved actor from.
 */
export function droneItems(drone, cards, level, content) {
  const items = [itemSource(content.bySlug.get(DRONE.class))];
  const chassis = content.bySlug.get(drone?.chassis);
  if (chassis && content.chassis.includes(chassis)) items.push(itemSource(chassis, rule => drone.choices?.[rule.flag]));
  for (const card of cards) {
    if (card.level <= level) items.push(...droneItemsAt(drone, cards, card.level, content));
  }
  return items.filter(Boolean);
}

/**
 * What a level adds to the drone: its advancement (tactical, advanced burly or deft, superior), its
 * specializations, its customizations and what its feats grant.
 * @returns {object[]}
 */
export function droneItemsAt(drone, cards, level, content) {
  const card = cards.find(c => c.level === level);
  if (!card) return [];
  const slugs = [];
  if (card.advancement === "tactical") slugs.push([DRONE.tactical]);
  else if ((card.advancement === "advanced") && DRONE_PATHS.includes(drone?.path)) slugs.push([DRONE.advanced[drone.path]]);
  else if (card.advancement === "superior") slugs.push([DRONE.superior]);
  if (card.specializations) for (const pick of drone?.specializations?.[card.key] ?? []) slugs.push([pick?.slug, pick?.choice]);
  for (const pick of drone?.customizations?.[card.key] ?? []) slugs.push([pick?.slug, pick?.choice]);
  for (const slug of card.items) slugs.push([slug]);
  return slugs.map(([slug, choice]) => {
    const doc = content.bySlug.get(slug);
    return doc ? itemSource(doc, () => choice) : null;
  }).filter(Boolean);
}

/**
 * What the cards below `level` grant that a drone does not hold, compared by slug: a drone created
 * before these grants existed lacks them, and gets them with its next level. Once added they are
 * held, so a later level adds nothing again. A level-20 drone never advances; its owner drags the
 * item from this module's compendium.
 * @param {Actor} actor  The drone.
 * @returns {object[]}
 */
export function missingGrants(actor, cards, level, content) {
  const held = new Set(actor.items.map(item => item.slug));
  return cards.filter(card => card.level < level).flatMap(card => card.items)
    .filter(slug => !held.has(slug))
    .map(slug => itemSource(content.bySlug.get(slug)))
    .filter(Boolean);
}

/**
 * A pack document's source, linked to it, with each ChoiceSet holding the answer `answer(rule)`
 * gives. A ChoiceSet that arrives with one of its own values as `selection` asks nothing.
 */
function itemSource(doc, answer = () => undefined) {
  if (!doc) return null;
  const source = doc.toObject();
  delete source._id;
  source._stats.compendiumSource = doc.uuid;
  for (const rule of source.system.rules ?? []) {
    if (rule.key !== "ChoiceSet") continue;
    const value = answer(rule);
    if ((value !== undefined) && (value !== null)) rule.selection = value;
  }
  return source;
}

/** A drone's own system data: its level, and the six modifiers at 0 that keep it in manual mode. */
export function droneSystem(level) {
  return {
    details: { level: { value: level } },
    abilities: Object.fromEntries(ATTRIBUTES.map(attribute => [attribute, { mod: 0 }]))
  };
}

/**
 * The drone a plan describes, at a level, as an unsaved character: the same items the GM's client
 * creates. Nothing is written to the world.
 * @returns {Actor|null}  null while the plan has no chassis.
 */
export function buildDronePreview(drone, cards, level, content, { name, img } = {}) {
  if (!content.chassis.some(doc => doc.slug === drone?.chassis)) return null;
  const items = droneItems(drone, cards, level, content).map(source => {
    source._id = foundry.utils.randomID();
    // A GrantItem runs only when its item is created; the actions it grants change no number.
    source.system.rules = source.system.rules.filter(rule => rule.key !== "GrantItem");
    return source;
  });
  return new CONFIG.Actor.documentClass({
    name: name || game.i18n.localize("SF2E_BUILDER.Drone.Default"),
    img: img || undefined,
    type: "character",
    system: droneSystem(level),
    items
  });
}
