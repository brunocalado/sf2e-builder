/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Validators for the build rules sf2e leaves to its UI. Each is written for one rule; sf2e 1.7.2
 * enforces none of them in its data (CharacterPF2e prepares whatever the source holds).
 *
 * An issue: { step, level, kind: "pending"|"warning"|"info", text, page?, open?, conflict?, target? }.
 * "pending" is a choice not made, or one that can't be written as it is: it blocks finishing the
 * level. "warning" is a choice the rules don't allow, which only the table can settle: it is listed
 * where the player looks for what is left, and never stops the creation or a level-up. `open` marks
 * the warnings that are the player's own: a choice left open, or one to make again, which no GM has to
 * settle. They are listed apart from the GM's. `page` names the page of the step it belongs to when the
 * step has several. `conflict` marks a pick another source already gives, which the player must undo rather
 * than complete; `target` is the one control that resolves the issue, as an attribute and its value
 * on the page (`{ attr: "data-skill", value: "thievery" }`). Issues live in memory only.
 */

import { previewInfo } from "./preview.js";
import { skillPicks, fixedLores, languagePicks, trainingPicks, unruledTraining } from "./skills.js";
import { slotsAt, fitsSlot, slotLabel, bonusSlot } from "./feat-slots.js";
import { casterOf, levelOneLists, laterLists, knownBefore, repertoireAt, signatureRanks, spellFits } from "./spellcasting.js";
import { arrivalIn, attributeModifiers, checkPrerequisites } from "./prerequisites.js";
import { gearBudget, isPermanent, levelCap } from "../gear/wealth.js";
import { companionCards, companionEntry } from "./companions.js";
import { droneArrival, droneCards, droneProblems, droneUnmet, plannedDroneFeats } from "./drone.js";
import { BOOST_SETS, boostSlot, boostsTaken, gradualBoosts } from "./boosts.js";
import { actorExtras, extraFeats, extraFeatSlot, extraPicks, extrasAt, increasesAt } from "./extra-slots.js";
import { trainedAt } from "./ranks.js";
import { FEAT_GEAR, LORE_FEATS, LORE_INCREASE_LEVELS, MAX_LEVEL, PET_ABILITIES, SHEET_REMINDERS } from "../constants.js";
import { creditsText, languageLabel, listText, pluralText, skillLabel } from "../helpers.js";

const ATTRIBUTES = ["str", "dex", "con", "int", "wis", "cha"];

/**
 * Every issue of a plan, judged against its preview.
 * @param {object} plan
 * @param {Actor} preview     From buildPreview(plan, { level }); issues reach up to its level.
 * @param {Catalogue} catalogue
 * @param {object} [options]
 * @param {number} [options.droneLevel]  The level the character's drone stands at, 0 for none.
 * @param {number} [options.reached]     The level the character stands at: what the levels up to it
 *   left open is the sheet's, so `laterTraining` and `signatureSpells` ask nothing there.
 * @returns {{step: string, level: number, kind: "pending"|"warning"|"info", text: string}[]}
 */
export function validate(plan, preview, catalogue, { droneLevel = 0, reached = 0 } = {}) {
  return [
    ...missingOrigin(plan, preview),
    ...unansweredChoices(preview),
    ...attributeBoosts(plan, preview),
    ...levelOneSkills(plan, preview),
    ...levelOneLanguages(preview),
    ...skillIncreases(plan, preview),
    ...laterTraining(plan, preview, reached),
    ...featSlots(plan, preview, catalogue),
    ...featLevels(plan, preview, catalogue),
    ...featPrerequisites(plan, preview, catalogue),
    ...levelOneSpells(plan, preview, catalogue),
    ...laterSpells(plan, preview, catalogue),
    ...signatureSpells(plan, preview, catalogue, reached),
    ...companions(plan, preview, catalogue),
    ...drone(plan, preview, catalogue, droneLevel),
    ...sheetReminders(plan, preview, catalogue),
    ...startingGear(plan, preview)
  ];
}

const t = (key, data) => game.i18n.format(`SF2E_BUILDER.Validate.${key}`, data);
/** A string with a count, in the form the count asks for. */
const n = (key, count, data) => pluralText(`SF2E_BUILDER.Validate.${key}`, count, data);

/**
 * Ancestry, heritage, background and class are all needed before anything else counts. One the
 * plan names but the preview lacks was in a pack since deleted: it is asked for again.
 */
function missingOrigin(plan, preview) {
  return ["ancestry", "heritage", "background", "class"]
    .filter(type => !plan[type] || !preview[type])
    .map(type => ({
      step: (type === "heritage") ? "ancestry" : type,
      level: 1,
      kind: "pending",
      text: t(`Missing.${type}`),
      page: `pick:${type}`
    }));
}

