/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */


import { attributeLabel, skillLabel, listText, pluralText, coachText, BoldText } from "../helpers.js";
import { keyAttributes, originBoosts, choiceHint } from "./shared.js";

/** Hints for the class page, the key attribute page and the class's choice pages. */
export function hints(state) {
  const { plan, catalogue, preview, page, summaries } = state;
  const cls = catalogue.byUuid.get(plan.class);
  if (!cls) return noClassHints(state);
  const out = [];
  const keys = keyAttributes(state);

  if (page?.id === "pick:class") {
    out.push(coachText("Class.Summary", {
      class: new BoldText(cls.name),
      attribute: listText(keys.map(attributeLabel)),
      hp: cls.system.hp,
      total: preview.hitPoints?.max ?? 0
    }));
    const open = (state.info?.choices ?? []).filter(c => (c.step === "class") && (c.status === "missing"));
    if (open.length) {
      out.push(coachText("Class.More", { class: cls.name, count: open.length, names: new BoldText(listText(open.map(c => c.itemName))) }));
    }
  }

  if (page?.id === "key:class") {
    const counts = originBoosts(state);
    for (const key of cls.system.keyAbility?.value ?? []) {
      out.push(coachText("Class.KeyCount", { attribute: new BoldText(attributeLabel(key)), count: signed(counts[key] ?? 0) }));
    }
  }

  // On a choice page: whether the picked option's skill overlaps the background's
  const answer = page?.choice && (page.choice.status === "ok") ? page.choice.answer : null;
  const option = summaries.get(answer);
  const background = catalogue.byUuid.get(plan.background);
  if (option?.trains.length && background) {
    const trained = background.system.trainedSkills?.value ?? [];
    const data = { option: new BoldText(option.name), background: background.name };
    const overlap = option.trains.filter(skill => trained.includes(skill));
    if (overlap.length) out.push(coachText("Class.TrainsOverlap", { ...data, skills: new BoldText(listText(overlap.map(skillLabel))) }));
    else out.push(coachText("Class.TrainsNew", { ...data, skills: new BoldText(listText(option.trains.map(skillLabel))) }));
  }
  if (page?.choice && !out.length) out.push(choiceHint(state));
  return out;
}

/**
 * Before a class: what the ancestry and background raise so far (the preview's boosts, as the
 * class cards' fit lines read them), and that the class decides which attribute matters most.
 */
function noClassHints(state) {
  const counts = originBoosts(state);
  const raised = Object.entries(counts).filter(([, count]) => count > 0)
    .map(([attribute, count]) => `${attributeLabel(attribute)} ${signed(count)}`);
  return [raised.length
    ? coachText("Class.NoClass", { attributes: new BoldText(listText(raised)) })
    : coachText("Class.NoClassNone")];
}

/**
 * A fit line for a class card: its key attribute raised by the boosts the ancestry and background
 * already give, named by where they come from. A free slot still unassigned is not counted; when
 * nothing is raised yet, the line says what a free slot that offers the key attribute could reach.
 */
export function fit(state, uuid) {
  const keys = state.catalogue.byUuid.get(uuid)?.system.keyAbility?.value ?? [];
  const { ancestry, background } = state.preview;
  const { boosts } = state.preview.system.build.attributes;
  const sources = [[ancestry, boosts.ancestry ?? []], [background, boosts.background ?? []]].filter(([item]) => item);
  const counts = originBoosts(state);
  const format = (key, data) => game.i18n.format(`SF2E_BUILDER.Coach.Fit.${key}`, data);

  const raised = keys.filter(key => (counts[key] ?? 0) > 0).map(key => format("ClassFrom", {
    attribute: `${attributeLabel(key)} ${signed(counts[key])}`,
    sources: listText(sources.filter(([, list]) => list.includes(key)).map(([item]) => item.name))
  }));
  if (raised.length) return format("ClassKey", { attributes: listText(raised) });

  const reach = keys.map(key => {
    const open = sources.filter(([item, list]) => !list.includes(key) && hasOpenSlot(item, key)).length;
    return open ? { open, text: `${attributeLabel(key)} ${signed((counts[key] ?? 0) + open)}` } : null;
  }).filter(Boolean);
  if (!reach.length) return null;
  const open = Math.max(...reach.map(r => r.open));
  return pluralText("SF2E_BUILDER.Coach.Fit.ClassReach", open, { attributes: listText(reach.map(r => r.text), "disjunction") });
}

/** Whether an ancestry or background still has an unassigned boost slot that offers an attribute. */
function hasOpenSlot(item, attribute) {
  const alternate = item.system.alternateAncestryBoosts;
  if (alternate) return alternate.length < 2;
  return Object.values(item.system.boosts ?? {}).some(slot => (slot.value.length > 1) && !slot.selected && slot.value.includes(attribute));
}

function signed(value) {
  return (value >= 0) ? `+${value}` : `${value}`;
}
