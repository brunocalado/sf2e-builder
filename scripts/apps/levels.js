/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The level plan: the 1–20 timeline and each level's overview, read off the planner's level-20
 * preview (`state.planner`, its issues in `state.plannerIssues`). A level holds its feat slots,
 * the skills and languages it trains, its skill increases, its boosts (build/boosts.js), what the
 * class table adds to the spells, a signature spell for each rank it opens, the ChoiceSets of what
 * arrives at it, the increase and feat a class feature's text adds (build/extra-slots.js), and the
 * bonus feats a GM granted outside the slots. Each slot, bonus feat, choice and spell list is a page of
 * its own after the level's overview, and so are the signature spells: the feat, choice and spell pages
 * of level 1 serve every level. A level whose slot holds a Mechanic feat for the drone has the drone's
 * page after that slot; one that has it as a bonus feat, after the level's slots.
 */

import { slotsAt, slotLabel } from "../build/feat-slots.js";
import { casterOf, laterLists, signaturePicks, signatureRanks, spellNumbers } from "../build/spellcasting.js";
import { attributeModifiers, rankAt, checkPrerequisites } from "../build/prerequisites.js";
import { languagePicks, trainingPicks } from "../build/skills.js";
import { trainedAt } from "../build/ranks.js";
import { levelLanguagesContext, trainingContext } from "./skills.js";
import { attributeLabel, languageLabel, listText, skillLabel } from "../helpers.js";
import { MAX_LEVEL } from "../constants.js";
import { companionCards } from "../build/companions.js";
import { companionItem } from "./companion.js";
import { asksDrone } from "../build/drone.js";
import { arrivalOf, chassisItem, droneData, droneItem, planCards } from "./drone.js";
import { boostSlot, boostsTaken, gradualBoosts } from "../build/boosts.js";
import { bonusSlots, plannedFeat, levelPreview } from "./feats.js";
import { actorExtras, extraFeatSlot, extraPicks, extrasAt, increasesAt } from "../build/extra-slots.js";

const ATTRIBUTES = ["str", "dex", "con", "int", "wis", "cha"];
const RANK_NAMES = ["untrained", "trained", "expert", "master", "legendary"];
const CHIP_LETTERS = { ancestry: "A", class: "C", skill: "S", general: "G", archetype: "FA", mythic: "M" };

const t = (key, data) => (data ? game.i18n.format(`SF2E_BUILDER.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.${key}`));

/** The highest rank a skill may reach at a level: expert from 3, master from 7, legendary from 15. */
export function rankCap(level) {
  return (level >= 15) ? 4 : (level >= 7) ? 3 : (level >= 3) ? 2 : 1;
}

/** The ChoiceSets asked at a level above 1: met at it, not answered by the pack or a granter. */
export function choicesAt(state, level) {
  return (state.plannerInfo?.choices ?? []).filter(c => (c.level === level) && (c.status !== "inactive") && !(c.preset && (c.status === "ok")));
}

/**
 * The pages of a level above 1, after its overview: each slot then the ChoiceSets of the feat in
 * it (and the companion card of a Familiar or Pet feat), a class feature's extra feat and each
 * bonus feat then its ChoiceSets, the other ChoiceSets met at the level, the chassis and first page of
 * a drone that arrives at it (after the exocortex's own ChoiceSet), then each spell list and the
 * signature spells.
 */
