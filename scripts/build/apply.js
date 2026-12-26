/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Creating the character a plan describes, on its level-0 draft, through the level-0 route:
 *
 * 1. ancestry, heritage and background, with their attribute choices;
 * 2. the class, with its key attribute. At level 0 sf2e grants none of its features;
 * 3. the ABC `system.items` up to level 1 (class features, the background's feat, ancestry
 *    features), each ChoiceSet holding the plan's `selection`;
 * 4. the slotted and bonus feats, the lores, the spellcasting entries and their spells;
 * 5. one actor update: level 1, attribute boosts, skill ranks, languages, the focus pool.
 *
 * sf2e's ChoiceSet opens its prompt during `preCreate` whenever an item arrives without a
 * selection it offers, and there is no option or hook to answer it from outside. So every answer
 * travels inside the sources (see routeAnswers). Before anything is written, every ChoiceSet the
 * preview met is checked to have an answer that can travel that way.
 *
 * Raising the level from 0 to 1 last lets `CharacterPF2e#_preUpdate` find every level-1 class
 * feature already present (by `sourceId`), so it grants nothing twice.
 *
 * Everything is written to a draft the user owns: embedded items and an update, which a Player
 * may do without Create New Actors. A failure deletes the items this call created.
 */

import { MODULE_ID, MAX_LEVEL } from "../constants.js";
import { buildPreview, previewInfo, creationSources, choiceFlag } from "./preview.js";
import { casterOf, slotsAt, laterLists, signaturePicks } from "./spellcasting.js";
import { savePlan } from "./plan-store.js";
import { loadCatalogue } from "./catalogue.js";
import { validate } from "./validate.js";
import { lineSource, priceLine } from "../gear/price.js";
import { spend, startLevelOf } from "../gear/wealth.js";
import { writeCompanion } from "./companions.js";
import { writeDrone } from "./drone-apply.js";
import { boostSlot, gradualBoosts, systemBoosts } from "./boosts.js";
import { actorExtras, increasesAt } from "./extra-slots.js";
import { trainedAt } from "./ranks.js";
import { listText, pluralText } from "../helpers.js";

const ABC_TYPES = ["ancestry", "heritage", "background", "class"];

/** A creation refused before anything was written, or rolled back; `message` is for the user. */
export class CreateError extends Error {}

/**
 * Create the character on its draft.
 * @param {Actor} actor  The draft: level 0, no ancestry, heritage, background or class.
 * @param {object} plan  A plan with nothing pending at level 1.
 * @param {object} [options]
 * @param {(step: number) => void} [options.onStep]  Called before each of the five steps.
 * @returns {Promise<Actor>}
 */
export async function createFromPlan(actor, plan, { onStep } = {}) {
  if ((actor.system.details.level.value !== 0) || actor.items.some(item => ABC_TYPES.includes(item.type))) {
    throw new CreateError(t("NotDraft"));
  }

  const preview = await buildPreview(plan, { level: 1, name: actor.name, img: actor.img });
  const { entries, lores, system } = await creationSources(plan);
  routeAnswers(entries, previewInfo(preview));
  const spells = await spellSources(plan, preview);

  const before = new Set(actor.items.map(item => item.id));
  const create = sources => (sources.length ? actor.createEmbeddedDocuments("Item", sources, { keepId: true }) : []);
  const ofStep = step => entries.filter(entry => stepOf(entry) === step);
  try {
    onStep?.(1);
    await create(ofStep(1).map(e => e.source));
    onStep?.(2);
    await create(ofStep(2).map(e => e.source));

    // sf2e already added the ABC `system.items` its level filter lets through at level 0.
    onStep?.(3);
    const present = new Set(actor.items.map(item => item.sourceId).filter(Boolean));
    await create(ofStep(3).filter(e => !present.has(e.key)).map(e => e.source));

    onStep?.(4);
    await create([...ofStep(4).map(e => e.source), ...lores, ...spells.items]);

    onStep?.(5);
    system.resources = { focus: { value: spells.focusPoints } };
    await actor.update({ system });
    // sf2e moves current HP by the change in maximum when the level changes, from whatever the
    // draft held at level 0; a new character starts at full HP, which needs its own update.
    await actor.update({ "system.attributes.hp.value": actor.hitPoints.max });
  } catch (error) {
    await rollBack(actor, before);
    if (error instanceof CreateError) throw error;
    console.error(error);
    throw new CreateError(t("Failed", { error: error.message }));
  }
  return actor;
}

