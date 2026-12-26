/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Reading a character back into a plan: one built on the sheet before the builder, or one whose
 * levels were taken on the sheet after it. The actor is the truth for every level it has reached;
 * the plan keeps only what lies above them.
 *
 * What is read: the ABC items by `compendiumSource`; the attribute choices on those items and the
 * level boosts in `system.build`; languages, spread as the trained skills are; every ChoiceSet
 * answer in `flags.<system>.rulesSelections`; the feats in slots by `system.location`, and those
 * under Bonus Feats into the extra feat of a class feature they fit (extra-slots.js) or
 * `bonusFeats` of the level they were taken at; skill and lore
 * ranks, split into the picks of level 1 and of the later levels that train a skill, and the skill
 * increases of the class's increase levels and its features' extras; the spells of the class's
 * spellcasting entry, spread over the levels whose lists they fit, and its signature spells, at the
 * level that opens their rank.
 *
 * What cannot be read back stays on the actor untouched and is listed as "kept as is": an item with
 * no compendium source the catalogue knows, a feat outside any slot that sf2e does not file under
 * Bonus Feats, a rank
 * the increase levels cannot hold, a spell no list has room for. Physical items are not the plan's
 * and are not listed.
 */

import { createPlan } from "./plan-store.js";
import { loadCatalogue } from "./catalogue.js";
import { arrivalIn } from "./prerequisites.js";
import { buildPreview, choiceFlag, secondCopy } from "./preview.js";
import { casterOf, signatureRanks, spellLists } from "./spellcasting.js";
import { boostsReached, gradualBoosts } from "./boosts.js";
import { bonusSlot, fitsSlot } from "./feat-slots.js";
import { actorExtras, extraFeatSlot, extraPicks, extrasAt, increasesAt } from "./extra-slots.js";
import { rankTable, trainedAt } from "./ranks.js";
import { laterGains, skillPicks } from "./skills.js";

const ABC_TYPES = ["ancestry", "heritage", "background", "class"];
const BOOST_LEVELS = ["1", "5", "10", "15", "20"];
const SLOT = /^(ancestry|class|skill|general|archetype)-(\d+)$/;
// The first level a skill increase may raise a skill to each rank (expert from 3, master from 7,
// legendary from 15); the system stores no such cap.
const RANK_FROM = { 2: 3, 3: 7, 4: 15 };

/**
 * @param {Actor} actor  A character with its ancestry, background or class.
 * @param {object} [storedPlan]  Its stored plan: which of a rank's signature spells is the plan's own.
 * @returns {Promise<{plan: object, kept: string[], known: {base: Record<string, number>, features: Map<string, number>}}>}
 *   `known` is what `reconcile` stacks a plan's picks on: the ranks level 1 has without them, and
 *   the class features that give an extra increase.
 */