export function levelPages(state, level) {
  const { plan, planner } = state;
  const pages = [{ id: `level:${level}`, step: "levels", kind: "level", level }];
  if (!planner) return pages;
  const choices = choicesAt(state, level);
  const card = companionCards(plan, state.catalogue).find(c => c.level === level);
  const droneCard = droneCardAt(state, level);
  const dronePage = droneCard ? { id: `drone:${level}`, step: "levels", kind: "drone", card: droneCard, level } : null;
  const placed = new Set();
  for (const slot of slotsAt(planner, level)) {
    pages.push({ id: `feat:${slot.id}`, step: "levels", kind: "feat", slot, level });
    const uuid = plan.levels?.[level]?.feats?.[slot.id];
    for (const choice of choices) {
      if (!uuid || !choice.key.startsWith(`${uuid}@${slot.id}#`)) continue;
      placed.add(choice);
      pages.push({ id: `choice:${choice.key}`, step: "levels", kind: "choice", choice, level });
    }
    if (card?.slot === slot.id) pages.push({ id: `companion:${level}`, step: "levels", kind: "companion", card, level });
    if (dronePage && !droneCard.first && (droneCard.feats.at(-1).slot === slot.id)) pages.push(dronePage);
  }
  // A feat kept in a slot the preview no longer opens still has its card.
  if (card && !pages.some(page => page.kind === "companion")) {
    pages.push({ id: `companion:${level}`, step: "levels", kind: "companion", card, level });
  }
  if (dronePage && !droneCard.first && !pages.includes(dronePage)) pages.push(dronePage);
  // A class feature's extra feat (Mechanic's Ingenuity), then the bonus feats: no sf2e slot holds them.
  const extraSlots = extrasAt(actorExtras(planner), level).map(({ key }) => extraFeatSlot(key, level));
  for (const slot of [...extraSlots, ...bonusSlots(state, level)]) {
    pages.push({ id: `feat:${slot.id}`, step: "levels", kind: "feat", slot, level });
    const uuid = plannedFeat(plan, slot);
    for (const choice of choices) {
      if (!uuid || !choice.key.startsWith(`${uuid}@${slot.id}#`)) continue;
      placed.add(choice);
      pages.push({ id: `choice:${choice.key}`, step: "levels", kind: "choice", choice, level });
    }
  }
  for (const choice of choices) {
    if (!placed.has(choice)) pages.push({ id: `choice:${choice.key}`, step: "levels", kind: "choice", choice, level });
  }
  if (droneCard?.first) pages.push({ id: "drone:chassis", step: "levels", kind: "chassis", type: "chassis", level }, dronePage);
  const caster = casterOf(planner);
  if (caster?.tradition) {
    for (const list of laterLists(plan, caster, level)) {
      pages.push({ id: `spells:${list.id}@${level}`, step: "levels", kind: "spells", list: list.id, level });
    }
    if (signatureRanks(caster, level).length) pages.push({ id: `signature:${level}`, step: "levels", kind: "signature", level });
  }
  return pages;
}

/** The drone card of a level above 1 that asks something, or null. */
function droneCardAt(state, level) {
  if (arrivalOf(state) === null) return null;
  return planCards(state).find(card => (card.level === level) && asksDrone(card)) ?? null;
}

/** The drone pages of a level with something open. Warnings: nothing waits for the drone (validate). */
function openDronePages(state, level) {
  return new Set((state.plannerIssues ?? [])
    .filter(issue => (issue.kind === "warning") && (issue.level === level) && issue.page?.startsWith("drone:"))
    .map(issue => issue.page));
}

/** How many skill increases the class schedule gives at a level. */
function increasesDue(state, level) {
  const schedule = state.planner?.class?.system.skillIncreaseLevels?.value ?? [];
  return schedule.filter(at => at === level).length;
}

/**
 * The increase still open at this level that would bring one of the skills to the rank, or null.
 * A skill counts when its rank here, the level's other increases included, is one short and the
 * level's cap allows the rank. A class feature's extra increase is tried first: it takes only its
 * own skills, so it is the tighter fit and leaves the class's free.
 * The coach names the increase instead of the level page reordering to put the increases above the
 * feats: the skill list is some 20 rows and would push the level's feats off the screen at
 * 1366x768, where the body is 257px high. It says "pick another feat" only when no increase here
 * would help. Nothing is chosen for the player, and a level already on the sheet gets null.
 * @param {{slugs: string[], need: number}} short  From an unmet prerequisite.
 * @returns {{skill: string, increase: string}|null}  The skill's label and the increase's name.
 */
export function increaseThatMeets(state, level, { slugs, need }) {
  const { plan, planner } = state;
  if (!planner || (level <= 1) || (level <= state.actorLevel) || (need > rankCap(level))) return null;
  const fits = slugs.filter(slug => planner.skills?.[slug] && (rankAt(plan, planner, slug, level).rank === need - 1));
  for (const { key, skills } of extrasAt(actorExtras(planner), level)) {
    if (extraPicks(plan, key, level).increase) continue;
    const slug = fits.find(s => skills.includes(s));
    if (slug) return { skill: planner.skills[slug].label, increase: t(`Levels.ExtraIncrease.${key}`) };
  }
  if (fits.length && ((plan.levels?.[level]?.increases?.length ?? 0) < increasesDue(state, level))) {
    return { skill: planner.skills[fits[0]].label, increase: t("Levels.Increase") };
  }
  return null;
}

