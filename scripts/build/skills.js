/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Skill training: what trains each skill before the player picks anything, and how many free picks
 * the player has at level 1 and at each later level. sf2e stores the class's "plus N skills" and
 * consumes none of it, and asks for nothing when Intelligence rises.
 */

import { arrivalIn, attributeModifiers, rankAt } from "./prerequisites.js";
import { REPLACED_TRAINING, UNRULED_TRAINING } from "../constants.js";

const RANK_PATH = /^system\.skills\.([a-z0-9-]+)\.rank$/;

/** What trains a skill, the player's picks left out, by preview: see trainingOf. */
const trainingCache = new WeakMap();

/**
 * Everything that trains a skill but the player's picks, with the level it arrives at: the class's
 * and the background's `trainedSkills`, and every active rule that raises a skill's rank.
 * @returns {{slug: string, item: Item, from: number, rank: number}[]}
 */
function trainingOf(preview) {
  let training = trainingCache.get(preview);
  if (training) return training;
  training = [];
  for (const item of [preview.class, preview.background]) {
    for (const slug of item?.system.trainedSkills?.value ?? []) training.push({ slug, item, from: 1, rank: 1 });
  }
  const arrival = arrivalIn(preview);
  for (const item of preview.items) {
    for (const rule of item.rules ?? []) {
      if ((rule.key !== "ActiveEffectLike") || rule.ignored || (typeof rule.path !== "string")) continue;
      const slug = rule.resolveInjectedProperties(rule.path).match(RANK_PATH)?.[1];
      const value = Number(rule.resolveValue?.(rule.value) ?? rule.value);
      if (slug && (value >= 1)) training.push({ slug, item, from: arrival(item), rank: value });
    }
  }
  training = training.filter(({ slug }) => slug in CONFIG.PF2E.skills);
  trainingCache.set(preview, training);
  return training;
}

/**
 * The names of what trains each skill at level 1, the player's picks left out: the class's and the
 * background's `trainedSkills`, and every active rule that raises a skill's rank (a heritage, a
 * connection, the Envoy's skill choice). A rule whose skill comes from an unanswered choice resolves
 * to nothing and is ignored by sf2e, so it is not counted.
 * @param {Actor} preview  A level-1 preview.
 * @returns {Map<string, string[]>}  Skill slug → source names, only for trained skills.
 */
export function skillSources(preview) {
  const sources = new Map();
  for (const { slug, item } of trainingOf(preview)) {
    const list = sources.get(slug) ?? [];
    if (!list.includes(item.name)) list.push(item.name);
    sources.set(slug, list);
  }
  return sources;
}

/** Whether the plan's ranks or anything the character holds give a skill a rank by a level. */
function hasRank(plan, preview, slug, level, rank = 1) {
  return (rankAt(plan, preview, slug, level).rank >= rank)
    || trainingOf(preview).some(entry => (entry.slug === slug) && (entry.from <= level) && (entry.rank >= rank));
}

/**
 * The skills the player picks at a level in place of the ones trained twice: what arrives there
 * trains a skill the character has by the level before, or that something else of the same level
 * trains (Player Core p.184; REPLACED_TRAINING holds the feats that say otherwise). The level's own
 * picks are not looked at: one that repeats a skill is a pick to change.
 * @returns {{count: number, overlaps: {slug: string, names: string[]}[], limits: {feat: string, skills: string[]}[]}}
 *   `overlaps`: the repeated skills and what trains each at the level. `limits`: the feats that name
 *   the skills their replacement comes from.
 */
function replacedTraining(plan, preview, level) {
  const trains = new Map();
  const add = (item, slugs) => trains.set(item, new Set([...(trains.get(item) ?? []), ...slugs]));
  for (const { slug, item, from, rank } of trainingOf(preview)) {
    if ((from === level) && (rank === (REPLACED_TRAINING[item.slug]?.rank ?? 1))) add(item, [slug]);
  }
  const arrival = arrivalIn(preview);
  for (const feat of preview.itemTypes.feat) {
    // A listed feat counts with no skill of its own too: Roll Model offers none when both are trained.
    const listed = (feat.slug in UNRULED_TRAINING) || (feat.slug in REPLACED_TRAINING);
    if (listed && (arrival(feat) === level)) add(feat, UNRULED_TRAINING[feat.slug] ?? []);
  }

  const sources = new Map();
  const overlaps = new Set();
  const limits = [];
  let count = 0;
  for (const [item, slugs] of trains) {
    const { all, always = 0, from, rank = 1, none = false } = REPLACED_TRAINING[item.slug] ?? {};
    const has = slug => ((rank === 1) && sources.has(slug)) || hasRank(plan, preview, slug, level - 1, rank);
    const repeated = [...slugs].filter(has);
    const replaced = none ? 0 : all ? Number(all.every(has)) : repeated.length;
    count += always + replaced;
    if (replaced) {
      for (const slug of repeated) overlaps.add(slug);
      if (from) limits.push({ feat: item.name, skills: from });
    }
    for (const slug of slugs) sources.set(slug, [...(sources.get(slug) ?? []), item.name]);
  }
  return { count, limits, overlaps: [...overlaps].map(slug => ({ slug, names: sources.get(slug) })) };
}