/** A ChoiceSet without an answer, or with one it no longer offers, would open the system's prompt. */
function unansweredChoices(preview) {
  const issues = [];
  for (const choice of previewInfo(preview)?.choices ?? []) {
    // A choice above level 1 is asked in the level plan.
    const step = (choice.level > 1) ? "levels" : choice.step;
    const page = `choice:${choice.key}`;
    if (choice.status === "missing") {
      issues.push({ step, level: choice.level, kind: "pending", text: t("Choice.Missing", { item: choice.itemName }), page });
    } else if (choice.status === "invalid") {
      issues.push({ step, level: choice.level, kind: "pending", text: t("Choice.Invalid", { item: choice.itemName }), page });
    }
  }
  return issues;
}

/**
 * Every boost in one set goes to a different attribute, every boost a level opens is picked (four
 * at a boost level, one a level with Gradual Attribute Boosts), and no attribute modifier is above
 * +4 at level 1.
 */
function attributeBoosts(plan, preview) {
  const issues = [];
  // A level-1 issue names the board row that resolves it (`data-row`).
  const pending = (level, text, row, conflict) => issues.push({
    step: (level > 1) ? "levels" : "attributes", level, kind: "pending", text, page: (level > 1) ? "boosts" : undefined,
    ...((row && (level === 1)) ? { target: { attr: "data-row", value: row } } : {}),
    ...(conflict ? { conflict: true } : {})
  });
  const label = attribute => game.i18n.localize(CONFIG.PF2E.abilities[attribute]);

  // Free slots still empty on the ancestry and background, and an unpicked key attribute
  const ancestry = preview.ancestry;
  if (ancestry) {
    const alternate = ancestry.system.alternateAncestryBoosts;
    const open = alternate
      ? Math.max(2 - alternate.length, 0)
      : Object.values(ancestry.system.boosts).filter(slot => (slot.value.length > 1) && !slot.selected).length;
    if (open) pending(1, n("Boosts.Open", open, { source: ancestry.name }), "ancestry");
    // Alternate boosts drop the ancestry's flaws, the free ones with them.
    const openFlaws = alternate ? 0 : Object.values(ancestry.system.flaws).filter(slot => (slot.value.length > 1) && !slot.selected).length;
    if (openFlaws) pending(1, n("Boosts.OpenFlaw", openFlaws, { source: ancestry.name }), "ancestryFlaw");
  }
  const background = preview.background;
  if (background) {
    const open = Object.values(background.system.boosts).filter(slot => (slot.value.length > 1) && !slot.selected).length;
    if (open) pending(1, n("Boosts.Open", open, { source: background.name }), "background");
  }
  const keyAbility = preview.class?.system.keyAbility;
  if (keyAbility && (keyAbility.value.length > 1) && !keyAbility.selected) {
    pending(1, t("Boosts.Key", { source: preview.class.name }), "class");
  }

  // Repeats inside one set. The prepared ancestry and background sets include the slots that
  // offer a single attribute, which the system selects by itself.
  const { boosts } = preview.system.build.attributes;
  const sets = [
    { level: 1, name: ancestry?.name, list: boosts.ancestry, row: "ancestry" },
    { level: 1, name: background?.name, list: boosts.background, row: "background" },
    { level: 1, name: t("Boosts.LevelSet", { level: 1 }), list: plan.boosts?.levels?.[1] ?? [], row: "level1" }
  ];
  for (const { level, name, list, row } of sets) {
    const repeated = [...new Set(list.filter((attribute, index) => list.indexOf(attribute) !== index))];
    for (const attribute of repeated) pending(level, t("Boosts.Repeated", { attribute: label(attribute), set: name }), row, true);
  }
  // A later set's repeat belongs to the level that took the second boost (with Gradual Attribute
  // Boosts the set of 5 spans levels 2 to 5).
  const gradual = gradualBoosts();
  for (const at of BOOST_SETS) {
    const taken = boostsTaken(plan, at, MAX_LEVEL, gradual);
    const name = gradual ? t("Boosts.GradualSet", { from: at - 3, to: at }) : t("Boosts.LevelSet", { level: at });
    const seen = new Set();
    const reported = new Set();
    for (const { attribute, level } of taken) {
      if (!seen.has(attribute)) seen.add(attribute);
      else if (!reported.has(attribute)) {
        reported.add(attribute);
        pending(level, t("Boosts.Repeated", { attribute: label(attribute), set: name }), null, true);
      }
    }
  }

  // The boosts of every level the preview has reached: four at level 1, and at each later level
  // the boosts its slot opens
  if (preview.level >= 1) {
    const count = (plan.boosts?.levels?.[1] ?? []).length;
    if (count !== 4) pending(1, n("Boosts.Count", count, { level: 1 }), "level1");
  }
  for (let level = 2; level <= preview.level; level++) {
    const slot = boostSlot(level, gradual);
    if (!slot) continue;
    const list = plan.boosts?.levels?.[slot.set] ?? [];
    if (slot.index !== null) {
      if (!list[slot.index]) pending(level, t("Boosts.GradualOpen", { level }));
      continue;
    }
    const count = list.filter(Boolean).length;
    if (count !== 4) pending(level, n("Boosts.Count", count, { level }));
  }

  // +4 at most at level 1, derived as CharacterPF2e#prepareBuildData derives it
  for (const [attribute, mod] of Object.entries(attributeModifiers(plan, preview, 1))) {
    if (mod > 4) pending(1, t("Boosts.Cap", { attribute: label(attribute), mod }));
  }
  return issues;
}

