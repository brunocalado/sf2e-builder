/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Feat prerequisites, checked against the plan at a level rather than against the actor today:
 * "expert in Medicine" at level 6 is met when the plan's increase at level 3 makes it so.
 *
 * Prerequisites are free text (`system.prerequisites.value: [{ value }]`). Only a few forms are read,
 * each by a small function that answers with certainty or not at all:
 *   - "trained in X" … "legendary in X", X a skill or a Lore, or a list "X, Y, or Z";
 *   - "trained in at least one skill" and "trained in Lore" (any Lore), at any rank;
 *   - "low-light vision" and "darkvision";
 *   - "trained in heavy armor" and the other armor and weapon categories;
 *   - "expert in a connection skill other than that of your chosen connection" (New Epiphany);
 *   - "<attribute> +N";
 *   - "<feat or feature name>", "<heritage name> heritage" and "<name> exocortex" (the Mechanic's
 *     exocortex feature), held by that level; a dedication
 *     prerequisite ("Solarian Dedication") is a feat name;
 *   - "level N";
 *   - any of these joined by "or".
 * Anything else is "unknown", which never blocks: a wrong "met" sends a player into an illegal
 * build, and a wrong "unmet" keeps them from a legal one. That is why a form is added only when its
 * text has one reading: "Assurance in that skill" depends on a choice made elsewhere, "a sense with a
 * listed range" on which senses count, "follower of a specific religion" on the story, and "a skill
 * with the Recall Knowledge action" on rules text the system does not hold as data. They stay "?".
 */

import { ARCHETYPE_FEATS, PAIRED_DEDICATIONS } from "../constants.js";
import { pluralText } from "../helpers.js";
import { previewInfo } from "./preview.js";
import { clearOnRebuild, loadCatalogue, loadedCatalogue } from "./catalogue.js";
import { BOOST_SETS, boostsTaken, gradualBoosts } from "./boosts.js";
import { actorExtras, extraFeats } from "./extra-slots.js";
import { bonusSlot } from "./feat-slots.js";
import { rankTable } from "./ranks.js";

const RANKS = { trained: 1, expert: 2, master: 3, legendary: 4 };
const RANK_NAMES = ["untrained", "trained", "expert", "master", "legendary"];
const ATTRIBUTES = ["str", "dex", "con", "int", "wis", "cha"];
const CONNECTION_TAG = "mystic-connection";
const SKILL_RANK_PATH = /^system\.skills\.([a-z0-9-]+)\.rank$/;
// A sense prerequisite and the senses that satisfy it: darkvision sees in dim light as well.
const SENSES = {
  "low-light vision": ["low-light-vision", "darkvision", "greater-darkvision"],
  "darkvision": ["darkvision", "greater-darkvision"]
};
// Where a prepared character holds each category's rank: system.proficiencies.defenses / .attacks.
const PROFICIENCIES = {
  "unarmored defense": ["defenses", "unarmored"],
  "light armor": ["defenses", "light"],
  "medium armor": ["defenses", "medium"],
  "heavy armor": ["defenses", "heavy"],
  "simple weapons": ["attacks", "simple"],
  "martial weapons": ["attacks", "martial"],
  "advanced weapons": ["attacks", "advanced"]
};

/**
 * @typedef {object} PrerequisiteResult
 * @property {"met"|"unmet"|"unknown"} state
 * @property {string} reason  One sentence, localized.
 * @property {{slugs: string[], need: number}} [short]  An unmet skill rank: the skills any of which
 *   would do and the rank asked, so the coach can point at an increase of the same level.
 */

/**
 * Check one prerequisite text at a level of the plan.
 * @param {string} text
 * @param {object} plan
 * @param {Actor} preview  A preview of the plan that reaches the level (the planner's level-20 one).
 * @param {number} level
 * @param {Actor} [atLevel]  A preview built at exactly `level`, when the caller has one: senses and
 *   armor and weapon ranks are read from it. Skill ranks come from the plan's increases instead.
 * @returns {PrerequisiteResult}
 */
