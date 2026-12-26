/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Spellcasting for the three caster classes. No class feature creates a spellcasting entry and the
 * system data holds no slot progression, so the builder carries both: the tables below, and where
 * each class's tradition, attribute and granted spells come from.
 *
 * Plan storage, per level (`levels["<n>"].spells`):
 *   { cantrips: [uuid], ranks: { "<rank>": [uuid] }, prepared: { cantrips: [uuid], ranks: { "<rank>": [uuid] } } }
 * For the Mystic and the Witchwarper, `cantrips` and `ranks` are the spells added to the
 * repertoire at that level; the connection's or paradox's spell is granted beside them, not stored.
 * For the Technomancer they are the spells added to the spell database (10 cantrips and five
 * 1st-rank spells at 1st level, two spells of any castable rank at each later level; Tech Core
 * p.51); the programming language's spell-cache spell is granted beside them. Only the
 * Technomancer has `prepared`: the spells of the database prepared in the first day's slots.
 *
 * `levels["<n>"].signature`, `{ "<rank>": uuid }`, holds the Mystic's and the Witchwarper's signature
 * spells, at the level that opens each rank (signatureRanks). An absent key reads as not chosen.
 */

/**
 * Spells per day, one row per character level: [cantrips, rank 1, rank 2, …, rank 10].
 * Transcribed from the "Mystic Spells per Day" table (Player Core p.119) and the "Witchwarper
 * Spells per Day" table (Player Core p.167), which are identical. The 10th-rank slot at 19th and
 * 20th level comes from a class feature (transcendence, quantum thesis), which gives one slot and two
 * spells known (TENTH_RANK_KNOWN).
 */
