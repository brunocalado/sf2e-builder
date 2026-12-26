/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The Mechanic's drone in the builder: its own step after the class, holding the chassis page (a
 * card grid of the five chassis) and the first drone page (name, image, the chassis's choices,
 * three commercial customizations); then one drone page in the level plan for each level whose
 * Mechanic feat advances or customizes it; and the live sheet's drone tab. A drone that Mechanic
 * Dedication brings has no step: its chassis and first page are among that level's pages.
 *
 * A drone page is editable until the drone has reached its level: the drone of a created
 * character is still built from the pages of the levels it has not reached.
 */

import { DRONE, DRONE_GRADES } from "../constants.js";
import {
  DRONE_PATHS, asksDrone, buildDronePreview, choiceRules, choiceValues, droneArrival, droneCards, droneRequirement, gradeOf,
  plannedDroneFeats
} from "../build/drone.js";
import { skillLabel, listText } from "../helpers.js";

const NAME_LENGTH = 100;
const ATTRIBUTES = ["str", "dex", "con", "int", "wis", "cha"];

const t = (key, data) => (data ? game.i18n.format(`SF2E_BUILDER.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.${key}`));

/* -------------------------------------------- */
/*  Reading the plan                            */
/* -------------------------------------------- */

/** The plan's drone, or null before anything about it was chosen. */
export function droneData(plan) {
  return plan.companions?.drone ?? null;
}

function ensureDrone(plan) {
  plan.companions ??= {};
  return plan.companions.drone ??= { name: "", img: null, chassis: null, choices: {}, customizations: {}, path: null, specializations: {} };
}

/** The level the plan's drone arrives at, or null without one: a later level than 1 needs the level plan's preview. */
export function arrivalOf(state) {
  return droneArrival(state.planner ?? state.preview);
}

/** The drone's cards from the plan's Mechanic feats. */
export function planCards(state) {
  return droneCards(plannedDroneFeats(state.plan, state.catalogue), arrivalOf(state));
}

/** Where a level's picks are kept in the plan (DroneCard's `key`). */
function keyAt(state, level) {
  return planCards(state).find(card => card.level === level)?.key ?? level;
}

/** A drone page is shown, not edited, once the drone has reached its level. */
export function droneReadOnly(state, level) {
  const held = state.drone?.system.details.level.value;
  return (held !== undefined) && (level <= held);
}

/** The drone's name: the actor's once it exists, the plan's, or the default. */
export function droneName(state) {
  return state.drone?.name ?? (droneData(state.plan)?.name || t("Drone.Default"));
}

/** A ChoiceSet's prompt as a short label: "Select the chassis's size." → "Select the chassis's size". */
function promptLabel(rule) {
  return game.i18n.localize(rule.prompt ?? "").replace(/\.$/, "");
}

/** The answer a pick's ChoiceSet holds, as text. */
function answerLabel(doc, value) {
  const rule = choiceRules(doc)[0];
  if (!rule || (value === undefined) || (value === null)) return "";
  return choiceValues(rule).find(option => option.value === value)?.label ?? String(value);
}

/* -------------------------------------------- */
/*  The chassis page                            */
/* -------------------------------------------- */

/** The chassis cards' options. */
export function chassisOptions(state) {
  return state.catalogue.drones.chassis.map(doc => ({ value: doc.slug, label: doc.name, doc }));
}

/**
 * A chassis's labelled lines: its description holds them as "<strong>Size</strong> Medium or
 * Large<br><strong>Hit Points</strong> 8…", and its later paragraphs (Support Benefit, Advanced
 * Maneuver) one each.
 * @returns {{blurb: string, facts: {label: string, text: string}[]}}
 */
