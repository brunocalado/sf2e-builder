/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { attributeLabel, listText, coachText, BoldText } from "../helpers.js";
import { keyAttributes } from "./shared.js";
import { boardContext } from "../apps/attributes.js";

/** Hints for the attribute board. */
export function hints(state) {
  const { plan, preview } = state;
  const out = [];
  const keys = keyAttributes(state);
  if (keys.length === 1) {
    const key = keys[0];
    const mod = preview.abilities[key].mod;
    const attribute = new BoldText(attributeLabel(key));
    if (mod >= 4) out.push(coachText("Attributes.KeyMax", { attribute }));
    else if (!(plan.boosts.levels[1] ?? []).includes(key)) {
      out.push(coachText("Attributes.KeyBoost", { attribute, mod: signed(mod), next: signed(mod + 1) }));
    }
  }

  // The first time a boost lands on +4 or more, say why it only adds half.
  if (boardContext(state).partial) out.push(coachText("Attributes.Partial"));

  const ancestry = preview.ancestry;
  if (ancestry && !plan.boosts.ancestryAlternate) {
    const flaws = Object.values(ancestry.system.flaws).map(slot => slot.selected).filter(Boolean);
    if (flaws.length) {
      out.push(coachText("Attributes.Alternate", {
        ancestry: new BoldText(ancestry.name),
        flaws: new BoldText(listText(flaws.map(attributeLabel)))
      }));
    }
  }
  out.push(coachText("Attributes.FourDifferent"));
  return out;
}

function signed(value) {
  return (value >= 0) ? `+${value}` : `${value}`;
}