const SPONTANEOUS_TABLE = [
  [5, 3],
  [5, 4],
  [5, 4, 3],
  [5, 4, 4],
  [5, 4, 4, 3],
  [5, 4, 4, 4],
  [5, 4, 4, 4, 3],
  [5, 4, 4, 4, 4],
  [5, 4, 4, 4, 4, 3],
  [5, 4, 4, 4, 4, 4],
  [5, 4, 4, 4, 4, 4, 3],
  [5, 4, 4, 4, 4, 4, 4],
  [5, 4, 4, 4, 4, 4, 4, 3],
  [5, 4, 4, 4, 4, 4, 4, 4],
  [5, 4, 4, 4, 4, 4, 4, 4, 3],
  [5, 4, 4, 4, 4, 4, 4, 4, 4],
  [5, 4, 4, 4, 4, 4, 4, 4, 4, 3],
  [5, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  [5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 1],
  [5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 1]
];

/** The 10th-rank spells transcendence and quantum thesis add to the repertoire (Player Core p.119, p.167). */
const TENTH_RANK_KNOWN = 2;

/**
 * The "Technomancer Spells per Day" table (Tech Core p.51). The 10th-rank slot at 19th and 20th
 * level comes from the administrator privileges class feature.
 */
const TECHNOMANCER_TABLE = [
  [5, 2],
  [5, 3],
  [5, 3, 2],
  [5, 3, 3],
  [5, 3, 3, 2],
  [5, 3, 3, 3],
  [5, 3, 3, 3, 2],
  [5, 3, 3, 3, 3],
  [5, 3, 3, 3, 3, 2],
  [5, 3, 3, 3, 3, 3],
  [5, 3, 3, 3, 3, 3, 2],
  [5, 3, 3, 3, 3, 3, 3],
  [5, 3, 3, 3, 3, 3, 3, 2],
  [5, 3, 3, 3, 3, 3, 3, 3],
  [5, 3, 3, 3, 3, 3, 3, 3, 2],
  [5, 3, 3, 3, 3, 3, 3, 3, 3],
  [5, 3, 3, 3, 3, 3, 3, 3, 3, 2],
  [5, 3, 3, 3, 3, 3, 3, 3, 3, 3],
  [5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1],
  [5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1]
];

/**
 * Per class slug. `source` is the otherTag of the class feature the class ChoiceSet grants
 * (connection, paradox, programming language); its description lists the granted spells.
 * `tradition` is a rule-set flag, or the class's fixed tradition. `ability` null means the key
 * attribute.
 */
export const CASTERS = {
  mystic: {
    prepared: "spontaneous", source: "mystic-connection", traditionFlag: "mystic", ability: "wis",
    table: SPONTANEOUS_TABLE
  },
  witchwarper: {
    prepared: "spontaneous", source: "witchwarper-paradox", traditionFlag: "witchwarper", ability: null,
    table: SPONTANEOUS_TABLE
  },
  technomancer: {
    prepared: "prepared", source: "technomancer-programming-language", tradition: "arcane", ability: "int",
    table: TECHNOMANCER_TABLE,
    // "10 arcane cantrips and five 1st-rank arcane spells" in the spell database (Tech Core p.51).
    database: { cantrips: 10, ranks: { 1: 5 } }
  }
};

/**
 * Spell slots at a level.
 * @returns {{cantrips: number, slots: Record<number, number>}}
 */
export function slotsAt(config, level) {
  const [cantrips, ...ranks] = config.table[Math.clamp(level, 1, 20) - 1];
  return { cantrips, slots: Object.fromEntries(ranks.map((count, i) => [i + 1, count])) };
}

const RANK_WORDS = { cantrip: 0, "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "5th": 5, "6th": 6, "7th": 7, "8th": 8, "9th": 9 };

/**
 * The spells a connection, paradox or programming language lists, read from its description:
 * "cantrip: @UUID[…]; 1st: @UUID[…]" for the granted spells, "initial: @UUID[…]" for the focus
 * spell. The system grants none of them by rule; the description is the only place they are named.
 * @param {string} html
 * @returns {{ranks: Record<number, string>, focus: string|null}}  ranks[0] is the cantrip.
 */
export function listedSpells(html) {
  const text = (html ?? "").replace(/<[^>]+>/g, " ");
  const ranks = {};
  let focus = null;
  for (const [, word, uuid] of text.matchAll(/\b(cantrip|1st|2nd|3rd|[4-9]th|initial)\s*:\s*@UUID\[([^\]]+)\]/gi)) {
    const key = word.toLowerCase();
    if (key === "initial") focus ??= uuid;
    else ranks[RANK_WORDS[key]] ??= uuid;
  }
  return { ranks, focus };
}

/**
 * What the preview's class casts, or null for a class that casts nothing.
 * @param {Actor} preview
 * @returns {{slug: string, config: object, prepared: string, tradition: string|null, ability: string|null,
 *   source: Item|null, granted: Record<number, string>, focus: string|null}|null}
 */
export function casterOf(preview) {
  const slug = preview.class?.slug;
  const config = CASTERS[slug];
  if (!config || !preview.class.system.spellcasting) return null;
  const source = preview.items.find(item => item.system.traits?.otherTags?.includes(config.source)) ?? null;
  const listed = listedSpells(source?.system.description?.value);
  return {
    slug,
    config,
    prepared: config.prepared,
    tradition: config.tradition ?? preview.flags.system?.[config.traditionFlag]?.tradition ?? null,
    ability: config.ability ?? preview.system.details.keyability?.value ?? null,
    source,
    granted: listed.ranks,
    focus: listed.focus
  };
}

/** A spellcasting entry as sf2e's own entry dialog writes it, trained as the level-1 pregens' entries are. */
export function entrySource(caster, category) {
  const preparationType = game.i18n.localize(CONFIG.PF2E.preparationType[category]);
  const traditionSpells = game.i18n.localize(CONFIG.PF2E.magicTraditions[caster.tradition]);
  return {
    _id: foundry.utils.randomID(),
    name: game.i18n.format("PF2E.SpellCastingFormat", { preparationType, traditionSpells }),
    type: "spellcastingEntry",
    system: {
      prepared: { value: category, ...((category === "prepared") ? { flexible: false } : {}) },
      tradition: { value: caster.tradition },
      ability: { value: caster.ability },
      proficiency: { value: 1, slug: "" },
      spelldc: { value: 0, dc: 0 }
    }
  };
}

/**
 * A caster's spell DC and spell attack as sf2e computes them, or null for a class that casts nothing
 * or whose tradition or key attribute is not chosen yet. Read from an entry of its own beside the
 * preview: one among its items would change the roll options every predicate reads.
 * @param {Actor} preview
 * @returns {{dc: number, attack: number}|null}
 */
export function spellNumbers(preview) {
  const caster = casterOf(preview);
  if (!caster?.tradition || !caster.ability) return null;
  // sf2e reads an unpicked key attribute as Strength, which no caster uses.
  if (!caster.config.ability && !preview.class.system.keyAbility.selected) return null;
  const entry = new CONFIG.Item.documentClass(entrySource(caster, caster.prepared), { parent: preview });
  const statistic = entry.buildStatistic();
  return statistic ? { dc: statistic.dc.value, attack: statistic.check.mod } : null;
}

/** Whether a catalogue spell may go in a list of this tradition and rank (0 for cantrips). */
export function spellFits(entry, tradition, rank) {
  if (entry?.type !== "spell") return false;
  const traits = entry.system.traits?.value ?? [];
  if (traits.includes("focus")) return false;
  if (!(entry.system.traits?.traditions ?? []).includes(tradition)) return false;
  return (rank === 0) ? traits.includes("cantrip") : (!traits.includes("cantrip") && (entry.system.level?.value === rank));
}

/**
 * The level-1 spell lists, each with how many picks it takes and what is picked.
 * Spontaneous: cantrips and rank 1 of the repertoire, less the one each the source grants.
 * Prepared: the database's cantrips and rank 1, then the first day's prepared cantrips and rank-1
 * slots, drawn from the database plus the spell-cache spell.
 * @returns {{id: "cantrips"|"rank1"|"prepared", rank: number|null, need: number, picked: string[],
 *   granted: string[], prepared?: {cantrips: {need, picked}, rank1: {need, picked}}}[]}
 */
export function levelOneLists(plan, caster) {
  const spells = plan.levels?.[1]?.spells ?? {};
  const picked = { 0: spells.cantrips ?? [], 1: spells.ranks?.[1] ?? [] };
  const { cantrips, slots } = slotsAt(caster.config, 1);
  const grantedAt = rank => (caster.granted[rank] ? [caster.granted[rank]] : []);
  const lists = [];
  for (const rank of [0, 1]) {
    const total = caster.config.database
      ? ((rank === 0) ? caster.config.database.cantrips : caster.config.database.ranks[1])
      // A repertoire holds one spell per slot; the source's spell of that rank is one of them.
      : ((rank === 0) ? cantrips : slots[1]) - grantedAt(rank).length;
    // The cache spell sits beside the database's five, not among them (Tech Core p.51).
    lists.push({ id: rank ? "rank1" : "cantrips", rank, need: total, picked: picked[rank], granted: grantedAt(rank) });
  }
  if (caster.prepared === "prepared") {
    const prepared = spells.prepared ?? {};
    lists.push({
      id: "prepared",
      rank: null,
      need: cantrips + slots[1],
      picked: [...(prepared.cantrips ?? []), ...(prepared.ranks?.[1] ?? [])],
      granted: [],
      prepared: {
        cantrips: { need: cantrips, picked: prepared.cantrips ?? [] },
        rank1: { need: slots[1], picked: prepared.ranks?.[1] ?? [] }
      }
    });
  }
  return lists;
}

/**
 * The spell lists of a level above 1: what the class table adds against the level before.
 * Spontaneous: one list per rank that gains slots (and cantrips, if they grow), each slot a
 * repertoire spell; at a new rank the source's spell of that rank takes the first one. The 10th rank
 * alone gives more spells than slots.
 * Prepared (Technomancer): two database spells of any rank the caster has slots for, every level;
 * the spell-cache spell of a new rank is added beside them (Tech Core p.51).
 * @returns {{id: string, rank: number|null, maxRank?: number, need: number, picked: string[], granted: string[]}[]}
 */
export function laterLists(plan, caster, level) {
  const spells = plan.levels?.[level]?.spells ?? {};
  const now = slotsAt(caster.config, level);
  const before = slotsAt(caster.config, level - 1);
  const ranks = Object.keys(now.slots).map(Number).filter(rank => now.slots[rank] > 0);
  const isNew = rank => !before.slots[rank];
  const grantedAt = rank => ((isNew(rank) && caster.granted[rank]) ? [caster.granted[rank]] : []);
  if (caster.config.database) {
    return [{
      id: "database",
      rank: null,
      maxRank: Math.max(...ranks),
      need: 2,
      picked: Object.values(spells.ranks ?? {}).flat(),
      granted: ranks.flatMap(grantedAt)
    }];
  }
  const lists = [];
  if (now.cantrips > before.cantrips) {
    lists.push({ id: "cantrips", rank: 0, need: now.cantrips - before.cantrips, picked: spells.cantrips ?? [], granted: [] });
  }
  for (const rank of ranks) {
    const added = now.slots[rank] - (before.slots[rank] ?? 0);
    if (added <= 0) continue;
    const granted = grantedAt(rank);
    const known = (rank === 10) ? TENTH_RANK_KNOWN : added;
    lists.push({ id: `rank${rank}`, rank, need: known - granted.length, picked: spells.ranks?.[rank] ?? [], granted });
  }
  return lists;
}

/** The level the Mystic and the Witchwarper gain Signature Spells at. */
const SIGNATURE_LEVEL = 3;

/**
 * The ranks a level asks a signature spell of: "for each spell rank you have access to" (Player Core
 * p.118, p.166), so ranks 1 and 2 at 3rd level and then each rank at the level that opens it. The
 * 10th is one of them: transcendence and quantum thesis close its slot only to what adds slots or
 * casts without spending one (p.119, p.167).
 * @returns {number[]}
 */
export function signatureRanks(caster, level) {
  if ((caster.prepared !== "spontaneous") || (level < SIGNATURE_LEVEL)) return [];
  const { slots } = slotsAt(caster.config, level);
  const before = (level > SIGNATURE_LEVEL) ? slotsAt(caster.config, level - 1).slots : {};
  return Object.keys(slots).map(Number).filter(rank => slots[rank] && !before[rank]);
}

/** The repertoire's spells of a rank at a level, the level's own and the granted ones included. */
export function repertoireAt(plan, caster, level, rank) {
  const known = new Set();
  for (let at = 1; at <= level; at++) {
    for (const list of spellLists(plan, caster, at)) {
      if (list.rank === rank) for (const uuid of [...list.granted, ...list.picked]) known.add(uuid);
    }
  }
  return [...known];
}

/** The signature spells a level holds that are in the repertoire. */
export function signaturePicks(plan, caster, level) {
  const picks = plan.levels?.[level]?.signature ?? {};
  return signatureRanks(caster, level)
    .filter(rank => picks[rank] && repertoireAt(plan, caster, level, rank).includes(picks[rank]))
    .map(rank => picks[rank]);
}

/** A level's spell lists: level 1's, or what a later level adds. */
export function spellLists(plan, caster, level) {
  return (level > 1) ? laterLists(plan, caster, level) : levelOneLists(plan, caster);
}

/** Every spell the repertoire or database holds before a level: picked and granted. */
export function knownBefore(plan, caster, level) {
  const known = new Set();
  for (let at = 1; at < level; at++) {
    for (const list of spellLists(plan, caster, at)) {
      if (list.prepared) continue;
      for (const uuid of [...list.picked, ...list.granted]) known.add(uuid);
    }
  }
  return known;
}
