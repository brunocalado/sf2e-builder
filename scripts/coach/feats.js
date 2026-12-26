/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { coachText, BoldText, listText } from "../helpers.js";
import { slotLabel } from "../build/feat-slots.js";
import { checkPrerequisites } from "../build/prerequisites.js";
import { plannedFeat, levelPreview } from "../apps/feats.js";
import { increaseThatMeets } from "../apps/levels.js";

/** Hints for a feat slot page: what the slot takes, and how the picked feat's prerequisites stand. */
export function hints(state) {
  const { page, catalogue, plan } = state;
  const out = [];
  if ((page?.kind === "bonus") || (page?.slot?.groupId === "bonus")) {
    out.push(coachText("Feats.Bonus", { level: page.slot?.level ?? 1 }));
  } else if (page?.slot?.extra) {
    const skills = page.slot.filter.skills.map(slug => game.i18n.localize(CONFIG.PF2E.skills[slug]?.label ?? slug));
    out.push(coachText("Feats.Extra", {
      slot: new BoldText(slotLabel(page.slot)),
      level: page.slot.level,
      skills: new BoldText(listText(skills, "disjunction"))
    }));
  } else if (page?.kind === "feat") {
    const traits = (page.slot.filter.traits ?? [])
      .map(trait => game.i18n.localize(CONFIG.PF2E.featTraits[trait] ?? trait));
    // A slot filtered by category alone (skill, general) has no traits to list. The clause is
    // dropped rather than naming "Skill" as the trait: the slot filters by category, not by trait.
    const slot = new BoldText(slotLabel(page.slot));
    out.push(traits.length
      ? coachText("Feats.Slot", { slot, level: page.slot.level, traits: new BoldText(traits.join(", ")) })
      : coachText("Feats.SlotAny", { slot, level: page.slot.level }));
  }
  out.push(coachText("Feats.Prerequisites"));
  const level = page?.slot?.level ?? 1;
  const picked = page?.slot ? catalogue.byUuid.get(plannedFeat(plan, page.slot)) : null;
  const preview = (level > 1) ? state.planner : state.preview;
  if (picked && preview) out.push(...prerequisiteHints(state, picked, preview, level, page.slot.id));
  if (picked && (picked.system.traits?.rarity ?? "common") !== "common") out.push(coachText("Feats.Rarity"));
  return out;
}

/**
 * One line per prerequisite of a planned feat in a slot of a level. A skill rank that an increase still open
 * at the same level would reach names that increase: telling the player to pick another feat would
 * be wrong when the fix is lower down on the same page.
 */
export function prerequisiteHints(state, entry, preview, level, slot) {
  return checkPrerequisites(entry, state.plan, preview, level, levelPreview(state, level), slot).results.map(result => {
    const data = { feat: new BoldText(entry.name), text: result.text, reason: result.reason };
    const raise = result.short ? increaseThatMeets(state, level, result.short) : null;
    if (raise) return coachText("Levels.Prereq.raise", { ...data, skill: new BoldText(raise.skill), increase: new BoldText(raise.increase) });
    return coachText(`Levels.Prereq.${result.state}`, data);
  });
}