/**
 * The class's "plus N skills", the level-1 Intelligence modifier and one more per overlap are free
 * trained picks; none may train what is trained already. The system stores the count and consumes
 * none of it.
 */
function levelOneSkills(plan, preview) {
  if (!preview.class) return [];
  const issues = [];
  const pending = (text, extra) => issues.push({ step: "skills", level: 1, kind: "pending", text, page: "skills", ...extra });
  const picks = skillPicks(plan, preview);
  if (picks.taken > picks.allowed) pending(n("Skills.TooMany", picks.taken - picks.allowed));
  else if (picks.taken < picks.allowed) pending(n("Skills.Open", picks.allowed - picks.taken));
  issues.push(...limitedTraining(picks).map(text => ({ step: "skills", level: 1, kind: "warning", text, page: "skills" })));
  // A pick something else trains (Android Lore after Thievery was picked) is a conflict to undo.
  for (const slug of picks.skills) {
    const names = picks.sources.get(slug);
    if (names) {
      pending(t("Skills.Duplicate", { skill: preview.skills[slug]?.label ?? slug, source: names[0] }),
        { conflict: true, target: { attr: "data-skill", value: slug } });
    }
  }
  const lores = fixedLores(preview).map(name => name.toLowerCase());
  picks.lores.forEach((name, index) => {
    if (!lores.includes(name.toLowerCase())) return;
    pending(t("Skills.Duplicate", { skill: name, source: preview.background.name }),
      { conflict: true, target: { attr: "data-lore", value: String(index) } });
  });
  return issues;
}

/** The feats whose replacement skill comes from a list (Magic Collate Ball), when no pick is on it. */
function limitedTraining({ limits, allowed, taken, skills, isKnown }) {
  if (taken < allowed) return [];
  return limits
    .filter(limit => !limit.skills.some(slug => skills.includes(slug)) && !limit.skills.every(isKnown))
    .map(limit => t("Training.Limited", { feat: limit.feat, skills: listText(limit.skills.map(skillLabel), "disjunction") }));
}

/** The languages the ancestry and Intelligence allow, as sf2e counts them in `build.languages`. */
function levelOneLanguages(preview) {
  if (!preview.ancestry) return [];
  const { value, max } = preview.system.build.languages;
  const issue = text => [{ step: "skills", level: 1, kind: "pending", text, page: "languages" }];
  if (value > max) return issue(n("Languages.TooMany", value - max));
  if (value < max) return issue(n("Languages.Open", max - value));
  return [];
}

/**
 * Skill increases follow the class's schedule and its features' extras, and a rank stays within its level's cap:
 * expert from 3, master from 7, legendary from 15.
 */
