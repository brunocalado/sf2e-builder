/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { coachText, BoldText } from "../helpers.js";

/**
 * What the coach files share. Every coach function receives the builder's state:
 * { plan, preview, info, catalogue, summaries, page }, and returns nothing when it has nothing
 * true to say.
 */

/** The chosen class's key attribute options: one, or the class's list until the player picks. */
export function keyAttributes(state) {
  const cls = state.catalogue.byUuid.get(state.plan.class);
  if (!cls) return [];
  const options = cls.system.keyAbility?.value ?? [];
  const picked = state.plan.boosts?.keyAbility;
  return (picked && options.includes(picked)) ? [picked] : options;
}

/** How many boosts, less flaws, the ancestry and background give each attribute so far. */
export function originBoosts(state) {
  const { boosts, flaws } = state.preview.system.build.attributes;
  const counts = {};
  for (const attribute of [...(boosts.ancestry ?? []), ...(boosts.background ?? [])]) counts[attribute] = (counts[attribute] ?? 0) + 1;
  for (const attribute of flaws.ancestry ?? []) counts[attribute] = (counts[attribute] ?? 0) - 1;
  return counts;
}

/** Attributes a boost slot list gives for sure: the slots that offer one attribute only. */
export function fixedBoosts(slots) {
  return Object.values(slots ?? {}).filter(slot => slot.value?.length === 1).map(slot => slot.value[0]);
}

/**
 * A choice page's hint when nothing more particular is true: which item asks, and whether it is
 * answered. The page's cards hold the options' own text.
 */
export function choiceHint(state) {
  const { choice } = state.page;
  const item = new BoldText(choice.itemName);
  const answer = (choice.status === "ok") ? choice.label : null;
  return answer
    ? coachText("Choice.Made", { item, answer: new BoldText(answer) })
    : coachText("Choice.Open", { item });
}

/** Skills the class and the answers of its choices train. */
export function classTrainedSkills(state) {
  const cls = state.catalogue.byUuid.get(state.plan.class);
  if (!cls) return [];
  const skills = new Set(cls.system.trainedSkills?.value ?? []);
  for (const choice of state.info?.choices ?? []) {
    if ((choice.step !== "class") || (choice.status !== "ok")) continue;
    for (const skill of state.summaries.get(choice.answer)?.trains ?? []) skills.add(skill);
  }
  return [...skills];
}