export function chassisFacts(doc) {
  const { body } = new DOMParser().parseFromString(doc.system.description?.value ?? "", "text/html");
  const facts = [];
  let blurb = "";
  for (const paragraph of body.querySelectorAll("p")) {
    for (const part of paragraph.innerHTML.split(/<br\s*\/?>/i)) {
      const line = new DOMParser().parseFromString(part, "text/html").body;
      const lead = line.firstElementChild;
      const text = line.textContent.replace(/\s+/g, " ").trim();
      if (!text) continue;
      if ((lead?.tagName === "STRONG") && (line.firstChild === lead)) {
        const label = lead.textContent.trim();
        facts.push({ label, text: text.slice(lead.textContent.trim().length).trim() });
      } else if (!blurb && (paragraph.firstElementChild?.tagName !== "EM")) blurb = text;
    }
  }
  return { blurb, facts };
}

/** A chassis card's meta line and detail. */
export function chassisCard(doc) {
  const { blurb, facts } = chassisFacts(doc);
  const fact = label => facts.find(f => f.label === label)?.text ?? "";
  return {
    blurb,
    meta: [
      t("Card.Hp", { hp: doc.system.hp }),
      fact("Size"),
      t("Card.Speed", { speed: doc.system.speed })
    ].filter(Boolean).map(text => ({ text })),
    detail: fact("Attribute Modifiers"),
    rarity: null
  };
}

/** The chassis side by side: the table's rows, one per labelled line. */
export function chassisCompare(options) {
  const all = options.map(option => chassisFacts(option.doc).facts);
  const labels = [];
  for (const facts of all) for (const fact of facts) if (!labels.includes(fact.label)) labels.push(fact.label);
  return labels.map(label => ({ label, cells: all.map(facts => ({ lines: [facts.find(f => f.label === label)?.text ?? ""].filter(Boolean) })) }));
}

/* -------------------------------------------- */
/*  A drone page                                */
/* -------------------------------------------- */

/** Where each pick of the plan was taken, other than at `level`: slug → levels. */
function takenElsewhere(state, level) {
  const taken = new Map();
  const data = droneData(state.plan);
  const levels = new Map(planCards(state).map(card => [card.key, card.level]));
  for (const key of ["customizations", "specializations"]) {
    for (const [at, picks] of Object.entries(data?.[key] ?? {})) {
      const from = levels.get(Number(at)) ?? Number(at);
      if (from === level) continue;
      for (const pick of picks ?? []) taken.set(pick?.slug, [...(taken.get(pick?.slug) ?? []), from]);
    }
  }
  return taken;
}

/**
 * The render data of a drone page: on the first one the name, image and chassis choices; on any level
 * the advancement path, the specialization and the customizations its card gives.
 */