/** Which of the five steps creates a plan entry. */
function stepOf(entry) {
  if (entry.source.type === "class") return 2;
  if (ABC_TYPES.includes(entry.source.type)) return 1;
  return (entry.step === "feats") ? 4 : 3;
}

/**
 * Route the plan's answers into the sources, and refuse a creation in which any ChoiceSet would
 * reach sf2e without its answer. An item created here holds its answers as `selection` already
 * (creationSources). An item a GrantItem of such an item adds gets them through that GrantItem's
 * `preselectChoices`, which takes a string or a number. An item granted further down is cloned by
 * a GrantItem straight from the pack, which can carry only the pack's own preselections: a plan
 * answer there has no way in.
 *
 * Creating that deeper item first, for sf2e's GrantItem to find and link, was tried: the granter's
 * ChoiceSet then no longer offers the item (sf2e hides feats already held) and prompts.
 * @param {{key: string, source: object}[]} entries  The items created directly, by plan key.
 * @param {import("./preview.js").PreviewInfo} info
 */
function routeAnswers(entries, info, isWritten = () => true) {
  const byKey = new Map(entries.map(entry => [entry.key, entry]));
  const grantById = new Map(info.grants.map(grant => [grant.id, grant]));
  const unanswered = [];

  for (const choice of info.choices) {
    if (!isWritten(choice)) continue;
    if ((choice.status === "inactive") || ((choice.status === "ok") && choice.preset)) continue;
    if (choice.status !== "ok") {
      unanswered.push(choice);
      continue;
    }
    const grant = grantById.get(choice.sourceId);
    if (!grant) continue;
    const granter = byKey.get(grant.granter);
    const rule = granter?.source.system.rules[Number(grant.key.slice(grant.key.lastIndexOf(">") + 1))];
    if (!rule || !["string", "number"].includes(typeof choice.answer)) {
      unanswered.push(choice);
      continue;
    }
    rule.preselectChoices = { ...(rule.preselectChoices ?? {}), [choice.flag]: choice.answer };
  }

  if (unanswered.length) {
    const list = unanswered.map(choice => t("Choice", { item: choice.itemName, flag: choice.flag }));
    throw new CreateError(t("Unanswered", { choices: listText(list) }));
  }
}

/**
 * Raise a created character one level, to `n`, from its plan, without any system prompt: the same
 * route as creation, one level up.
 *
 * 1. the class features of level n, created by the builder with their ChoiceSet answers. sf2e's
 *    `CharacterPF2e#_preUpdate` then finds them by `sourceId` and grants nothing twice;
 * 2. the feats planned in the level's slots, its bonus feats and a class feature's extra feat (no
 *    location), the Lores the level trains, and the spells it adds;
 * 3. the spellcasting entry's slots raised to the class table's row for level n, and the mark on the
 *    spells it already holds that the plan makes signature spells at level n;
 * 4. the companion of a Familiar or Pet card at level n, created and linked the first time, with
 *    the card's abilities (writeCompanion). Its level follows its master's; on every level its
 *    current HP moves up with its maximum, as sf2e moves the master's. The drone, a character of
 *    its own, gets level n and what the plan's drone card of level n adds (writeDrone);
 * 5. one actor update: the level, the skills trained and raised, the level's languages and
 *    attribute boosts. Lores are lore items, raised beside it.
 *
 * Only what level n adds is written. Nothing already on the actor is changed but the entry's slot
 * counts, the signature marks and the ranks the plan raises, and a rank the sheet set higher than the
 * plan is kept. A caller that wants several levels calls this once per level, in order. A failure
 * deletes the items this call created, puts back the slots, marks and lore ranks it changed, discards a
 * companion it created (or puts back the abilities of one it changed), and takes the drone back to
 * level n − 1.
 * @param {Actor} actor  A created character at level n − 1.
 * @param {object} plan
 * @param {number} n
 * @returns {Promise<Actor>}
 */
