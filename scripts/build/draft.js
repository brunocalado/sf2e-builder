/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { MODULE_ID, FLAG_CREATED_FOR, FLAG_KIND } from "../constants.js";
import { requestActor } from "../gm/request.js";
import { createPlan, readPlan } from "./plan-store.js";

/**
 * Create the draft character a new build is saved to: a level-0 `character` holding an empty
 * plan, owned by the current user and hidden from the other players until it is created. A user
 * without Create New Actors gets it from the GM's client, so starting a new build needs a GM
 * connected. Keeping a new plan in user flags until a GM connects was weighed and left out: it
 * makes two places a plan is stored and a hand-over between them, and a player without a GM can
 * still plan the character they already own.
 * @returns {Promise<Actor>}
 */
export function createDraft() {
  return requestActor({ kind: "draft" });
}

/**
 * A user's unfinished drafts: level 0, created for them by the builder, owned by them. "Create
 * character" lists them, and the GM's client counts the same ones against the limit it sets
 * (actor-queries.js), so a player is never refused over a draft they can't open and discard.
 *
 * The level may be missing: an owner can write anything in an actor's details, null included, and
 * name another user in its flags, whose own drafts must still be found.
 * @param {User} [user]
 * @returns {Actor[]}
 */
export function ownDrafts(user = game.user) {
  return game.actors.filter(actor => (actor.type === "character")
    && (actor.getFlag(MODULE_ID, FLAG_KIND) === "draft")
    && (actor.getFlag(MODULE_ID, FLAG_CREATED_FOR) === user.id)
    && (actor.system.details?.level?.value === 0) && actor.testUserPermission(user, "OWNER"));
}

/**
 * Whether a draft is still as it was created: its default name and an empty plan.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function isUntouched(actor) {
  const plan = readPlan(actor);
  return (actor.name === game.i18n.localize("SF2E_BUILDER.Preview.DefaultName"))
    && !!plan && foundry.utils.equals(plan, createPlan());
}

/**
 * Whether the current user may throw a draft away: it is still at level 0, and either the user may
 * delete actors (core lets Assistant GMs and above, whatever their ownership) or the builder
 * created this draft for them, which the GM's client deletes on their behalf.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function canDiscard(actor) {
  if (actor.system.details.level.value !== 0) return false;
  if (actor.canUserModify(game.user, "delete")) return true;
  return actor.isOwner
    && (actor.getFlag(MODULE_ID, FLAG_CREATED_FOR) === game.user.id)
    && (actor.getFlag(MODULE_ID, FLAG_KIND) === "draft");
}
