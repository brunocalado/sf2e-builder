/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The compendium catalogue: every ancestry, heritage, background, class, feat (features included),
 * spell and familiar ability the world's Item packs hold, read from their indexes, never as
 * documents, and the world Items of those types the user may observe.
 *
 * Pack ids are never written here: the world may hold homebrew or Paizo module packs. The one
 * exception is this module's own drone pack: its class, chassis and customizations are a robot's,
 * never a character's, so it is read apart (`catalogue.drones`). A pack is
 * read when its plain index, which core loads for every pack before `ready`, holds an entry of a
 * wanted type; only those packs are asked for fields. Asking every Item pack for fields cost 24 s
 * cold (measured 2026-12-11), against 3 s for the feats pack alone.
 *
 * Built once per session unless the world's item sources change: a pack created or deleted, an
 * entry added to or removed from one, or a world Item created, edited, deleted or shown to the user,
 * changes the signature it was built from, and the next load builds again. Comparing a signature on
 * each load needs no hook for compendium creation or deletion, whose names were not confirmed on
 * v14, nor one for each change inside a pack, and cannot miss a case; a Refresh button was weighed
 * too, and lost as one more control for something the builder can tell by itself. A pack entry
 * edited in place keeps the signature and waits for a reload.
 *
 * World Items are the homebrew a GM keeps in the Items directory, which native creation takes by
 * drag and drop. Each is a catalogue entry under its own UUID (`Item.<id>`), shaped like an index
 * entry but holding its whole `system`; only those the user may observe are read (canObserve).
 * World Actors, items inside actors and drag and drop onto the builder are not sources, and sf2e's
 * ChoiceSets, which query packs only, never offer a world Item.
 */

import { DRONE_PACK } from "../constants.js";
import { canObserve } from "../helpers.js";
import { loadDrones } from "./drone.js";

const ABC_TYPES = ["ancestry", "heritage", "background", "class"];
const WANTED_TYPES = [...ABC_TYPES, "feat", "spell"];
// Familiar, master and pet abilities are `action` items of category "familiar"; the other actions
// in those packs (sf2e.actions, the bestiary glossary) are read with them and dropped.
const ACTION_TYPE = "action";

// The fields sf2e 1.7.2's ChoiceSet asks for when it queries a feat pack
// (ChoiceSetRuleElement#queryCompendium). Core refetches a whole index whenever a getIndex call
// asks for a field the last one did not, so the catalogue asks for at least these: the system's
// later ChoiceSet queries then stay on the cached index instead of refetching every feat pack.
const CHOICE_SET_QUERY_FIELDS = [
  "flags",
  "system.ancestry",
  "system.baseItem",
  "system.category",
  "system.damage.damageType",
  "system.group",
  "system.level",
  "system.maxTakable",
  "system.range",
  "system.runes",
  "system.sanctification",
  "system.slug",
  "system.traits",
  "system.usage"
];

// Physical item types the Equipment step lists. Its fields include the ChoiceSet query fields for
// the same reason as the feats: sf2e's ChoiceSets query the equipment pack too (a dwarf's weapon).
export const GEAR_TYPES = ["weapon", "armor", "shield", "equipment", "consumable", "ammo", "backpack"];
const GEAR_FIELDS = [
  ...CHOICE_SET_QUERY_FIELDS,
  "system.price", "system.bulk", "system.grade", "system.rules"
];
// Every type the catalogue or the gear reads: a world Item of another type changes neither.
const SOURCE_TYPES = new Set([...WANTED_TYPES, ACTION_TYPE, ...GEAR_TYPES]);