export function checkPrerequisite(text, plan, preview, level, atLevel) {
  const facts = factsOf(plan, preview);
  const view = viewAt(preview, level, atLevel);
  const clean = normalize(text);
  const whole = checkForm(clean, facts, level, view);
  if (whole) return whole;
  // "expert in Medicine or Doctor in Training": each side read on its own.
  const parts = clean.split(/,\s*(?:or\s+)?|\s+or\s+/).filter(Boolean);
  if (parts.length > 1) {
    const results = parts.map(part => checkForm(part, facts, level, view));
    const met = results.find(result => result?.state === "met");
    if (met) return met;
    if (results.every(result => result?.state === "unmet")) return results[0];
  }
  return { state: "unknown", reason: t("Unknown") };
}

/**
 * Every prerequisite of a catalogue feat at a level, and their sum: unmet if one is, unknown if one
 * can't be told, met otherwise. A dedication feat also gets the archetype rules it breaks.
 * @param {string} [slot]  The id of the slot the feat is judged for. Without one (a feat another feat
 *   offers as its choice) only the own-class rule is judged: Multitalented, the one feat that offers
 *   dedications, gives one "even if you normally couldn't take another".
 * @returns {{state: "met"|"unmet"|"unknown"|null, results: (PrerequisiteResult & {text: string})[]}}
 */
export function checkPrerequisites(entry, plan, preview, level, atLevel, slot) {
  const texts = (entry?.system?.prerequisites?.value ?? []).map(p => p.value).filter(Boolean);
  const results = texts.map(text => ({ text, ...checkPrerequisite(text, plan, preview, level, atLevel) }));
  results.push(...dedicationRules(entry, plan, preview, level, slot));
  const state = !results.length ? null
    : results.some(r => r.state === "unmet") ? "unmet"
      : results.some(r => r.state === "unknown") ? "unknown" : "met";
  return { state, results };
}

/**
 * Attribute modifiers at a level, as CharacterPF2e#prepareBuildData derives them: ancestry boosts
 * and flaws, background, class key, then the free sets of every boost level reached; a boost adds 1,
 * or ½ from +4 up; truncated.
 * @returns {Record<string, number>}
 */
export function attributeModifiers(plan, preview, level = 1) {
  const { boosts, flaws } = preview.system.build.attributes;
  const mods = Object.fromEntries(ATTRIBUTES.map(attribute => [attribute, 0]));
  const boost = attribute => {
    if (attribute in mods) mods[attribute] += (mods[attribute] >= 4) ? 0.5 : 1;
  };
  for (const section of ["ancestry", "background", "class"]) {
    const list = boosts[section];
    if (typeof list === "string") boost(list);
    else for (const attribute of list ?? []) boost(attribute);
    if (section === "ancestry") {
      for (const attribute of flaws.ancestry ?? []) if (attribute in mods) mods[attribute] -= 1;
    }
  }
  if (level >= 1) for (const attribute of plan.boosts?.levels?.[1] ?? []) boost(attribute);
  const gradual = gradualBoosts();
  for (const set of BOOST_SETS) {
    for (const { attribute } of boostsTaken(plan, set, level, gradual)) boost(attribute);
  }
  for (const attribute of ATTRIBUTES) mods[attribute] = Math.trunc(Math.clamp(mods[attribute], -5, 10));
  return mods;
}

/**
 * A skill's or Lore's rank at a level of the plan: its level-1 rank plus the increases taken up to
 * the level. `raised` says a rule raises it above that (a feature or feat taken after level 1), so a
 * rank below what a prerequisite asks can't be told.
 */
export function rankAt(plan, preview, slug, level) {
  return factsOf(plan, preview).rank(slug, level);
}

/**
 * Load what the connection form needs: the skill each Mystic connection trains, read from its
 * rules. The checks answer "unknown" for that form until it is loaded.
 */
