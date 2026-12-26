/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The spell pages: cantrips, then 1st-rank spells, then (Technomancer) the first day's prepared
 * spells; and in the level plan, what each later level adds. Each is a list over the catalogue
 * index, like the feat pages, with the spells the connection, paradox or programming language
 * grants shown fixed at the top. A signature page lists the repertoire's spells of each rank the
 * level asks for, one choice per rank.
 */

import {
  casterOf, levelOneLists, spellLists, knownBefore, repertoireAt, signatureRanks, spellFits
} from "../build/spellcasting.js";
import { searchText } from "../helpers.js";

const RARITIES = new Set(["common", "uncommon", "rare", "unique"]);
const HIDDEN_TRAITS = new Set(["cantrip", "concentrate", "manipulate"]);

const t = (key, data) => (data ? game.i18n.format(`SF2E_BUILDER.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.${key}`));

/** The list a page edits, with the caster it belongs to. A level above 1 reads the planner's preview. */
function pageList(state, page) {
  const level = page.level ?? 1;
  const preview = (level > 1) ? state.planner : state.preview;
  const caster = preview ? casterOf(preview) : null;
  if (!caster) return {};
  return { caster, level, list: spellLists(state.plan, caster, level).find(l => l.id === page.list) };
}

/**
 * The spells a page offers: every spell of the tradition and rank, for the prepared page every
 * spell of the database, or for a signature page the repertoire's spells of its ranks.
 * @returns {{value: string, label: string, entry: object}[]}
 */
export function spellOptions(state, page) {
  if (page.kind === "signature") {
    const caster = casterOf(state.planner);
    return signatureRanks(caster, page.level)
      .flatMap(rank => repertoireAt(state.plan, caster, page.level, rank))
      .map(uuid => state.catalogue.byUuid.get(uuid)).filter(Boolean)
      .sort((a, b) => (rankOf(a) - rankOf(b)) || a.name.localeCompare(b.name, game.i18n.lang))
      .map(entry => ({ value: entry.uuid, label: entry.name, entry }));
  }
  const { caster, list, level } = pageList(state, page);
  if (!caster?.tradition || !list) return [];
  const { catalogue } = state;
  let entries;
  if (level > 1) {
    // Spells known at earlier levels are not learned again.
    const known = knownBefore(state.plan, caster, level);
    const fits = entry => !known.has(entry.uuid) && !list.granted.includes(entry.uuid) && ((list.rank !== null)
      ? spellFits(entry, caster.tradition, list.rank)
      : ((rankOf(entry) >= 1) && (rankOf(entry) <= list.maxRank) && spellFits(entry, caster.tradition, rankOf(entry))));
    entries = catalogue.byType.spell.filter(fits);
    const misfits = list.picked.map(uuid => catalogue.byUuid.get(uuid)).filter(entry => entry && !entries.includes(entry));
    return [...misfits, ...entries.sort((a, b) => (rankOf(a) - rankOf(b)) || a.name.localeCompare(b.name, game.i18n.lang))]
      .map(entry => ({ value: entry.uuid, label: entry.name, entry, misfit: misfits.includes(entry) }));
  }
  if (list.prepared) {
    const database = levelOneLists(state.plan, caster).filter(l => !l.prepared).flatMap(l => [...l.granted, ...l.picked]);
    entries = [...new Set(database)].map(uuid => catalogue.byUuid.get(uuid)).filter(Boolean);
  } else {
    entries = catalogue.byType.spell.filter(entry => spellFits(entry, caster.tradition, list.rank) && !list.granted.includes(entry.uuid));
    // A pick that stopped fitting (the connection changed the tradition) stays listed, so it can
    // be taken out.
    const misfits = list.picked.map(uuid => catalogue.byUuid.get(uuid)).filter(entry => entry && !entries.includes(entry));
    entries = [...misfits, ...entries];
    return entries.map(entry => ({ value: entry.uuid, label: entry.name, entry, misfit: misfits.includes(entry) }));
  }
  return entries
    .sort((a, b) => (rankOf(a) - rankOf(b)) || a.name.localeCompare(b.name, game.i18n.lang))
    .map(entry => ({ value: entry.uuid, label: entry.name, entry }));
}

/** The render data of a spell page. */
export function spellsContext(state, page, options) {
  const { caster, list } = pageList(state, page);
  if (!caster?.tradition) return { blocked: t("Spells.NoTradition", { source: t(`Spells.Source.${caster?.slug ?? "mystic"}`) }) };
  const picked = new Set(list.picked);
  const { catalogue } = state;
  const full = list.prepared
    ? (rank => (rank === 0 ? list.prepared.cantrips : list.prepared.rank1))
    : (() => list);
  const row = (option, index) => {
    const rank = rankOf(option.entry);
    const counts = full(rank);
    const selected = picked.has(option.value);
    return { ...spellRow(option, index), selected, misfit: !!option.misfit, off: !selected && (counts.picked.length >= counts.need) };
  };
  const rows = options.map(row);
  const groups = list.prepared
    ? [0, 1].map(rank => ({
      label: t(`Page.spells.Name.${rank ? "rank1" : "cantrips"}`),
      count: t("Spells.Count", { taken: full(rank).picked.length, need: full(rank).need }),
      rows: rows.filter((r, i) => rankOf(options[i].entry) === rank)
    }))
    : [{ label: null, count: null, rows }];
  return {
    tradition: traditionOf(caster),
    granted: list.granted.map(uuid => ({ uuid, name: catalogue.byUuid.get(uuid)?.name ?? uuid, source: caster.source?.name ?? "" })),
    groups,
    count: list.prepared ? null : t("Spells.Count", { taken: list.picked.length, need: list.need })
  };
}

