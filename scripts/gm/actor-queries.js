/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */


/**
 * The queries a player's client sends to the active GM's client to create and delete the actors
 * the builder needs, and to let the other players see a character once it is created. Players
 * cannot create actors without the Create New Actors permission, which only Assistant GMs and GMs
 * have by default, cannot delete actors at all, and cannot change ownership (measured on 14.371).
 * Requiring that permission would make the builder a GM tool, and a `game.socket` broadcast
 * returns nothing to wait on while every client sees the request: a query answers the sender alone.
 *
 * This is a trust boundary: any player can call these from the console with any payload. The
 * handlers trust only `context.user`, the sender the server authenticated, and build every source
 * and update themselves from a fixed list of kinds. A generic "create this actor" or "update this
 * actor" query would let any player create or change anything.
 *
 * A refusal goes to the sender alone. Notifying the GM of each was weighed and left out: forged
 * payloads are refused by design, and a player could fill the GM's screen with them.
 */

import { MODULE_ID, QUERY_CREATE, QUERY_DISCARD, QUERY_REVEAL, FLAG_CREATED_FOR, FLAG_KIND, LIMIT_REFUSALS } from "../constants.js";
import { ownDrafts } from "../build/draft.js";
import { actorSource, createFromSource } from "./sources.js";

/** The unfinished drafts one user may hold. */
const DRAFT_LIMIT = 5;

/** The drafts this client creates for one user before it stops, until it is reloaded. */
const DRAFTS_PER_SESSION = 20;

/**
 * The familiars and drones this client creates for one user before it stops, until it is reloaded.
 * A character holds one of each, and a creation or level-up rolled back discards its own, so a
 * player reaches this only by unlinking companions from the console to ask for more.
 */
const COMPANIONS_PER_SESSION = 20;

/**
 * The drafts this client created for each user in this session, and those it is creating now, by
 * user id. Like createdCompanions, it can't be written from a player's client (see createDraftFor).
 */
const draftTallies = new Map();

/**
 * The companions (familiars and drones) this client created in this session, by actor id: the user
 * each was created for. A companion is discarded only to roll back the creation or level-up that
 * created it, and its flags cannot tell that apart: an owner can write any flag on an actor they
 * own, so a player could flag a companion the GM gave them and have it deleted. This record can't
 * be written from a player's client.
 */
const createdCompanions = new Map();

/** The companions this client created for each user in this session, and those it is creating now. */
const companionTallies = new Map();

/**
 * Register the handlers. Every client needs them, not only the GM's: `User#query` refuses on the
 * sender when the name is not in its own `CONFIG.queries`.
 */
export function registerActorQueries() {
  CONFIG.queries[QUERY_CREATE] = createActor;
  CONFIG.queries[QUERY_DISCARD] = discardActor;
  CONFIG.queries[QUERY_REVEAL] = revealCharacter;
}

/**
 * Create an actor for the sender: a draft owned by the sender, or the companion of a character the
 * sender owns, owned as that character is.
 * @param {{kind: string, name?: string, masterUuid?: string}} data
 * @param {{user: User}} context
 * @returns {Promise<string>}  The new actor's UUID.
 */
async function createActor(data, { user }) {
  refuseUnlessGM();
  if (data?.kind === "draft") return (await createDraftFor(user, data.name)).uuid;
  // Counted as the drafts are (createDraftFor): before the first await, a failure giving its place back.
  const tally = companionTallies.get(user.id) ?? { created: 0, pending: 0 };
  companionTallies.set(user.id, tally);
  if ((tally.created + tally.pending) >= COMPANIONS_PER_SESSION) {
    throw new Error(`${LIMIT_REFUSALS.companions} ${COMPANIONS_PER_SESSION} ${tally.created}`);
  }
  tally.pending++;
  try {
    const source = await actorSource({ kind: data?.kind, name: data?.name, masterUuid: data?.masterUuid }, user);
    const actor = await createFromSource(source);
    createdCompanions.set(actor.id, user.id);
    tally.created++;
    return actor.uuid;
  } finally {
    tally.pending--;
  }
}