/** The open issues of a level: level 1's from the level-1 preview, the others from the planner. */
export function issuesAt(state, level) {
  const issues = (level > 1) ? (state.plannerIssues ?? []) : state.issues;
  return issues.filter(issue => (issue.kind === "pending") && (issue.level === level));
}

/**
 * The timeline: one column per level, its chips, and its state. A level on the sheet is done; one
 * with nothing open is planned; one with something open is empty when nothing at it is chosen yet,
 * and needs a choice otherwise. Where a choice is made (`compact`) the columns hold only their
 * numbers, so their tooltips name the chips the columns no longer show.
 */
export function timelineContext(state, current, compact = false) {
  const { plan, planner } = state;
  const caster = planner ? casterOf(planner) : null;
  const gradual = gradualBoosts();
  const columns = [];
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const open = issuesAt(state, level);
    const openPages = new Set(open.map(issue => issue.page));
    const data = plan.levels?.[level] ?? {};
    const chips = [];
    let chosen = false;
    const chip = (letter, label, filled, page) => {
      chosen ||= filled;
      const status = (page && openPages.has(page)) ? (filled ? "pending" : "open") : (filled ? "planned" : "open");
      chips.push({ letter, label, status });
    };
    const preview = (level > 1) ? planner : state.preview;
    for (const slot of preview ? slotsAt(preview, level) : []) {
      // A feat the catalogue does not hold leaves its slot open (validate).
      chip(CHIP_LETTERS[slot.groupId] ?? slot.groupId.slice(0, 1).toUpperCase(), slotLabel(slot), state.catalogue.byUuid.has(data.feats?.[slot.id]), slot.id);
    }
    if (level > 1) {
      // Too few or too many is a warning (validate), which no page is open for: the count says it.
      const gained = (letter, label, taken, allowed) => {
        if (!taken && (!allowed || (level <= state.actorLevel))) return;
        chosen ||= taken > 0;
        chips.push({ letter, label, status: !taken ? "open" : (taken === allowed) ? "planned" : "pending" });
      };
      if (planner) {
        const training = trainingPicks(plan, planner, level);
        gained("T", t("Levels.Training"), training.taken, training.allowed);
        const { languages, allowed } = languagePicks(plan, planner, level);
        gained("L", t("Levels.Languages"), languages.length, allowed);
      }
      const due = increasesDue(state, level);
      // U+FE0E keeps the arrow a text glyph: some fallback fonts draw it as a coloured emoji.
      if (due) chip("↑\uFE0E", t("Levels.Increase"), (data.increases?.length ?? 0) > 0, "increases");
      for (const { key } of planner ? extrasAt(actorExtras(planner), level) : []) {
        const picks = extraPicks(plan, key, level);
        const slot = extraFeatSlot(key, level);
        chip("↑\uFE0E", t(`Levels.ExtraIncrease.${key}`), !!picks.increase, `increases:${key}`);
        chip(CHIP_LETTERS.skill, slotLabel(slot), state.catalogue.byUuid.has(picks.feat), slot.id);
      }
      const boost = planner ? boostSlot(level, gradual) : null;
      if (boost) chip("B", t("Levels.Boosts"), boostsPicked(plan, boost).length > 0, "boosts");
      const droneCard = planner ? droneCardAt(state, level) : null;
      if (droneCard) {
        const { key, first } = droneCard;
        const drone = droneData(plan);
        const filled = !!(drone?.customizations?.[key]?.length || drone?.specializations?.[key]?.length || (first && drone?.chassis));
        chosen ||= filled;
        chips.push({ letter: "D", label: t("Page.drone.Name"), status: !filled ? "open" : openDronePages(state, level).size ? "pending" : "planned" });
      }
      if (caster?.tradition) {
        const lists = laterLists(plan, caster, level);
        if (lists.length) {
          const filled = lists.some(list => list.picked.length);
          const page = lists.some(list => openPages.has(`${list.id}@${level}`)) ? `${lists[0].id}@${level}` : null;
          chips.push({ letter: "Sp", label: t("Levels.Spells"), status: page ? (filled ? "pending" : "open") : (filled ? "planned" : "open") });
          chosen ||= filled;
        }
      }
      chosen ||= choicesAt(state, level).some(choice => choice.status === "ok");
    } else chosen = !!plan.class;

    let status;
    if (level <= state.actorLevel) status = "done";
    else if ((level > 1) && !planner) status = "empty";
    else if (!open.length) status = "planned";
    else status = chosen ? "needs" : "empty";
    columns.push({
      level,
      status,
      current: level === current,
      chips,
      label: t(`Levels.State.${status}`, { level }),
      title: compact ? [t(`Levels.State.${status}`, { level }), ...chips.map(chip => chip.label)].join(" · ") : t(`Levels.State.${status}`, { level })
    });
  }
  // The Mythic variant's slots are explained only where there are any: most tables never see them.
  const mythic = columns.some(column => column.chips.some(chip => chip.letter === CHIP_LETTERS.mythic));
  return { columns, compact, mythic };
}