/**
 * The render data of a signature page: one group per rank the level asks for, one spell in each.
 * Another spell replaces the one picked, so no row is off.
 */
export function signatureContext(state, page, options) {
  const caster = casterOf(state.planner);
  const picks = state.plan.levels?.[page.level]?.signature ?? {};
  const rows = options.map((option, index) => ({ ...spellRow(option, index), selected: picks[rankOf(option.entry)] === option.value }));
  return {
    tradition: traditionOf(caster),
    granted: [],
    groups: signatureRanks(caster, page.level).map(rank => {
      const ofRank = rows.filter((row, i) => rankOf(options[i].entry) === rank);
      return {
        label: t("Levels.RankSpells", { rank }),
        count: t("Spells.Count", { taken: ofRank.some(row => row.selected) ? 1 : 0, need: 1 }),
        none: t("Spells.SignatureNone"),
        rows: ofRank
      };
    })
  };
}

function traditionOf(caster) {
  return { slug: caster.tradition, label: game.i18n.localize(CONFIG.PF2E.magicTraditions[caster.tradition] ?? caster.tradition) };
}

function rankOf(entry) {
  return (entry.system.traits?.value ?? []).includes("cantrip") ? 0 : (entry.system.level?.value ?? 0);
}

/** One row of a spell list. */
function spellRow(option, index) {
  const system = option.entry.system;
  const rarity = system.traits?.rarity ?? "common";
  const rank = rankOf(option.entry);
  return {
    index,
    uuid: option.value,
    name: option.label,
    search: searchText(option.label, (system.traits?.value ?? []).flatMap(trait => [trait, game.i18n.localize(CONFIG.PF2E.spellTraits?.[trait] ?? trait)])),
    rank: rank ? t("Spells.Rank", { rank }) : t("Spells.Cantrip"),
    rarity: (rarity !== "common") ? game.i18n.localize(CONFIG.PF2E.rarityTraits[rarity]) : null,
    traits: (system.traits?.value ?? [])
      .filter(trait => !RARITIES.has(trait) && !HIDDEN_TRAITS.has(trait))
      .map(trait => game.i18n.localize(CONFIG.PF2E.spellTraits?.[trait] ?? trait))
      .join(", ")
  };
}

/** Choose the signature spell of the spell's rank, in place of the one chosen, or take it back. */
function toggleSignature(state, { level }, uuid) {
  const caster = casterOf(state.planner);
  const entry = state.catalogue.byUuid.get(uuid);
  const rank = entry ? rankOf(entry) : 0;
  if (!signatureRanks(caster, level).includes(rank)) return false;
  const signature = ((state.plan.levels[level] ??= {}).signature ??= {});
  if (signature[rank] === uuid) delete signature[rank];
  else if (repertoireAt(state.plan, caster, level, rank).includes(uuid)) signature[rank] = uuid;
  else return false;
}

/**
 * Add a spell to the page's list, or take it out. A full list takes nothing more.
 * @returns {false|void}
 */
export function toggleSpell(state, page, uuid) {
  if (page.kind === "signature") return toggleSignature(state, page, uuid);
  const { caster, list, level } = pageList(state, page);
  const entry = state.catalogue.byUuid.get(uuid);
  if (!list || !entry) return false;
  const spells = ((state.plan.levels[level] ??= {}).spells ??= {});
  const rank = rankOf(entry);
  let target;
  let need;
  if (list.prepared) {
    const prepared = (spells.prepared ??= {});
    target = rank ? ((prepared.ranks ??= {})[1] ??= []) : (prepared.cantrips ??= []);
    need = rank ? list.prepared.rank1.need : list.prepared.cantrips.need;
  } else {
    target = rank ? ((spells.ranks ??= {})[rank] ??= []) : (spells.cantrips ??= []);
    need = list.need;
  }
  const index = target.indexOf(uuid);
  // The Technomancer's database list takes any rank: its count is over every rank.
  if ((level > 1) && (list.rank === null)) {
    if (index >= 0) target.splice(index, 1);
    else if (list.picked.length >= need) return false;
    else target.push(uuid);
    return;
  }
  if (index >= 0) {
    target.splice(index, 1);
    // A spell taken out of the database can no longer be prepared.
    if (!list.prepared && (caster.prepared === "prepared")) {
      for (const prepared of [spells.prepared?.cantrips, spells.prepared?.ranks?.[1]]) {
        const at = prepared?.indexOf(uuid) ?? -1;
        if (at >= 0) prepared.splice(at, 1);
      }
    }
    return;
  }
  if (target.length >= need) return false;
  target.push(uuid);
}
