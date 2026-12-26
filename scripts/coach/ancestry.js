/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */


import { attributeLabel, listText, coachText, BoldText } from "../helpers.js";
import { keyAttributes, fixedBoosts } from "./shared.js";

/**
 * Hints for the ancestry and heritage pages. The heritage page gets its own: the ancestry's
 * key-attribute advice belongs to the ancestry page, where it can still change the pick.
 */
export function hints(state) {
  const { plan, catalogue, page } = state;
  const ancestry = catalogue.byUuid.get(plan.ancestry);
  if ((page?.id === "pick:heritage") && ancestry) return heritageHints(state, ancestry);
  const keys = keyAttributes(state);
  const cls = catalogue.byUuid.get(plan.class);
  const out = [];

  if (!cls) out.push(coachText("Ancestry.NoClass"));
  else if (keys.length > 1) {
    out.push(coachText("Ancestry.KeyChoice", { class: new BoldText(cls.name), attributes: new BoldText(listText(keys.map(attributeLabel), "disjunction")) }));
  } else if (ancestry && (keys.length === 1)) {
    const key = keys[0];
    const data = { ancestry: new BoldText(ancestry.name), attribute: new BoldText(attributeLabel(key)), class: cls.name };
    if (fixedBoosts(ancestry.system.boosts).includes(key)) out.push(coachText("Ancestry.KeyBoosted", data));
    else if (fixedBoosts(ancestry.system.flaws).includes(key)) out.push(coachText("Ancestry.KeyFlaw", data));
    else out.push(coachText("Ancestry.KeyFree", data));
  }

  if (!out.length) out.push(coachText("Ancestry.NoClass"));
  return out;
}

/** What the heritages of this ancestry are: how many of its own, how many versatile, what they add. */
function heritageHints(state, ancestry) {
  const { plan, catalogue } = state;
  const heritages = catalogue.byType.heritage;
  const own = heritages.filter(h => h.system?.ancestry?.uuid === plan.ancestry).length;
  const versatile = heritages.filter(h => !h.system?.ancestry).length;
  return [
    coachText("Ancestry.Heritages", { ancestry: new BoldText(ancestry.name), own, versatile }),
    coachText("Ancestry.HeritageAdds")
  ];
}

/** A fit line for an ancestry card. */
export function fit(state, uuid) {
  const keys = keyAttributes(state);
  const ancestry = state.catalogue.byUuid.get(uuid);
  if ((keys.length !== 1) || !ancestry || !fixedBoosts(ancestry.system.boosts).includes(keys[0])) return null;
  return game.i18n.format("SF2E_BUILDER.Coach.Fit.AncestryKey", { attribute: attributeLabel(keys[0]) });
}