export function droneContext(state, page) {
  const { plan, catalogue } = state;
  const content = catalogue.drones;
  const data = droneData(plan) ?? {};
  const level = page.level;
  const { card } = page;
  const readOnly = droneReadOnly(state, level);
  const chassis = content.bySlug.get(data.chassis);
  const elsewhere = takenElsewhere(state, level);
  const levelText = levels => listText(levels.sort((a, b) => a - b).map(String));

  let identity = null;
  if (card.first) {
    identity = {
      name: data.name ?? "",
      img: data.img ?? null,
      placeholder: t("Drone.Default"),
      canBrowse: game.user.can("FILES_BROWSE"),
      chassis: chassis?.name ?? t("Drone.NoChassis"),
      choices: choiceRules(chassis).map(rule => ({
        flag: rule.flag,
        label: promptLabel(rule),
        options: choiceValues(rule).map(option => ({ ...option, selected: option.value === data.choices?.[rule.flag] })),
        blank: !choiceValues(rule).some(option => option.value === data.choices?.[rule.flag])
      }))
    };
  }

  // A customization's requirement as the feat rows' mark: met when the drone holds one of the
  // required customizations at this level or below.
  const requirement = doc => {
    const need = droneRequirement(data, doc?.slug, level, content);
    if (!need) return [];
    const text = listText(need.needs, "disjunction");
    return [{
      state: need.met ? "met" : "unmet",
      text,
      reason: need.met ? t("Drone.Requires.Met") : t("Drone.Requires.Unmet", { level })
    }];
  };
  const pickRow = (doc, picks, kind, need) => {
    const count = picks.filter(pick => pick.slug === doc.slug).length;
    const repeatable = DRONE.repeatable.includes(doc.slug);
    const before = elsewhere.get(doc.slug);
    const meta = [];
    if (before && !repeatable) meta.push(t("Drone.TakenAt", { levels: levelText(before) }));
    if (repeatable) meta.push(t("Drone.Repeatable"));
    if (choiceRules(doc).length) meta.push(t("Drone.AsksChoice"));
    return {
      kind,
      slug: doc.slug,
      uuid: doc.uuid,
      name: (count > 1) ? `${doc.name} ×${count}` : doc.name,
      search: doc.name.toLowerCase(),
      prerequisites: requirement(doc),
      selected: count > 0,
      off: readOnly || (!count && ((before && !repeatable) || ((picks.length >= need) && (need !== 1)))),
      meta: meta.join(" · ")
    };
  };
  const pickedRows = (picks, key, kind) => picks.map(({ pick, index }) => {
    const doc = content.bySlug.get(pick?.slug);
    const rule = choiceRules(doc)[0];
    return {
      key,
      index,
      kind,
      uuid: doc?.uuid ?? "",
      name: doc?.name ?? String(pick?.slug),
      prerequisites: requirement(doc),
      choice: rule ? {
        label: promptLabel(rule),
        options: choiceValues(rule).map(option => ({ ...option, selected: option.value === pick.choice })),
        blank: !choiceValues(rule).some(option => option.value === pick.choice)
      } : null
    };
  });

  // A section lists only the picks taken: its count ("0 of 3") already says how many are open, and
  // a line per open slot pushed the options below the fold. A pick still adds a line above the
  // rows, so the window keeps the clicked row where it was (BuilderApp#keepRowInPlace).
  const sections = [];
  if (card?.specializations) {
    const picks = (data.specializations?.[card.key] ?? []).map((pick, index) => ({ pick, index }));
    sections.push({
      label: t("Drone.Specializations"),
      count: t("Spells.Count", { taken: picks.length, need: card.specializations }),
      picked: pickedRows(picks, "specializations", "specialization"),
      rows: content.specializations.map(doc => pickRow(doc, picks.map(p => p.pick), "specialization", card.specializations))
    });
  }
  const levelPicks = (data.customizations?.[card.key] ?? []).map((pick, index) => ({ pick, index }));
  for (const grade of DRONE_GRADES) {
    const need = card?.picks[grade] ?? 0;
    if (!need) continue;
    const picks = levelPicks.filter(({ pick }) => gradeOf(content.bySlug.get(pick?.slug)) === grade);
    sections.push({
      label: t(`Drone.Grades.${grade}`),
      count: t("Spells.Count", { taken: picks.length, need }),
      picked: pickedRows(picks, "customizations", grade),
      rows: content.customizations[grade].map(doc => pickRow(doc, picks.map(p => p.pick), grade, need))
    });
  }
  // A pick of a grade the card no longer gives (its feat was moved) stays listed, to be removed.
  const misfits = levelPicks.filter(({ pick }) => !card?.picks[gradeOf(content.bySlug.get(pick?.slug))]);
  if (misfits.length) sections.push({ label: t("Drone.Misfits"), count: "", picked: pickedRows(misfits, "customizations", "misfit"), rows: [], misfit: true });

  let path = null;
  if (card?.path) {
    path = DRONE_PATHS.map(key => {
      const doc = content.bySlug.get(DRONE.advanced[key]);
      return { path: key, uuid: doc?.uuid ?? "", name: t(`Drone.Path.${key}`), meta: t(`Drone.PathMeta.${key}`), selected: data.path === key, off: readOnly };
    });
  }

  const advancement = card?.advancement ? content.bySlug.get(
    (card.advancement === "advanced") ? DRONE.advanced[data.path] : (card.advancement === "tactical") ? DRONE.tactical : DRONE.superior
  ) : null;
  return {
    identity,
    same: card.first ? "" : (arrivalOf(state) > 1)
      ? t("Drone.SameAt", { name: droneName(state), level: arrivalOf(state) })
      : t("Drone.Same", { name: droneName(state) }),
    from: card?.feats.length ? t("Drone.From", { feats: listText(card.feats.map(feat => feat.name)) }) : "",
    advancement: advancement ? t("Drone.Becomes", { name: advancement.name }) : "",
    advancementUuid: advancement?.uuid ?? "",
    path,
    sections,
    readOnly,
    readOnlyText: readOnly ? t("Drone.OnDrone", { name: droneName(state), level }) : ""
  };
}