/** The numbers "At this level" compares. */
function stats(preview) {
  const signed = value => ((value >= 0) ? `+${value}` : `${value}`);
  const rows = [
    { label: t("Sheet.Hp"), value: preview.hitPoints?.max ?? 0 },
    { label: t("Sheet.Ac"), value: preview.armorClass?.value ?? 0 },
    ...["fortitude", "reflex", "will"].map(save => ({ label: game.i18n.localize(CONFIG.PF2E.saves[save]), value: signed(preview.saves?.[save]?.mod ?? 0) })),
    { label: t("Review.Perception"), value: signed(preview.perception?.mod ?? 0) }
  ];
  const classDC = preview.classDC?.dc?.value;
  if (classDC) rows.push({ label: t("Levels.ClassDC"), value: classDC });
  // Last: the comparison pairs the rows of two levels by position.
  const spells = spellNumbers(preview);
  if (spells) rows.push({ label: t("Levels.SpellDC"), value: spells.dc }, { label: t("Levels.SpellAttack"), value: signed(spells.attack) });
  return rows;
}

/**
 * A level's overview: what it holds and their state, the skills and languages it trains, its skill
 * increases and boosts, and its numbers against the level before.
 * @param {object} state
 * @param {number} level
 * @param {object[]} pages  The level's pages, overview first.
 */
