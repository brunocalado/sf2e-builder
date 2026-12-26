/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */


/**
 * The builder's one way to create or delete an actor: on this client when the user may, through
 * the active GM's client otherwise.
 */

import { QUERY_CREATE, QUERY_DISCARD, QUERY_REVEAL, LIMIT_REFUSALS } from "../constants.js";
import { actorSource, createFromSource } from "./sources.js";

const QUERY_TIMEOUT = 30 * 1000;
const ARRIVAL_TIMEOUT = 5 * 1000;

/** An error whose message is ready to show the user. */
export class BuilderRequestError extends Error {
  constructor(key, data) {
    super(game.i18n.format(`SF2E_BUILDER.GM.${key}`, data));
  }
}

/**
 * Why this client cannot ask the GM's now, as a key under SF2E_BUILDER.GM, or null. The permission
 * comes first: without it `User#query` throws on this client, whoever is connected.
 */
function queryBlock() {
  if (!game.user.hasPermission("QUERY_USER")) return "NoQuery";
  return game.users.activeGM ? null : "NoGM";
}

/** Why this user cannot get an actor created now, as a key under SF2E_BUILDER.GM, or null. */
export function requestBlock() {
  return game.user.can("ACTOR_CREATE") ? null : queryBlock();
}

/**
 * Create an actor of a kind `actorSource` knows: a draft, or the familiar or drone of `masterUuid`.
 * @param {{kind: string, name?: string, masterUuid?: string}} request
 * @returns {Promise<Actor>}
 */
export async function requestActor(request) {
  if (game.user.can("ACTOR_CREATE")) return createFromSource(await actorSource(request, game.user));
  const uuid = await queryGM(QUERY_CREATE, request);
  return arrived(uuid);
}

/**
 * Delete an actor the builder created for this user.
 * @param {Actor} actor
 */
export async function discardActor(actor) {
  if (actor.canUserModify(game.user, "delete")) return actor.delete();
  // "NoGM" names creating a character, which is not what this user asked for.
  if (queryBlock() === "NoGM") throw new BuilderRequestError("NoGMDiscard");
  await queryGM(QUERY_DISCARD, { uuid: actor.uuid });
}

/**
 * Why this user cannot let the other players see a character now, as a key under SF2E_BUILDER.GM,
 * or null: it is not hidden (a draft made before drafts were hidden), the user is a GM or an
 * Assistant GM, or a GM can be asked. Not requestBlock: Create New Actors does not let a player
 * change ownership.
 * @param {Actor} actor
 * @returns {string|null}
 */
export function revealBlock(actor) {
  return ((actor.ownership.default >= CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED) || game.user.isGM) ? null : queryBlock();
}

/** Whether this user can let the other players see a character now. */
export function canRevealCharacter(actor) {
  return !revealBlock(actor);
}

/**
 * Give a created character sf2e's own default ownership, Limited, which its draft was created
 * without (hideDraft). Only a GM or an Assistant GM may update ownership, even on an actor the user
 * owns, so anyone else asks the GM's client.
 * @param {Actor} actor
 */
export async function revealCharacter(actor) {
  const { LIMITED } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  if (actor.ownership.default >= LIMITED) return;
  if (game.user.isGM) await actor.update({ "ownership.default": LIMITED });
  else await queryGM(QUERY_REVEAL, { uuid: actor.uuid });
}

/**
 * Ask the active GM's client. A request that fails is not sent again: after a timeout that was only
 * slow, the second one would create a second actor.
 */
async function queryGM(name, data) {
  const block = queryBlock();
  if (block) throw new BuilderRequestError(block);
  try {
    return await game.users.activeGM.query(name, data, { timeout: QUERY_TIMEOUT });
  } catch (error) {
    const [key, limit, count] = error.message.split(" ");
    if (Object.values(LIMIT_REFUSALS).includes(key)) throw new BuilderRequestError(key, { limit, count });
    // The only trace of the reason: core sends a handler's error back here and logs nothing on the
    // GM's client (14.371), so "Refused" points the player at this console.
    console.error(error);
    throw new BuilderRequestError(isTimeout(error) ? "Timeout" : "Refused");
  }
}

/** Core tells a timeout from a handler's own error by this message alone (read on 14.371). */
const isTimeout = error => error.message === "operation has timed out";

/**
 * The created actor, once its creation has reached this client. One that comes too late is not
 * lost: the next try finds it (an untouched draft reopens, a companion is already its master's).
 * Awaiting `fromUuid` would find nothing more: for a world document it reads the same collection in
 * memory (14.371).
 */
async function arrived(uuid) {
  const found = foundry.utils.fromUuidSync(uuid);
  if (found) return found;
  const id = foundry.utils.parseUuid(uuid)?.id;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      Hooks.off("createActor", hook);
      reject(new BuilderRequestError("Late"));
    }, ARRIVAL_TIMEOUT);
    const hook = Hooks.on("createActor", actor => {
      if (actor.id !== id) return;
      clearTimeout(timer);
      Hooks.off("createActor", hook);
      resolve(actor);
    });
  });
}
