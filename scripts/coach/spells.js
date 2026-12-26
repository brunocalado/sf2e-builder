/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { coachText, BoldText, attributeLabel } from "../helpers.js";
import { casterOf, slotsAt } from "../build/spellcasting.js";

/** Hints for the spell pages: the tradition, how the counts come about, the focus spell. */
export function hints(state) {
  const { preview, catalogue, page } = state;
  const caster = casterOf(preview);
  if (!caster) return [];
  const out = [];
  const name = uuid => catalogue.byUuid.get(uuid)?.name ?? "";
  const source = caster.source?.name;
  if (!caster.tradition) return [coachText("Spells.NoTradition")];

  const tradition = game.i18n.localize(CONFIG.PF2E.magicTraditions[caster.tradition] ?? caster.tradition);
  out.push(coachText(source && (caster.prepared === "spontaneous") ? "Spells.Tradition" : "Spells.TraditionFixed", {
    source: new BoldText(source ?? ""),
    tradition: new BoldText(tradition),
    attribute: new BoldText(attributeLabel(caster.ability))
  }));

  const { cantrips, slots } = slotsAt(caster.config, 1);
  const list = page?.list;
  if (caster.prepared === "spontaneous") {
    if (list === "cantrips") {
      out.push(coachText("Spells.Repertoire", { count: cantrips, what: game.i18n.localize("SF2E_BUILDER.Coach.Spells.Cantrips"), granted: new BoldText(name(caster.granted[0])) }));
    } else if (list === "rank1") {
      out.push(coachText("Spells.Repertoire", { count: slots[1], what: game.i18n.localize("SF2E_BUILDER.Coach.Spells.Rank1"), granted: new BoldText(name(caster.granted[1])) }));
      out.push(coachText("Spells.Slots", { count: slots[1] }));
    }
  } else if (list === "prepared") {
    out.push(coachText("Spells.Prepare", { cantrips, slots: slots[1] }));
  } else {
    out.push(coachText("Spells.Database", { cache: new BoldText(name(caster.granted[1])) }));
  }
  if (caster.focus) out.push(coachText("Spells.Focus", { spell: new BoldText(name(caster.focus)), source: new BoldText(source ?? "") }));
  out.push(coachText("Spells.Rarity"));
  return out;
}