export async function applyLevel(actor, plan, n) {
  const current = actor.system.details.level.value;
  if (!Number.isInteger(n) || (n < 2) || (n > MAX_LEVEL) || (current !== n - 1) || !actor.class) {
    throw new CreateError(t("LevelUp.NotNext", { level: n }));
  }

  const catalogue = await loadCatalogue();
  const preview = await buildPreview(plan, { level: n, name: actor.name, img: actor.img });
  const info = previewInfo(preview);
  const pending = validate(plan, preview, catalogue).filter(issue => (issue.kind === "pending") && (issue.level === n));
  if (pending.length) throw new CreateError(pluralText("SF2E_BUILDER.Create.LevelUp.Pending", pending.length, { level: n }));

  const { entries, lores, system } = await creationSources(plan, { level: n });
  const present = new Set(actor.items.map(item => item.sourceId).filter(Boolean));
  // A class feature's `system.location` names its class (or ancestry…) by the id the sources gave
  // it, a fresh one on every call: it is pointed at the item the actor holds, as at creation.
  const abcIds = new Map(entries.filter(entry => ABC_TYPES.includes(entry.source.type))
    .map(entry => [entry.source._id, actor[entry.source.type]?.id ?? null]));
  const features = [];
  const feats = [];
  for (const entry of entries) {
    if ((entry.level !== n) || ABC_TYPES.includes(entry.source.type)) continue;
    if (entry.step !== "feats") {
      if (present.has(entry.key)) continue;
      const location = entry.source.system.location;
      if (abcIds.has(location)) entry.source.system.location = abcIds.get(location);
      features.push(entry);
      continue;
    }
    // A bonus feat has no slot to compare: one the sheet already holds from this level is kept.
    if (entry.bonus) {
      const uuid = entry.source._stats.compendiumSource;
      if (!actor.itemTypes.feat.some(feat => !feat.system.location && (feat.sourceId === uuid) && (feat.system.level.taken === n))) feats.push(entry);
      continue;
    }
    // A slot the sheet already filled: the same feat is already there; another one is not the plan's.
    const slot = entry.source.system.location;
    const held = actor.itemTypes.feat.find(feat => feat.system.location === slot);
    if (!held) feats.push(entry);
    else if (held.sourceId !== entry.source._stats.compendiumSource) {
      throw new CreateError(t("LevelUp.SlotTaken", { slot, feat: held.name }));
    }
  }
  const written = [...features, ...feats];
  routeAnswers(written, info, writtenBy(written, info));

  const spells = await laterSpellSources(actor, plan, preview, n);

  // The increases of level n, a class feature's extra one included, on top of the rank the actor
  // holds (or the plan's rank before n, when the class or the background trains the skill and the
  // source still reads 0). A skill the level trains has rank 1 in the plan before its increases.
  const counts = {};
  for (const slug of increasesAt(plan, n, actorExtras(preview))) counts[slug] = (counts[slug] ?? 0) + 1;
  const trained = trainedAt(plan, n);
  const skills = {};
  for (const slug of new Set([...trained, ...Object.keys(counts)])) {
    if (!(slug in CONFIG.PF2E.skills)) continue;
    const count = counts[slug] ?? 0;
    const planned = system.skills[slug]?.rank ?? 0;
    const held = actor._source.system.skills?.[slug]?.rank ?? 0;
    skills[slug] = { rank: Math.min(Math.max(held, planned - count) + count, 4) };
  }
  const { sluggify } = game.pf2e.system;
  const loreUpdates = [];
  for (const lore of actor.itemTypes.lore) {
    const slug = sluggify(lore.name);
    const count = counts[slug];
    if (!count) continue;
    const planned = lores.find(source => sluggify(source.name) === slug)?.system.proficient.value ?? 0;
    const held = lore._source.system.proficient?.value ?? 0;
    loreUpdates.push({ _id: lore.id, "system.proficient.value": Math.min(Math.max(held, planned - count) + count, 4), held });
  }
  const heldLores = new Set(actor.itemTypes.lore.map(lore => sluggify(lore.name)));
  const newLores = lores.filter(({ name }) => trained.includes(sluggify(name)) && !heldLores.has(sluggify(name)));

  const update = { "system.details.level.value": n };
  if (Object.keys(skills).length) update["system.skills"] = skills;
  // Added to what the sheet holds, which may be more than the plan knows.
  const languages = plan.levels?.[n]?.languages ?? [];
  if (languages.length) {
    update["system.details.languages.value"] = [...new Set([...(actor._source.system.details.languages?.value ?? []), ...languages])];
  }
  const gradual = gradualBoosts();
  const boostSet = boostSlot(n, gradual)?.set;
  if (boostSet) update[`system.build.attributes.boosts.${boostSet}`] = systemBoosts(plan.boosts?.levels?.[boostSet], gradual);

  const before = new Set(actor.items.map(item => item.id));
  const create = sources => (sources.length ? actor.createEmbeddedDocuments("Item", sources, { keepId: true }) : []);
  let spellsChanged = false;
  let loresChanged = false;
  let companion = null;
  let drone = null;
  try {
    await create(features.map(e => e.source));
    await create([...feats.map(e => e.source), ...newLores, ...spells.items]);
    if (spells.updates.length) {
      spellsChanged = true;
      await actor.updateEmbeddedDocuments("Item", spells.updates);
    }
    if (loreUpdates.length) {
      loresChanged = true;
      await actor.updateEmbeddedDocuments("Item", loreUpdates.map(({ held, ...rest }) => rest));
    }
    companion = await writeCompanion(actor, plan, n, catalogue);
    drone = await writeDrone(actor, plan, n, catalogue);
    await actor.update(update);
  } catch (error) {
    if (drone) await drone.undo().catch(console.error);
    if (companion) await companion.undo().catch(console.error);
    await rollBack(actor, before);
    const restore = [];
    if (spellsChanged) restore.push(...spells.restores.filter(u => actor.items.has(u._id)));
    if (loresChanged) restore.push(...loreUpdates.filter(u => actor.items.has(u._id)).map(u => ({ _id: u._id, "system.proficient.value": u.held })));
    if (restore.length) await actor.updateEmbeddedDocuments("Item", restore).catch(console.error);
    if (error instanceof CreateError) throw error;
    console.error(error);
    throw new CreateError(t("LevelUp.Failed", { level: n, error: error.message }));
  }
  if (companion) await companion.finish().catch(console.error);
  if (drone) await drone.finish().catch(console.error);
  return actor;
}

