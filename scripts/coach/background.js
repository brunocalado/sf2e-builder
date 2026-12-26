/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */


import { attributeLabel, skillLabel, listText, coachText, BoldText } from "../helpers.js";
import { keyAttributes, classTrainedSkills, choiceHint } from "./shared.js";

/** Hints for the background page. */
export function hints(state) {
  const { plan, catalogue } = state;
  const background = catalogue.byUuid.get(plan.background);
  const cls = catalogue.byUuid.get(plan.class);
  const out = [];
  // Before a class, or before a background, the general advice is all that is true yet.
  if (!cls || !background) {
    out.push(coachText("Background.NoClass"));
    return out;
  }

  const keys = keyAttributes(state);
  if (keys.length === 1) {
    const data = { background: new BoldText(background.name), attribute: new BoldText(attributeLabel(keys[0])) };
    out.push(coachText(boostsKey(background, keys[0]) ? "Background.KeyBoost" : "Background.KeyFree", data));
  }

  const trained = background.system.trainedSkills?.value ?? [];
  const overlap = classTrainedSkills(state).filter(skill => trained.includes(skill));
  if (overlap.length) {
    out.push(coachText("Background.Overlap", {
      class: new BoldText(cls.name),
      skills: new BoldText(listText(overlap.map(skillLabel)))
    }));
  }
  if (!out.length) out.push(state.page?.choice ? choiceHint(state) : coachText("Background.NoClass"));
  return out;
}

/** A fit line for a background card. */
export function fit(state, uuid) {
  const keys = keyAttributes(state);
  const background = state.catalogue.byUuid.get(uuid);
  if ((keys.length !== 1) || !background || !boostsKey(background, keys[0])) return null;
  return game.i18n.format("SF2E_BUILDER.Coach.Fit.BackgroundKey", { attribute: attributeLabel(keys[0]) });
}

/** Whether a background's restricted boost (not its free one) can go to the attribute. */
function boostsKey(background, attribute) {
  return Object.values(background.system.boosts ?? {}).some(slot =>
    (slot.value?.length < 6) && slot.value.includes(attribute));
}