export async function readActor(actor, storedPlan) {
  const catalogue = await loadCatalogue();
  const known = uuid => !!uuid && catalogue.byUuid.has(uuid);
  const level = actor.system.details.level?.value ?? 0;
  const system = game.system.id;
  const plan = createPlan();
  const kept = [];

  // Ancestry, heritage, background, class, and the attribute choices they hold.
  const abcIds = new Set();
  for (const type of ABC_TYPES) {
    const item = actor[type];
    if (!item) continue;
    abcIds.add(item.id);
    if (known(item.sourceId)) plan[type] = item.sourceId;
    else kept.push(item.name);
  }
  readAttributeChoices(actor, plan);
  const stored = actor._source.system.build?.attributes?.boosts ?? {};
  for (const at of BOOST_LEVELS) plan.boosts.levels[at] = [...(stored[at] ?? [])];
  plan.languages = [...(actor._source.system.details?.languages?.value ?? [])];

  // Feats in slots, bonus feats, a class feature's extra feats, granted items, and every ChoiceSet answer.
  const bonus = new Set((actor.feats?.bonus.feats ?? []).map(entry => entry.feat));
  const features = actorExtras(actor);
  const arrival = arrivalIn(actor);
  for (const item of actor.items) {
    if (!["feat", ...ABC_TYPES].includes(item.type)) continue;
    const slot = (item.type === "feat") ? SLOT.exec(item.system.location ?? "") : null;
    const isFeature = (item.type !== "feat") || abcIds.has(item.system.location)
      || ["classfeature", "ancestryfeature"].includes(item.category) || !!item.flags[system]?.grantedBy;
    let prefix = item.sourceId;
    if (slot && !isFeature) {
      if (!known(item.sourceId)) {
        kept.push(item.name);
        continue;
      }
      const taken = Number(slot[2]);
      ((plan.levels[taken] ??= {}).feats ??= {})[slot[0]] = item.sourceId;
      prefix = `${item.sourceId}@${slot[0]}`;
    } else if (!isFeature && !item.system.location && bonus.has(item) && known(item.sourceId)) {
      // sf2e stamps a feat dropped on Bonus Feats with the actor's level at the time.
      const taken = Math.clamp(item.system.level.taken ?? level, 1, Math.max(level, 1));
      // An extra feat sits under Bonus Feats too: the first that fits an extra of its level fills it.
      const extra = extrasAt(features, taken).map(({ key }) => extraFeatSlot(key, taken))
        .find(slot => !extraPicks(plan, slot.extra, taken).feat && fitsSlot(catalogue.byUuid.get(item.sourceId), slot));
      if (extra) {
        const data = (plan.levels[taken] ??= {});
        ((data.extra ??= {})[extra.extra] ??= { increase: null, feat: null }).feat = item.sourceId;
        prefix = `${item.sourceId}@${extra.id}`;
      } else {
        const list = ((plan.levels[taken] ??= {}).bonusFeats ??= []);
        prefix = `${item.sourceId}@${bonusSlot(taken, list.length).id}`;
        list.push({ uuid: item.sourceId, note: "" });
      }
    } else if (!isFeature) {
      kept.push(item.name);
      continue;
    }
    if (!item.sourceId) continue;
    if ((prefix === item.sourceId) && item.flags[system]?.grantedBy) {
      const at = arrival(item);
      const again = actor.items.some(other => (other.sourceId === prefix) && (other !== item) && (arrival(other) < at));
      if (again) prefix = secondCopy(prefix, at);
    }
    readChoices(item, prefix, plan);
  }

  // A level-1 build of what has been read so far says what the class, the background and the
  // level-1 rules train; every other rank on the actor is a pick or an increase.
  const base = await buildPreview(plan, { level: 1 });
  readRanks(actor, plan, base, level, kept, features);
  await spreadPicks(plan, base, level, features);
  const caster = casterOf(base);
  if (caster?.tradition) {
    readSpells(actor, plan, caster, level, kept);
    readSignatures(actor, plan, caster, level, storedPlan);
  }

  for (let at = 2; at <= level; at++) plan.levels[at] ??= {};
  const ranks = Object.fromEntries(Object.entries(base.skills).map(([slug, skill]) => [slug, skill.rank ?? 0]));
  return { plan, kept, known: { base: ranks, features } };
}

/**
 * The plan's view of a character that has a stored plan: the actor wins at every level it has
 * reached, the stored plan keeps the levels above. The trained skills with the skill increases, the
 * languages, and the spells, keep the stored plan's levels when they add up to what the actor
 * holds, so a character levelled by the builder reads back unchanged: the actor cannot tell a
 * level-1 pick from a later one, nor from an increase that trained an untrained skill.
 * @param {object} stored  The stored plan.
 * @param {object} read    readActor's plan.
 * @param {number} level   The actor's level.
 * @param {object} known   readActor's `known`.
 * @returns {{plan: object, changed: boolean}}
 */
