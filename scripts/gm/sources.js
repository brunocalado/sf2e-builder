/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */


import { MODULE_ID, FLAG_CREATED_FOR, FLAG_KIND, FLAG_COMPANION_OF, COMPANION_FEATS } from "../constants.js";
import { createPlan, planFlags, readPlan } from "../build/plan-store.js";
import { loadDrones, droneArrival, droneCards, droneItems, droneOf, droneProblems, droneSystem, heldDroneFeats } from "../build/drone.js";

const NAME_LENGTH = 100;

/**
 * The source of an actor the builder creates, built from the request's kind, name and master
 * only. Both paths use it: a user with Create New Actors runs it on their own client, the GM's
 * client runs it for a user without, so the two get the same actor.
 *
 * Nothing else in the request reaches the source: an `ownership`, a `type` or `system` keys a
 * player sends from the console are dropped here.
 * @param {{kind: string, name?: string, masterUuid?: string}} request
 * @param {User} user  The user the actor is for. On the GM's client, the query's authenticated sender.
 * @returns {Promise<object>}
 */
export async function actorSource(request, user) {
  if (request?.kind === "familiar") return familiarSource(request, user);
  if (request?.kind === "drone") return droneSource(request, user);
  if (request?.kind !== "draft") throw new Error(`${MODULE_ID} | unknown actor kind: ${request?.kind}`);
  return {
    name: nameOf(request) || game.i18n.localize("SF2E_BUILDER.Preview.DefaultName"),
    type: "character",
    // Level 0 keeps the system from treating the draft as a finished level-1 character, and lets
    // the finished build arrive the way sf2e expects new items, one level at a time.
    system: { details: { level: { value: 0 } } },
    // The server adds the creating user as owner, which on the GM's path is the GM, who owns
    // everything anyway. The default is not set here: sf2e overrides it (see hideDraft).
    ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    flags: {
      [MODULE_ID]: {
        ...planFlags(createPlan())[MODULE_ID],
        [FLAG_CREATED_FOR]: user.id,
        [FLAG_KIND]: "draft"
      }
    }
  };
}

/**
 * A character's companion from its Familiar or Pet feat: a `familiar` actor linked to the master.
 * The master must be a world character the user owns that holds one of those feats and has no
 * familiar yet: sf2e keeps one familiar reference per character, so a second would fight the first.
 * The companion is owned as its master is, so a GM levelling a player's character makes it the
 * player's.
 */
function familiarSource(request, user) {
  const master = ownedMaster(request, user);
  const kind = companionKind(master);
  if (!kind) throw new Error(`${MODULE_ID} | ${master.name} has no Familiar or Pet feat`);
  if (familiarOf(master)) throw new Error(`${MODULE_ID} | ${master.name} already has a familiar`);
  return {
    name: nameOf(request) || game.i18n.localize(`SF2E_BUILDER.Companion.Default.${kind}`),
    type: "familiar",
    system: { master: { id: master.id, ability: masterAbility(master) } },
    ownership: foundry.utils.deepClone(master._source.ownership),
    flags: { [MODULE_ID]: { [FLAG_CREATED_FOR]: user.id, [FLAG_KIND]: "familiar" } }
  };
}

/**
 * A Mechanic's drone: a robot companion `character` built from this module's drone pack, at its
 * master's level. The master must be a world character the user owns that holds the Drone
 * exocortex and has no drone yet.
 *
 * The drone is built from the master's plan flag (`companions.drone`), which its owner can write
 * anything into, so nothing in it is taken as it is: every slug is looked up in this module's pack
 * alone, and what the drone gets at each level is read from the Mechanic feats the master holds.
 * A slug the pack does not hold, a customization of a grade the master's feats do not give, or a
 * choice not among an item's own options refuses the request: an unanswered ChoiceSet would open
 * its prompt on this client. A customization not chosen yet does not: the drone is built without it.
 *
 * The items travel beside the source, not in it: a GrantItem runs only for items created on an
 * actor that already exists, so `createFromSource` creates them after the drone.
 */