/**
 * Which ChoiceSets a level-up writes: those of the items it creates, and of what those items grant,
 * however deep. A ChoiceSet of an item already on the actor was answered when that item arrived.
 * @returns {(choice: import("./preview.js").ChoiceEntry) => boolean}
 */
function writtenBy(entries, info) {
  const keys = new Set(entries.map(entry => entry.key));
  const grantIds = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const grant of info.grants) {
      if (keys.has(grant.key) || !keys.has(grant.granter)) continue;
      keys.add(grant.key);
      grantIds.add(grant.id);
      grew = true;
    }
  }
  return choice => grantIds.has(choice.sourceId) || keys.has(choice.key.slice(0, choice.key.lastIndexOf("#")));
}

/**
 * What a level adds to a caster: the spells the plan picks for it and the source's spell of a new
 * rank, in the class's spellcasting entry, and that entry's slots raised to the class table.
 * A spell the entry already holds is not added again. The level's signature spells are marked: those
 * created here in their source, those the entry already holds by an update.
 * @returns {Promise<{items: object[], updates: object[], restores: object[]}>}
 */
async function laterSpellSources(actor, plan, preview, n) {
  const caster = casterOf(preview);
  if (!caster?.tradition) return { items: [], updates: [], restores: [] };
  const entry = actor.itemTypes.spellcastingEntry.find(e => (e.system.prepared?.value === caster.prepared)
    && (e.system.tradition?.value === caster.tradition));
  const lists = laterLists(plan, caster, n);
  const wanted = [...new Set(lists.flatMap(list => [...list.granted, ...list.picked]))];
  if (!entry) {
    if (wanted.length) throw new CreateError(t("LevelUp.NoEntry"));
    return { items: [], updates: [], restores: [] };
  }

  const signature = new Set(signaturePicks(plan, caster, n));
  const held = actor.itemTypes.spell.filter(spell => spell.system.location?.value === entry.id);
  const heldUuids = new Set(held.map(spell => spell.sourceId));
  const uuids = wanted.filter(uuid => !heldUuids.has(uuid));
  const documents = await Promise.all(uuids.map(uuid => foundry.utils.fromUuid(uuid)));
  const items = uuids.map((uuid, i) => spellSource(documents[i], uuid, entry.id, signature.has(uuid)));
  const marked = held.filter(spell => signature.has(spell.sourceId) && !spell.system.location.signature);
  const updates = marked.map(spell => ({ _id: spell.id, "system.location.signature": true }));
  const restores = marked.map(spell => ({ _id: spell.id, "system.location.signature": false }));

  const { cantrips, slots } = slotsAt(caster.config, n);
  const source = entry._source.system.slots ?? {};
  const changes = {};
  const restore = {};
  const raise = (key, max) => {
    const old = source[key] ?? { max: 0, value: 0, prepared: [] };
    if ((old.max ?? 0) >= max) return;
    restore[`system.slots.${key}`] = foundry.utils.deepClone(old);
    const next = { ...foundry.utils.deepClone(old), max };
    // A spontaneous slot gained today is ready to cast; a prepared one waits for the next preparation.
    if (caster.prepared === "prepared") {
      next.prepared = [...(old.prepared ?? [])];
      while (next.prepared.length < max) next.prepared.push({ id: null, expended: false });
    } else next.value = (old.value ?? 0) + (max - (old.max ?? 0));
    changes[`system.slots.${key}`] = next;
  };
  if (caster.prepared === "prepared") raise("slot0", cantrips);
  for (const [rank, max] of Object.entries(slots)) raise(`slot${rank}`, max);
  if (Object.keys(changes).length) {
    updates.push({ _id: entry.id, ...changes });
    restores.push({ _id: entry.id, ...restore });
  }
  return { items, updates, restores };
}