function skillIncreases(plan, preview) {
  const cls = preview.class;
  if (!cls) return [];
  const issues = [];
  const schedule = cls.system.skillIncreaseLevels?.value ?? [];
  const ranks = { ...(previewInfo(preview)?.levelOneRanks ?? {}) };
  const cap = level => (level >= 15) ? 4 : (level >= 7) ? 3 : (level >= 3) ? 2 : 1;
  const features = actorExtras(preview);

  for (let level = 2; level <= preview.level; level++) {
    const increases = plan.levels?.[level]?.increases ?? [];
    const due = schedule.filter(at => at === level).length;
    if (increases.length < due) {
      issues.push({ step: "levels", level, kind: "pending", page: "increases", text: n("Increases.Open", due - increases.length, { level }) });
    } else if (increases.length > due) {
      issues.push({ step: "levels", level, kind: "pending", page: "increases", text: n("Increases.TooMany", increases.length - due, { level }) });
    }
    // A class feature's extra increase (extra-slots.js): one, to one of its skills.
    for (const { key, skills } of extrasAt(features, level)) {
      const picked = extraPicks(plan, key, level).increase;
      const name = game.i18n.localize(`SF2E_BUILDER.Levels.ExtraIncrease.${key}`);
      const page = `increases:${key}`;
      if (!picked) issues.push({ step: "levels", level, kind: "pending", page, text: t("Increases.ExtraOpen", { increase: name, level }) });
      else if (!skills.includes(picked)) {
        const names = skills.map(slug => preview.skills[slug]?.label ?? slug);
        issues.push({ step: "levels", level, kind: "pending", page, text: t("Increases.ExtraMisfit", { increase: name, level, skills: listText(names, "disjunction") }) });
      }
    }
    for (const slug of trainedAt(plan, level)) ranks[slug] = Math.max(ranks[slug] ?? 0, 1);
    for (const slug of increasesAt(plan, level, features)) {
      ranks[slug] = (ranks[slug] ?? 0) + 1;
      if (ranks[slug] > cap(level)) {
        const skill = preview.skills[slug]?.label ?? slug;
        issues.push({ step: "levels", level, kind: "pending", page: "increases", text: t("Increases.Cap", { skill, level }) });
      }
    }
  }
  return issues;
}

/**
 * The trained skills, Lores and languages the levels above 1 give (skills.js): as many picks as each
 * gives, and none known without it. Warnings, because a GM may allow otherwise (one left open is the
 * player's own), and nothing at a level the character has reached.
 */
function laterTraining(plan, preview, reached) {
  const issues = [];
  const { sluggify } = game.pf2e.system;
  for (let level = Math.max(reached + 1, 2); level <= preview.level; level++) {
    const warn = (page, text, extra) => issues.push({ step: "levels", level, kind: "warning", page, text, ...extra });
    const count = (page, key, taken, allowed) => {
      if (taken < allowed) warn(page, n(`${key}.Open`, allowed - taken, { level }), { open: true });
      else if (taken > allowed) warn(page, n(`${key}.TooMany`, taken - allowed, { level }));
    };
    const training = trainingPicks(plan, preview, level);
    count("training", "Training", training.taken, training.allowed);
    for (const text of limitedTraining(training)) warn("training", text);
    const names = [...training.skills.map(slug => [slug, skillLabel(slug)]), ...training.lores.map(name => [sluggify(name), name])];
    for (const [slug, skill] of names) if (training.isKnown(slug)) warn("training", t("Training.Duplicate", { skill, level }));
    const { languages, known, allowed } = languagePicks(plan, preview, level);
    count("languages", "LevelLanguages", languages.length, allowed);
    for (const slug of languages) {
      if (known.has(slug)) warn("languages", t("LevelLanguages.Duplicate", { language: languageLabel(slug), level }));
    }
  }
  return issues;
}

/**
 * Every slot the class schedule gives up to the preview's level holds a feat that fits it, and no
 * feat sits in a slot the build does not have (a class feat kept after switching to a class
 * without one at level 1). Levels above 1 belong to the level plan.
 *
 * A feat the catalogue does not hold (its pack or world Item gone, or hidden from the user) leaves
 * its slot open, a bonus feat's place included: the preview leaves it out, and the slot asks for a
 * choice again rather than calling a feat nobody can see a misfit.
 */
function featSlots(plan, preview, catalogue) {
  if (!preview.class) return [];
  const issues = [];
  const features = actorExtras(preview);
  for (let level = 1; level <= preview.level; level++) {
    const step = (level > 1) ? "levels" : "feats";
    const pending = (text, slot) => issues.push({ step, level, kind: "pending", text, page: slot });
    const planned = plan.levels?.[level]?.feats ?? {};
    const slots = slotsAt(preview, level);
    for (const slot of slots) {
      const uuid = planned[slot.id];
      const entry = catalogue.byUuid.get(uuid);
      if (!entry) pending(t("Feats.Open", { slot: slotLabel(slot), level }), slot.id);
      else if (!fitsSlot(entry, slot)) pending(t("Feats.Misfit", { feat: entry.name, slot: slotLabel(slot) }), slot.id);
    }
    for (const [id, uuid] of Object.entries(planned)) {
      if (!slots.some(slot => slot.id === id)) pending(t("Feats.NoSlot", { feat: catalogue.byUuid.get(uuid)?.name ?? uuid, level }), id);
    }
    // A class feature's extra feat is a slot like the class's own, which sf2e does not build.
    for (const { key } of extrasAt(features, level)) {
      const slot = extraFeatSlot(key, level);
      const entry = catalogue.byUuid.get(extraPicks(plan, key, level).feat);
      if (!entry) pending(t("Feats.Open", { slot: slotLabel(slot), level }), slot.id);
      else if (!fitsSlot(entry, slot)) pending(t("Feats.Misfit", { feat: entry.name, slot: slotLabel(slot) }), slot.id);
    }
    (plan.levels?.[level]?.bonusFeats ?? []).forEach(({ uuid }, index) => {
      const slot = bonusSlot(level, index);
      if (!catalogue.byUuid.has(uuid)) pending(t("Feats.Open", { slot: slotLabel(slot), level }), slot.id);
    });
  }
  return issues;
}

