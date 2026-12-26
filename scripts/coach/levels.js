/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { coachText, BoldText } from "../helpers.js";
import { casterOf, laterLists } from "../build/spellcasting.js";
import { companionCards, companionEntry } from "../build/companions.js";
import { listText } from "../helpers.js";
import { actorExtras, extraFeatSlot, extraPicks, extrasAt } from "../build/extra-slots.js";
import * as featsCoach from "./feats.js";
import * as droneCoach from "./drone.js";

/**
 * Hints for the level plan. A level's overview says how each feat planned there stands against
 * its prerequisites at that level of the plan; a feat page uses the feat hints; a spell page says
 * where its count comes from.
 */
export function hints(state) {
  const { page, plan, planner, catalogue } = state;
  if (!planner) return [coachText("Levels.NoClass")];
  if (page?.kind === "feat") return featsCoach.hints(state);
  if (page?.kind === "spells") {
    const caster = casterOf(planner);
    const list = caster ? laterLists(plan, caster, page.level).find(l => l.id === page.list) : null;
    if (!list) return [];
    const granted = list.granted.map(uuid => catalogue.byUuid.get(uuid)?.name).filter(Boolean);
    const key = (list.id === "database") ? "Database" : (list.rank === 10) ? "TenthRank" : "Repertoire";
    const out = [coachText(`Levels.${key}`, { level: page.level, count: list.need })];
    if (granted.length) out.push(coachText("Levels.Granted", { spells: new BoldText(listText(granted)), source: new BoldText(caster.source?.name ?? "") }));
    return out;
  }
  if (page?.kind === "signature") return [coachText("Levels.Signature")];
  if (page?.kind === "companion") return companionHints(state);
  if ((page?.kind === "chassis") || ((page?.kind === "drone") && page.card.first)) return droneCoach.hints(state);
  if (page?.kind !== "level") return [];
  const out = [];
  const extra = extrasAt(actorExtras(planner), page.level).map(({ key }) => [extraFeatSlot(key, page.level).id, extraPicks(plan, key, page.level).feat]);
  for (const [slot, uuid] of [...Object.entries(plan.levels?.[page.level]?.feats ?? {}), ...extra]) {
    const entry = catalogue.byUuid.get(uuid);
    if (entry) out.push(...featsCoach.prerequisiteHints(state, entry, planner, page.level, slot));
  }
  if (!out.length) out.push(coachText("Levels.Plan"));
  return out;
}

/**
 * A companion page: where its ability count comes from, that a familiar's picks are only the first
 * day's, and that Pet and Familiar make one companion.
 */
function companionHints(state) {
  const { page, plan, catalogue } = state;
  const { card } = page;
  const out = [];
  if (card.kind === "familiar") {
    out.push(coachText("Levels.Companion.Daily"));
    out.push(coachText("Levels.Companion.Count", { count: card.count, feats: new BoldText(listText(card.feats)) }));
  } else out.push(coachText("Levels.Companion.Pet"));
  const first = companionCards(plan, catalogue)[0];
  if (card.both && !card.first) out.push(coachText("Levels.Companion.Both", { level: first.level }));
  if (state.familiar && (page.level > state.actorLevel)) {
    out.push(coachText("Levels.Companion.Existing", { name: new BoldText(state.familiar.name) }));
  }
  const asking = (companionEntry(plan, page.level)?.abilities ?? [])
    .map(uuid => catalogue.byUuid.get(uuid))
    .filter(entry => (entry?.system?.rules ?? []).some(rule => rule.key === "ChoiceSet"))
    .map(entry => entry.name);
  if (asking.length) out.push(coachText("Levels.Companion.Asks", { abilities: new BoldText(listText(asking)) }));
  return out;
}