/**
 * The spellcasting entries and spells of a caster: one entry for the class's spells (repertoire or
 * spell database, with its level-1 slots) and one for the focus spell. sf2e creates neither.
 * @returns {{items: object[], focusPoints: number}}
 */
async function spellSources(plan, preview) {
  const caster = casterOf(preview);
  if (!caster?.tradition) return { items: [], focusPoints: 0 };
  const spells = plan.levels?.[1]?.spells ?? {};
  const items = [];

  const entry = entrySource(caster, caster.prepared);
  const { cantrips, slots } = slotsAt(caster.config, 1);
  const known = [...new Set([
    ...[caster.granted[0], ...(spells.cantrips ?? [])].filter(Boolean),
    ...[caster.granted[1], ...(spells.ranks?.[1] ?? [])].filter(Boolean)
  ])];
  const documents = await Promise.all([...known, caster.focus].filter(Boolean).map(uuid => foundry.utils.fromUuid(uuid)));
  const documentOf = new Map(documents.filter(Boolean).map(doc => [doc.uuid, doc]));
  const idOf = new Map();
  for (const uuid of known) {
    const source = spellSource(documentOf.get(uuid), uuid, entry._id);
    idOf.set(uuid, source._id);
    items.push(source);
  }

  if (caster.prepared === "prepared") {
    const prepared = spells.prepared ?? {};
    const slot = (max, uuids) => ({
      max,
      value: 0,
      prepared: Array.fromRange(max).map(i => ({ id: idOf.get(uuids?.[i]) ?? null, expended: false }))
    });
    entry.system.slots = {
      slot0: slot(cantrips, prepared.cantrips),
      ...Object.fromEntries(Object.entries(slots).map(([rank, max]) => [`slot${rank}`, slot(max, prepared.ranks?.[rank])]))
    };
  } else {
    entry.system.slots = Object.fromEntries(Object.entries(slots).map(([rank, max]) => [`slot${rank}`, { max, value: max, prepared: [] }]));
  }
  items.unshift(entry);

  let focusPoints = 0;
  if (caster.focus) {
    const focusEntry = entrySource(caster, "focus");
    const source = spellSource(documentOf.get(caster.focus), caster.focus, focusEntry._id);
    // sf2e counts a focus point for each non-cantrip focus spell; the pool starts full.
    const traits = source.system.traits.value;
    if (traits.includes("focus") && !traits.includes("cantrip")) focusPoints = 1;
    items.push(focusEntry, source);
  }
  return { items, focusPoints };
}

/** A spellcasting entry as sf2e's own entry dialog writes it, trained as the level-1 pregens' entries are. */
function entrySource(caster, category) {
  const preparationType = game.i18n.localize(CONFIG.PF2E.preparationType[category]);
  const traditionSpells = game.i18n.localize(CONFIG.PF2E.magicTraditions[caster.tradition]);
  return {
    _id: foundry.utils.randomID(),
    name: game.i18n.format("PF2E.SpellCastingFormat", { preparationType, traditionSpells }),
    type: "spellcastingEntry",
    system: {
      prepared: { value: category, ...((category === "prepared") ? { flexible: false } : {}) },
      tradition: { value: caster.tradition },
      ability: { value: caster.ability },
      proficiency: { value: 1, slug: "" },
      spelldc: { value: 0, dc: 0 }
    }
  };
}

