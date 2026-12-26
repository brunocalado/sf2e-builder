/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { coachText, BoldText, listText } from "../helpers.js";
import { droneData, droneName, planCards } from "../apps/drone.js";
import { droneUnmet } from "../build/drone.js";

/** Hints for the chassis page and the drone's first page: what the builder does with the drone, and how its pages work. */
export function hints(state) {
  const name = new BoldText(droneName(state));
  const out = [coachText("Drone.Created", { name })];
  out.push(coachText((state.page?.kind === "chassis") ? "Drone.Compare" : "Drone.Customizations", { name }));
  // The same unmet requirements the step's notes name, at this page's level.
  const level = state.page?.level;
  if (level) {
    for (const unmet of droneUnmet(droneData(state.plan), planCards(state), level, state.catalogue.drones).filter(u => u.level === level)) {
      out.push(coachText("Drone.Requires", { item: new BoldText(unmet.item), needs: new BoldText(listText(unmet.needs, "disjunction")) }));
    }
  }
  return out;
}