export function reconcile(stored, read, level, { base, features }) {
  const plan = foundry.utils.deepClone(stored);
  for (const type of ABC_TYPES) plan[type] = read[type] ?? stored[type];
  // With Gradual Attribute Boosts a set is part reached: its first boosts come from the actor,
  // the rest from the stored plan.
  const gradual = gradualBoosts();
  const levelBoosts = (at) => {
    const own = stored.boosts?.levels?.[at] ?? [];
    if (!gradual || (at === "1")) return [...((Number(at) <= level) ? read.boosts.levels[at] : own)];
    const reached = boostsReached(Number(at), level, true);
    const held = Array.from({ length: reached }, (_, index) => read.boosts.levels[at][index] ?? null);
    return [...held, ...own.slice(reached)];
  };
  plan.boosts = {
    ...foundry.utils.deepClone(read.boosts),
    levels: Object.fromEntries(BOOST_LEVELS.map(at => [at, levelBoosts(at)]))
  };
  const sameLanguages = sameSet(languageSet(stored, level), languageSet(read, level));
  plan.languages = [...((sameLanguages ? stored : read).languages ?? [])];
  plan.choices = { ...(stored.choices ?? {}), ...read.choices };

  const ranks = source => {
    const levelOne = { ...base };
    for (const slug of trainedAt(source, 1)) levelOne[slug] = Math.max(levelOne[slug] ?? 0, 1);
    return rankTable(source, levelOne, features)[level];
  };
  const sameRanks = sameCounts(ranks(stored), ranks(read));
  const sameSpells = sameSet(spellSet(stored, level), spellSet(read, level));
  plan.levels = {};
  for (const [at, data] of Object.entries(stored.levels ?? {})) {
    if (Number(at) > level) plan.levels[at] = foundry.utils.deepClone(data);
  }
  for (let at = 1; at <= level; at++) {
    const from = read.levels?.[at] ?? {};
    const own = stored.levels?.[at] ?? {};
    const data = {};
    data.skills = { ...((sameRanks ? own.skills : from.skills) ?? {}) };
    data.lores = [...((sameRanks ? own.lores : from.lores) ?? [])];
    if (at > 1) data.languages = [...((sameLanguages ? own.languages : from.languages) ?? [])];
    if (Object.keys(from.feats ?? {}).length) data.feats = { ...from.feats };
    // The note is the plan's alone: a feat the stored plan held at this level keeps its note.
    if (from.bonusFeats?.length) {
      const notes = [...(own.bonusFeats ?? [])];
      data.bonusFeats = from.bonusFeats.map(({ uuid }) => {
        const index = notes.findIndex(entry => entry?.uuid === uuid);
        const note = (index >= 0) ? notes.splice(index, 1)[0].note : "";
        return { uuid, note: note ?? "" };
      });
    }
    const increases = sameRanks ? own.increases : from.increases;
    if (increases?.length) data.increases = [...increases];
    // A class feature's extras: the increase goes with the other increases, the feat is the actor's.
    const extra = {};
    for (const key of new Set([...Object.keys(own.extra ?? {}), ...Object.keys(from.extra ?? {})])) {
      const increase = ((sameRanks ? own : from).extra?.[key]?.increase) ?? null;
      const feat = from.extra?.[key]?.feat ?? null;
      if (increase || feat) extra[key] = { increase, feat };
    }
    if (Object.keys(extra).length) data.extra = extra;
    const spells = sameSpells ? own.spells : from.spells;
    if (spells) data.spells = foundry.utils.deepClone(spells);
    // The rules let a player change them at a level-up or by retraining: the sheet wins.
    if (from.signature) data.signature = { ...from.signature };
    // The actor can't tell what a companion card held; the card stays as it was planned.
    if (own.companions) data.companions = foundry.utils.deepClone(own.companions);
    plan.levels[at] = data;
  }
  return { plan, changed: !foundry.utils.equals(comparable(stored), comparable(plan)) };
}

/* -------------------------------------------- */