/**
 * The feats of a plan's slots and of its extra slots up to a level, as `[level, slot id, uuid]`.
 * Bonus feats are not among them: their prerequisites and level are the GM's call already, since a
 * GM grants one precisely to override the rules, so there is nothing left to check with the GM. A
 * bonus feat's page and its row show the ✓ / ✗ / ? marks, and only an unanswered ChoiceSet of it
 * (which would open sf2e's prompt) stops a level.
 */
function slottedFeats(plan, preview) {
  const feats = [];
  for (const [at, data] of Object.entries(plan.levels ?? {})) {
    const level = Number(at);
    if (level > preview.level) continue;
    for (const [slot, uuid] of Object.entries(data.feats ?? {})) feats.push([level, slot, uuid]);
  }
  for (const { level, slot, uuid } of extraFeats(plan, actorExtras(preview), preview.level)) feats.push([level, slot.id, uuid]);
  return feats;
}

/**
 * A planned feat whose prerequisite the plan does not meet at the level it is taken: a warning. It
 * blocked its level once, and the builder was deciding for the GM: tables waive prerequisites, sf2e
 * itself takes the feat, and the checker can misread one. A prerequisite it can't read is no
 * warning either.
 */
function featPrerequisites(plan, preview, catalogue) {
  const issues = [];
  for (const [level, slot, uuid] of slottedFeats(plan, preview)) {
    const entry = catalogue.byUuid.get(uuid);
    for (const result of checkPrerequisites(entry, plan, preview, level, null, slot).results) {
      if (result.state !== "unmet") continue;
      issues.push({
        step: (level > 1) ? "levels" : "feats", level, kind: "warning", page: slot,
        text: t("Feats.Unmet", { feat: entry.name, prerequisite: result.text, reason: result.reason })
      });
    }
  }
  return issues;
}

/** A slot takes a feat of its own level or lower; FeatGroup#insertFeat checks neither. */
function featLevels(plan, preview, catalogue) {
  const issues = [];
  for (const [level, slot, uuid] of slottedFeats(plan, preview)) {
    if (level === 1) continue;
    const feat = catalogue.byUuid.get(uuid);
    const featLevel = feat?.system?.level?.value ?? 0;
    if (featLevel > level) {
      issues.push({ step: "levels", level, kind: "pending", page: slot, text: t("Feats.Level", { feat: feat.name, featLevel, level }) });
    }
  }
  return issues;
}

/**
 * Each level-1 spell list holds as many spells as the class table gives, each of the caster's
 * tradition and of the list's rank; a prepared spell comes from the database. Nothing in the
 * system counts these: its spellcasting entry takes any spell.
 */
function levelOneSpells(plan, preview, catalogue) {
  const caster = casterOf(preview);
  if (!caster?.tradition) return [];
  const issues = [];
  const name = uuid => catalogue.byUuid.get(uuid)?.name ?? uuid;
  for (const list of levelOneLists(plan, caster)) {
    const pending = text => issues.push({ step: "spells", level: 1, kind: "pending", text, page: list.id });
    const counts = list.prepared ? Object.entries(list.prepared) : [[list.id, list]];
    for (const [id, { need, picked }] of counts) {
      const what = count => n(`Spells.List.${id}`, count);
      const [open, tooMany] = list.prepared ? ["Spells.PrepareOpen", "Spells.PrepareTooMany"] : ["Spells.Open", "Spells.TooMany"];
      const over = picked.length - need;
      if (over > 0) pending(n(tooMany, over, { list: what(over) }));
      else if (over < 0) pending(n(open, -over, { list: what(-over) }));
    }
    if (list.prepared) {
      const database = new Set(levelOneLists(plan, caster).flatMap(l => l.prepared ? [] : [...l.picked, ...l.granted]));
      for (const uuid of list.picked) {
        if (database.has(uuid)) continue;
        issues.push({ step: "spells", level: 1, kind: "pending", page: list.id, target: { attr: "data-uuid", value: uuid },
          text: t("Spells.NotInDatabase", { spell: name(uuid) }) });
      }
      continue;
    }
    for (const uuid of list.picked) {
      const target = { attr: "data-uuid", value: uuid };
      if (list.granted.includes(uuid)) {
        issues.push({ step: "spells", level: 1, kind: "pending", page: list.id, conflict: true, target,
          text: t("Spells.Duplicate", { spell: name(uuid), source: caster.source?.name ?? "" }) });
      } else if (!spellFits(catalogue.byUuid.get(uuid), caster.tradition, list.rank)) {
        issues.push({ step: "spells", level: 1, kind: "pending", page: list.id, target,
          text: t("Spells.Misfit", { spell: name(uuid), list: n(`Spells.List.${list.id}`, 2) }) });
      }
    }
  }
  return issues;
}