/** The chassis page's line in the overview of the level that brings the drone. */
export function chassisItem(state, page, open) {
  const chassis = state.catalogue.drones.bySlug.get(droneData(state.plan)?.chassis);
  return { page: page.id, label: t("Page.chassis.Name"), value: chassis?.name ?? t("Levels.Choose"), status: open ? "open" : "done", prereqs: [] };
}

/** The drone's line in its level's overview. */
export function droneItem(state, page, open) {
  const card = page.card;
  const parts = [];
  if (card.advancement) parts.push(t(`Drone.Advancement.${card.advancement}`));
  const picks = Object.values(card.picks).reduce((sum, n) => sum + n, 0) + card.specializations;
  if (picks) {
    const data = droneData(state.plan);
    const taken = (data?.customizations?.[card.key]?.length ?? 0) + (card.specializations ? (data?.specializations?.[card.key]?.length ?? 0) : 0);
    parts.push(t("Drone.Picks", { taken, need: picks }));
  }
  return {
    page: page.id,
    label: t("Page.drone.Name"),
    value: [droneName(state), ...parts].join(" · "),
    status: open ? "open" : "done",
    prereqs: []
  };
}

/** The drone's rows in Review: its name, its chassis with that chassis's answers, its first customizations. */
export function droneReview(state) {
  const data = droneData(state.plan) ?? {};
  const content = state.catalogue.drones;
  const chassis = content.bySlug.get(data.chassis);
  const answers = choiceRules(chassis).map(rule => choiceValues(rule).find(option => option.value === data.choices?.[rule.flag])?.label);
  const customizations = (data.customizations?.[1] ?? []).map(pick => {
    const doc = content.bySlug.get(pick?.slug);
    const answer = doc ? answerLabel(doc, pick.choice) : "";
    return answer ? `${doc.name} (${answer})` : doc?.name;
  });
  return [
    { label: t("Review.DroneName"), value: droneName(state) },
    { label: t("Review.Chassis"), value: chassis ? [chassis.name, ...answers].filter(Boolean).join(" · ") : t("Drone.NoChassis") },
    { label: t("Drone.Sheet.Customizations"), value: customizations.filter(Boolean).join(" · ") }
  ];
}

/* -------------------------------------------- */
/*  Changes                                     */
/* -------------------------------------------- */

/**
 * Choose the chassis. Its choices start empty, but an answer the new chassis also offers (a size
 * both allow) is kept.
 * @returns {false|void}
 */
export function chooseChassis(plan, content, slug) {
  const doc = content.bySlug.get(slug);
  if (!doc || !content.chassis.includes(doc)) return false;
  const data = ensureDrone(plan);
  if (data.chassis === slug) return false;
  data.chassis = slug;
  const choices = {};
  for (const rule of choiceRules(doc)) {
    const value = data.choices?.[rule.flag];
    if (choiceValues(rule).some(option => option.value === value)) choices[rule.flag] = value;
  }
  data.choices = choices;
}

