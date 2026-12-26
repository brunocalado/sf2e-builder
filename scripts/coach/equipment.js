/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { creditsText, listText, coachText, BoldText } from "../helpers.js";
import { gearBudget } from "../gear/wealth.js";

const ARMOR = ["light", "medium", "heavy"];

/** Hints for the Equipment step: the credits left, and the armor the class is trained in. */
export function hints(state) {
  const { plan, catalogue } = state;
  // The step shows the character at its start level, as the right panel does.
  const preview = state.startView ?? state.preview;
  const out = [];
  const budget = gearBudget(plan, preview);
  if (budget) {
    const amount = Math.abs(budget.left);
    const credits = creditsText(amount);
    out.push(coachText((budget.left < 0) ? "Equipment.Over" : "Equipment.Credits", { credits: new BoldText(credits) }));
  }
  const cls = catalogue.byUuid.get(plan.class);
  if (!cls) {
    out.push(coachText("Equipment.NoClass"));
    return out;
  }
  const defenses = preview.system.proficiencies?.defenses ?? {};
  const trained = ARMOR.filter(category => (defenses[category]?.rank ?? 0) > 0)
    .map(category => game.i18n.localize(CONFIG.PF2E.armorCategories[category] ?? category).toLowerCase());
  out.push(trained.length
    ? coachText("Equipment.Armor", { class: new BoldText(cls.name), armor: new BoldText(listText(trained)) })
    : coachText("Equipment.NoArmor", { class: new BoldText(cls.name) }));
  return out;
}