export async function loadPrerequisiteData() {
  if (connectionSkills) return;
  const catalogue = await loadCatalogue();
  const entries = catalogue.byType.feat.filter(entry => entry.system?.traits?.otherTags?.includes(CONNECTION_TAG));
  const documents = await Promise.all(entries.map(entry => foundry.utils.fromUuid(entry.uuid)));
  connectionSkills = new Map(documents.filter(Boolean).map(doc => [doc.uuid, trainedSkill(doc)]));
}

let connectionSkills = null;
clearOnRebuild(() => (connectionSkills = null));

function trainedSkill(item) {
  for (const rule of item.system.rules ?? []) {
    const slug = (rule.key === "ActiveEffectLike") && rule.path?.match(SKILL_RANK_PATH)?.[1];
    if (slug) return slug;
  }
  return null;
}

/* -------------------------------------------- */
/*  Forms                                       */
/* -------------------------------------------- */

const t = (key, data) => game.i18n.format(`SF2E_BUILDER.Prereq.${key}`, data ?? {});

/** The first form a text reads as, or null. */
function checkForm(text, facts, level, view) {
  return levelForm(text, level)
    ?? attributeForm(text, facts, level)
    ?? connectionForm(text, facts, level)
    ?? rankForm(text, facts, level)
    ?? anySkillForm(text, facts, level)
    ?? senseForm(text, view)
    ?? proficiencyForm(text, view)
    ?? nameForm(text, facts, level);
}

/** "level 6", "6th level". */
function levelForm(text, level) {
  const match = text.match(/^level (\d+)$/) ?? text.match(/^(\d+)(?:st|nd|rd|th) level$/);
  if (!match) return null;
  const need = Number(match[1]);
  return (level >= need) ? { state: "met", reason: t("Met.Level", { level }) } : { state: "unmet", reason: t("Unmet.Level", { need }) };
}

/** "Strength +2". */
function attributeForm(text, facts, level) {
  const match = text.match(/^([a-z]+) \+(\d)$/);
  const attribute = match && facts.attributes.get(match[1]);
  if (!attribute) return null;
  const need = Number(match[2]);
  const mod = facts.modifiers(level)[attribute];
  const data = { attribute: facts.attributeName(attribute), mod: (mod >= 0) ? `+${mod}` : mod, level };
  return (mod >= need) ? { state: "met", reason: t("Met.Attribute", data) } : { state: "unmet", reason: t("Unmet.Attribute", data) };
}

/** "trained in Deception, Diplomacy, or Society", "master in Warfare Lore". */
function rankForm(text, facts, level) {
  const match = text.match(/^(trained|expert|master|legendary) in (.+)$/);
  if (!match) return null;
  const need = RANKS[match[1]];
  const slugs = match[2].split(/,\s*(?:or\s+)?|\s+or\s+/).map(name => facts.skillSlug(name));
  if (!slugs.length || slugs.some(slug => !slug)) return null;
  return rankResult(slugs, need, facts, level);
}

/** "trained in at least one skill", "expert in Lore": met when any skill (or any Lore) reaches the rank. */
function anySkillForm(text, facts, level) {
  const match = text.match(/^(trained|expert|master|legendary) in (at least one skill|lore)$/);
  if (!match) return null;
  const need = RANKS[match[1]];
  const lore = match[2] === "lore";
  const slugs = lore ? facts.loreSlugs : facts.skillSlugs;
  const result = slugs.length ? rankResult(slugs, need, facts, level) : null;
  if (result?.state === "met") return result;
  // No Lore at all: none can be raised by a rule either, since a Lore a rule adds is in the preview.
  if (!result && slugs.length) return null;
  return { state: "unmet", reason: t(lore ? "Unmet.AnyLore" : "Unmet.AnySkill", { rank: rankName(need), level }) };
}

/** "low-light vision", "darkvision". */
function senseForm(text, view) {
  const satisfies = SENSES[text];
  if (!satisfies || !view) return null;
  const has = satisfies.some(type => view.actor.perception?.senses?.has(type));
  return viewResult(has, has ? "Met.Sense" : "Unmet.Sense", { sense: text }, view);
}

