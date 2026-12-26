/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { skillLabel, listText, pluralText, coachText, BoldText } from "../helpers.js";
import { skillPicks, fixedLores } from "../build/skills.js";

/** Hints for the skill and language pages. */
export function hints(state) {
  return (state.page?.kind === "languages") ? languageHints(state) : skillHints(state);
}

function skillHints(state) {
  const { plan, preview } = state;
  const picks = skillPicks(plan, preview);
  const out = [];
  if (preview.class) {
    out.push(coachText("Skills.Count", {
      class: new BoldText(preview.class.name),
      additional: picks.additional,
      int: picks.int,
      allowed: new BoldText(picks.additional + picks.int)
    }));
  }
  for (const { slug, names } of picks.overlaps) {
    out.push(coachText("Skills.Overlap", { skill: new BoldText(skillLabel(slug)), sources: listText(names) }));
  }
  const lores = fixedLores(preview);
  out.push(coachText(lores.length ? "Skills.LoreHave" : "Skills.Lore", { lores: listText(lores) }));
  return out;
}

function languageHints(state) {
  const { preview } = state;
  const { max, granted } = preview.system.build.languages;
  const out = [];
  if (preview.ancestry) {
    out.push(coachText("Languages.Budget", {
      ancestry: new BoldText(preview.ancestry.name),
      count: preview.ancestry.system.additionalLanguages?.count ?? 0,
      int: Math.max(preview.abilities.int.mod, 0),
      max: new BoldText(max),
      granted: pluralText("SF2E_BUILDER.Coach.Languages.Granted", granted.length)
    }));
  }
  out.push(coachText("Languages.Uncommon"));
  return out;
}