function spellSource(spell, uuid, entryId, signature = false) {
  if (!spell) throw new CreateError(t("MissingSpell", { uuid }));
  const source = spell.toObject();
  source._id = foundry.utils.randomID();
  source._stats.compendiumSource = uuid;
  // sf2e's `sourceId` reads `duplicateSource` first: a world spell that is a duplicate holds one.
  source._stats.duplicateSource = null;
  const rank = source.system.level.value;
  const cantrip = source.system.traits.value.includes("cantrip");
  source.system.location = {
    value: entryId,
    ...((!cantrip && !source.system.traits.value.includes("focus")) ? { heightenedLevel: rank } : {}),
    ...(signature ? { signature: true } : {})
  };
  return source;
}

/**
 * Write the Equipment step's cart to a created character: its items, then what the budget leaves
 * on a credstick, then `gear.applied` on the plan. It is not a step of createFromPlan: a character
 * created above level 1 gets its gear after its level-ups, and a failed gear step is finished on a
 * character that already exists.
 *
 * Nothing is spent through the system's `removeCurrency`: the character holds no money yet, so
 * "budget − cart" is the whole computation, and buying is one create plus one `addCurrency`.
 * A failure removes what this call wrote (its items, a credstick it created or topped up) and
 * leaves `gear.applied` unset, so the Review step can run it again.
 *
 * The budget is the plan's starting wealth at its start level: a line in one of its free slots costs
 * nothing, every other line is paid from its credits.
 * @param {Actor} actor  A created character.
 * @param {object} plan  Changed in place: `gear.applied` is set once the gear is written.
 */
export async function applyGear(actor, plan) {
  if (plan.gear?.applied) throw new CreateError(t("GearDone"));
  const lines = plan.gear?.lines ?? [];
  let prices;
  try {
    prices = await Promise.all(lines.map(priceLine));
  } catch (error) {
    throw new CreateError(t("GearFailed", { error: error.message }));
  }
  const { left } = spend(plan, prices);
  if (left < 0) throw new CreateError(t("GearFailed", { error: t("GearOver") }));
  const sources = await Promise.all(lines.map(lineSource));
  await answerGear(plan, sources);

  const before = new Set(actor.items.map(item => item.id));
  const treasure = actor.itemTypes.treasure.map(item => ({ _id: item.id, "system.price.value": foundry.utils.deepClone(item._source.system.price.value) }));
  try {
    if (sources.length) await actor.createEmbeddedDocuments("Item", sources);
    // Credits are whole: the credstick holds them as silver, one silver a credit.
    const credits = Math.floor(left);
    if (credits > 0) await actor.inventory.addCurrency({ credits });
    plan.gear = { ...(plan.gear ?? { lines: [] }), applied: true };
    await savePlan(actor, plan);
  } catch (error) {
    if (plan.gear) delete plan.gear.applied;
    await rollBack(actor, before);
    await actor.updateEmbeddedDocuments("Item", treasure.filter(update => actor.items.has(update._id))).catch(console.error);
    console.error(error);
    throw new CreateError(t("GearFailed", { error: error.message }));
  }
  return actor;
}

/**
 * Write the cart's answers into the sources' ChoiceSets: only `selection`, since sf2e writes the rest
 * (the item's name, the roll option) as it creates the item. A required one left without an answer,
 * or with one no longer offered, is refused: sf2e does not check an answer it is given, and without
 * one it opens its prompt in the middle of the creation.
 */
async function answerGear(plan, sources) {
  if (!sources.some(source => source.system.rules?.some(rule => rule.key === "ChoiceSet"))) return;
  const { gear } = previewInfo(await buildPreview(plan, { level: startLevelOf(plan) }));
  for (const [index, source] of sources.entries()) {
    for (const rule of source.system.rules ?? []) {
      if (rule.key !== "ChoiceSet") continue;
      const choice = gear.lines[index].choices.find(({ flag }) => flag === choiceFlag(rule, source));
      if (choice?.status === "inactive") continue;
      if (choice?.status !== "ok") throw new CreateError(t("GearFailed", { error: t("GearChoice") }));
      if (!choice.preset) rule.selection = choice.answer;
    }
  }
}

/** Delete every item this creation added; the actor's own data was not changed before step 5. */
async function rollBack(actor, before) {
  const added = actor.items.filter(item => !before.has(item.id)).map(item => item.id);
  if (!added.length) return;
  try {
    await actor.deleteEmbeddedDocuments("Item", added);
  } catch (error) {
    console.error(`${MODULE_ID} | Rolling back the creation of ${actor.name} failed`, error);
  }
}

function t(key, data) {
  return data ? game.i18n.format(`SF2E_BUILDER.Create.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.Create.${key}`);
}