export function setDroneName(plan, name) {
  const data = ensureDrone(plan);
  const value = String(name ?? "").trim().slice(0, NAME_LENGTH);
  if (data.name === value) return false;
  data.name = value;
}

export function setDroneImg(plan, path) {
  if (typeof path !== "string") return false;
  ensureDrone(plan).img = path || null;
}

/** Answer one of the chassis's ChoiceSets. */
export function setChassisChoice(plan, content, flag, value) {
  const data = ensureDrone(plan);
  const rule = choiceRules(content.bySlug.get(data.chassis)).find(r => r.flag === flag);
  if (!rule || !choiceValues(rule).some(option => option.value === value)) return false;
  data.choices = { ...(data.choices ?? {}), [flag]: value };
}

/**
 * Click a customization or specialization of a level's page. A pick not taken is added while its
 * grade has room; with room for one, it replaces the one taken. A pick taken is given back, unless
 * it may be taken again: then it is added once more, and its remove button gives it back.
 * @param {string} kind  A grade, or "specialization".
 * @returns {false|void}
 */
export function clickDronePick(state, level, kind, slug) {
  const content = state.catalogue.drones;
  const card = planCards(state).find(c => c.level === level);
  const doc = content.bySlug.get(slug);
  if (!card || !doc || droneReadOnly(state, level)) return false;
  const data = ensureDrone(state.plan);
  const isSpecialization = kind === "specialization";
  if (isSpecialization ? !content.specializations.includes(doc) : (gradeOf(doc) !== kind)) return false;
  const key = isSpecialization ? "specializations" : "customizations";
  const list = ((data[key] ??= {})[card.key] ??= []);
  const ofKind = pick => isSpecialization || (gradeOf(content.bySlug.get(pick?.slug)) === kind);
  const need = isSpecialization ? card.specializations : (card.picks[kind] ?? 0);
  const held = list.filter(ofKind);
  const index = list.findIndex(pick => pick?.slug === slug);
  const repeatable = DRONE.repeatable.includes(slug);
  if ((index >= 0) && !repeatable) {
    list.splice(index, 1);
    return;
  }
  if (!repeatable && takenElsewhere(state, level).has(slug)) return false;
  if (held.length >= need) {
    if (need !== 1) return false;
    list.splice(list.indexOf(held[0]), 1);
  }
  list.push({ slug });
}

/** Give back the pick at `index` of a level's customizations or specializations. */
export function removeDronePick(state, level, key, index) {
  const list = droneData(state.plan)?.[key]?.[keyAt(state, level)];
  if (!list?.[index] || droneReadOnly(state, level)) return false;
  list.splice(index, 1);
}

/** Answer the ChoiceSet of the pick at `index`. */
export function setPickChoice(state, level, key, index, value) {
  const pick = droneData(state.plan)?.[key]?.[keyAt(state, level)]?.[index];
  const rule = choiceRules(state.catalogue.drones.bySlug.get(pick?.slug))[0];
  if (!rule || droneReadOnly(state, level) || !choiceValues(rule).some(option => option.value === value)) return false;
  pick.choice = value;
}

/** Take Advanced Drone's burly or deft path. */
export function setDronePath(state, level, path) {
  const card = planCards(state).find(c => c.level === level);
  if (!card?.path || !DRONE_PATHS.includes(path) || droneReadOnly(state, level)) return false;
  const data = ensureDrone(state.plan);
  if (data.path === path) return false;
  data.path = path;
}

/**
 * Keep the stored drone in step with the plan's feats: a level that no longer asks anything of the
 * drone loses its picks, and the path goes with the last Advanced Drone. A level whose card only
 * grants an item (Commercial Customization swapped for High Voltage) has no page, so a pick kept
 * there would be a problem no page could resolve. A plan that lost the drone itself keeps it all, for
 * the feat to be put back.
 * @param {object} state  Its previews read the plan as it is now; `plan` is changed in place.
 * @returns {boolean}  Whether anything was dropped.
 */