/**
 * What each level above 1 adds to the repertoire or database, up to the preview's level: as many
 * spells as the class table gives (two for the Technomancer's database), each of the tradition and
 * of the list's rank, none already known.
 */
function laterSpells(plan, preview, catalogue) {
  const caster = casterOf(preview);
  if (!caster?.tradition) return [];
  const issues = [];
  const name = uuid => catalogue.byUuid.get(uuid)?.name ?? uuid;
  for (let level = 2; level <= preview.level; level++) {
    const known = knownBefore(plan, caster, level);
    for (const list of laterLists(plan, caster, level)) {
      const pending = text => issues.push({ step: "levels", level, kind: "pending", text, page: `${list.id}@${level}` });
      const what = count => (list.rank ? n("Spells.List.rank", count, { rank: list.rank }) : n(`Spells.List.${list.id}`, count));
      const over = list.picked.length - list.need;
      if (over > 0) pending(n("Spells.TooManyAt", over, { list: what(over), level }));
      else if (over < 0) pending(n("Spells.OpenAt", -over, { list: what(-over), level }));
      for (const uuid of list.picked) {
        const entry = catalogue.byUuid.get(uuid);
        const rank = (list.rank !== null) ? list.rank : (entry?.system?.level?.value ?? 0);
        if (known.has(uuid) || list.granted.includes(uuid)) issues.push({ step: "levels", level, kind: "pending", page: `${list.id}@${level}`, conflict: true, text: t("Spells.Known", { spell: name(uuid) }) });
        else if (!spellFits(entry, caster.tradition, rank) || (list.maxRank && ((rank < 1) || (rank > list.maxRank)))) {
          pending(t("Spells.Misfit", { spell: name(uuid), list: what(2) }));
        }
      }
    }
  }
  return issues;
}

/**
 * A signature spell for each rank the repertoire reaches, still in the repertoire. A warning: the
 * character works without the mark, and the sheet can set it at any time. A level already on the sheet
 * asks nothing: its page is read-only, and a character made without the builder may have none.
 */
function signatureSpells(plan, preview, catalogue, reached) {
  const caster = casterOf(preview);
  if (!caster?.tradition) return [];
  const issues = [];
  for (let level = Math.max(reached, 1) + 1; level <= preview.level; level++) {
    for (const rank of signatureRanks(caster, level)) {
      const uuid = plan.levels?.[level]?.signature?.[rank];
      if (uuid && repertoireAt(plan, caster, level, rank).includes(uuid)) continue;
      const text = uuid
        ? t("Signature.Gone", { spell: catalogue.byUuid.get(uuid)?.name ?? uuid, rank })
        : t("Signature.Open", { rank });
      issues.push({ step: "levels", level, kind: "warning", open: true, page: "signature", text });
    }
  }
  return issues;
}

/**
 * A Familiar or Pet card has as many abilities as its feats give, and a pet takes pet abilities
 * only. A card the plan never filled (a Familiar planned before companions existed) reads as none.
 */
function companions(plan, preview, catalogue) {
  const issues = [];
  for (const card of companionCards(plan, catalogue)) {
    if (card.level > preview.level) continue;
    const picks = companionEntry(plan, card.level)?.abilities ?? [];
    const pending = text => issues.push({ step: "levels", level: card.level, kind: "pending", text, page: "companion" });
    const wrong = picks.map(uuid => catalogue.byUuid.get(uuid))
      .filter(entry => !entry || ((card.kind === "pet") && !PET_ABILITIES.includes(entry.system?.slug)));
    if (wrong.length) pending(t("Companion.NotPet", { abilities: listText(wrong.map(entry => entry?.name ?? "?")) }));
    if (picks.length !== card.count) pending(t(`Companion.Count.${card.kind}`, { taken: picks.length, need: card.count }));
  }
  return issues;
}

