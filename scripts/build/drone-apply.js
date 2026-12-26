/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Writing a Mechanic's drone: created with its master, raised one level at a time with it, and
 * brought up to the master's level when the master was levelled on the sheet.
 *
 * A drone is created only through `requestActor`, which builds it on the GM's client when the user
 * may not create actors (gm/sources.js). Every later change is made here, by the drone's owner,
 * and never asks the GM: the drone is owned as its master is.
 */

import { requestActor, discardActor } from "../gm/request.js";
import { droneArrival, droneCards, droneItemsAt, droneOf, droneProblems, missingGrants, plannedDroneFeats } from "./drone.js";

const t = (key, data) => game.i18n.format(`SF2E_BUILDER.Create.Drone.${key}`, data ?? {});

/**
 * Create the drone a plan describes, at its master's current level, with everything the plan gives
 * it up to that level.
 * @param {Actor} master  A created character that holds the Drone exocortex and has no drone.
 * @param {object} plan
 * @returns {Promise<Actor>}
 */
export async function createDrone(master, plan) {
  const data = plan.companions?.drone ?? {};
  const drone = await requestActor({ kind: "drone", name: data.name ?? "", masterUuid: master.uuid });
  try {
    // The image is the owner's to set; the GM's client builds the drone from the pack alone.
    if (data.img) await drone.update({ img: data.img, "prototypeToken.texture.src": data.img });
  } catch (error) {
    await discardActor(drone).catch(console.error);
    throw error;
  }
  return drone;
}

/**
 * Raise a character's drone to level n with the plan's level-n advancement, specializations and
 * customizations. Called by applyLevel once the level's feats are on the character and before its
 * level is raised, like the familiar. A drone that is not at level n − 1, or whose level n still has
 * something open, is left alone: "Bring to level" catches it up, so a level-up never writes levels the
 * player has not seen and never waits for the drone. So is one whose master lost the exocortex.
 * @param {Actor} master
 * @returns {Promise<{undo: () => Promise<void>, finish: () => Promise<void>}|null>}
 */
export async function writeDrone(master, plan, n, catalogue) {
  const drone = droneOf(master);
  if (!drone || (drone.system.details.level.value !== n - 1) || (droneArrival(master) === null)) return null;
  const cards = cardsOf(master, plan, catalogue);
  if (droneProblems(plan.companions?.drone, cards, n, catalogue.drones).some(problem => problem.level === n)) return null;
  return advanceDrone(drone, plan, n, cards, catalogue);
}

/**
 * Bring a character's drone to the character's level, one level at a time, the way level-ups would
 * have: for a master levelled on the sheet. A failure keeps the levels already written.
 * @param {Actor} master
 * @returns {Promise<Actor>}  The drone.
 */
export async function catchUpDrone(master, plan, catalogue) {
  const drone = droneOf(master);
  const target = master.system.details.level.value;
  const cards = cardsOf(master, plan, catalogue);
  for (let level = drone.system.details.level.value + 1; level <= target; level++) {
    const step = await advanceDrone(drone, plan, level, cards, catalogue);
    await step.finish();
  }
  return drone;
}

/** The cards of a master's drone, from the plan's feats and the level the master got it at. */
function cardsOf(master, plan, catalogue) {
  return droneCards(plannedDroneFeats(plan, catalogue), droneArrival(master));
}

/**
 * Add level n to a drone at n − 1: the items the plan's card of level n gives, then the level. What
 * an earlier card grants and the drone lacks (a drone created before the grant) comes with it.
 * @returns {Promise<{undo: () => Promise<void>, finish: () => Promise<void>}>}  `undo` takes it back
 *   to n − 1; `finish` moves its current HP up by the change in its maximum.
 */
async function advanceDrone(drone, plan, n, cards, catalogue) {
  if (!drone.isOwner) throw new Error(t("NotYours", { name: drone.name }));
  const data = plan.companions?.drone;
  const open = droneProblems(data, cards, n, catalogue.drones).filter(problem => problem.stops && (problem.level === n));
  if (open.length) throw new Error(t("Open", { name: drone.name, level: n }));
  const sources = [...missingGrants(drone, cards, n, catalogue.drones), ...droneItemsAt(data, cards, n, catalogue.drones)];

  // sf2e moves current HP with a level change, but not with items that raise the maximum: the
  // drone's current HP is set once, from where it was, by the whole change.
  const before = { value: drone.hitPoints.value, max: drone.hitPoints.max };
  let added = [];
  const undo = async () => {
    const ids = added.filter(id => drone.items.has(id));
    if (ids.length) await drone.deleteEmbeddedDocuments("Item", ids);
    if (drone.system.details.level.value !== n - 1) await drone.update({ "system.details.level.value": n - 1 });
  };
  try {
    if (sources.length) added = (await drone.createEmbeddedDocuments("Item", sources)).map(item => item.id);
    await drone.update({ "system.details.level.value": n });
  } catch (error) {
    await undo().catch(console.error);
    throw error;
  }
  return {
    undo,
    finish: async () => {
      const { max, value } = drone.hitPoints;
      const target = Math.clamp(before.value + max - before.max, 0, max);
      if (target !== value) await drone.update({ "system.attributes.hp.value": target });
    }
  };
}