const FIELDS_BY_TYPE = {
  ancestry: [
    "system.slug", "system.traits", "system.rules", "system.items", "system.boosts", "system.flaws",
    "system.hp", "system.size", "system.speed", "system.vision", "system.languages", "system.additionalLanguages"
  ],
  heritage: ["system.slug", "system.traits", "system.rules", "system.ancestry"],
  background: ["system.slug", "system.traits", "system.rules", "system.items", "system.boosts", "system.trainedSkills"],
  class: [
    "system.slug", "system.traits", "system.rules", "system.items", "system.keyAbility", "system.hp",
    "system.perception", "system.savingThrows", "system.trainedSkills", "system.spellcasting",
    "system.ancestryFeatLevels", "system.classFeatLevels", "system.generalFeatLevels",
    "system.skillFeatLevels", "system.skillIncreaseLevels"
  ],
  feat: [...CHOICE_SET_QUERY_FIELDS, "system.prerequisites", "system.actionType", "system.actions"],
  spell: ["system.slug", "system.traits", "system.level"],
  [ACTION_TYPE]: [...CHOICE_SET_QUERY_FIELDS, "system.rules"]
};

let loading = null;
let loaded = null;
let loadingGear = null;
// The sourceSignature the catalogue and the gear were built from.
let builtFrom = null;
const onRebuild = [];

/**
 * Empty a cache of item documents read by UUID whenever the catalogue is rebuilt, so a deleted
 * pack's entries stop resolving and a new pack's are read. A registry rather than imports: the
 * caches' modules import this one.
 * @param {() => void} clear
 */
export function clearOnRebuild(clear) {
  onRebuild.push(clear);
}

/**
 * The world's Item packs with their entry counts, and the world Items the user may observe with
 * their last change: changes when a pack, an entry or a world Item comes or goes, when a world Item
 * is edited, and when one is shown to or hidden from the user (an ownership update is an edit).
 */
function sourceSignature() {
  const packs = game.packs.filter(pack => pack.metadata.type === "Item")
    .map(pack => `${pack.collection}:${pack.index.size}`);
  const items = observableItems(SOURCE_TYPES).map(item => `${item.id}:${item._stats.modifiedTime}`);
  return [...packs, ...items].sort().join("|");
}

/** The world Items of some types the user may observe. */
function observableItems(types) {
  return game.items.filter(item => types.has(item.type) && canObserve(item));
}

/** World Items as catalogue entries: shaped like a pack's index entries, with their raw `system`. */
function worldEntries(types) {
  return observableItems(types).map(item => {
    const { _id, name, img, type, system } = item.toObject();
    return { _id, uuid: item.uuid, name, img, type, system };
  });
}

/**
 * Forget the catalogue and the gear when the sources changed since they were built. A window
 * already open keeps the catalogue it loaded; the next one gets the new one.
 */
function checkSources() {
  const signature = sourceSignature();
  if (signature === builtFrom) return;
  if (builtFrom !== null) {
    loading = null;
    loadingGear = null;
    for (const clear of onRebuild) clear();
  }
  builtFrom = signature;
}

/**
 * Load the catalogue, built once per session or again when the sources changed. Call it when the
 * builder opens, so the indexes arrive in the background and never on the click that needs them.
 * @returns {Promise<Catalogue>}
 */
export function loadCatalogue() {
  checkSources();
  if (!loading) {
    const promise = buildCatalogue().then(catalogue => {
      // A rebuild started since supersedes this one.
      if (loading === promise) loaded = catalogue;
      return catalogue;
    }, error => {
      if (loading === promise) loading = null;
      throw error;
    });
    loading = promise;
  }
  return loading;
}

/**
 * The catalogue once loaded, for the checks that run synchronously over a preview; every preview
 * waits for it first.
 * @returns {Catalogue|null}
 */
export function loadedCatalogue() {
  return loaded;
}

/**
 * The physical items the Equipment step sells, loaded apart from the rest, and again when the
 * sources changed: start it after the catalogue resolves, so the gear packs never delay the feat
 * and spell lists.
 * @returns {Promise<{byUuid: Map<string, object>, byType: Record<string, object[]>}>}  Entries per
 *   type sorted by level, then name.
 */
export function loadGear() {
  checkSources();
  if (!loadingGear) {
    const promise = buildGear().catch(error => {
      if (loadingGear === promise) loadingGear = null;
      throw error;
    });
    loadingGear = promise;
  }
  return loadingGear;
}

