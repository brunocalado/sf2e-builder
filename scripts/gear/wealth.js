/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The starting wealth of a character created at a level, in the mode the world setting picks
 * (GM Core, Character Wealth), and how a cart spends it.
 *
 * Mode `items`: one free slot per permanent item of the table, plus the currency. A slot holds one
 * permanent item whose prepared level is at most the slot's; a lower one is allowed and gives no
 * credits back. Mode `lumpSum`: the lump sum, no slots. Mode `custom`: the GM's number at every
 * start level, no slots.
 *
 * Level caps above level 1. The lump sum buys "common items … with a maximum item level of 1
 * lower than the character's level". Currency buys "consumables or lower-level permanent items":
 * the builder reads "lower" as the lump sum's cap, character level − 1, and caps consumables and
 * ammo at the character's level. A custom amount is a lump sum of the GM's size and takes its cap.
 * At level 1 nothing is capped, as before starting wealth had modes.
 */

import { CHARACTER_WEALTH, MAX_LEVEL, MODULE_ID, SETTINGS } from "../constants.js";
import { previewInfo } from "../build/preview.js";

/** Item types bought with credits only: the table's slots are for permanent items. */
const CONSUMABLE_TYPES = new Set(["consumable", "ammo"]);

/**
 * @typedef {object} Wealth
 * @property {"items"|"lumpSum"|"custom"} mode
 * @property {number} level     The start level.
 * @property {number} credits   What lines outside a slot may spend.
 * @property {{id: string, level: number}[]} slots  Free permanent items, highest level first.
 */

/** @returns {number} The level a plan creates its character at. */
export function startLevelOf(plan) {
  return Math.clamp(Number(plan.gear?.startLevel) || 1, 1, MAX_LEVEL);
}

/**
 * @param {number} level
 * @returns {Wealth}
 */
export function startingWealth(level) {
  const mode = game.settings.get(MODULE_ID, SETTINGS.startingWealth);
  if (mode === "custom") {
    const credits = Math.max(Number(game.settings.get(MODULE_ID, SETTINGS.startingWealthCustom)) || 0, 0);
    return { mode, level, credits, slots: [] };
  }
  const row = CHARACTER_WEALTH[level];
  if (mode === "lumpSum") return { mode, level, credits: row.lumpSum, slots: [] };
  const slots = row.permanent.flatMap(([itemLevel, count]) => Array.from({ length: count }, (_, i) => ({ id: `${itemLevel}-${i}`, level: itemLevel })));
  return { mode: "items", level, credits: row.currency, slots };
}

/**
 * Whether an item is one of the table's permanent items. sf2e makes a grenade a weapon with the
 * `consumable` trait, so the type alone does not tell.
 * @param {{type: string, traits?: string[]}} item  A priced line, or an index entry's two fields.
 */
export function isPermanent({ type, traits = [] }) {
  return !CONSUMABLE_TYPES.has(type) && !traits.includes("consumable");
}

/**
 * The highest item level credits buy for a cart line, or null when there is no cap.
 * @param {Wealth} wealth
 * @param {{type: string, traits: string[]}} line  Priced (`priceLine`).
 */
export function levelCap(wealth, line) {
  if (wealth.level <= 1) return null;
  if ((wealth.mode === "items") && !isPermanent(line)) return wealth.level;
  return wealth.level - 1;
}

/**
 * How a plan's cart spends its starting wealth, from the preview's priced lines. A line is free
 * when it sits in a slot the wealth has and no earlier line holds; any other line is paid.
 * @param {object} plan
 * @param {Actor} preview
 * @returns {{wealth: Wealth, spent: number, left: number, free: Map<number, {id: string, level: number}>, taken: Set<number>}|null}
 *   `free`: line index → its slot; `taken`: lines in a slot an earlier line already holds.
 */
export function gearBudget(plan, preview) {
  const gear = previewInfo(preview)?.gear;
  if (!gear) return null;
  return spend(plan, gear.lines);
}

/**
 * The same from prices in the cart's order (applyGear prices the lines itself).
 * @param {object} plan
 * @param {{credits: number}[]} prices
 */
export function spend(plan, prices) {
  const wealth = startingWealth(startLevelOf(plan));
  const lines = plan.gear?.lines ?? [];
  const slots = new Map(wealth.slots.map(slot => [slot.id, slot]));
  const free = new Map();
  const taken = new Set();
  const held = new Set();
  let spent = 0;
  prices.forEach((price, index) => {
    const slot = slots.get(lines[index]?.slot);
    if (slot && !held.has(slot.id)) {
      held.add(slot.id);
      free.set(index, slot);
      return;
    }
    if (slot) taken.add(index);
    spent += price.credits ?? 0;
  });
  return { wealth, spent, left: wealth.credits - spent, free, taken };
}
