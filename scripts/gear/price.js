/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * What a line of the Equipment step's cart costs, and the item source it creates.
 *
 * A line is { uuid, qty, grade, worn? }: `grade: null` keeps the compendium entry's grade, `worn`
 * exists only on armor. The price comes from a prepared, unsaved item, never from the index: the
 * grade (and size, material) changes it and the index does not know. A tactical Semi-Auto Pistol
 * indexes at 30 credits and prepares at 380 (measured 2026-12-11, sf2e 1.7.2).
 */

import { clearOnRebuild } from "../build/catalogue.js";
import { canObserve } from "../helpers.js";

const sources = new Map();
clearOnRebuild(() => sources.clear());

/**
 * A compendium or world item's source, fetched once per session. A world Item the user may not
 * observe does not resolve, so its cart line reads as missing.
 */
async function sourceFor(uuid) {
  let promise = sources.get(uuid);
  if (!promise) {
    promise = foundry.utils.fromUuid(uuid).then(doc => {
      if (!canObserve(doc)) throw new Error(`No item at ${uuid}`);
      const source = doc.toObject();
      source._stats.compendiumSource = uuid;
      return source;
    });
    promise.catch(() => sources.delete(uuid));
    sources.set(uuid, promise);
  }
  return foundry.utils.deepClone(await promise);
}

/**
 * The source a cart line creates on the actor, and the preview adds to its items.
 * @param {{uuid: string, qty: number, grade: string|null, worn?: boolean}} line
 * @returns {Promise<object>}  A source with a fresh `_id`.
 */
export async function lineSource({ uuid, qty, grade, worn }) {
  const source = await sourceFor(uuid);
  source._id = foundry.utils.randomID();
  if (grade) source.system.grade = grade;
  source.system.quantity = qty;
  // Observed to set `wornArmor` and the AC; everything else keeps the system's own equip status. A
  // weapon stays "worn", as the system's own buying leaves it: which one is in hand is the player's
  // call on the sheet.
  if ((source.type === "armor") && worn) source.system.equipped = { ...(source.system.equipped ?? {}), carryType: "worn", inSlot: true };
  return source;
}

/**
 * The price of a cart line as sf2e prepares it.
 * @param {{uuid: string, qty: number, grade: string|null}} line
 * @returns {Promise<{credits: number, level: number, rarity: string, name: string, type: string, traits: string[], hasChoice: boolean}>}
 */
export async function priceLine(line) {
  const source = await lineSource(line);
  const item = new CONFIG.Item.documentClass(source);
  return {
    credits: item.assetValue.copperValue / 10,
    level: item.level,
    rarity: item.rarity,
    name: item.name,
    type: item.type,
    traits: [...(item.system.traits?.value ?? [])],
    hasChoice: (source.system.rules ?? []).some(rule => rule.key === "ChoiceSet")
  };
}

/** An index entry's price in credits, for the list: the entry's own grade, one unit. */
export function indexCredits(entry) {
  return new game.pf2e.Coins(entry.system?.price?.value ?? {}).copperValue / 10;
}