/** The choices the attribute board makes: only slots that offer more than one attribute. */
function readAttributeChoices(actor, plan) {
  const ancestry = actor.ancestry?._source.system;
  if (ancestry) {
    for (const [slot, data] of Object.entries(ancestry.boosts ?? {})) {
      if ((data.value?.length > 1) && data.selected) plan.boosts.ancestry[slot] = data.selected;
    }
    plan.boosts.ancestryFlaws = {};
    for (const [slot, data] of Object.entries(ancestry.flaws ?? {})) {
      if ((data.value?.length > 1) && data.selected) plan.boosts.ancestryFlaws[slot] = data.selected;
    }
    plan.boosts.ancestryAlternate = ancestry.alternateAncestryBoosts ? [...ancestry.alternateAncestryBoosts] : null;
    plan.boosts.voluntaryFlaws = [...(ancestry.voluntary?.flaws ?? [])];
  }
  const background = actor.background?._source.system;
  for (const [slot, data] of Object.entries(background?.boosts ?? {})) {
    if ((data.value?.length > 1) && data.selected) plan.boosts.background[slot] = data.selected;
  }
  const key = actor.class?._source.system.keyAbility;
  if ((key?.value?.length > 1) && key.selected) plan.boosts.keyAbility = key.selected;
}

/** An item's ChoiceSet answers, as sf2e stored them, under the plan's key for that item. */
function readChoices(item, prefix, plan) {
  const selections = item._source.flags?.[game.system.id]?.rulesSelections ?? {};
  for (const rule of item._source.system.rules ?? []) {
    if (rule.key !== "ChoiceSet") continue;
    const flag = choiceFlag(rule, item._source);
    const answer = selections[flag] ?? rule.selection;
    if ((answer === undefined) || (answer === null)) continue;
    plan.choices[`${prefix}#${flag}`] = foundry.utils.deepClone(answer);
  }
}

/**
 * Split the actor's skill and lore ranks into level-1 picks and skill increases. A rank above
 * what level 1 gives is one increase per step, placed at the earliest increase level of the class
 * (or extra increase of a class feature) that is free and allows that rank, a skill's steps in order.
 */
function readRanks(actor, plan, base, level, kept, features) {
  const { sluggify } = game.pf2e.system;
  const levelOne = (plan.levels[1] ??= {});
  levelOne.skills = {};
  levelOne.lores = [];
  const steps = [];

  for (const slug of Object.keys(CONFIG.PF2E.skills)) {
    const held = actor._source.system.skills?.[slug]?.rank ?? 0;
    let rank = base.skills[slug]?.rank ?? 0;
    if ((held >= 1) && (rank === 0)) {
      levelOne.skills[slug] = 1;
      rank = 1;
    }
    for (let next = rank + 1; next <= Math.min(held, 4); next++) steps.push({ slug, rank: next });
  }
  const backgroundLores = new Set((base.background?.system.trainedSkills?.lore ?? []).map(name => sluggify(name)));
  for (const lore of actor.itemTypes.lore) {
    const slug = sluggify(lore.name);
    if (!backgroundLores.has(slug)) levelOne.lores.push(lore.name);
    const held = lore._source.system.proficient?.value ?? 1;
    for (let next = 2; next <= Math.min(held, 4); next++) steps.push({ slug, rank: next, name: lore.name });
  }

  const free = (base.class?.system.skillIncreaseLevels?.value ?? []).filter(at => (at >= 2) && (at <= level)).sort((a, b) => a - b);
  // A class feature's extra increases take only their own skills: such a step fills one first,
  // which leaves the class's increases for the skills nothing else can take.
  const extras = [];
  for (let at = 2; at <= level; at++) extras.push(...extrasAt(features, at));
  const last = {};
  const fits = (at, step) => (at >= RANK_FROM[step.rank]) && (at > (last[step.slug] ?? 1));
  steps.sort((a, b) => (a.rank - b.rank) || a.slug.localeCompare(b.slug));
  for (const step of steps) {
    const extra = extras.findIndex(slot => slot.skills.includes(step.slug) && fits(slot.level, step));
    if (extra >= 0) {
      const { key, level: at } = extras.splice(extra, 1)[0];
      last[step.slug] = at;
      ((plan.levels[at] ??= {}).extra ??= {})[key] = { increase: step.slug, feat: extraPicks(plan, key, at).feat };
      continue;
    }
    const index = free.findIndex(at => fits(at, step));
    if (index < 0) {
      const name = step.name ?? game.i18n.localize(CONFIG.PF2E.skills[step.slug]?.label ?? step.slug);
      kept.push(game.i18n.format("SF2E_BUILDER.Kept.Rank", { skill: name, rank: game.i18n.localize(`SF2E_BUILDER.Prereq.Rank.${["untrained", "trained", "expert", "master", "legendary"][step.rank]}`) }));
      last[step.slug] = Infinity;
      continue;
    }
    const at = free.splice(index, 1)[0];
    last[step.slug] = at;
    ((plan.levels[at] ??= {}).increases ??= []).push(step.slug);
  }
}