/**
 * Notes for what the rules leave to choose on the sheet (SHEET_REMINDERS) and for the skills sf2e
 * does not train by itself (UNRULED_TRAINING), at the level the feature
 * or feat arrives at: a class feature with the class, a feat with the slot it was planned in, a
 * granted one (General Training's feat) with what grants it, so the note follows the feat when it
 * moves or is removed. Never pending: nothing here blocks a level.
 */
function sheetReminders(plan, preview, catalogue) {
  const issues = [];
  const note = (slug, level) => issues.push({
    step: (level > 1) ? "levels" : "feats",
    level,
    kind: "info",
    reminder: slug,
    text: game.i18n.localize(`SF2E_BUILDER.Reminders.${slug}`)
  });
  const arrival = arrivalIn(preview);
  for (const feat of preview.itemTypes.feat) {
    if ((feat.slug !== ADDITIONAL_LORE) && SHEET_REMINDERS.includes(feat.slug)) note(feat.slug, arrival(feat));
  }
  loreReminders(preview, catalogue, arrival, note);
  for (const { feat, level, skills, any } of unruledTraining(plan, preview)) {
    issues.push({
      step: (level > 1) ? "levels" : "feats",
      level,
      kind: "info",
      reminder: feat.slug,
      text: game.i18n.format("SF2E_BUILDER.Reminders.Untrained", { feat: feat.name, skills: listText(skills.map(skillLabel), any ? "disjunction" : "conjunction") })
    });
  }
  return [...issues, ...gearReminders(plan, preview, catalogue)];
}

const ADDITIONAL_LORE = "additional-lore";

/**
 * Additional Lore, picked or given: its Lore is added on the sheet, and raised there at 3rd, 7th and
 * 15th level from the level it is held. What gives it is counted, not the copies on the preview: sf2e
 * grants one copy however many items give one. A giver with a line of its own says which Lore, so it
 * gets no second one.
 */
function loreReminders(preview, catalogue, arrival, note) {
  const isLore = item => item.slug === ADDITIONAL_LORE;
  const gives = item => !!item && (LORE_FEATS.includes(item.slug)
    || (item.system.rules ?? []).some(rule => (rule.key === "GrantItem") && (catalogue.byUuid.get(rule.uuid)?.system?.slug === ADDITIONAL_LORE)));
  const granter = item => preview.items.get(item.flags[game.system.id]?.grantedBy?.id);
  const sources = preview.items.filter(item => gives(item) || (isLore(item) && !gives(granter(item))));
  for (const item of sources) {
    if (isLore(item) || !SHEET_REMINDERS.includes(item.slug)) note(ADDITIONAL_LORE, arrival(item));
  }
  const first = Math.min(...sources.map(item => arrival(item)));
  for (const level of LORE_INCREASE_LEVELS) {
    if ((level >= first) && (level <= preview.level)) note("additional-lore-increase", level);
  }
}

/**
 * A feat in FEAT_GEAR whose tool is not in the cart, at the level the feat is held from: the slot it
 * was planned in, or its own level when the character is given it (Digital Diversion from the
 * Dataphile background). Once the cart is on the character (`gear.applied`) it is history, and
 * what the character owns is the sheet's to show.
 */
function gearReminders(plan, preview, catalogue) {
  if (plan.gear?.applied) return [];
  const held = new Set(preview.itemTypes.feat.map(feat => feat.slug));
  const owned = new Set(preview.items.map(item => item.slug));
  const found = new Map();
  const add = (slug, name, level) => {
    if (level > preview.level) return;
    const key = `${slug}@${level}`;
    if (!found.has(key)) found.set(key, { slug, name, level });
  };
  for (const [at, data] of Object.entries(plan.levels ?? {})) {
    const uuids = [
      ...Object.values(data.feats ?? {}),
      ...Object.values(data.extra ?? {}).map(entry => entry?.feat),
      ...(data.bonusFeats ?? []).map(entry => entry.uuid)
    ];
    for (const uuid of uuids) {
      const entry = catalogue.byUuid.get(uuid);
      if (entry && FEAT_GEAR[entry.system?.slug]) add(entry.system.slug, entry.name, Number(at));
    }
  }
  for (const feat of preview.itemTypes.feat) {
    if (!FEAT_GEAR[feat.slug] || [...found.values()].some(entry => entry.slug === feat.slug)) continue;
    add(feat.slug, feat.name, Math.max(feat.system.level?.value ?? 1, 1));
  }
  const issues = [];
  for (const { slug, name, level } of found.values()) {
    const { gear, tool, or } = FEAT_GEAR[slug];
    if (gear.some(item => owned.has(item)) || (or && held.has(or))) continue;
    issues.push({
      step: (level > 1) ? "levels" : "feats",
      level,
      kind: "info",
      reminder: `${slug}-gear`,
      text: game.i18n.localize("SF2E_BUILDER.Reminders.NeedsTool", { feat: name, item: game.i18n.localize(`SF2E_BUILDER.Reminders.Tool.${tool}`) })
    });
  }
  return issues;
}