/**
 * The feats whose skill sf2e does not train (UNRULED_TRAINING) and nothing else has trained by the
 * level they arrive at. `any`: the feat trains one of the skills, not each.
 * @returns {{feat: Item, level: number, skills: string[], any: boolean}[]}
 */
export function unruledTraining(plan, preview) {
  const arrival = arrivalIn(preview);
  return preview.itemTypes.feat.flatMap(feat => {
    const level = arrival(feat);
    const skills = (UNRULED_TRAINING[feat.slug] ?? []).filter(slug => !hasRank(plan, preview, slug, level));
    return skills.length ? [{ feat, level, skills, any: !!REPLACED_TRAINING[feat.slug]?.all }] : [];
  });
}

/** The Lores the background trains, by name. */
export function fixedLores(preview) {
  return [...(preview.background?.system.trainedSkills?.lore ?? [])];
}

/**
 * The level-1 free picks. The class gives `trainedSkills.additional` plus the Intelligence
 * modifier; and when two sources train the same skill, the second one trains another skill of the
 * player's choice instead (replacedTraining).
 * @param {object} plan
 * @param {Actor} preview  A level-1 preview.
 */
export function skillPicks(plan, preview) {
  const sources = skillSources(preview);
  const additional = preview.class?.system.trainedSkills?.additional ?? 0;
  const int = Math.max(preview.abilities?.int?.mod ?? 0, 0);
  const { count, overlaps, limits } = replacedTraining(plan, preview, 1);
  const picks = plan.levels?.[1] ?? {};
  const skills = pickedSkills(picks);
  const lores = [...(picks.lores ?? [])];
  return {
    sources,
    additional,
    int,
    overlaps,
    limits,
    allowed: additional + int + count,
    skills,
    lores,
    taken: skills.length + lores.length,
    isKnown: slug => sources.has(slug)
  };
}

/** The skills a level's record of the plan trains. */
function pickedSkills(data) {
  return Object.entries(data?.skills ?? {}).filter(([, rank]) => rank >= 1).map(([slug]) => slug);
}

/* -------------------------------------------- */
/*  Levels above 1                              */
/* -------------------------------------------- */

/**
 * The trained skills and languages a level above 1 gives: one of each when a boost raises the
 * Intelligence modifier (Player Core p.29), the skills of replacedTraining, and the languages of a
 * feat taken there (Multilingual).
 * A modifier below 0 counts as 0, as sf2e counts it for languages.
 *
 * Each level holds its own picks. Raising the level-1 allowance instead was refused: the pick would
 * read as made at level 1, which is locked on a created character, and the prerequisites of the
 * levels between would see a skill not gained yet.
 * @param {object} plan
 * @param {Actor} preview  A preview of the level or a later one.
 * @param {number} level
 * @returns {{skills: number, languages: number, limits: {feat: string, skills: string[]}[]}}
 */
export function laterGains(plan, preview, level) {
  const int = at => Math.max(attributeModifiers(plan, preview, at).int, 0);
  const gained = Math.max(int(level) - int(level - 1), 0);
  const { count, limits } = replacedTraining(plan, preview, level);
  return { skills: gained + count, languages: gained + languageSlotsTakenAt(preview, level), limits };
}

/** The languages the feats taken at a level teach (`subfeatures.languages.slots`). */
function languageSlotsTakenAt(preview, level) {
  const arrival = arrivalIn(preview);
  return preview.itemTypes.feat.filter(feat => arrival(feat) === level)
    .reduce((sum, feat) => sum + (feat.system.subfeatures?.languages?.slots ?? 0), 0);
}

/**
 * A later level's trained skills: how many it gives, the ones picked, and which slugs something else
 * trains by then (an earlier pick or increase, the class, a feat).
 * @returns {{allowed: number, limits: {feat: string, skills: string[]}[], skills: string[], lores: string[],
 *   taken: number, isKnown: (slug: string) => boolean}}
 */
export function trainingPicks(plan, preview, level) {
  const data = plan.levels?.[level];
  const skills = pickedSkills(data);
  const lores = [...(data?.lores ?? [])];
  const trained = new Set(trainingOf(preview).filter(({ from }) => from <= level).map(({ slug }) => slug));
  const { skills: allowed, limits } = laterGains(plan, preview, level);
  return {
    allowed,
    limits,
    skills,
    lores,
    taken: skills.length + lores.length,
    isKnown: slug => trained.has(slug) || (rankAt(plan, preview, slug, level - 1).rank >= 1)
  };
}

/**
 * A later level's languages: how many it gives, the ones picked, and the ones known without them. A
 * language something of a later level grants counts as known too, since a pick here would be lost to it.
 * @returns {{allowed: number, languages: string[], known: Set<string>}}
 */
export function languagePicks(plan, preview, level) {
  const known = new Set([...preview.system.build.languages.granted.map(({ slug }) => slug), ...(plan.languages ?? [])]);
  for (let at = 2; at < level; at++) for (const slug of plan.levels?.[at]?.languages ?? []) known.add(slug);
  // sf2e's "common" is the campaign's common language.
  if (known.has("common")) known.add(game.pf2e.settings.campaign.languages.commonLanguage);
  return { allowed: laterGains(plan, preview, level).languages, languages: [...(plan.levels?.[level]?.languages ?? [])], known };
}