export function levelContext(state, level, pages) {
  const { plan, planner, catalogue } = state;
  const readOnly = level <= state.actorLevel;
  if (!planner) return { level, blocked: t("Levels.NoClass") };
  const open = issuesAt(state, level);
  const openPages = new Set(open.map(issue => issue.page));
  const openDrone = openDronePages(state, level);

  // The slots, choices and spell lists, each a link to its page. Bonus feats have their own list.
  const items = pages.slice(1).filter(page => page.slot?.groupId !== "bonus").map(page => {
    if (page.kind === "feat") {
      const uuid = plannedFeat(plan, page.slot);
      const entry = catalogue.byUuid.get(uuid);
      const check = entry ? checkPrerequisites(entry, plan, planner, level, levelPreview(state, level), page.slot.id) : null;
      return {
        page: page.id,
        label: slotLabel(page.slot),
        value: entry?.name ?? t("Levels.Choose"),
        status: openPages.has(page.slot.id) ? "open" : (entry ? "done" : "open"),
        prereqs: (check?.results ?? []).map(result => ({ state: result.state, text: result.text, reason: result.reason }))
      };
    }
    if (page.kind === "companion") return companionItem(state, page, openPages.has("companion"));
    if (page.kind === "chassis") return chassisItem(state, page, openDrone.has(page.id));
    if (page.kind === "drone") return droneItem(state, page, openDrone.has(page.id));
    if (page.kind === "choice") {
      const { choice } = page;
      return {
        page: page.id,
        label: choice.itemName.replace(/\s*\(.*\)$/, ""),
        value: (choice.status === "ok") ? (choice.label ?? "") : t("Levels.Choose"),
        status: (choice.status === "ok") ? "done" : "open",
        prereqs: []
      };
    }
    const caster = casterOf(planner);
    if (page.kind === "signature") {
      const names = signatureNames(state, level);
      return {
        page: page.id,
        label: t("Page.signature.Name"),
        value: names.length ? listText(names) : t("Levels.Choose"),
        status: (signaturePicks(plan, caster, level).length === signatureRanks(caster, level).length) ? "done" : "open",
        prereqs: []
      };
    }
    const list = laterLists(plan, caster, level).find(l => l.id === page.list);
    return {
      page: page.id,
      label: spellListName(list),
      value: t("Spells.Count", { taken: list.picked.length, need: list.need }),
      status: openPages.has(`${list.id}@${level}`) ? "open" : "done",
      prereqs: []
    };
  });

  const training = trainingContext(state, level, readOnly);
  const languages = levelLanguagesContext(state, level, readOnly);

  // Skill increases: every skill and Lore with its rank before this group's increase (the level
  // before, and the level's training and other increases) and the cap here.
  const cap = rankCap(level);
  const features = actorExtras(planner);
  const allTaken = increasesAt(plan, level, features);
  const times = (list, slug) => list.filter(s => s === slug).length;
  const increaseRows = (skills, taken) => skills.map(([slug, skill]) => {
    const before = Math.min(rankBefore(state, level, slug) + times(allTaken, slug) - times(taken, slug), 4);
    const picked = taken.includes(slug);
    const after = Math.min(before + times(taken, slug), 4);
    return {
      slug,
      label: skill.label,
      lore: !!skill.lore,
      before: rankName(before),
      after: picked ? rankName(after) : null,
      picked,
      // A rank above the level's cap can't be taken; an untrained skill can only become trained.
      blocked: !picked && (before + 1 > cap),
      title: (!picked && (before + 1 > cap)) ? capNote(before + 1) : ""
    };
  }).sort((a, b) => (a.lore - b.lore) || a.label.localeCompare(b.label, game.i18n.lang));
  let increases = null;
  const due = increasesDue(state, level);
  if (due) {
    const taken = plan.levels?.[level]?.increases ?? [];
    // The planner holds the Lores of every level: one trained later is not there to raise yet.
    const held = Object.entries(planner.skills ?? {})
      .filter(([slug, skill]) => !skill.lore || taken.includes(slug) || (rankBefore(state, level, slug) > 0));
    const rows = increaseRows(held, taken);
    increases = { rows, count: t("Spells.Count", { taken: taken.length, need: due }), cap: t("Levels.Cap", { rank: rankName(cap) }) };
  }
  // A class feature's extra increase: one, to its own skills only.
  const extraIncreases = extrasAt(features, level).map(({ key, skills }) => {
    const increase = extraPicks(plan, key, level).increase;
    const taken = increase ? [increase] : [];
    return {
      key,
      readOnly,
      title: t(`Levels.ExtraIncrease.${key}`),
      rows: increaseRows(skills.filter(slug => planner.skills?.[slug]).map(slug => [slug, planner.skills[slug]]), taken),
      count: t("Spells.Count", { taken: taken.length, need: 1 }),
      cap: t("Levels.Cap", { rank: rankName(cap) })
    };
  });

  // Boosts at 5, 10, 15 and 20: four, each to a different attribute. With Gradual Attribute Boosts
  // one at each of levels 2–5, 7–10, 12–15 and 17–20, to an attribute its set has not taken yet.
  let boosts = null;
  const slot = boostSlot(level, gradualBoosts());
  if (slot) {
    const picked = boostsPicked(plan, slot);
    const takenAt = new Map((slot.index === null) ? []
      : boostsTaken(plan, slot.set, slot.set, true).filter(boost => boost.level !== level).map(boost => [boost.attribute, boost.level]));
    const before = attributeModifiers(plan, planner, level - 1);
    const after = attributeModifiers(plan, planner, level);
    boosts = {
      count: t("Spells.Count", { taken: picked.length, need: slot.count }),
      cells: ATTRIBUTES.map(attribute => ({
        attribute,
        label: attributeLabel(attribute),
        short: attribute.toUpperCase(),
        picked: picked.includes(attribute),
        taken: takenAt.has(attribute),
        title: takenAt.has(attribute)
          ? t("Levels.BoostTaken", { level: takenAt.get(attribute), from: slot.set - 3, to: slot.set })
          : attributeLabel(attribute),
        before: signed(before[attribute]),
        after: signed(after[attribute]),
        // From +4 a boost gives half: it shows on the next boost.
        partial: picked.includes(attribute) && (after[attribute] === before[attribute])
      }))
    };
  }

  // At this level: the preview's numbers against the level before.
  const view = state.levelView;
  let compare = null;
  if (view?.level === level) {
    const was = stats(view.before);
    compare = stats(view.after).map((row, index) => ({ ...row, before: was[index]?.value, changed: String(was[index]?.value) !== String(row.value) }));
  }

  // The choices the player may leave open, or what there is to check with the GM.
  const warnings = open => [...new Set((state.plannerIssues ?? [])
    .filter(issue => (issue.kind === "warning") && (!!issue.open === open) && (issue.level === level)).map(issue => issue.text))];

  const summary = items.map(item => item.label);
  if (training) summary.push(t("Levels.Training"));
  if (languages) summary.push(t("Levels.Languages"));
  if (increases) summary.push(t("Levels.Increase"));
  summary.push(...extraIncreases.map(group => group.title));
  if (boosts) summary.push(t("Levels.Boosts"));
  return {
    level,
    readOnly,
    readOnlyText: readOnly ? t("Levels.OnSheet", { level }) : "",
    summary: summary.length ? listText(summary) : "",
    items,
    training,
    languages,
    increases,
    extraIncreases,
    boosts,
    bonus: bonusContext(state, level, pages, readOnly),
    compare,
    optional: warnings(true),
    warnings: warnings(false),
    reminders: [...new Set((state.plannerIssues ?? []).filter(issue => (issue.kind === "info") && issue.reminder && (issue.level === level)).map(issue => issue.text))],
    open: open.map(issue => issue.text)
  };
}

