/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { MODULE_ID } from "./constants.js";

/** "Wisdom" for "wis". */
export function attributeLabel(attribute) {
  return game.i18n.localize(CONFIG.PF2E.abilities[attribute] ?? attribute);
}

/** "Occultism" for "occultism". */
export function skillLabel(slug) {
  return game.i18n.localize(CONFIG.PF2E.skills[slug]?.label ?? slug);
}

/** A language's name. */
export function languageLabel(slug) {
  return game.i18n.localize(CONFIG.PF2E.languages[slug] ?? slug);
}

/**
 * The language the module's own strings are in: the client's when the module ships it, else
 * English. Core's list formatter and plural rules follow the client's language, so on a pt-BR
 * client they put "e" and "ou" into the English strings this module falls back to.
 */
function moduleLang() {
  const shipped = game.modules.get(MODULE_ID)?.languages ?? [];
  return [...shipped].some(l => l.lang === game.i18n.lang) ? game.i18n.lang : "en";
}

/** The text a list's filter matches: each fact as the player reads it and, for a slug, as the data holds it. */
export function searchText(...facts) {
  return facts.flat().filter(Boolean).join(" ").toLowerCase();
}

const listFormatters = {};
let pluralRules;
let creditsFormat;

/** A list read as a sentence: "A, B, and C", or "A, B, or C" with type "disjunction". Empty entries are dropped. */
export function listText(items, type = "conjunction") {
  listFormatters[type] ??= new Intl.ListFormat(moduleLang(), { type });
  return listFormatters[type].format(items.filter(Boolean));
}

/** Credits as a player reads a price: 150, 13,000, 12.5. Grouped in the language of the module's strings. */
export function creditsText(value) {
  creditsFormat ??= new Intl.NumberFormat(moduleLang(), { maximumFractionDigits: 1 });
  return creditsFormat.format(value);
}

/**
 * A count in a sentence: the key's form for the count ("one", "other", or any other
 * Intl.PluralRules category), `other` when the language has no form of its own for it. A key that
 * holds one string, a sentence no word of which follows the count, is that string for every count.
 * @param {string} key     Full key of an object of forms, e.g. "SF2E_BUILDER.Rail.Gear"
 * @param {number} count
 * @param {object} [data]  More values for the string; `count` is added
 */
export function pluralText(key, count, data = {}) {
  return game.i18n.format(game.i18n.has(key) ? key : pluralKey(key, count), { ...data, count });
}

/** The key of the form a count takes: `<key>.one`, `<key>.other`… */
function pluralKey(key, count) {
  pluralRules ??= new Intl.PluralRules(moduleLang());
  const form = `${key}.${pluralRules.select(count)}`;
  return game.i18n.has(form) ? form : `${key}.other`;
}

/**
 * A coach sentence as HTML: the localization key `SF2E_BUILDER.Coach.<key>` formatted with its
 * data escaped. A `BoldText` value is set in bold. A key that holds plural forms takes the form
 * of `data.count`.
 */
export function coachText(key, data = {}) {
  const escaped = Object.fromEntries(Object.entries(data).map(([name, value]) =>
    [name, (value instanceof BoldText) ? value.html : foundry.utils.escapeHTML(String(value))]));
  const id = `SF2E_BUILDER.Coach.${key}`;
  const plural = (typeof data.count === "number") && !game.i18n.has(id);
  return game.i18n.format(plural ? pluralKey(id, data.count) : id, escaped);
}

/** A value `coachText` shows in bold. */
export class BoldText {
  constructor(text) {
    this.html = `<b>${foundry.utils.escapeHTML(String(text))}</b>`;
  }
}

/**
 * Whether this user may read an item the builder lists or builds from. A player's client holds
 * every world Item, hidden ones included, and `fromUuid` resolves them (measured on Foundry
 * 14.371), so a world Item counts from Observer up and the test cannot be left to the server. A
 * compendium entry is left to its pack, as the catalogue always left it.
 * @param {Item|null|undefined} item
 * @returns {boolean}
 */
export function canObserve(item) {
  return !!item && (item.inCompendium || item.testUserPermission(game.user, "OBSERVER"));
}

/** The reading of a fixed boost slot: "Constitution" or "Strength or Dexterity". */
export function boostSlotText(slot) {
  return listText((slot?.value ?? []).map(attributeLabel), "disjunction");
}