/** "trained in heavy armor", "expert in martial weapons". */
function proficiencyForm(text, view) {
  const match = text.match(/^(trained|expert|master|legendary) in (.+)$/);
  const path = match && PROFICIENCIES[match[2]];
  if (!path || !view) return null;
  const rank = view.actor.system.proficiencies?.[path[0]]?.[path[1]]?.rank ?? 0;
  const met = rank >= RANKS[match[1]];
  return viewResult(met, met ? "Met.Proficiency" : "Unmet.Proficiency", { category: match[2], rank: rankName(rank) }, view);
}

/** A result read from a preview, saying the level it was read at and whether that is the plan's end. */
function viewResult(met, key, data, view) {
  const reason = t(key, data);
  return {
    state: met ? "met" : "unmet",
    reason: t(view.exact ? "At" : "AtPlan", { reason, level: view.actor.level })
  };
}

/**
 * The preview senses and proficiencies are read from: one built at the level, or failing that the
 * planner's, which reaches later levels. A sense or rank only grows with level, so the planner's
 * "unmet" holds at every level and its "met" says it was read at the plan's end. A preview below the
 * level can't tell.
 */
function viewAt(preview, level, atLevel) {
  const actor = (atLevel?.level === level) ? atLevel : preview;
  if (!actor || (actor.level < level)) return null;
  return { actor, exact: actor.level === level };
}

/** New Epiphany: "expert in a connection skill other than that of your chosen connection". */
function connectionForm(text, facts, level) {
  const match = text.match(/^(trained|expert|master|legendary) in a connection skill other than that of your chosen connection$/);
  if (!match || !connectionSkills) return null;
  const own = facts.connectionSkill;
  if (own === undefined) return null;
  const others = [...new Set(connectionSkills.values())].filter(slug => slug && (slug !== own));
  if (!others.length) return null;
  const result = rankResult(others, RANKS[match[1]], facts, level);
  if (result?.state === "unmet") {
    result.reason = t("Unmet.Connection", { rank: rankName(RANKS[match[1]]), level });
  }
  return result;
}

/** Met when any of the skills reaches the rank by the level. */
function rankResult(slugs, need, facts, level) {
  let best = null;
  for (const slug of slugs) {
    const from = facts.reachedAt(slug, need);
    if ((from !== null) && (from <= level) && (!best || (from < best.from))) best = { slug, from };
  }
  if (best) {
    const data = { skill: facts.skillName(best.slug), rank: rankName(need), level: best.from };
    return { state: "met", reason: t((best.from > 1) ? "Met.RankAt" : "Met.RankStart", data) };
  }
  // A rule above level 1 may raise one of them: the plan alone can't tell.
  if (slugs.some(slug => facts.rank(slug, level).raised)) return null;
  const slug = slugs[0];
  const data = { skill: facts.skillName(slug), rank: rankName(facts.rank(slug, level).rank), level };
  return { state: "unmet", reason: t("Unmet.Rank", data), short: { slugs, need } };
}

/** "Center Thoughts", "Solarian Dedication", "Locomotive Bantrid heritage", "drone exocortex". */
function nameForm(text, facts, level) {
  const heritage = text.match(/^(.+) (?:heritage|exocortex)$/)?.[1];
  const name = facts.known.has(text) ? text : ((heritage && facts.known.has(heritage)) ? heritage : null);
  if (!name) return null;
  const from = facts.heldFrom(name);
  const display = facts.known.get(name);
  if ((from !== null) && (from <= level)) return { state: "met", reason: t("Met.Feat", { name: display, level: from }) };
  return { state: "unmet", reason: t("Unmet.Feat", { name: display, level }) };
}

/* -------------------------------------------- */
/*  Archetype rules                             */
/* -------------------------------------------- */

const FEATS_TO_COMPLETE = 2;