async function droneSource(request, user) {
  const master = ownedMaster(request, user);
  const level = master.system.details.level.value;
  const arrival = droneArrival(master);
  if ((level < 1) || (arrival === null)) throw new Error(`${MODULE_ID} | ${master.name} has no Drone exocortex`);
  if (droneOf(master)) throw new Error(`${MODULE_ID} | ${master.name} already has a drone`);
  const drone = readPlan(master)?.companions?.drone;
  const content = await loadDrones();
  const cards = droneCards(heldDroneFeats(master).filter(feat => feat.level <= level), arrival);
  const problems = droneProblems(drone, cards, level, content).filter(problem => problem.stops);
  if (problems.length) throw new Error(`${MODULE_ID} | ${master.name}'s drone: ${problems.map(problem => problem.text).join(" ")}`);
  return {
    name: nameOf(request) || game.i18n.localize("SF2E_BUILDER.Drone.Default"),
    type: "character",
    system: droneSystem(level),
    ownership: foundry.utils.deepClone(master._source.ownership),
    flags: { [MODULE_ID]: { [FLAG_CREATED_FOR]: user.id, [FLAG_KIND]: "drone", [FLAG_COMPANION_OF]: master.id } },
    items: droneItems(drone, cards, level, content)
  };
}

/**
 * The character a companion is asked for: a world character the user owns.
 * @returns {Actor}
 */
function ownedMaster(request, user) {
  const master = (typeof request.masterUuid === "string") ? foundry.utils.fromUuidSync(request.masterUuid) : null;
  // A world actor only: not a compendium entry, not a token's synthetic actor.
  if (!master || (game.actors.get(master.id) !== master) || (master.type !== "character")) {
    throw new Error(`${MODULE_ID} | no world character ${request.masterUuid}`);
  }
  if (!master.testUserPermission(user, "OWNER")) throw new Error(`${MODULE_ID} | ${user.name} does not own ${master.name}`);
  return master;
}

/**
 * sf2e's current schema version: the registered default of its `worldSchemaVersion` setting, which
 * sf2e sets to its migration runner's latest version. The module cannot import that runner.
 * @returns {number|null}  null when the setting is not registered.
 */
export function latestSchemaVersion() {
  const version = game.settings.settings.get(`${game.system.id}.worldSchemaVersion`)?.default;
  return Number.isFinite(version) ? version : null;
}

/**
 * Create an actor from `actorSource`'s source. A familiar is created first and linked to its master
 * after, the order sf2e's own familiar sheet uses: the first time a familiar is prepared with a
 * master, sf2e caches it on the master, and the creating client prepares a temporary copy with no
 * id before the real actor exists. Linked in the creation data, that client keeps the copy, and the
 * familiar it shows stops following the master's level until a reload (measured on sf2e 1.7.2).
 *
 * A drone is created, then its items, then set to full HP. A failure on the way deletes it. A draft
 * is created hidden from the other players (hideDraft).
 *
 * Every kind is created with sf2e's current schema version (latestSchemaVersion). sf2e stamps it
 * only on a creation source that has none of `flags`, `items` and `system`, and every source here
 * has them, so the actor was created with none. On each world load sf2e then took the lowest actor
 * version as the world's, ran its migrations and opened its Migration Summary, and the version
 * stayed empty (measured on Foundry 14.371, sf2e 1.7.2). The version comes from here, never from
 * the request. Creating with name and type and writing `system` and `flags` in an update after was
 * weighed: the actor would exist for a moment as an unflagged level-1 character, and a failed second
 * write would need a rollback. Actors made before this get the version from stampOldActors.
 * @param {object} source
 * @returns {Promise<Actor>}
 */
export async function createFromSource(source) {
  const documentClass = CONFIG.Actor.documentClass;
  const version = latestSchemaVersion();
  if (version !== null) source = { ...source, system: { ...source.system, _migration: { version } } };
  if (source.flags?.[MODULE_ID]?.[FLAG_KIND] === "drone") {
    const { items, ...actorData } = source;
    const actor = await documentClass.create(actorData);
    try {
      await actor.createEmbeddedDocuments("Item", items);
      await actor.update({ "system.attributes.hp.value": actor.hitPoints.max });
    } catch (error) {
      await actor.delete().catch(console.error);
      throw error;
    }
    return actor;
  }
  if (source.flags?.[MODULE_ID]?.[FLAG_KIND] === "draft") return documentClass.create(source, { [MODULE_ID]: { hidden: true } });
  const { master, ...system } = source.system;
  const actor = await documentClass.create({ ...source, system });
  try {
    await actor.update({ system: { master } });
  } catch (error) {
    await actor.delete().catch(console.error);
    throw error;
  }
  return actor;
}