/**
 * Create a draft for the sender, within two limits: without them a loop in a player's console made
 * the GM's client create actors without end.
 *
 * The drafts the sender holds are counted from the world, so discarding or finishing one makes
 * room, and drafts made before the limit count too. That count keeps an honest player's drafts in
 * check and stops nobody else: an owner can write the flags and the level it reads, and drop their
 * drafts out of it. The session tally is the one that holds. It counts every draft created, whatever
 * became of it, and is checked first, because discarding drafts does not help against it.
 *
 * The tally is this client's own: it starts over when the GM reloads, and another GM's client has
 * its own, whether it became the active GM or was asked from the console. So the real bound is
 * DRAFTS_PER_SESSION for each GM client and load, which a player can't raise. Keeping it in a world
 * setting would close that gap and then need a way to reset it.
 *
 * Both counts are read, and the draft's place taken, before the first await: requests sent together
 * would otherwise all read the same count. A creation that fails gives its place back.
 *
 * Companions are not counted here, so a player's drafts never stop a familiar or a drone. One per
 * master is read from documents too, and the owner of a master can unlink its companion from the
 * console and ask for another: they have a session tally of their own (COMPANIONS_PER_SESSION).
 *
 * Weighed and left out: a setting for the limits, which nobody asked for, and deleting old drafts
 * to make room, which is the player's to decide. Discarding and revealing need no limit: both act
 * only on the sender's own actors and create nothing. A user with Create New Actors never comes
 * here (requestActor).
 * @param {User} user
 * @param {string} [name]
 * @returns {Promise<Actor>}
 */
async function createDraftFor(user, name) {
  const tally = draftTallies.get(user.id) ?? { created: 0, pending: 0 };
  draftTallies.set(user.id, tally);
  if ((tally.created + tally.pending) >= DRAFTS_PER_SESSION) {
    throw new Error(`${LIMIT_REFUSALS.session} ${DRAFTS_PER_SESSION} ${tally.created}`);
  }
  const held = ownDrafts(user).length + tally.pending;
  if (held >= DRAFT_LIMIT) throw new Error(`${LIMIT_REFUSALS.held} ${DRAFT_LIMIT} ${held}`);
  tally.pending++;
  try {
    const actor = await createFromSource(await actorSource({ kind: "draft", name }, user));
    tally.created++;
    return actor;
  } finally {
    tally.pending--;
  }
}

/**
 * Delete an actor this module created for the sender, flagged as created for that user and owned
 * by them: a draft still at level 0, or a familiar or drone this client created for them in this
 * session. Anything else stays.
 * @param {{uuid: string}} data
 * @param {{user: User}} context
 * @returns {Promise<true>}
 */
async function discardActor(data, { user }) {
  refuseUnlessGM();
  const actor = (typeof data?.uuid === "string") ? foundry.utils.fromUuidSync(data.uuid) : null;
  // A world actor only: not a compendium entry, not a token's synthetic actor.
  if (!actor || (game.actors.get(actor.id) !== actor)) throw new Error(`${MODULE_ID} | no world actor ${data?.uuid}`);
  const kind = actor.getFlag(MODULE_ID, FLAG_KIND);
  const isDraft = (kind === "draft") && (actor.system.details?.level?.value === 0);
  const type = { familiar: "familiar", drone: "character" }[kind];
  const isCompanion = !!type && (actor.type === type) && (createdCompanions.get(actor.id) === user.id);
  if ((actor.getFlag(MODULE_ID, FLAG_CREATED_FOR) !== user.id) || !actor.testUserPermission(user, "OWNER") || !(isDraft || isCompanion)) {
    throw new Error(`${MODULE_ID} | ${user.name} may not discard ${actor.name}`);
  }
  await actor.delete();
  createdCompanions.delete(actor.id);
  return true;
}

/**
 * Raise to Limited the default ownership of a character the builder created hidden for the sender
 * (hideDraft), once it is created: flagged as created for that user, owned by them, made as a
 * draft, at level 1 or above. Only a GM or an Assistant GM may update ownership, so every other
 * user's "Create character" comes here. Only the UUID is read, and the default is only raised: one
 * a GM set above Limited stays.
 * @param {{uuid: string}} data
 * @param {{user: User}} context
 * @returns {Promise<true>}
 */
async function revealCharacter(data, { user }) {
  refuseUnlessGM();
  const actor = (typeof data?.uuid === "string") ? foundry.utils.fromUuidSync(data.uuid) : null;
  // A world actor only: not a compendium entry, not a token's synthetic actor.
  if (!actor || (game.actors.get(actor.id) !== actor) || (actor.type !== "character")) {
    throw new Error(`${MODULE_ID} | no world character ${data?.uuid}`);
  }
  if ((actor.getFlag(MODULE_ID, FLAG_CREATED_FOR) !== user.id) || !actor.testUserPermission(user, "OWNER")
    || (actor.getFlag(MODULE_ID, FLAG_KIND) !== "draft") || !(actor.system.details.level.value >= 1)) {
    throw new Error(`${MODULE_ID} | ${user.name} may not reveal ${actor.name}`);
  }
  const { LIMITED } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  if (actor.ownership.default < LIMITED) await actor.update({ "ownership.default": LIMITED });
  return true;
}

/**
 * The handlers act with the permissions of the client they run on. A query sent to another
 * player's client must not make that player create or delete something for the sender.
 */
function refuseUnlessGM() {
  if (!game.user.isGM) throw new Error(`${MODULE_ID} | only a GM's client creates or deletes actors`);
}