/**
 * @typedef {object} Catalogue
 * @property {Map<string, object>} byUuid           Every index entry by its UUID.
 * @property {Record<string, object[]>} byType      Entries per wanted type, sorted by name.
 * @property {object[]} familiarAbilities           Familiar, master and pet abilities, sorted by name.
 * @property {Map<string, object[]>} featsByCategory Feats per `system.category`, sorted by level then name.
 * @property {Map<number, object[]>} byLevel        Feats and spells per `system.level.value`.
 * @property {Map<string, object[]>} byTrait        Feats and spells per trait.
 * @property {import("./drone.js").DroneContent} drones  The drone pack, for a Mechanic's drone.
 */

async function buildCatalogue() {
  const wanted = new Set(WANTED_TYPES);
  const read = [...WANTED_TYPES, ACTION_TYPE];
  const packs = game.packs.filter(pack => (pack.metadata.type === "Item") && (pack.collection !== DRONE_PACK)
    && pack.index.some(entry => read.includes(entry.type)));

  const [drones, ...indexes] = await Promise.all([loadDrones(), ...packs.map(pack => {
    const types = new Set(pack.index.map(entry => entry.type));
    const fields = new Set(read.filter(type => types.has(type)).flatMap(type => FIELDS_BY_TYPE[type]));
    return pack.getIndex({ fields: [...fields] });
  })]);

  const catalogue = {
    byUuid: new Map(),
    byType: Object.fromEntries(WANTED_TYPES.map(type => [type, []])),
    familiarAbilities: [],
    featsByCategory: new Map(),
    byLevel: new Map(),
    byTrait: new Map(),
    drones
  };
  const push = (map, key, entry) => {
    const list = map.get(key);
    if (list) list.push(entry);
    else map.set(key, [entry]);
  };

  for (const entry of [...indexes.flatMap(index => index.contents), ...worldEntries(new Set(read))]) {
    if ((entry.type === ACTION_TYPE) && (entry.system?.category === "familiar")) {
      catalogue.byUuid.set(entry.uuid, entry);
      catalogue.familiarAbilities.push(entry);
    }
    if (!wanted.has(entry.type)) continue;
    catalogue.byUuid.set(entry.uuid, entry);
    catalogue.byType[entry.type].push(entry);
    if ((entry.type !== "feat") && (entry.type !== "spell")) continue;
    if (entry.type === "feat") push(catalogue.featsByCategory, entry.system?.category ?? "", entry);
    push(catalogue.byLevel, entry.system?.level?.value ?? 0, entry);
    for (const trait of entry.system?.traits?.value ?? []) push(catalogue.byTrait, trait, entry);
  }

  const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang);
  const byLevelThenName = (a, b) => ((a.system?.level?.value ?? 0) - (b.system?.level?.value ?? 0)) || byName(a, b);
  for (const list of Object.values(catalogue.byType)) list.sort(byName);
  catalogue.familiarAbilities.sort(byName);
  for (const list of catalogue.featsByCategory.values()) list.sort(byLevelThenName);
  for (const list of catalogue.byLevel.values()) list.sort(byName);
  for (const list of catalogue.byTrait.values()) list.sort(byLevelThenName);
  return catalogue;
}

async function buildGear() {
  const wanted = new Set(GEAR_TYPES);
  const packs = game.packs.filter(pack => (pack.metadata.type === "Item") && (pack.collection !== DRONE_PACK)
    && pack.index.some(entry => wanted.has(entry.type)));
  const indexes = await Promise.all(packs.map(pack => pack.getIndex({ fields: GEAR_FIELDS })));

  const gear = { byUuid: new Map(), byType: Object.fromEntries(GEAR_TYPES.map(type => [type, []])) };
  for (const entry of [...indexes.flatMap(index => index.contents), ...worldEntries(wanted)]) {
    if (!wanted.has(entry.type)) continue;
    gear.byUuid.set(entry.uuid, entry);
    gear.byType[entry.type].push(entry);
  }
  const byLevelThenName = (a, b) => ((a.system?.level?.value ?? 0) - (b.system?.level?.value ?? 0))
    || a.name.localeCompare(b.name, game.i18n.lang);
  for (const list of Object.values(gear.byType)) list.sort(byLevelThenName);
  return gear;
}
