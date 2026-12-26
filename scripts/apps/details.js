/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The details panel every choice page shares: an option's full description, fetched on demand,
 * and what the panel shows when nothing is chosen. A card or a row keeps its text short; the
 * panel shows all of it.
 */

import { clearOnRebuild } from "../build/catalogue.js";
import { featMeta } from "./feats.js";

const items = new Map();
// A world Item edited since changes the catalogue's sources; its new text is read on the next window.
clearOnRebuild(() => items.clear());

/**
 * An item, fetched once per session: the catalogue's indexes hold no descriptions, and pointing
 * at the same option again must not ask the server again. The document is kept, not its enriched
 * HTML, because the HTML depends on the character being built.
 * @param {string} uuid
 * @returns {Promise<Item|null>}
 */
export function itemOf(uuid) {
  let promise = items.get(uuid);
  if (!promise) {
    promise = foundry.utils.fromUuid(uuid);
    promise.catch(() => items.delete(uuid));
    items.set(uuid, promise);
  }
  return promise;
}

/**
 * An item's description as enriched HTML, read for the character being built: enriched with only
 * the item, sf2e resolves `@Check[reflex|against:class]` to DC 0 and `@actor.level` to 1. The
 * preview's roll data carries the actor alone: with the item in it too, the DC was right but
 * `@actor.level` still fell back to 1 (1d6 at level 3; sf2e 1.7.2). Removing every DC was the other
 * way out and lost too: the grenade's text never says whose DC it is, so the number is the useful
 * part; it goes only where the character has no such statistic (`withoutZeroDCs`).
 *
 * A paragraph the item sets wholly in italics (the opening flavor text of every ancestry and
 * class) comes back upright: a page of italics is slow to read. Only that whole-paragraph `<em>`
 * is unwrapped, not every `em` set upright by CSS, which would also flatten real emphasis inside
 * a sentence (a book title, a stressed word). The Equipment step's row
 * descriptions come from here too and are unwrapped the same way, on purpose: they are the same
 * item text in the same `.feat-detail-body` type, and should not read italic in one place and
 * upright in the other.
 * @param {string} uuid
 * @param {Actor} actor  The preview whose numbers the panel shows.
 * @returns {Promise<string>}
 */
export async function itemDescription(uuid, actor) {
  const item = await itemOf(uuid);
  if (!item) return "";
  const TextEditor = foundry.applications.ux.TextEditor.implementation;
  const html = await TextEditor.enrichHTML(item.system.description?.value ?? "",
    { relativeTo: item, rollData: actor.getRollData() });
  const template = document.createElement("template");
  template.innerHTML = html;
  withoutZeroDCs(template.content);
  uprightWholeEmphasis(template.content);
  return template.innerHTML;
}

/**
 * Take "DC 0" out of a check against a statistic the character does not have (a class DC before
 * a class is chosen): "DC 0 Basic Reflex" reads "Basic Reflex". The number is matched, not the
 * word, which sf2e localizes. A fixed DC (`dc:15`) has no `data-against` and stays.
 * @param {DocumentFragment} root
 */
function withoutZeroDCs(root) {
  for (const dc of root.querySelectorAll("[data-pf2-check][data-against] > .label > [data-visibility]")) {
    if ((dc.textContent.match(/\d+/g) ?? []).join() !== "0") continue;
    const next = dc.nextSibling;
    if (next?.nodeType === Node.TEXT_NODE) next.data = next.data.trimStart();
    dc.remove();
  }
}

/**
 * Unwrap an `<em>` or `<i>` that is the whole content of a paragraph, or of the description, and
 * leave emphasis inside a sentence (a book's title, a ship's name) alone. Text beside it that is
 * only whitespace and punctuation does not count: Ikeshti's flavor text closes its `<em>` before
 * the final period. An `<i>` with no text is an icon, and stays.
 * @param {DocumentFragment} root
 */
function uprightWholeEmphasis(root) {
  for (const emphasis of root.querySelectorAll("em, i")) {
    const parent = emphasis.parentNode;
    if (((parent !== root) && (parent.localName !== "p")) || !emphasis.textContent.trim()) continue;
    const whole = [...parent.childNodes].every(node => (node === emphasis)
      || ((node.nodeType === Node.TEXT_NODE) && /^[\s\p{P}]*$/u.test(node.data)));
    if (whole) emphasis.replaceWith(...emphasis.childNodes);
  }
}

/**
 * Up to three feats that fit what the character already has, for a feat page with nothing chosen:
 * feats whose prerequisites are all met, highest level first, then feats with no prerequisite at
 * the slot's level. A fact about the plan, not a ranking: the Coach explains, it does not choose.
 * Without them the details panel would be an empty box on the builder's most crowded page.
 * @param {object[]} rows   The page's feat rows (`featRow`).
 * @param {number} level    The slot's level.
 */
export function featSuggestions(rows, level) {
  const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang);
  const met = rows.filter(row => row.prereqState === "met")
    .sort((a, b) => (b.level - a.level) || byName(a, b));
  const free = rows.filter(row => !row.prereqState && (row.level === level)).sort(byName);
  return [...met, ...free].slice(0, 3).map(row => ({
    index: row.index,
    name: row.name,
    search: row.search,
    meta: featMeta(row.level, row.cost, row.traits)
  }));
}