/**
 * The actor does not say at which level a skill, a Lore or a language was picked: what level 1 has no
 * room for goes to the reached levels that give one (laterGains), in order. What no level has room
 * for stays at level 1, where the prerequisites still read it, and so does a skill with an increase,
 * which may have come before the level the skill would move to.
 */
async function spreadPicks(plan, base, level, features) {
  const picks = skillPicks(plan, base);
  const { value, max, granted } = base.system.build.languages;
  const over = { skills: picks.taken - picks.allowed, languages: value - max };
  if ((level < 2) || ((over.skills <= 0) && (over.languages <= 0))) return;
  const { sluggify } = game.pf2e.system;
  const preview = await buildPreview(plan, { level });
  const levels = Array.from({ length: level - 1 }, (_, index) => ({ at: index + 2, ...laterGains(plan, preview, index + 2) }));
  const last = (list, count) => (count > 0) ? list.slice(-count) : [];
  const levelOne = plan.levels[1];

  const raised = new Set(levels.flatMap(({ at }) => increasesAt(plan, at, features)));
  const movable = [...picks.skills.map(slug => ({ slug })), ...picks.lores.map(lore => ({ slug: sluggify(lore), lore }))]
    .filter(({ slug }) => !raised.has(slug));
  for (const { slug, lore } of last(movable, over.skills)) {
    const gain = levels.find(({ skills }) => skills > 0);
    if (!gain) break;
    gain.skills--;
    const data = (plan.levels[gain.at] ??= {});
    if (lore) {
      (data.lores ??= []).push(lore);
      levelOne.lores = levelOne.lores.filter(name => name !== lore);
    } else {
      (data.skills ??= {})[slug] = 1;
      delete levelOne.skills[slug];
    }
  }

  const known = new Set(granted.map(({ slug }) => slug));
  for (const slug of last(plan.languages.filter(slug => !known.has(slug)), over.languages)) {
    const gain = levels.find(({ languages }) => languages > 0);
    if (!gain) break;
    gain.languages--;
    ((plan.levels[gain.at] ??= {}).languages ??= []).push(slug);
    plan.languages = plan.languages.filter(own => own !== slug);
  }
}

/**
 * The class entry's spells, level by level: each level's lists take the spells that fit them,
 * lowest rank first for the Technomancer's two picks of any rank. The source's granted spells and
 * the focus spell are the builder's own and are not picks. The Technomancer's prepared slots are
 * read for level 1 only: they change every day.
 */