/**
 * The archetype rules a dedication feat breaks (Player Core p.174), as prerequisite results: a
 * multiclass dedication is closed to a member of that class, and a second dedication waits until two
 * other feats of the first one's archetype are taken. sf2e checks neither. They are marks like any
 * other prerequisite and refuse nothing: hiding the feats was weighed too, but a player who doesn't
 * find a dedication learns nothing, and one marked with its reason teaches the rule. With Free
 * Archetype the second is "unknown", since the GM may set it aside there (GM Core p.84).
 *
 * The `dedication` trait is read, never `archetype`: Ghost Courier Dedication lacks the latter in
 * sf2e 1.7.2.
 */
function dedicationRules(entry, plan, preview, level, slot) {
  if (!hasTrait(entry, "dedication")) return [];
  const results = [];
  const slug = slugOf(entry);
  const own = preview.class;
  if (own && hasTrait(entry, "multiclass") && (slug === `${slugOf(own)}-dedication`)) {
    results.push({ text: t("Rule.OwnClass"), state: "unmet", reason: t("Unmet.OwnClass", { class: own.name }) });
  }
  const open = slot ? openDedication(slug, factsOf(plan, preview), level, slot) : null;
  if (open) {
    const archetype = open.entry.name.replace(/ dedication$/i, "");
    const reason = pluralText("SF2E_BUILDER.Prereq.Unmet.Dedication", open.missing, { archetype });
    const result = open.unsure ? { state: "unknown", reason: t("Unknown") }
      : preview.feats?.has("archetype") ? { state: "unknown", reason: t("FreeArchetype", { reason }) }
        : { state: "unmet", reason };
    results.push({ text: t("Rule.Dedication"), ...result });
  }
  return results;
}

/**
 * The first dedication taken before a slot whose archetype still misses feats. Feats of the slot's
 * own level count wherever they sit, since the player may take them in any order. `unsure`: feats
 * whose archetype can't be read would complete it.
 * @returns {{entry: object, missing: number, unsure: boolean}|null}
 */
function openDedication(slug, facts, level, slot) {
  const place = facts.placeOf(slot);
  const taken = facts.taken.filter(feat => (feat.level <= level) && (feat.slot !== slot));
  for (const held of taken) {
    if (!hasTrait(held.entry, "dedication") || ((held.level === level) && (held.place > place))) continue;
    const heldSlug = slugOf(held.entry);
    if ((heldSlug === slug) || (PAIRED_DEDICATIONS[slug] === heldSlug)) continue;
    const counts = other => (other === heldSlug) || (PAIRED_DEDICATIONS[other] === heldSlug) || (PAIRED_DEDICATIONS[heldSlug] === other);
    const missing = FEATS_TO_COMPLETE - taken.filter(feat => feat.archetypes?.some(counts)).length;
    if (missing <= 0) continue;
    return { entry: held.entry, missing, unsure: taken.filter(feat => feat.archetypes?.length === 0).length >= missing };
  }
  return null;
}

/**
 * The feats the plan's slots hold up to the preview's level, each with its place among those of its
 * level and the dedications it counts for (null for a feat of no archetype, empty when it can't be
 * told). What a feat grants is left out: a feat that grants another counts once (Player Core p.174).
 */
function takenFeats(plan, preview, catalogue, placeOf) {
  const byName = archetypeNames(catalogue);
  const taken = [];
  const add = (level, slot, uuid) => {
    const entry = catalogue?.byUuid.get(uuid);
    if (entry) taken.push({ level, slot, entry, place: placeOf(slot), archetypes: archetypesOf(entry, level, byName) });
  };
  for (const [at, data] of Object.entries(plan.levels ?? {})) {
    const level = Number(at);
    if (level > preview.level) continue;
    for (const [slot, uuid] of Object.entries(data.feats ?? {})) add(level, slot, uuid);
    (data.bonusFeats ?? []).forEach(({ uuid }, index) => add(level, bonusSlot(level, index).id, uuid));
  }
  for (const { level, slot, uuid } of extraFeats(plan, actorExtras(preview), preview.level)) add(level, slot.id, uuid);
  return taken.sort((a, b) => (a.level - b.level) || (a.place - b.place));
}