export function syncDrone(state) {
  const data = droneData(state.plan);
  if (!data || (arrivalOf(state) === null)) return false;
  const cards = planCards(state);
  const byKey = new Map(cards.filter(asksDrone).map(card => [String(card.key), card]));
  let dropped = false;
  const drop = (picks, key) => {
    dropped ||= picks[key]?.length > 0;
    delete picks[key];
  };
  for (const key of Object.keys(data.customizations ?? {})) if (!byKey.has(key)) drop(data.customizations, key);
  for (const key of Object.keys(data.specializations ?? {})) if (!byKey.get(key)?.specializations) drop(data.specializations, key);
  if (data.path && !cards.some(card => card.path)) {
    data.path = null;
    dropped = true;
  }
  return dropped;
}

/* -------------------------------------------- */
/*  The sheet's drone tab                       */
/* -------------------------------------------- */

/**
 * The drone's numbers at a level, from an unsaved drone built like the one the GM's client creates.
 * Async: a Strike's damage formula is.
 * @returns {Promise<object>}
 */
export async function droneSheet(state, level) {
  const data = droneData(state.plan);
  const content = state.catalogue.drones;
  const actor = buildDronePreview(data, planCards(state), level, content, { name: droneName(state), img: data?.img });
  if (!actor) return { empty: t("Drone.Sheet.NoChassis") };
  const signed = value => ((value >= 0) ? `+${value}` : `${value}`);
  const system = actor.system;
  const strikes = [];
  for (const strike of system.actions ?? []) {
    if (strike.type !== "strike") continue;
    const damage = await strike.damage?.({ getFormula: true }).catch(() => "") ?? "";
    strikes.push({ name: strike.label, attack: signed(strike.totalModifier), damage: String(damage) });
  }
  // Travel speed is derived from the others: the sheet's own speed line leaves it out too.
  const speeds = Object.entries(system.movement?.speeds ?? {})
    .filter(([type, speed]) => speed?.value && (type !== "travel"))
    .map(([type, speed]) => t("Drone.Sheet.Speed", { type: game.i18n.localize(`PF2E.Actor.Speed.Type.${type.capitalize()}`), value: speed.value }));
  const picks = [];
  for (const key of ["specializations", "customizations"]) {
    for (const [at, list] of Object.entries(data?.[key] ?? {})) {
      if (Number(at) > level) continue;
      for (const pick of list ?? []) {
        const doc = content.bySlug.get(pick?.slug);
        if (!doc) continue;
        const answer = answerLabel(doc, pick.choice);
        picks.push(answer ? `${doc.name} (${answer})` : doc.name);
      }
    }
  }
  const chassis = content.bySlug.get(data.chassis);
  return {
    name: actor.name,
    img: data?.img ?? null,
    subtitle: [chassis?.name, game.i18n.localize(CONFIG.PF2E.actorSizes[actor.size] ?? actor.size), t("Drone.Sheet.Level", { level })].filter(Boolean).join(" · "),
    tiles: [
      { label: t("Sheet.Hp"), value: system.attributes.hp.max },
      { label: t("Sheet.Ac"), value: system.attributes.ac.value },
      { label: t("Drone.Sheet.Perception"), value: signed(system.perception.totalModifier) }
    ],
    attributes: ATTRIBUTES.map(attribute => ({ label: attribute.toUpperCase(), value: signed(system.abilities[attribute].mod) })),
    saves: ["fortitude", "reflex", "will"].map(save => `${game.i18n.localize(CONFIG.PF2E.saves[save])} ${signed(system.saves[save].totalModifier)}`).join(" · "),
    skills: Object.entries(system.skills).filter(([, skill]) => skill.rank > 0)
      .map(([slug, skill]) => `${skillLabel(slug)} ${signed(skill.totalModifier)}`).join(" · "),
    strikes,
    speeds: speeds.join(" · "),
    picks
  };
}