/**
 * A level's bonus feats: each a link to its page with its prerequisites marked and its note, and
 * "Add bonus feat". A level on the sheet shows them without controls. One whose feat the catalogue
 * does not hold (its pack or world Item gone) reads as open, to be chosen again or removed; the one
 * being added, not in the plan yet, has no row.
 * @param {object[]} pages  The level's pages (or the Feats step's, for level 1).
 */
export function bonusContext(state, level, pages, readOnly) {
  const { plan, catalogue } = state;
  const preview = (level > 1) ? state.planner : state.preview;
  const rows = pages.filter(page => (page.kind === "feat") && (page.slot.groupId === "bonus")).flatMap(page => {
    const uuid = plannedFeat(plan, page.slot);
    if (!uuid) return [];
    const entry = catalogue.byUuid.get(uuid);
    const check = (entry && preview) ? checkPrerequisites(entry, plan, preview, level, levelPreview(state, level), page.slot.id) : null;
    return [{
      page: page.id,
      label: slotLabel(page.slot),
      value: entry?.name ?? t("Levels.Choose"),
      status: entry ? "done" : "open",
      index: page.slot.index,
      note: plan.levels[level].bonusFeats[page.slot.index].note ?? "",
      prereqs: (check?.results ?? []).map(result => ({ state: result.state, text: result.text, reason: result.reason }))
    }];
  });
  return { level, rows, readOnly, canAdd: !readOnly };
}

/** The names of a level's signature spells, lowest rank first. */
function signatureNames(state, level) {
  return Object.values(state.plan.levels?.[level]?.signature ?? {})
    .map(uuid => state.catalogue.byUuid.get(uuid)?.name).filter(Boolean);
}

/** "2nd-rank spells", "Cantrips", "Spell database". */
export function spellListName(list) {
  if (!list) return "";
  if (list.id === "database") return t("Levels.Database");
  if (list.id === "cantrips") return t("Page.spells.Name.cantrips");
  return t("Levels.RankSpells", { rank: list.rank });
}

/** A skill's rank before a level's increases: the level before's, or trained by the level itself. */
function rankBefore({ plan, planner }, level, slug) {
  return Math.max(rankAt(plan, planner, slug, level - 1).rank, trainedAt(plan, level).includes(slug) ? 1 : 0);
}

/** Why a skill can't be raised here: "Master from level 7", or already legendary. */
function capNote(rank) {
  if (rank > 4) return t("Levels.CapMax");
  return t("Levels.CapFrom", { rank: rankName(rank), level: { 2: 3, 3: 7, 4: 15 }[rank] });
}

function rankName(rank) {
  return game.i18n.localize(`SF2E_BUILDER.Prereq.Rank.${RANK_NAMES[Math.clamp(rank, 0, 4)]}`);
}

function signed(value) {
  return (value >= 0) ? `+${value}` : `${value}`;
}

/** The attributes a level's boosts hold, unpicked ones left out. */
function boostsPicked(plan, slot) {
  const list = plan.boosts?.levels?.[slot.set] ?? [];
  return ((slot.index === null) ? list : [list[slot.index]]).filter(Boolean);
}

/* -------------------------------------------- */
/*  Changes                                     */
/* -------------------------------------------- */

/**
 * Take a skill increase at a level, or give it back. With one increase due, another skill replaces
 * the one taken. A rank above the level's cap, counting the level's other increases, is refused.
 * @param {string} [key]  A class feature's extra increase (extra-slots.js) rather than the class's.
 * @returns {false|void}
 */