/**
 * What the drone of a character with the Drone exocortex still misses: its chassis with its choices
 * made, and every card up to the preview's level filled (drone.js). A drone that arrives at level 1
 * is asked for in the Drone step, a later one in the level Mechanic Dedication brings it.
 *
 * Warnings: the drone is an actor of its own, so the character is created and raised without it, and
 * the header's button makes or raises the drone once its pages allow it.
 *
 * A level the drone already stands at raises none: its page is read-only, and the drone holds what
 * it was built with. A feat given on the sheet afterwards (a GM's bonus Commercial Customization at
 * level 1) changes the plan's card at that level, and nothing could ever answer it.
 */
function drone(plan, preview, catalogue, droneLevel) {
  const arrival = droneArrival(preview);
  if (arrival === null) return [];
  const cards = droneCards(plannedDroneFeats(plan, catalogue), arrival);
  const step = level => (level > 1) ? "levels" : "drone";
  const open = droneProblems(plan.companions?.drone, cards, preview.level, catalogue.drones).filter(problem => problem.level > droneLevel);
  const problems = open.map(problem => ({
    step: step(problem.level),
    level: problem.level,
    kind: "warning",
    open: true,
    text: problem.text,
    page: problem.page
  }));
  // A customization whose requirement the drone lacks is a note: the GM's client builds it anyway.
  const notes = droneUnmet(plan.companions?.drone, cards, preview.level, catalogue.drones).map(unmet => ({
    step: step(unmet.level),
    level: unmet.level,
    kind: "info",
    text: t("Drone.Requires", { item: unmet.item, needs: listText(unmet.needs, "disjunction") }),
    page: unmet.page
  }));
  return [...problems, ...notes];
}

/**
 * The cart fits the starting wealth, and every line can be created: its item still resolves, and
 * every ChoiceSet it holds is answered, or creating it would open the system's prompt. A line in a slot is of the slot's level or
 * lower; a consumable there is a warning, since GM Core leaves a new character's items to the GM and
 * the player. A line paid with credits keeps to the start level's cap. An empty cart is fine; what
 * is not spent is kept on a credstick, and an unused slot gives nothing.
 */
function startingGear(plan, preview) {
  const budget = gearBudget(plan, preview);
  if (!budget) return [];
  const { wealth, free, taken, left } = budget;
  const issues = [];
  const issue = (kind, text, extra) => issues.push({ step: "equipment", level: 1, kind, text, ...extra });
  for (const line of previewInfo(preview).gear.lines) {
    // Each cart line's issue points at its line (`data-line`).
    const target = { target: { attr: "data-line", value: String(line.index) } };
    if (line.missing) {
      issue("pending", t("Gear.Missing"), target);
      continue;
    }
    for (const { status, options } of line.choices) {
      if (["ok", "inactive"].includes(status)) continue;
      issue("pending", t(options.length ? "Gear.Choice" : "Gear.ChoiceNone", { item: line.name }), target);
    }
    const slot = free.get(line.index);
    if (slot) {
      if (!isPermanent(line)) issue("warning", t("Gear.SlotPermanent", { item: line.name }), target);
      if (line.level > slot.level) issue("pending", t("Gear.SlotFit", { item: line.name, itemLevel: line.level, level: slot.level }), target);
      continue;
    }
    if (taken.has(line.index)) issue("pending", t("Gear.SlotTaken", { item: line.name }), { ...target, conflict: true });
    const cap = levelCap(wealth, line);
    if ((cap !== null) && (line.level > cap)) issue("pending", t("Gear.Cap", { item: line.name, itemLevel: line.level, start: wealth.level, cap }), target);
  }
  if (left < 0) issue("pending", t("Gear.Over", { credits: creditsText(-left) }));
  else if (left > 0) issue("info", t("Gear.Left", { credits: creditsText(left) }));
  const used = new Set([...free.values()].map(slot => slot.id));
  const unused = wealth.slots.filter(slot => !used.has(slot.id)).map(slot => slot.level);
  if (unused.length) issue("info", n("Gear.SlotsEmpty", unused.length, { levels: listText(unused.map(String)) }));
  return issues;
}