/** The dedications a feat taken at a level counts for, by slug. */
function archetypesOf(entry, level, byName) {
  if (hasTrait(entry, "dedication")) return null;
  const listed = ARCHETYPE_FEATS[slugOf(entry)];
  if (listed) return (level >= listed.level) ? [listed.dedication] : null;
  return hasTrait(entry, "archetype") ? dedicationsNamed(entry, byName) : null;
}

/**
 * The dedications a feat's prerequisites name, directly or through another archetype feat ("Expanded
 * Connection" names "Basic Mystic Spellcasting", which names "Mystic Dedication"): nothing else in
 * the item says which archetype it is of.
 */
function dedicationsNamed(entry, byName, seen = new Set()) {
  if (seen.has(entry)) return [];
  seen.add(entry);
  if (hasTrait(entry, "dedication")) return [slugOf(entry)];
  return (entry.system.prerequisites?.value ?? []).flatMap(({ value }) => {
    const named = byName.get(normalize(value));
    return named ? dedicationsNamed(named, byName, seen) : [];
  });
}

const archetypeCache = new WeakMap();

/** Dedications and archetype feats by normalized name. A class feature may share a name with one (Primary Target). */
function archetypeNames(catalogue) {
  if (!catalogue) return new Map();
  let names = archetypeCache.get(catalogue);
  if (!names) {
    const entries = catalogue.byType.feat.filter(entry => hasTrait(entry, "dedication") || hasTrait(entry, "archetype"));
    archetypeCache.set(catalogue, names = new Map(entries.map(entry => [normalize(entry.name), entry])));
  }
  return names;
}

function hasTrait(entry, trait) {
  return !!entry?.system?.traits?.value?.includes(trait);
}

/** An item's or a catalogue entry's slug; an item without one gets it from its name, as in sf2e. */
function slugOf(item) {
  return item.system.slug ?? game.pf2e.system.sluggify(item.name ?? "");
}

function rankName(rank) {
  return game.i18n.localize(`SF2E_BUILDER.Prereq.Rank.${RANK_NAMES[rank]}`);
}

function normalize(text) {
  return String(text).trim().replace(/\s+/g, " ").replace(/[’‘]/g, "'").replace(/\.$/, "").toLowerCase();
}

/* -------------------------------------------- */
/*  Plan facts                                  */
/* -------------------------------------------- */

/**
 * The level an item of a preview arrives at: the one a feat was taken at, the one a class feature is
 * listed at, or its granter's.
 * @param {Actor} preview
 * @returns {(item: Item) => number}
 */
export function arrivalIn(preview) {
  const arrival = (item, depth = 0) => {
    const taken = item.system.level?.taken;
    if (typeof taken === "number") return taken;
    const own = (item.system.category === "classfeature") ? (item.system.level?.value ?? 1) : 1;
    const granter = preview.items.get(item.flags?.[game.system.id]?.grantedBy?.id);
    return (granter && (depth < 10)) ? Math.max(arrival(granter, depth + 1), own) : own;
  };
  return arrival;
}

/** One preview is one plan state: the facts are read once per preview. */
const factsCache = new WeakMap();

function factsOf(plan, preview) {
  let facts = factsCache.get(preview);
  if (!facts) factsCache.set(preview, facts = readFacts(plan, preview));
  return facts;
}