/**
 * A `ready` hook: the world actors an earlier version of the builder created without a schema
 * version get the current one, in one update. sf2e takes the lowest world actor version as the
 * world's on every load a GM makes (`storeInitialWorldVersions` looks for its stored versions under
 * `pf2e.*` keys, which an sf2e world never has), so one empty version lowered the world, its
 * migration ran with nothing to run, nothing stamped the actor, and the Migration Summary opened on
 * every load (measured on Foundry 14.371, sf2e 1.7.2).
 *
 * The active GM's client writes, and only while the world's `worldSchemaVersion` is the latest.
 * Lower, sf2e is about to run its pending migrations over every world actor, and they stamp each
 * one themselves; writing alongside them is not needed. A second GM's load leaves the world lowered
 * that way (sf2e migrates on the active GM's client only), so the next load is such a one. At this
 * hook the setting still holds what the previous load left: sf2e's own `ready` runs first, but
 * lowers the setting only after a server round trip, seconds later. On every load measured, sf2e
 * looked at the actors before this update landed, so the summary opens one last time on the load
 * that repairs. A second run finds nothing to stamp.
 *
 * Only this module's actors, by their kind flag, and only world actors, the ones sf2e looks at: an
 * actor another module made without a version is that module's to fix.
 *
 * Two alternatives lost. Leaving the actors to sf2e's "Remigrate": the GM would see the summary on
 * every load until they found that button, for a fault of this module. Waiting for sf2e to look up
 * its own keys: the summary would stop, and the versions would stay empty.
 */
export async function stampOldActors() {
  if (!game.users.activeGM?.isSelf) return;
  const version = latestSchemaVersion();
  if ((version === null) || (game.settings.get(game.system.id, "worldSchemaVersion") !== version)) return;
  const updates = game.actors
    .filter(actor => actor.getFlag(MODULE_ID, FLAG_KIND) && (actor.schemaVersion === null))
    .map(actor => ({ _id: actor.id, system: { _migration: { version } } }));
  if (updates.length) await CONFIG.Actor.documentClass.updateDocuments(updates);
}

/**
 * A `preCreateActor` hook: a draft is created hidden from the other players (default None), and
 * "Create character" raises it to sf2e's own default (revealCharacter). A draft shows another
 * player nothing but a name, yet every player's Actors directory listed every unfinished draft.
 *
 * It runs on the creating client, which is the GM's for a draft made through the `createActor`
 * query and the user's own for a user with Create New Actors. Not in the source, nor as an update:
 * sf2e's `ActorPF2e.createDocuments` sets every character's default to Limited whatever the source
 * says, and the server lets only a GM or an Assistant GM update ownership, so a player could never
 * lower it afterwards. This hook runs after sf2e's override, and the server takes ownership in the
 * creation data from its creator (both measured on Foundry 14.371, sf2e 1.7.2).
 *
 * Keyed on the creation option `createFromSource` passes for a draft, not on the `kind: "draft"`
 * flag: a finished character keeps that flag, so a duplicate of one, or one imported back from a
 * compendium, would be hidden too.
 *
 * Hidden drafts need no "Builder drafts" folder: another player no longer sees them and a user
 * holds one draft (resumeOrCreate), so a folder would only tidy the GM's view, at the cost of a
 * folder created through the GM's client and a move out of it on creation.
 * @param {Actor} actor  The pending document.
 * @param {object} data
 * @param {object} options  The creation operation.
 */
export function hideDraft(actor, data, options) {
  if (options[MODULE_ID]?.hidden) actor.updateSource({ "ownership.default": CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE });
}

/**
 * What a character's companion is, from the feats it holds: a familiar with the Familiar feat (a
 * familiar is a pet with special abilities, so Pet adds nothing to it), a pet with Pet alone.
 * @param {Actor} master
 * @returns {"familiar"|"pet"|null}
 */
export function companionKind(master) {
  const slugs = new Set(master.itemTypes.feat.map(feat => feat.slug));
  if (slugs.has(COMPANION_FEATS.familiar)) return "familiar";
  if (slugs.has(COMPANION_FEATS.pet)) return "pet";
  return null;
}

/**
 * The attribute a familiar takes from its master (`system.master.ability`): the master's
 * spellcasting attribute, which a familiar may use for Perception, Acrobatics and Stealth. A pet
 * has none.
 * @param {Actor} master
 * @returns {string|null}
 */
export function masterAbility(master) {
  if (companionKind(master) !== "familiar") return null;
  const entry = master.itemTypes.spellcastingEntry.find(item => item.system.ability?.value);
  return entry?.system.ability.value ?? master.system.details.keyability?.value ?? null;
}

/**
 * The `familiar` actor linked to a character, if any.
 * @param {Actor} master
 * @returns {Actor|undefined}
 */
export function familiarOf(master) {
  return game.actors.find(actor => (actor.type === "familiar") && (actor._source.system.master?.id === master.id));
}

function nameOf(request) {
  return (typeof request.name === "string") ? request.name.trim().slice(0, NAME_LENGTH) : "";
}