function readSpells(actor, plan, caster, level, kept) {
  const entry = classEntry(actor, caster);
  if (!entry) return;
  const granted = new Set(Object.values(caster.granted));
  const spells = actor.itemTypes.spell.filter(spell => spell.system.location?.value === entry.id);
  const pools = new Map();
  for (const spell of spells) {
    if (!spell.sourceId || granted.has(spell.sourceId)) continue;
    const rank = spell.isCantrip ? 0 : spell.baseRank;
    if (!pools.has(rank)) pools.set(rank, []);
    pools.get(rank).push(spell);
  }
  // The Technomancer's prepared spells come from the level-1 database: read them into level 1 first.
  const slotSource = entry._source.system.slots ?? {};
  const preparedIds = new Set(["slot0", "slot1"].flatMap(key => (slotSource[key]?.prepared ?? []).map(p => p?.id)).filter(Boolean));
  const order = spell => (preparedIds.has(spell.id) ? 0 : 1);
  for (const pool of pools.values()) pool.sort((a, b) => (order(a) - order(b)) || a.name.localeCompare(b.name));
  const take = (rank, count) => (pools.get(rank) ?? []).splice(0, Math.max(count, 0)).map(spell => spell.sourceId);

  for (let at = 1; at <= Math.max(level, 1); at++) {
    const data = (plan.levels[at] ??= {});
    const lists = spellLists(plan, caster, at);
    const result = { cantrips: [], ranks: {} };
    for (const list of lists) {
      if (list.prepared) continue;
      if (list.id === "database") {
        const picks = [];
        for (let rank = 1; (rank <= list.maxRank) && (picks.length < list.need); rank++) {
          for (const uuid of take(rank, list.need - picks.length)) {
            picks.push(uuid);
            (result.ranks[rank] ??= []).push(uuid);
          }
        }
        continue;
      }
      const picks = take(list.rank, list.need);
      if (list.rank === 0) result.cantrips.push(...picks);
      else if (picks.length) result.ranks[list.rank] = picks;
    }
    if (result.cantrips.length || Object.keys(result.ranks).length) data.spells = result;
  }

  if (caster.prepared === "prepared") {
    const slots = entry._source.system.slots ?? {};
    const uuidOf = id => actor.items.get(id)?.sourceId ?? null;
    const prepared = key => (slots[key]?.prepared ?? []).map(p => uuidOf(p?.id)).filter(Boolean);
    const levelOne = (plan.levels[1] ??= {});
    levelOne.spells ??= { cantrips: [], ranks: {} };
    levelOne.spells.prepared = { cantrips: prepared("slot0"), ranks: { 1: prepared("slot1") } };
  }
  for (const pool of pools.values()) kept.push(...pool.map(spell => spell.name));
}

/**
 * The class entry's signature spells, each at the level that opens its rank, granted ones included. A
 * rank can hold more than the one the class gives (a feat that adds signature spells): the stored
 * plan's own is kept while it is still marked.
 */
function readSignatures(actor, plan, caster, level, stored) {
  const entry = classEntry(actor, caster);
  if (!entry) return;
  const marked = actor.itemTypes.spell.filter(spell => (spell.system.location?.value === entry.id)
    && spell.system.location.signature && !spell.isCantrip && spell.sourceId);
  for (let at = 1; at <= level; at++) {
    for (const rank of signatureRanks(caster, at)) {
      const uuids = marked.filter(spell => spell.baseRank === rank).map(spell => spell.sourceId);
      const own = stored?.levels?.[at]?.signature?.[rank];
      const uuid = uuids.includes(own) ? own : uuids[0];
      if (uuid) ((plan.levels[at] ??= {}).signature ??= {})[rank] = uuid;
    }
  }
}

/** The spellcasting entry that holds the class's spells. */
function classEntry(actor, caster) {
  return actor.itemTypes.spellcastingEntry.find(e => (e.system.prepared?.value === caster.prepared)
    && (e.system.tradition?.value === caster.tradition));
}

/** The languages the plan picks up to a level. */
function languageSet(plan, level) {
  const set = new Set(plan.languages ?? []);
  for (let at = 2; at <= level; at++) for (const slug of plan.levels?.[at]?.languages ?? []) set.add(slug);
  return set;
}

function spellSet(plan, level) {
  const set = new Set();
  for (let at = 1; at <= level; at++) {
    const spells = plan.levels?.[at]?.spells;
    if (!spells) continue;
    for (const uuid of [...(spells.cantrips ?? []), ...Object.values(spells.ranks ?? {}).flat()]) set.add(uuid);
  }
  return set;
}

function sameCounts(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(key => (a[key] ?? 0) === (b[key] ?? 0));
}

function sameSet(a, b) {
  return (a.size === b.size) && [...a].every(value => b.has(value));
}

/** A plan without empty level records, for telling whether reconciling changed anything. */
function comparable(plan) {
  const copy = foundry.utils.deepClone(plan);
  for (const [at, data] of Object.entries(copy.levels ?? {})) {
    for (const [key, value] of Object.entries(data)) {
      const empty = Array.isArray(value) ? !value.length : ((typeof value === "object") && value && !Object.keys(value).length);
      if (empty) delete data[key];
    }
    if (!Object.keys(data).length) delete copy.levels[at];
  }
  return copy;
}