function readFacts(plan, preview) {
  const catalogue = loadedCatalogue();
  const levelOneRanks = previewInfo(preview)?.levelOneRanks ?? {};
  const finalRanks = Object.fromEntries(Object.entries(preview.skills ?? {}).map(([slug, skill]) => [slug, skill.rank ?? 0]));

  const ranks = rankTable(plan, levelOneRanks, actorExtras(preview));
  const rank = (slug, level) => ({
    rank: ranks[level][slug] ?? 0,
    raised: (finalRanks[slug] ?? 0) > (ranks[preview.level][slug] ?? 0)
  });
  const reachedAt = (slug, need) => {
    if (rank(slug, 1).rank >= need) return 1;
    for (let level = 2; level <= 20; level++) if (rank(slug, level).rank >= need) return level;
    return null;
  };

  // Skill and Lore names, as a prerequisite writes them.
  const skills = new Map();
  for (const [slug, config] of Object.entries(CONFIG.PF2E.skills)) {
    skills.set(slug, slug);
    skills.set(normalize(game.i18n.localize(config.label)), slug);
  }
  const { sluggify } = game.pf2e.system;
  const skillSlug = name => {
    const clean = normalize(name);
    if (skills.has(clean)) return skills.get(clean);
    return /^[a-z' -]+ lore$/.test(clean) ? sluggify(clean) : null;
  };
  const skillName = slug => preview.skills?.[slug]?.label
    ?? (CONFIG.PF2E.skills[slug] ? game.i18n.localize(CONFIG.PF2E.skills[slug].label) : slug);

  // Attributes by name.
  const attributes = new Map(ATTRIBUTES.map(attribute => [normalize(game.i18n.localize(CONFIG.PF2E.abilities[attribute])), attribute]));
  const modifiersByLevel = new Map();
  const modifiers = level => {
    if (!modifiersByLevel.has(level)) modifiersByLevel.set(level, attributeModifiers(plan, preview, level));
    return modifiersByLevel.get(level);
  };

  // Every feat, feature and heritage the preview holds, by the level it arrives at.
  const arrival = arrivalIn(preview);
  const held = new Map();
  for (const item of preview.items) {
    if (!["feat", "heritage"].includes(item.type)) continue;
    const from = arrival(item);
    const names = [item.name, item.name.replace(/\s*\(.*\)$/, ""), catalogue?.byUuid.get(item.sourceId)?.name];
    for (const name of names) {
      if (!name) continue;
      const key = normalize(name);
      held.set(key, Math.min(held.get(key) ?? Infinity, from));
    }
  }

  // Where a slot stands among those of its level: sf2e's own groups in their order, then a class
  // feature's extra feats, then the bonus feats.
  const groups = [...(preview.feats ?? [])].map(group => group.id);
  const placeOf = slot => {
    const bonus = slot.match(/^bonus-\d+-(\d+)$/);
    if (bonus) return groups.length + 1 + Number(bonus[1]);
    const group = groups.indexOf(slot.replace(/-\d+$/, ""));
    return (group >= 0) ? group : groups.length;
  };

  const connection = preview.items.find(item => item.system.traits?.otherTags?.includes(CONNECTION_TAG));
  const skillEntries = Object.entries(preview.skills ?? {});
  return {
    rank,
    reachedAt,
    skillSlugs: skillEntries.map(([slug]) => slug),
    loreSlugs: skillEntries.filter(([, skill]) => skill.lore).map(([slug]) => slug),
    skillSlug,
    skillName,
    attributes,
    attributeName: attribute => game.i18n.localize(CONFIG.PF2E.abilities[attribute]),
    modifiers,
    known: knownNames(catalogue),
    heldFrom: name => held.get(name) ?? null,
    placeOf,
    taken: takenFeats(plan, preview, catalogue, placeOf),
    // undefined: no connection picked (or not a Mystic); null: a connection that trains nothing.
    connectionSkill: connection ? (connectionSkills?.get(connection.sourceId) ?? null) : undefined
  };
}

const knownCache = new WeakMap();

/** Feat and heritage names, normalized, to their display name. */
function knownNames(catalogue) {
  if (!catalogue) return new Map();
  let known = knownCache.get(catalogue);
  if (!known) {
    known = new Map();
    for (const entry of [...catalogue.byType.feat, ...catalogue.byType.heritage]) known.set(normalize(entry.name), entry.name);
    knownCache.set(catalogue, known);
  }
  return known;
}
