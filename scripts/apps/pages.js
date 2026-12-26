/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The builder's steps and pages, and the render data of the rail, the center page and the live
 * sheet. Everything here reads the builder's state and changes nothing:
 * { plan, preview, info, issues, catalogue, summaries, page }.
 *
 * A step holds pages: a pick (ancestry, heritage, background, class), the key attribute when the
 * class offers more than one, then one page per ChoiceSet the chosen items carry, as the preview
 * met them. A ChoiceSet the pack or a granter already answers gets no page. Attributes are one
 * board; skills and languages a page each; feats one page per level-1 slot, each followed by the
 * pages of the picked feat's own ChoiceSets, then the level-1 bonus feats' overview and a page per
 * bonus feat; spells a page per list (cantrips, 1st rank, and the
 * Technomancer's prepared spells); Equipment and Review one page each. The level plan holds one
 * overview page per level from 2 to 20, each followed by the pages of what that level asks, a
 * Familiar or Pet feat's companion and a Mechanic's drone among them. A Mechanic who took the Drone
 * exocortex has a Drone step after the class: the chassis, then the drone's first page. With Mechanic
 * Dedication those two are pages of the level that brings it.
 */

import { choiceOptions } from "../build/preview.js";
import { firstSentence, summarize } from "../build/summary.js";
import { slotsAt, slotLabel } from "../build/feat-slots.js";
import { skillPicks } from "../build/skills.js";
import { attributeLabel, skillLabel, creditsText, listText, pluralText, boostSlotText, searchText } from "../helpers.js";
import { boardContext } from "./attributes.js";
import { skillsContext, languagesContext } from "./skills.js";
import { featOptions, featRow, featChecks, bonusSlots, plannedFeat, levelPreview } from "./feats.js";
import { featSuggestions } from "./details.js";
import { checkPrerequisites } from "../build/prerequisites.js";
import { levelPages, levelContext, bonusContext, timelineContext, spellListName, chosenAt, plannedCount, issuesAt } from "./levels.js";
import { signatureContext, spellOptions, spellsContext } from "./spells.js";
import { reviewContext, lockedCards } from "./review.js";
import { equipmentContext } from "./equipment.js";
import { companionOptions, companionContext } from "./companion.js";
import { companionEntry } from "../build/companions.js";
import { droneArrival } from "../build/drone.js";
import { arrivalOf, chassisCard, chassisCompare, chassisOptions, droneContext, droneData, droneName, planCards } from "./drone.js";
import { loadGear } from "../build/catalogue.js";
import { previewInfo } from "../build/preview.js";
import { ICONS, MAX_LEVEL } from "../constants.js";
import { gearBudget, startLevelOf, startingWealth } from "../gear/wealth.js";
import { casterOf, levelOneLists, laterLists, signaturePicks, signatureRanks, spellNumbers } from "../build/spellcasting.js";
import * as ancestryCoach from "../coach/ancestry.js";
import * as backgroundCoach from "../coach/background.js";
import * as classCoach from "../coach/class.js";
import * as attributesCoach from "../coach/attributes.js";
import * as skillsCoach from "../coach/skills.js";
import * as featsCoach from "../coach/feats.js";
import * as spellsCoach from "../coach/spells.js";
import * as levelsCoach from "../coach/levels.js";
import * as equipmentCoach from "../coach/equipment.js";
import * as reviewCoach from "../coach/review.js";
import * as droneCoach from "../coach/drone.js";

/** `ready`: built in this version. Later steps are listed so the player sees the whole road. */
export const STEPS = [
  { id: "ancestry", ready: true },
  { id: "background", ready: true },
  { id: "class", ready: true },
  { id: "drone", ready: true, drones: true },
  { id: "attributes", ready: true },
  { id: "skills", ready: true },
  { id: "feats", ready: true },
  { id: "spells", ready: true, casters: true },
  { id: "equipment", ready: true },
  { id: "review", ready: true },
  { id: "levels", ready: true }
];

const COACHES = {
  ancestry: ancestryCoach, background: backgroundCoach, class: classCoach,
  attributes: attributesCoach, skills: skillsCoach, feats: featsCoach, spells: spellsCoach, levels: levelsCoach,
  equipment: equipmentCoach, review: reviewCoach, drone: droneCoach
};
/** The steps whose main pick is the whole origin: their pages read the ancestry, background and class. */
const AFTER_ORIGIN = ["attributes", "skills", "feats", "spells", "equipment"];
/** Pages whose content is not a grid of option cards. */
const PANEL_KINDS = ["board", "skills", "languages", "spells", "signature", "equipment", "review", "level", "companion", "drone", "bonus"];
const RARITIES = ["common", "uncommon", "rare", "unique"];
/** The pick pages with a filter, and the noun of their "No … match" line (`Filter.Empty`). */
const FILTER_NOUNS = { ancestry: "ancestries", heritage: "heritages", background: "backgrounds" };
const ATTRIBUTES = ["str", "dex", "con", "int", "wis", "cha"];
/** The tab of sf2e's character sheet that changes each level-1 step, by the sheet's own label (1.7.2). */
const SHEET_TABS = {
  ancestry: "PF2E.TabCharacterLabel", background: "PF2E.TabCharacterLabel", class: "PF2E.TabCharacterLabel",
  attributes: "PF2E.TabCharacterLabel", skills: "PF2E.TabSkillsLabel", feats: "PF2E.Item.Feat.Plural",
  spells: "PF2E.TabSpellbookLabel"
};

const t = (key, data) => (data ? game.i18n.format(`SF2E_BUILDER.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.${key}`));

/* -------------------------------------------- */
/*  Pages                                       */
/* -------------------------------------------- */

/**
 * The pages of every ready step, in order.
 * @returns {{id: string, step: string, kind: "pick"|"key"|"choice"|"board"|"skills"|"languages"|"feat"|"spells"|"signature"|"equipment"|"review"|"level"|"companion"|"chassis"|"drone",
 *   type?: string, choice?: object, slot?: object, list?: string, level?: number, card?: object}[]}
 */
export function pageList(state) {
  const { plan, catalogue, info, preview } = state;
  const pages = [];
  const asked = c => (c.level <= 1) && (c.status !== "inactive") && !(c.preset && (c.status === "ok"));
  const choicePages = step => (info?.choices ?? [])
    .filter(c => (c.step === step) && asked(c))
    .map(choice => ({ id: `choice:${choice.key}`, step, kind: "choice", choice }));

  pages.push({ id: "pick:ancestry", step: "ancestry", kind: "pick", type: "ancestry" });
  if (plan.ancestry) pages.push({ id: "pick:heritage", step: "ancestry", kind: "pick", type: "heritage" });
  pages.push(...choicePages("ancestry"));
  pages.push({ id: "pick:background", step: "background", kind: "pick", type: "background" });
  pages.push(...choicePages("background"));
  pages.push({ id: "pick:class", step: "class", kind: "pick", type: "class" });
  if ((catalogue.byUuid.get(plan.class)?.system.keyAbility?.value.length ?? 0) > 1) {
    pages.push({ id: "key:class", step: "class", kind: "key" });
  }
  pages.push(...choicePages("class"));
  if (arrivalOf(state) === 1) {
    pages.push({ id: "drone:chassis", step: "drone", kind: "chassis", type: "chassis" });
    pages.push({ id: "drone:1", step: "drone", kind: "drone", card: planCards(state)[0], level: 1 });
  }
  pages.push({ id: "board:attributes", step: "attributes", kind: "board" });
  pages.push({ id: "skills:skills", step: "skills", kind: "skills" });
  pages.push({ id: "skills:languages", step: "skills", kind: "languages" });

  // Each slot's page, then the pages of the feat in it; the slot key is part of the choice key.
  const featChoices = (info?.choices ?? []).filter(c => (c.step === "feats") && asked(c));
  const placed = new Set();
  for (const slot of preview ? slotsAt(preview, 1) : []) {
    pages.push({ id: `feat:${slot.id}`, step: "feats", kind: "feat", slot });
    const uuid = plan.levels?.[1]?.feats?.[slot.id];
    for (const choice of featChoices) {
      if (!uuid || !choice.key.startsWith(`${uuid}@${slot.id}#`)) continue;
      placed.add(choice);
      pages.push({ id: `choice:${choice.key}`, step: "feats", kind: "choice", choice });
    }
  }
  // Bonus feats a GM grants outside the slots, which nothing asks for.
  pages.push({ id: "bonus:1", step: "feats", kind: "bonus" });
  for (const slot of bonusSlots(state, 1)) {
    pages.push({ id: `feat:${slot.id}`, step: "feats", kind: "feat", slot });
    const uuid = plannedFeat(plan, slot);
    for (const choice of featChoices) {
      if (!uuid || !choice.key.startsWith(`${uuid}@${slot.id}#`)) continue;
      placed.add(choice);
      pages.push({ id: `choice:${choice.key}`, step: "feats", kind: "choice", choice });
    }
  }
  for (const choice of featChoices) {
    if (!placed.has(choice)) pages.push({ id: `choice:${choice.key}`, step: "feats", kind: "choice", choice });
  }

  const caster = preview ? casterOf(preview) : null;
  if (caster) {
    for (const list of ["cantrips", "rank1", ...((caster.prepared === "prepared") ? ["prepared"] : [])]) {
      pages.push({ id: `spells:${list}`, step: "spells", kind: "spells", list });
    }
  }
  pages.push({ id: "equipment", step: "equipment", kind: "equipment" });
  pages.push({ id: "review", step: "review", kind: "review" });
  for (let level = 2; level <= MAX_LEVEL; level++) pages.push(...levelPages(state, level));
  return pages;
}

/** The preview a page reads: the planner's for a level above 1. */
export function previewOf(state, page) {
  return ((page.level ?? 1) > 1) ? state.planner : state.preview;
}

/** The steps the rail shows: Spells only for a spellcasting class, Drone only when the Drone exocortex comes at level 1. */
export function visibleSteps(state) {
  const caster = !!state.catalogue.byUuid.get(state.plan.class)?.system.spellcasting;
  const drone = arrivalOf(state) === 1;
  return STEPS.filter(step => (!step.casters || caster) && (!step.drones || drone));
}

/** A page's short name, for "Continue to …". */
export function pageName(page) {
  if (page.kind === "pick") return t(`Page.${page.type}.Name`);
  if (page.kind === "key") return t("Page.key.Name");
  if (page.kind === "level") return t("Page.level.Name", { level: page.level });
  if (page.kind === "companion") return t(`Page.companion.Name.${page.card.kind}`);
  if (page.kind === "chassis") return t("Page.chassis.Name");
  if (page.kind === "drone") return t(page.card.first ? "Page.drone.NameFirst" : "Page.drone.Name");
  if ((page.kind === "spells") && (page.level > 1)) return t("Page.laterSpells.Name", { level: page.level });
  if (page.kind === "spells") return t(`Page.spells.Name.${page.list}`);
  if (PANEL_KINDS.includes(page.kind)) return t(`Page.${page.kind}.Name`);
  if ((page.kind === "feat") && (page.level > 1)) return t("Page.feat.NameAt", { slot: slotLabel(page.slot), level: page.level });
  if (page.kind === "feat") return slotLabel(page.slot);
  return page.choice.itemName.replace(/\s*\(.*\)$/, "");
}

/**
 * Every UUID the page and the coach read a summary of: the page's options, and every item a
 * choice of the plan answers with.
 */
export async function pageOptions(state, page) {
  const { plan, catalogue } = state;
  let options = [];
  if (page.kind === "pick") {
    let entries = catalogue.byType[page.type];
    if (page.type === "heritage") {
      entries = entries.filter(h => !h.system?.ancestry || (h.system.ancestry.uuid === plan.ancestry));
    }
    options = entries.map(entry => ({ value: entry.uuid, label: entry.name, entry }));
  } else if (page.kind === "key") {
    const keys = catalogue.byUuid.get(plan.class)?.system.keyAbility?.value ?? [];
    options = keys.map(key => ({ value: key, label: attributeLabel(key) }));
  } else if (page.kind === "feat") {
    // A list over the index: no documents, so no summaries of the options either.
    options = featOptions(state, page.slot, previewOf(state, page));
  } else if (["spells", "signature"].includes(page.kind)) {
    options = spellOptions(state, page);
  } else if (page.kind === "equipment") {
    state.gear = await loadGear();
  } else if (page.kind === "choice") {
    options = await choiceOptions(page.choice);
  } else if (page.kind === "companion") {
    options = companionOptions(state, page);
  } else if (page.kind === "chassis") {
    options = chassisOptions(state);
  }
  const answers = ((state.plannerInfo ?? state.info)?.choices ?? []).map(c => c.answer);
  const listed = ["feat", "spells", "signature", "companion"].includes(page.kind) ? [] : options.map(o => o.value);
  const uuids = [...listed, ...answers, page.choice?.itemUuid].filter(isItemUuid);
  const summaries = await summarize(uuids);
  return { options, summaries };
}

/** The center column's render data. */
export function pageContext(state, page, options, { compare = false } = {}) {
  const { plan, catalogue } = state;
  const steps = visibleSteps(state);
  const stepIndex = steps.findIndex(s => s.id === page.step);
  const stepItem = { ancestry: plan.ancestry, background: plan.background, class: plan.class }[page.step];
  const eyebrow = [
    t("Page.Step", { number: String(stepIndex + 1).padStart(2, "0") }),
    t(`Steps.${page.step}`),
    (page.id !== `pick:${page.step}`) ? catalogue.byUuid.get(stepItem)?.name : null,
    (page.step === "levels") ? t("Page.level.Name", { level: page.level }) : null
  ].filter(Boolean).join(" / ").toUpperCase();

  const context = (PANEL_KINDS.includes(page.kind) || (page.kind === "feat"))
    ? panelContext(state, page, options, eyebrow)
    : cardsContext(state, page, options, eyebrow, compare);
  if (page.step === "levels") context.timeline = timelineContext(state, page.level, page.kind !== "level");
  return context;
}

/**
 * What the filter matches on a background: its name, the skills and Lores it trains, and the
 * attributes of its limited boosts. The free boost offers all six on every card, which would make
 * each attribute match every background.
 */
function backgroundText({ label, entry }) {
  const { trainedSkills, boosts } = entry.system;
  const attributes = Object.values(boosts ?? {}).map(boost => boost.value ?? []).filter(value => value.length < 6).flat();
  return searchText(label, (trainedSkills?.value ?? []).map(skillLabel), trainedSkills?.lore ?? [], attributes.map(attributeLabel));
}

/** The pages of option cards: the picks, the key attribute and the ChoiceSets. */
function cardsContext(state, page, options, eyebrow, compare) {
  const { plan, catalogue, summaries } = state;

  const selected = selectedValue(state, page);
  const coach = COACHES[page.step];
  const shared = sharedLabels(options.map(option => {
    const summary = summaries.get(option.value);
    return summary ? otherFacts(summary) : [];
  }));
  const cards = options.map((option, index) => ({
    index,
    name: option.label,
    search: (page.type === "background") ? backgroundText(option) : option.label.toLowerCase(),
    // The details panel fetches the description of an option that is an item.
    uuid: isItemUuid(option.value) ? option.value : (option.doc?.uuid ?? null),
    selected: sameValue(option.value, selected),
    ...cardDetails(state, page, option, shared),
    icon: cardIcon(page, option),
    fit: (page.kind === "pick") ? coach?.fit?.(state, option.value) ?? null : null
  }));

  let groups;
  if (page.type === "ancestry") {
    groups = RARITIES.map(rarity => ({
      label: game.i18n.localize(CONFIG.PF2E.rarityTraits[rarity]),
      cards: cards.filter((card, i) => (options[i].entry.system?.traits?.rarity ?? "common") === rarity)
    })).filter(group => group.cards.length);
  } else if (page.type === "heritage") {
    const ancestry = catalogue.byUuid.get(plan.ancestry)?.name ?? "";
    groups = [
      { label: t("Page.heritage.Own", { ancestry }), cards: cards.filter((c, i) => options[i].entry.system?.ancestry) },
      { label: t("Page.heritage.Versatile"), cards: cards.filter((c, i) => !options[i].entry.system?.ancestry) }
    ].filter(group => group.cards.length);
  } else groups = [{ label: null, cards }];
  // World Items, the GM's homebrew outside any pack, after the packs' cards under a label of their own.
  const world = cards.filter(card => card.uuid && (foundry.utils.parseUuid(card.uuid)?.collection === game.items));
  if (world.length) {
    groups = groups.map(group => ({ ...group, cards: group.cards.filter(card => !world.includes(card)) }))
      .filter(group => group.cards.length);
    groups.push({ label: t("Page.World"), cards: world });
  }

  const choiceItem = page.choice ? summaries.get(page.choice.itemUuid) : null;
  const context = {
    id: page.id,
    kind: page.kind,
    eyebrow,
    title: (page.kind === "choice")
      ? (page.choice.prompt ? game.i18n.localize(page.choice.prompt).replace(/\.$/, "") : t("Page.choice.Title", { item: pageName(page) }))
      : t(`Page.${page.type ?? "key"}.Title`),
    intro: (page.kind === "choice") ? (choiceItem?.blurb ?? "") : t(`Page.${page.type ?? "key"}.Intro`, { class: catalogue.byUuid.get(plan.class)?.name ?? "" }),
    why: (page.kind === "choice") ? t("Page.choice.Why", { item: pageName(page) }) : t(`Page.${page.type ?? "key"}.Why`),
    groups,
    // Human and the versatile heritages make a long heritage page, the ancestries sixty cards.
    filter: !!FILTER_NOUNS[page.type],
    filterLabel: FILTER_NOUNS[page.type] ? t(`Page.Filter.${page.type}`) : "",
    filterNoun: FILTER_NOUNS[page.type] ?? "",
    // A ChoiceSet that offers nothing to this character (Ancestral Unarmed Attack for an ancestry
    // without one) would open an empty system prompt.
    empty: (page.kind === "choice") && !options.length ? t("Page.choice.Empty", { item: pageName(page) }) : null,
    canCompare: ((page.kind === "choice") && (options.length > 1) && options.some(o => summaries.has(o.value))) || (page.kind === "chassis"),
    context: footContext(state, page)
  };
  if (compare && context.canCompare) {
    const rows = ((page.kind === "chassis") ? chassisCompare(options) : compareTable(state, options)).map(row => {
      const filled = row.cells.filter(cell => cell.lines.length).length;
      // Prose in a column 120px wide made a chassis's Support Benefit a 473px strip, and a row
      // only one option has left four empty cells beside an 850px one. Such a row spans the
      // table instead, one paragraph per option that has it, after the short rows. Length is
      // measured per line: a connection's ten short spell lines read better as a column.
      // "In short" is the exception: it is a sentence by design and the reason the table was opened.
      // So is "Options", one option's short names, which belong under that option.
      const wide = !row.short && !row.column && (row.cells.some(cell => cell.lines.some(line => line.length > 90)) || (filled < options.length / 2));
      return { ...row, wide, cells: row.cells.map((cell, i) => ({ ...cell, name: cards[i].name, chosen: cards[i].selected })) };
    });
    context.compare = {
      // Each column chooses its option from the table, as its card does from the list.
      columns: cards.map(({ index, name, selected }) => ({ index, name, selected })),
      rows: [...rows.filter(row => !row.wide), ...rows.filter(row => row.wide)],
      span: cards.length + 1,
      // The label column is as wide as the longest word of a row label, so a label wraps only
      // between words ("Disintegrator" broke as "DISINTEGRAT OR" in a fixed 120px column).
      labelChars: Math.max(0, ...rows.flatMap(row => row.label.split(/\s+/)).map(word => word.length))
    };
  }
  context.cards = !context.compare;
  context.details = emptyDetails();
  return context;
}

/** The board, skill, language and feat pages. */
function panelContext(state, page, options, eyebrow) {
  if (page.kind === "drone") {
    const later = !page.card.first;
    return {
      id: page.id,
      kind: page.kind,
      eyebrow,
      title: t(later ? "Page.drone.TitleAt" : "Page.drone.Title", { name: droneName(state), level: page.level }),
      intro: t(later ? "Page.drone.IntroAt" : "Page.drone.Intro"),
      why: t("Page.drone.Why"),
      groups: [],
      drone: droneContext(state, page),
      details: emptyDetails(),
      context: footContext(state, page)
    };
  }
  if (page.kind === "companion") {
    const { kind, first, count } = page.card;
    const taken = companionEntry(state.plan, page.level)?.abilities?.length ?? 0;
    return {
      id: page.id,
      kind: page.kind,
      eyebrow,
      title: t(`Page.companion.Title.${kind}`),
      intro: t(first ? `Page.companion.Intro.${kind}` : "Page.companion.IntroLater"),
      why: t("Page.companion.Why"),
      groups: [],
      companion: companionContext(state, page, options),
      details: emptyDetails(),
      filter: kind === "familiar",
      filterLabel: t("Page.companion.Filter"),
      context: t("Foot.Spells", { taken, need: count })
    };
  }
  // Spell pages read their texts per list, feat pages per slot group.
  const later = (page.level ?? 1) > 1;
  const key = (page.kind === "feat") ? "feat" : (page.kind === "spells") ? (later ? "laterSpells" : `spells.${page.list}`) : page.kind;
  const caster = (page.kind === "spells") && later ? casterOf(state.planner) : null;
  const list = caster ? laterLists(state.plan, caster, page.level).find(l => l.id === page.list) : null;
  const context = {
    id: page.id,
    kind: page.kind,
    eyebrow,
    title: t(`Page.${key}.Title`, {
      slot: (page.kind === "feat") ? slotLabel(page.slot).toLowerCase() : "",
      level: page.level ?? 1,
      list: list ? spellListName(list).toLowerCase() : ""
    }),
    intro: (page.kind === "feat") ? t(`Page.feat.Intro${later ? "At" : ""}.${page.slot.groupId}`, {}) : t(`Page.${key}.Intro`),
    why: (page.kind === "feat") ? t("Page.feat.Why") : t(`Page.${(page.kind === "spells") ? "spells" : key}.Why`),
    groups: [],
    context: footContext(state, page)
  };
  context.details = emptyDetails();
  // A spell's cast time, range and defense are on its sheet, not in its description.
  context.details.openSheet = ["spells", "signature"].includes(page.kind);
  if (page.kind === "board") context.board = boardContext(state);
  else if (page.kind === "skills") context.skills = skillsContext(state);
  else if (page.kind === "languages") context.languages = languagesContext(state);
  else if (page.kind === "review") {
    context.review = reviewOf(state, page);
    if (context.review.start) context.intro = t("Page.review.IntroAt", { level: context.review.start });
  }
  else if (page.kind === "bonus") {
    context.bonus = bonusContext(state, 1, pageList(state).filter(p => p.step === "feats"), !!state.locked);
  }
  else if (page.kind === "level") {
    const pages = pageList(state).filter(p => (p.step === "levels") && (p.level === page.level));
    context.level = levelContext(state, page.level, pages);
    context.intro = context.level.summary ? t("Page.level.Holds", { items: context.level.summary }) : t("Page.level.Intro");
  }
  else if (page.kind === "equipment") {
    context.gear = equipmentContext(state, state.gearView);
    context.filter = !context.gear.readOnly;
    context.filterLabel = t("Gear.Filter");
  }
  else if (page.kind === "spells") {
    context.spells = spellsContext(state, page, options);
    context.filter = !context.spells.blocked && (page.list !== "prepared");
    context.filterLabel = t("Page.spells.Filter");
  } else if (page.kind === "signature") {
    context.spells = signatureContext(state, page, options);
  } else {
    const selected = plannedFeat(state.plan, page.slot);
    const checks = featChecks(state, options, page.slot, previewOf(state, page));
    const rows = options.map((option, index) => featRow(option, index, option.value === selected, checks[index]));
    context.feats = { rows, selected };
    context.details.suggestions = featSuggestions(rows, page.slot.level);
    context.filter = true;
    context.filterLabel = t("Page.feat.Filter");
  }
  return context;
}

function selectedValue(state, page) {
  const { plan } = state;
  if (page.kind === "pick") return plan[page.type];
  if (page.kind === "key") return plan.boosts?.keyAbility ?? null;
  if (page.kind === "chassis") return droneData(plan)?.chassis ?? null;
  return (page.choice.key in plan.choices) ? plan.choices[page.choice.key] : null;
}

/**
 * What the details panel shows with nothing chosen: only a feat page's suggestions. The page's
 * "Why it matters" is the fold above the list and the plan's advice is the Coach's, so the panel
 * says neither.
 */
function emptyDetails() {
  return { suggestions: [] };
}

/** The meta line, blurb and detail line of a card. */
/**
 * The card's 32px icon: the item's own art where it has some, else the glyph of its kind. The
 * system's placeholder art (default-icons) and core's generic svgs are not art of its own.
 */
function cardIcon(page, option) {
  if (page.kind === "key") return null;
  const img = option.entry?.img ?? option.img ?? option.doc?.img;
  if (img && !img.includes("/default-icons/") && !img.startsWith("icons/svg/")) return { img };
  return { glyph: ICONS.cards[page.type ?? page.kind] ?? ICONS.cards.choice };
}

/**
 * A card's blurb is the description's first sentence, whole, or nothing when that sentence is
 * longer than the card has room for: the details panel beside the list holds the full text. A
 * card with a detail line has room for about three lines (140 characters); one with nothing else
 * to say (`alone`: most heritages, and an option whose only fact is not one every option has)
 * has room for 240, because the sentence is then all the card tells about the option.
 *
 * Whole or nothing, never shortened with "…": a clamp cut the sentence mid-word (63 px shown of
 * 105 on an ancestry card, 2026-12-14), and a sentence cut at a fixed length ends mid-sentence
 * the same way. Nine heritages pass 240 and keep the panel only.
 */
function cardBlurb(sentence, alone = false) {
  return (sentence.length <= (alone ? 240 : 140)) ? sentence : "";
}

/**
 * The labelled lines every option of a page has, in the order first seen. `factLists` has one
 * list of facts per option. The comparison makes a row of each; a card shows one of them as its
 * detail line, so that the cards of a page say the same kind of thing (the Mystic's connections
 * each give "Tradition"), never a stray fact the other options lack.
 */
function sharedLabels(factLists) {
  const labels = [];
  for (const list of factLists) for (const fact of list) if (!labels.includes(fact.label)) labels.push(fact.label);
  return labels.filter(label => factLists.every(list => list.some(fact => fact.label === label)));
}

function cardDetails(state, page, option, shared = []) {
  if (page.kind === "chassis") {
    const chassis = chassisCard(option.doc);
    return { ...chassis, blurb: cardBlurb(firstSentence(chassis.blurb), !chassis.detail), detailInText: true, prerequisites: [] };
  }
  const summary = state.summaries.get(option.value);
  const system = option.entry?.system;
  const sentence = summary?.blurb ?? "";
  const details = { blurb: "", meta: [], detail: "", detailInText: false, prerequisites: [], rarity: null };
  const rarity = system?.traits?.rarity;
  if (rarity && (rarity !== "common") && (page.type !== "ancestry")) details.rarity = game.i18n.localize(CONFIG.PF2E.rarityTraits[rarity]);

  if (page.type === "ancestry") {
    details.meta = [
      t("Card.Hp", { hp: system.hp }),
      game.i18n.localize(CONFIG.PF2E.actorSizes[system.size] ?? system.size),
      t("Card.Speed", { speed: system.speed })
    ].map(text => ({ text }));
    details.detail = boostsText(system.boosts, system.flaws);
  } else if (page.type === "background") {
    const skills = [...(system.trainedSkills?.value ?? []).map(skillLabel), ...(system.trainedSkills?.lore ?? [])];
    if (skills.length) details.meta = [{ text: t("Card.Trains", { skills: listText(skills) }) }];
    details.detail = boostsText(system.boosts);
  } else if (page.type === "class") {
    details.meta = [
      { text: t("Card.Key", { attributes: listText((system.keyAbility?.value ?? []).map(attributeLabel)) }) },
      { text: t("Card.HpPerLevel", { hp: system.hp }) }
    ];
    if (system.spellcasting) details.detail = t("Card.Spellcaster");
  } else if (page.kind === "key") {
    const mod = state.preview.abilities?.[option.value]?.mod;
    if (mod !== undefined) details.meta = [{ text: t("Card.Current", { mod: (mod >= 0) ? `+${mod}` : mod }) }];
  } else if (summary) {
    if (summary.tradition) {
      details.meta.push({ text: game.i18n.localize(CONFIG.PF2E.magicTraditions[summary.tradition]), tradition: summary.tradition });
    }
    if (summary.trains.length) details.meta.push({ text: t("Card.Trained", { skills: listText(summary.trains.map(skillLabel)) }) });
    // The card shows the first labelled line every option of the page has, cut to fit; the details
    // panel shows the whole description, which holds that line too. A line only some options have
    // (an exocortex's "Killbot (drone exocortex)", an item it grants) says nothing of what the
    // option is, and cut to fit it read "…a +2 status bonu…": it stays out, and the option's own
    // first sentence takes its place.
    const fact = otherFacts(summary).find(f => shared.includes(f.label));
    if (fact) Object.assign(details, { detail: `${fact.label}: ${fact.text}`, detailInText: true });
    // A ChoiceSet that offers feats (the Operative's Ghost) shows their prerequisites as feat rows do.
    if (summary.type === "feat") {
      const level = page.level ?? page.choice?.level ?? 1;
      details.prerequisites = checkPrerequisites({ system: summary.system }, state.plan, previewOf(state, page), Math.max(level, 1), levelPreview(state, Math.max(level, 1))).results;
    }
  }
  details.blurb = cardBlurb(sentence, !details.detail);
  return details;
}

/**
 * "Boosts Dexterity, Intelligence, and 1 free boost · Flaw Charisma", "2 free boosts". sf2e's data
 * keeps empty slots (no values) and gives a free slot all six attributes: empty slots are dropped,
 * free ones counted. A six-value flaw is a real free flaw (Lashunta).
 */
function boostsText(boosts, flaws) {
  const part = (slots, nameKey, freeKey) => {
    const filled = Object.values(slots ?? {}).filter(slot => slot?.value?.length);
    const named = filled.filter(slot => slot.value.length < 6).map(boostSlotText);
    const free = filled.length - named.length;
    const freeText = free ? pluralText(`SF2E_BUILDER.Card.${freeKey}`, free) : null;
    if (!named.length) return freeText;
    return pluralText(`SF2E_BUILDER.Card.${nameKey}`, named.length, { list: listText([...named, freeText]) });
  };
  return [part(boosts, "Boosts", "FreeBoosts"), part(flaws, "Flaws", "FreeFlaws")].filter(Boolean).join(" · ");
}

/** The facts a card or the comparison shows beyond the tradition and the trained skill. */
function otherFacts(summary) {
  const skills = new Set(summary.trains.map(skill => skillLabel(skill).toLowerCase()));
  return summary.facts.filter(fact => !/tradition/i.test(fact.label) && !skills.has(fact.text.toLowerCase()));
}

/**
 * Options side by side, one column each: tradition, trained skill, then a row for each labelled
 * line every option's description has. A line that lists ("cantrip: Figment; 1st: Grim Tendrils")
 * shows one entry per line; prose shows its first sentence.
 *
 * A label only some options have goes in one "Gives" row, by name, one per line. An exocortex's
 * labelled lines are the items it grants (Killbot, Smart Mine, Chaingun…), so a row per label
 * filled one cell in three: nine rows for the three options. Rows for role, range, damage or Hit
 * Points were weighed and left out: the options carry no such data, only a tradition, trained
 * skills and what they grant, and inventing them means a hand-written table per class. A
 * hand-written role/range/damage table is the alternative that lost for every class. Dropping the
 * "Gives" row lost too: for the exocortex it is the only row besides "In short".
 *
 * What an exocortex's options are (a drone, a mine, a turret) is said by nothing in the table, but
 * each option's description opens with a sentence that does. The first row, "In short", shows that
 * sentence (the summary's blurb, quoted, never written here) when at least half the options have
 * one, and is never `wide`: a 173-character sentence would otherwise move to the bottom of the table.
 * Cutting every prose row to its first sentence was refused: Support Benefit is what sets the
 * chassis apart. Wider columns with sideways scroll were refused as well: a second scroller stops
 * the head from sticking.
 */
function compareTable(state, options) {
  const summaries = options.map(option => state.summaries.get(option.value));
  const facts = summaries.map(summary => (summary ? otherFacts(summary) : []));
  const labels = [];
  for (const list of facts) for (const fact of list) if (!labels.includes(fact.label)) labels.push(fact.label);
  const shared = sharedLabels(facts);
  const rows = [];
  if (summaries.filter(s => s?.blurb).length >= options.length / 2) {
    rows.push({ label: t("Compare.Short"), short: true, cells: summaries.map(s => ({ lines: s?.blurb ? [s.blurb] : [] })) });
  }
  if (summaries.some(s => s?.tradition)) {
    rows.push({
      label: t("Compare.Tradition"),
      cells: summaries.map(s => ({
        lines: s?.tradition ? [game.i18n.localize(CONFIG.PF2E.magicTraditions[s.tradition])] : [],
        tradition: s?.tradition
      }))
    });
  }
  if (summaries.some(s => s?.trains.length)) {
    rows.push({ label: t("Compare.Skill"), cells: summaries.map(s => ({ lines: (s?.trains ?? []).map(skillLabel) })) });
  }
  for (const label of shared) {
    rows.push({ label, cells: summaries.map(s => ({ lines: factLines(s?.facts.find(f => f.label === label)?.text ?? "") })) });
  }
  if (shared.length < labels.length) {
    // The Turret's description names its weapons, a choice it offers, beside the mods it gives
    // ("Shift Array (turret exocortex)"): an option that mixes labels with and without a final
    // parenthesis keeps the plain ones for an "Options" row, so that "Gives" lists like with like
    // in every column. Where no option mixes them, the row stays one.
    const cells = facts.map(list => {
      const labels = list.map(fact => fact.label).filter(label => !shared.includes(label));
      const tail = labels.map(label => label.match(/ \([^()]*\)$/)?.[0]);
      const mixed = tail.some(Boolean) && !tail.every(Boolean);
      return { gives: mixed ? labels.filter((label, i) => tail[i]) : labels, options: mixed ? labels.filter((label, i) => !tail[i]) : [] };
    });
    rows.push({
      label: t("Compare.Gives"),
      cells: cells.map(({ gives }) => {
        // "Killbot (drone exocortex)": a final parenthesis every label of the option carries says
        // what the option is, which the "In short" row already does.
        const tail = gives.map(label => label.match(/ \([^()]*\)$/)?.[0]);
        const strip = gives.length && tail.every(part => part && part === tail[0]);
        return { lines: strip ? gives.map((label, i) => label.slice(0, -tail[i].length)) : gives };
      })
    });
    // One option's list of short names: it stays in that option's column, never `wide`.
    if (cells.some(cell => cell.options.length)) rows.push({ label: t("Compare.Options"), column: true, cells: cells.map(cell => ({ lines: cell.options })) });
  }
  return rows;
}

function factLines(text) {
  if (!text) return [];
  if (text.includes("; ")) return text.split("; ").map(line => line.trim());
  return [text.match(/^.{20,}?[.!?](?=\s|$)/)?.[0] ?? text];
}

/** The footer's line: what the step adds by itself, or what is still to choose in it. */
function footContext(state, page) {
  const { plan, catalogue } = state;
  if (page.id === "pick:ancestry" || page.id === "pick:class") {
    const item = catalogue.byUuid.get(plan[page.type]);
    const features = Object.values(item?.system.items ?? {}).filter(f => (f.level ?? 1) <= 1).map(f => f.name);
    if (item && features.length) return t(`Foot.${page.type}`, { item: item.name, features: listText(features) });
    return "";
  }
  if (page.id === "pick:background") {
    const item = catalogue.byUuid.get(plan.background);
    const feats = Object.values(item?.system.items ?? {}).map(f => f.name);
    if (item && feats.length) return t("Foot.background", { item: item.name, feats: listText(feats) });
    return "";
  }
  if (page.kind === "skills") {
    const picks = skillPicks(plan, state.preview);
    return picks.allowed ? t("Foot.Skills", { taken: picks.taken, allowed: picks.allowed }) : "";
  }
  if ((page.kind === "chassis") || (page.kind === "drone")) {
    const issues = ((page.level ?? 1) > 1) ? (state.plannerIssues ?? []) : state.issues;
    const open = issues.filter(issue => (issue.kind === "warning") && (issue.page === page.id));
    if (open.length) return (open.length > 1) ? t("Foot.DroneOpen", { text: open[0].text, count: open.length - 1 }) : open[0].text;
    return (page.kind === "drone") ? t("Foot.DroneReady", { name: droneName(state) }) : "";
  }
  if (page.kind === "level") {
    const open = (state.plannerIssues ?? []).filter(i => (i.kind === "pending") && (i.level === page.level)).length;
    if (!state.planner) return "";
    return open ? t("Foot.LevelOpen", { count: open, level: page.level }) : t("Foot.LevelPlanned", { level: page.level });
  }
  if ((page.kind === "spells") && (page.level > 1)) {
    const caster = state.planner ? casterOf(state.planner) : null;
    const list = caster ? laterLists(state.plan, caster, page.level).find(l => l.id === page.list) : null;
    return list ? t("Foot.Spells", { taken: list.picked.length, need: list.need }) : "";
  }
  if (page.kind === "signature") {
    const caster = casterOf(state.planner);
    return t("Foot.Spells", { taken: signaturePicks(plan, caster, page.level).length, need: signatureRanks(caster, page.level).length });
  }
  if (page.kind === "spells") {
    const caster = casterOf(state.preview);
    const list = caster?.tradition ? levelOneLists(plan, caster).find(l => l.id === page.list) : null;
    return list ? t("Foot.Spells", { taken: list.picked.length, need: list.need }) : "";
  }
  if (page.kind === "review") {
    if (state.gearOpen) return t("Create.FinishReady");
    const open = state.issues.filter(issue => (issue.kind === "pending") && (issue.level <= 1)).length;
    if (open) return t("Foot.Review", { count: open });
    // The drone is created with the character only when nothing is open at the level it arrives at
    // (BuilderApp#bringDrone).
    const arrival = droneArrival(sheetPreview(state, page));
    const droneIssues = (arrival > 1) ? (state.plannerIssues ?? []) : state.issues;
    if ((arrival !== null) && droneIssues.some(issue => issue.open && (issue.level <= arrival) && issue.page?.startsWith("drone:"))) {
      return t("Create.ReadyDrone", { name: droneName(state) });
    }
    // The line for the planned levels stands for all that is open in them, and brings their number.
    const optional = state.issues.filter(issue => issue.open && (issue.level <= 1)).reduce((sum, issue) => sum + (issue.count ?? 1), 0);
    return optional ? pluralText("SF2E_BUILDER.Create.ReadyOptional", optional) : t("Create.Ready");
  }
  if (page.kind === "equipment") {
    if (state.gearView?.readOnly) return t("Gear.ReadOnly");
    const issue = state.issues.find(i => (i.step === "equipment") && (i.kind === "pending"))
      ?? state.issues.find(i => (i.step === "equipment") && (i.kind === "info"));
    return issue?.text ?? t("Gear.AllSpent");
  }
  if (page.kind === "languages") {
    const { value, max } = state.preview.system.build.languages;
    return t("Foot.Languages", { taken: value, allowed: max });
  }
  if (page.step === "levels") return "";
  const open = (state.info?.choices ?? []).filter(c => (c.step === page.step) && (c.status === "missing") && (`choice:${c.key}` !== page.id));
  if (open.length) return t("Foot.Open", { names: listText(open.map(c => c.itemName)) });
  return "";
}

/* -------------------------------------------- */
/*  Rail                                        */
/* -------------------------------------------- */

/**
 * The rail's steps, numbered, with their state and one line under the name. A step with something
 * left says what, in its own unit, wherever it sits ("2 skill picks left"); its summary ("10
 * trained") shows only once nothing is left. The marker and the line of such a step are gold.
 */
export function railContext(state, currentStep) {
  const steps = visibleSteps(state);
  const currentIndex = steps.findIndex(s => s.id === currentStep);
  const pending = pendingByStep(state);
  return steps.map((step, index) => {
    const open = pending.get(step.id) ?? [];
    let status = "future";
    if (index === currentIndex) status = "current";
    else if (open.length) status = "pending";
    // Levels 2–20 is optional: no check until every level is planned.
    else if (step.id === "levels") status = (plannedCount(state) === MAX_LEVEL - 1) ? "done" : "optional";
    // Buying is optional too: an empty cart shows the step's number, not a check, though the step
    // still counts as done in "N of N steps done" (stepDone), since nothing has to be bought.
    else if ((step.id === "equipment") && !state.plan.gear?.lines?.length) status = "optional";
    else if (stepDone(state, step.id)) status = "done";
    return {
      id: step.id,
      number: index + 1,
      label: t(`Steps.${step.id}`),
      status,
      ready: !!step.ready,
      disabled: !step.ready,
      // A locked step still opens, to show what was chosen there and where to change it
      // (lockedContext); the lock says first that nothing there is editable.
      locked: !!state.locked && !openWhenLocked(state, step.id),
      left: open.length > 0,
      line: open.length ? leftText(state, step.id, open) : stepSummary(state, step.id)
    };
  });
}

/**
 * What a step still needs, in its own unit, counted by the functions its pages use: the board's
 * open slots, `skillPicks`, the languages sf2e counts, the empty feat slots, `levelOneLists`.
 * Conflicts follow; what neither covers is counted as things to fix.
 * @param {object[]} open  The step's pending level-1 issues.
 */
function leftText(state, step, open) {
  const { plan, preview } = state;
  const plural = (key, count) => pluralText(`SF2E_BUILDER.Rail.${key}`, count);
  const parts = [];
  const conflicts = open.filter(issue => issue.conflict).length;
  if (step === "attributes") {
    const rows = boardContext(state).rows.filter(row => !row.optional);
    const boosts = rows.filter(row => row.kind === "boost").reduce((sum, row) => sum + Math.max(row.left, 0), 0);
    const flaws = rows.filter(row => row.kind === "flaw").reduce((sum, row) => sum + Math.max(row.left, 0), 0);
    if (boosts) parts.push(plural("Boosts", boosts));
    if (flaws) parts.push(plural("Flaws", flaws));
  } else if (step === "skills") {
    const picks = skillPicks(plan, preview);
    if (picks.allowed > picks.taken) parts.push(plural("SkillPicks", picks.allowed - picks.taken));
    const { value, max } = preview.system.build.languages;
    if (preview.ancestry && (max > value)) parts.push(plural("Languages", max - value));
  } else if (step === "feats") {
    // A feat the catalogue does not hold leaves its slot, or its bonus feat's place, open (validate).
    const known = uuid => state.catalogue.byUuid.has(uuid);
    const empty = slotsAt(preview, 1).filter(slot => !known(plan.levels?.[1]?.feats?.[slot.id])).length
      + (plan.levels?.[1]?.bonusFeats ?? []).filter(({ uuid }) => !known(uuid)).length;
    if (empty) parts.push(plural("Feats", empty));
  } else if (step === "spells") {
    const caster = casterOf(preview);
    const lists = caster?.tradition ? levelOneLists(plan, caster) : [];
    const left = lists.flatMap(list => list.prepared ? Object.values(list.prepared) : [list])
      .reduce((sum, { need, picked }) => sum + Math.max(need - picked.length, 0), 0);
    if (left) parts.push(plural("SpellsLeft", left));
  } else if (step === "equipment") {
    if ((gearBudget(plan, preview)?.left ?? 0) < 0) parts.push(t("Rail.Over"));
  } else if (step === "review") {
    parts.push(t("Rail.Name"));
  } else {
    // Ancestry, background and class: every open issue is a pick or a choice to make.
    const choices = open.length - conflicts;
    if (choices) parts.push(plural("Choices", choices));
  }
  if (conflicts) parts.push(plural("Conflicts", conflicts));
  if (!parts.length) parts.push(plural("Fix", open.length));
  return parts.join(" · ");
}

/**
 * Whether a level-1 step is done: nothing pending in it, and its main pick made. The steps after
 * the class need the whole origin (their pages read all four picks), Spells a tradition too, the
 * Drone nothing left on its pages, and Review every other counted step, since it is where the character is created. Buying is
 * optional, so Equipment counts once the origin is chosen and nothing in the cart blocks. Taking
 * Equipment out of the steps done while the cart is empty was weighed and left out for that
 * reason: the rail shows the empty cart as optional instead (railContext), and the count holds.
 */
export function stepDone(state, step, pending = pendingByStep(state)) {
  const { plan } = state;
  if (pending.get(step)?.length) return false;
  if (step === "ancestry") return !!(plan.ancestry && plan.heritage);
  if (step === "background") return !!plan.background;
  if (step === "class") return !!plan.class;
  if (step === "drone") return !droneOpen(state);
  // Without a tradition (the Mystic's connection unanswered) no spell list exists to fill yet.
  if ((step === "spells") && !casterOf(state.preview)?.tradition) return false;
  if (AFTER_ORIGIN.includes(step)) return ["ancestry", "heritage", "background", "class"].every(type => plan[type]);
  if (step === "review") return countedSteps(state).every(other => (other === "review") || stepDone(state, other, pending));
  return false;
}

/** How many of the steps "To finish level 1" counts are done. */
export function stepProgress(state) {
  const pending = pendingByStep(state);
  const steps = countedSteps(state);
  return { done: steps.filter(step => stepDone(state, step, pending)).length, total: steps.length };
}

/** The steps "To finish level 1" counts: the rail's, less the optional level plan. */
function countedSteps(state) {
  return visibleSteps(state).map(step => step.id).filter(id => id !== "levels");
}

/**
 * The page an issue sends the player to. Validators name a page within their step ("skills", a
 * slot id, a spell list) or a whole page id; an issue without one goes to its step's first page.
 */
export function issuePage(state, issue, pages = pageList(state)) {
  const ids = new Set(pages.map(page => page.id));
  const within = { skills: "skills", feats: "feat", spells: "spells" }[issue.step];
  const candidates = [
    issue.page,
    (within && issue.page) ? `${within}:${issue.page}` : null,
    { attributes: "board:attributes", equipment: "equipment", review: "review" }[issue.step]
  ];
  return candidates.find(id => id && ids.has(id)) ?? pages.find(page => page.step === issue.step)?.id ?? null;
}

/**
 * Where the main button goes: the next page, or back to the level's overview while it has open
 * choices. The label and the click both read it, so they cannot disagree.
 *
 * Only on the last page of a level above 1: its skill increases and boosts live on the overview,
 * which comes first, so a player going forward would never meet them again. The overview rather
 * than the open page itself, because increases and boosts have no page of their own and one
 * target is predictable; the overview stays first because it opens the level and says what it
 * asks; and the button is not disabled instead, because planning levels out of order is allowed.
 * Level 1 is left alone: the rail already shows its steps' open choices.
 * @returns {{page: object|undefined, open: number}}  `open` is 0 for the plain next page.
 */
export function nextPage(state, page, pages) {
  const next = pages[pages.indexOf(page) + 1];
  if (!(page.level > 1) || (page.kind === "level") || (next?.level === page.level)) return { page: next, open: 0 };
  // An issue of the current page is answered here, not on the overview. Validators name it by the
  // whole id (`choice:…`, `drone:3`), by what follows the kind (a slot id, `rank1@3`), or by the
  // kind alone ("companion", for `companion:3`).
  const own = issue => issue.page
    && ((page.id === issue.page) || page.id.endsWith(`:${issue.page}`) || page.id.startsWith(`${issue.page}:`));
  const open = issuesAt(state, page.level).filter(issue => !own(issue)).length;
  if (!open) return { page: next, open: 0 };
  return { page: pages.find(p => p.id === `level:${page.level}`), open };
}

/**
 * The steps a created character still opens: Equipment, read-only, to see what was bought; the
 * drone, whose pages stay editable until the drone reaches their level; the level plan; and Review
 * while its equipment is still to be written.
 */
export function openWhenLocked(state, stepId) {
  if (state.locked !== "Created") return false;
  return (stepId === "equipment") || (stepId === "drone") || (stepId === "levels") || ((stepId === "review") && !!state.gearOpen);
}

/** The Review summary, as the Review page and a created character's locked steps read it. */
function reviewOf(state, page) {
  return reviewContext(state, visibleSteps(state).map(step => step.id), step => !state.locked || openWhenLocked(state, step), sheetPreview(state, page));
}

/**
 * What a locked step shows: why it is locked, the sheet tab that changes it, and what was chosen in
 * it, on Review's own cards. Weighed and dropped: the step's real page, disabled (every page kind
 * would need a read-only mode, and 400 disabled feats answer "what did I pick" worse than one
 * line); and sending the click to Review (locked too once the equipment is written, and the rail
 * would mark a step nobody clicked). Why there is no way to unlock level 1: BuilderApp#load.
 */
export function lockedContext(state, page) {
  const tab = key => game.i18n.localize(SHEET_TABS[key]);
  let where = null;
  // The sheet keeps the languages of the Skills step on another tab than its skills. Review has no
  // tab of its own: it sums up the other steps.
  if (page.step === "skills") where = t("Locked.Created.WhereSkills", { tab: tab("skills"), languages: tab("ancestry") });
  else if (page.step in SHEET_TABS) where = t("Locked.Created.Where", { tab: tab(page.step) });
  return {
    title: t(`Locked.${state.locked}.Title`),
    text: t(`Locked.${state.locked}.Text`),
    where,
    cards: lockedCards(state, reviewOf(state, page), page.step)
  };
}

/** How many things the Drone step still asks: warnings, since nothing waits for the drone (validate). */
function droneOpen(state) {
  return state.issues.filter(issue => (issue.step === "drone") && (issue.kind === "warning")).length;
}

/** Each step's pending level-1 issues. */
function pendingByStep(state) {
  const byStep = new Map();
  for (const issue of state.issues) {
    if ((issue.kind !== "pending") || (issue.level > 1)) continue;
    byStep.set(issue.step, [...(byStep.get(issue.step) ?? []), issue]);
  }
  return byStep;
}

function stepSummary(state, step) {
  const { plan, catalogue } = state;
  const name = uuid => catalogue.byUuid.get(uuid)?.name;
  const answers = (state.info?.choices ?? [])
    .filter(c => (c.step === step) && (c.status === "ok") && !c.preset && c.label)
    .map(c => c.label);
  if (step === "ancestry") return [name(plan.ancestry), name(plan.heritage), ...answers].filter(Boolean).join(" · ");
  if (step === "background") return [name(plan.background), ...answers].filter(Boolean).join(" · ");
  if (step === "class") return [name(plan.class), ...answers].filter(Boolean).join(" · ");
  if (step === "drone") {
    const open = droneOpen(state);
    if (open) return pluralText("SF2E_BUILDER.Rail.Choices", open);
    const chassis = catalogue.drones.bySlug.get(droneData(plan)?.chassis);
    return chassis ? `${droneName(state)} · ${chassis.name}` : "";
  }
  if (step === "attributes") {
    const key = state.preview.system.details.keyability?.value;
    return (key && state.preview.class) ? `${key.toUpperCase()} ${signed(state.preview.abilities[key].mod)}` : "";
  }
  if (step === "skills") {
    const picks = skillPicks(plan, state.preview);
    return (picks.taken || plan.languages.length) ? t("Rail.Skills", { count: picks.sources.size + picks.taken }) : "";
  }
  if (step === "feats") return Object.values(plan.levels?.[1]?.feats ?? {}).map(name).filter(Boolean).join(" · ");
  if (step === "spells") {
    const spells = plan.levels?.[1]?.spells;
    const cantrips = spells?.cantrips?.length ?? 0;
    const ranked = spells?.ranks?.[1]?.length ?? 0;
    return (cantrips || ranked) ? t("Rail.Spells", { cantrips, spells: ranked }) : "";
  }
  if (step === "equipment") {
    const gear = previewInfo(state.preview)?.gear;
    if (!plan.gear?.lines?.length) return t("Rail.GearOptional", { credits: creditsText(startingWealth(startLevelOf(plan)).credits) });
    if (!gear) return "";
    const items = gear.lines.reduce((sum, line, index) => sum + (plan.gear.lines[index]?.qty ?? 0), 0);
    return pluralText("SF2E_BUILDER.Rail.Gear", items, { credits: creditsText(gearBudget(plan, state.preview).left) });
  }
  if (step === "levels") return state.planner ? t("Rail.Levels", { count: plannedCount(state) }) : "";
  return "";
}

/* -------------------------------------------- */
/*  Live sheet                                  */
/* -------------------------------------------- */

/** The preview whose numbers a page shows: its level's, the start level's on Equipment and Review, else level 1's. */
export function sheetPreview(state, page) {
  // A level of the plan shows that level's numbers and what is open at it.
  const atLevel = (page?.step === "levels") ? page.level : null;
  // Equipment and Review show the character as it will be created: at its start level.
  return (atLevel && (state.levelView?.level === atLevel)) ? state.levelView.after
    : (["equipment", "review"].includes(page?.step) && state.startView) ? state.startView : state.preview;
}

/**
 * The right panel: the preview's numbers, the coach, and what is left for level 1.
 *
 * The three tiles are always HP, AC and Perception, and the three saves and the class DC sit in a
 * list under the attributes, so a number keeps its meaning from one render to the next. Weighed
 * and dropped: a third tile that shows the best save (it switched from Fort to Ref with nothing
 * said, and no save is the one everybody needs); six tiles (at the panel's 316px each would be too
 * narrow for its number); dropping the number count (a recorded design decision, and the fault
 * was only its missing end). The subtitle names the level the numbers are for, as the drone's does,
 * because the header's LVL stays the level the character is created at or has.
 * @param {Set<string>} [newSteps]  Steps that appeared since the window opened and were not opened yet.
 */
export function sheetContext(state, page, name, newSteps) {
  const { plan, catalogue } = state;
  const atLevel = (page?.step === "levels") ? page.level : null;
  const preview = sheetPreview(state, page);
  const issues = atLevel ? (state.plannerIssues ?? []).filter(issue => issue.level === atLevel) : state.issues;
  const cls = catalogue.byUuid.get(plan.class);
  const classAnswer = (state.info?.choices ?? []).find(c => (c.step === "class") && (c.status === "ok") && !c.preset && c.label)?.label;
  const level = atLevel ?? ((preview === state.startView) ? startLevelOf(plan) : 1);
  const subtitle = [
    catalogue.byUuid.get(plan.ancestry)?.name,
    catalogue.byUuid.get(plan.background)?.name,
    cls ? (classAnswer ? `${cls.name} (${classAnswer})` : cls.name) : null,
    t("Drone.Sheet.Level", { level })
  ].filter(Boolean).join(" · ");

  const classDC = preview.classDC?.dc?.value;
  const spells = spellNumbers(preview);
  const key = cls ? preview.system.details.keyability?.value : null;

  return {
    name,
    subtitle,
    tiles: [
      { label: t("Sheet.Hp"), value: preview.hitPoints?.max ?? 0 },
      { label: t("Sheet.Ac"), value: preview.armorClass?.value ?? 0 },
      { label: t("Drone.Sheet.Perception"), value: signed(preview.perception?.mod ?? 0) }
    ],
    stats: [
      { label: t("Drone.Sheet.Saves"), value: ["fortitude", "reflex", "will"]
        .map(save => `${game.i18n.localize(CONFIG.PF2E.saves[save])} ${signed(preview.saves?.[save]?.mod ?? 0)}`).join(" · ") },
      ...(classDC ? [{ label: t("Levels.ClassDC"), value: classDC }] : []),
      ...(spells ? [{ label: t("Levels.SpellDC"), value: spells.dc }, { label: t("Levels.SpellAttack"), value: signed(spells.attack) }] : [])
    ],
    attributes: ATTRIBUTES.map(attribute => ({
      label: attribute.toUpperCase(),
      value: signed(preview.abilities?.[attribute]?.mod ?? 0),
      key: attribute === key
    })),
    key: key ? t("Sheet.Key", { attribute: key.toUpperCase() }) : null,
    gear: ["equipment", "review"].includes(page?.step) ? gearSheet(state, preview) : null,
    undo: state.undo ? { text: t("Undo.Text", { step: t(`Page.${state.undo.origin}.Name`).toLowerCase(), losses: listText(state.undo.losses) }) } : null,
    coach: [...(state.notice ? [state.notice] : []), ...(COACHES[page?.step]?.hints(state) ?? [])],
    finishLabel: t("Sheet.ToFinish", { level: atLevel ?? 1 }),
    finish: atLevel ? levelChecklist(state, atLevel, issues) : finishChecklist(state, newSteps ?? new Set())
  };
}

/**
 * "To finish level 1": the steps done out of the steps counted, the open items under their step in
 * rail order, conflicts first, then the warnings, and the finished steps in a folded group. Every
 * item names the page that resolves it and, where one control does, that control.
 */
function finishChecklist(state, newSteps) {
  const pages = pageList(state);
  const pending = pendingByStep(state);
  const steps = countedSteps(state);
  // The skill rows point back at their conflict's text (aria-describedby).
  const describes = { "data-skill": "skill", "data-lore": "lore" };
  const item = issue => ({
    text: issue.text,
    conflict: !!issue.conflict,
    page: issuePage(state, issue, pages),
    target: issue.target ?? null,
    id: (issue.conflict && describes[issue.target?.attr]) ? `finish-${describes[issue.target.attr]}-${issue.target.value}` : null
  });
  const groups = steps.filter(step => pending.get(step)?.length).map(step => ({
    label: t(`Steps.${step}`),
    isNew: newSteps.has(step),
    items: pending.get(step).map(item).sort((a, b) => Number(b.conflict) - Number(a.conflict))
  }));
  groups.push(...warningGroups(state.issues.filter(issue => issue.level <= 1), item));
  const done = steps.filter(step => stepDone(state, step, pending))
    .map(step => ({ label: t(`Steps.${step}`), text: stepSummary(state, step) }));
  return {
    progress: {
      text: t("Sheet.Progress", { done: done.length, total: steps.length }),
      width: Math.round((100 * done.length) / Math.max(steps.length, 1))
    },
    groups,
    done
  };
}

/**
 * The list's last groups: the choices the player may leave open, then what the rules don't allow and
 * the GM may. Apart from the steps' groups, and in no count, because nothing in them has to be done.
 * @returns {object[]}  Up to two groups.
 */
function warningGroups(issues, item) {
  const items = open => issues.filter(issue => (issue.kind === "warning") && (!!issue.open === open))
    .map(issue => ({ ...item(issue), warning: true }));
  return [
    { label: t("Sheet.Optional"), note: t("Sheet.OptionalNote"), items: items(true) },
    { label: t("Sheet.Warnings"), note: t("Sheet.WarningsNote"), items: items(false) }
  ].filter(group => group.items.length);
}

/**
 * Where an issue of a level above 1 sends the player: the page of that level the validator names, as
 * a whole id (`choice:…`, `drone:3`), a slot or a spell list, or by its kind (`companion`). Boosts
 * and increases have no page of their own, so theirs is the overview, with the section to point at.
 */
function levelIssuePage(level, issue, ids) {
  const page = [issue.page, `feat:${issue.page}`, `spells:${issue.page}`, `${issue.page}:${level}`].find(id => ids.has(id));
  if (page) return { page, target: issue.target ?? null };
  return { page: `level:${level}`, target: issue.page ? { attr: "data-section", value: issue.page } : null };
}

/** A level of the plan: what is open at it, each item leading to the page that resolves it, and what it holds. */
function levelChecklist(state, level, issues) {
  const pending = issues.filter(issue => issue.kind === "pending");
  const ids = new Set(levelPages(state, level).map(page => page.id));
  const item = issue => ({ text: issue.text, conflict: !!issue.conflict, ...levelIssuePage(level, issue, ids) });
  return {
    count: pending.length,
    groups: [...(pending.length ? [{ label: null, items: pending.map(item) }] : []), ...warningGroups(issues, item)],
    done: chosenAt(state, level).filter(Boolean).map(text => ({ label: null, text }))
  };
}

/** Credits left and Bulk, for the right panel on the Equipment and Review steps. */
function gearSheet(state, preview) {
  const budget = gearBudget(state.plan, preview);
  const bulk = preview.inventory?.bulk;
  if (!budget || !bulk) return null;
  const left = budget.left;
  return {
    credits: creditsText(left),
    over: left < 0,
    bulk: t("Sheet.Bulk", { bulk: bulk.value.toString(), encumbered: bulk.encumberedAfter }),
    encumbered: bulk.isEncumbered
  };
}


/* -------------------------------------------- */

function signed(value) {
  return (value >= 0) ? `+${value}` : `${value}`;
}

export function sameValue(a, b) {
  if ((typeof a === "object") && (typeof b === "object") && a && b) return foundry.utils.equals(a, b);
  return a === b;
}

function isItemUuid(value) {
  if (typeof value !== "string") return false;
  const parsed = foundry.utils.parseUuid(value);
  return (parsed?.type === "Item") && !!parsed.collection && !parsed.embedded?.length;
}