export function toggleIncrease(state, level, slug, key) {
  const { plan, planner } = state;
  if (!planner) return false;
  const features = actorExtras(planner);
  const data = (plan.levels[level] ??= {});
  // The level's increases so far: the one a pick replaces is never `slug` itself.
  const others = increasesAt(plan, level, features);
  const rankWith = list => rankBefore(state, level, slug) + list.filter(s => s === slug).length;
  if (key) {
    const extra = extrasAt(features, level).find(e => e.key === key);
    if (!extra?.skills.includes(slug)) return false;
    const entry = ((data.extra ??= {})[key] ??= { increase: null, feat: null });
    if (entry.increase === slug) {
      entry.increase = null;
      return;
    }
    if (rankWith(others) + 1 > rankCap(level)) return false;
    entry.increase = slug;
    return;
  }
  const due = increasesDue(state, level);
  if (!due) return false;
  const taken = (data.increases ??= []);
  const index = taken.indexOf(slug);
  if (index >= 0) {
    taken.splice(index, 1);
    return;
  }
  if (rankWith(others) + 1 > rankCap(level)) return false;
  if (taken.length >= due) {
    if (due !== 1) return false;
    taken.length = 0;
  }
  taken.push(slug);
}

/**
 * Take a boost at a boost level, or give it back: four, each to a different attribute. With
 * Gradual Attribute Boosts the level's one boost, which another attribute replaces; an attribute
 * its set took at another level is refused.
 * @returns {false|void}
 */
export function toggleLevelBoost(plan, level, attribute) {
  const slot = boostSlot(level, gradualBoosts());
  if (!slot || !ATTRIBUTES.includes(attribute)) return false;
  if (slot.index === null) {
    // Without the variant an unpicked boost has no place: the nulls the variant left are dropped.
    const list = plan.boosts.levels[slot.set] = (plan.boosts.levels[slot.set] ?? []).filter(Boolean);
    const index = list.indexOf(attribute);
    if (index >= 0) list.splice(index, 1);
    else if (list.length >= 4) return false;
    else list.push(attribute);
    return;
  }
  const list = (plan.boosts.levels[slot.set] ??= []);
  if (list[slot.index] === attribute) list[slot.index] = null;
  else if (list.some((picked, index) => (picked === attribute) && (index !== slot.index))) return false;
  else {
    while (list.length < slot.index) list.push(null);
    list[slot.index] = attribute;
  }
  while (list.length && !list.at(-1)) list.pop();
}

/** What the plan holds at a level, for the right panel's "done" list. */
export function chosenAt(state, level) {
  const { plan, catalogue } = state;
  const data = plan.levels?.[level] ?? {};
  const features = state.planner ? actorExtras(state.planner) : new Map();
  const extras = extrasAt(features, level).map(({ key }) => extraPicks(plan, key, level));
  const names = [...Object.values(data.feats ?? {}), ...extras.map(picks => picks.feat), ...(data.bonusFeats ?? []).map(entry => entry.uuid)]
    .map(uuid => catalogue.byUuid.get(uuid)?.name);
  names.push(...Object.keys(data.skills ?? {}).map(skillLabel), ...(data.lores ?? []), ...(data.languages ?? []).map(languageLabel));
  for (const slug of increasesAt(plan, level, features)) names.push(state.planner?.skills?.[slug]?.label ?? slug);
  const slot = boostSlot(level, gradualBoosts());
  const boosts = slot ? boostsPicked(plan, slot) : [];
  if (boosts.length) names.push(t("Levels.BoostsTo", { attributes: listText(boosts.map(attributeLabel)) }));
  for (const choice of choicesAt(state, level)) if ((choice.status === "ok") && choice.label) names.push(choice.label);
  const spells = data.spells ?? {};
  for (const uuid of [...(spells.cantrips ?? []), ...Object.values(spells.ranks ?? {}).flat()]) names.push(catalogue.byUuid.get(uuid)?.name);
  const signature = signatureNames(state, level);
  if (signature.length) names.push(t("Levels.SignatureIs", { spells: listText(signature) }));
  return names.filter(Boolean);
}

/** How many of levels 2–20 have nothing open, for the rail. */
export function plannedCount(state) {
  if (!state.planner) return 0;
  let count = 0;
  for (let level = 2; level <= MAX_LEVEL; level++) if (!issuesAt(state, level).length) count++;
  return count;
}
