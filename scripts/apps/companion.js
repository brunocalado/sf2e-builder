/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The companion page of a level whose slot holds Familiar, Pet, Enhanced Familiar or Incredible
 * Familiar: the companion's name and image on the card that creates it, and its abilities, a list
 * over the catalogue index like the feat pages, with a description of the one pointed at.
 */

import { PET_ABILITIES } from "../constants.js";
import { abilityOptions, cardAt, companionCards, companionEntry } from "../build/companions.js";

const NAME_LENGTH = 100;

const t = (key, data) => (data ? game.i18n.format(`SF2E_BUILDER.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.${key}`));

/**
 * The abilities a companion page offers.
 * @returns {{value: string, label: string, entry: object}[]}
 */
export function companionOptions(state, page) {
  return abilityOptions(page.card, state.catalogue).map(entry => ({ value: entry.uuid, label: entry.name, entry }));
}

/** The companion's name: the first card's, or the default for its kind. */
function companionName(state, kind) {
  const first = companionCards(state.plan, state.catalogue)[0];
  const name = first ? companionEntry(state.plan, first.level)?.name : "";
  return state.familiar?.name ?? (name || t(`Companion.Default.${kind}`));
}

/** The render data of a companion page. */
export function companionContext(state, page, options) {
  const { card } = page;
  const entry = companionEntry(state.plan, page.level) ?? {};
  const picked = new Set(entry.abilities ?? []);
  const first = companionCards(state.plan, state.catalogue)[0];
  const readOnly = page.level <= state.actorLevel;
  return {
    kind: card.kind,
    // A companion the character already had keeps its own name: the builder never renames it.
    first: card.first && (readOnly || !state.familiar),
    name: entry.name ?? "",
    img: entry.img ?? null,
    placeholder: t(`Companion.Default.${card.kind}`),
    canBrowse: game.user.can("FILES_BROWSE"),
    same: card.first ? t("Companion.Existing", { name: companionName(state, card.kind) })
      : t("Companion.Same", { level: first.level, name: companionName(state, card.kind) }),
    count: t("Spells.Count", { taken: picked.size, need: card.count }),
    readOnly,
    rows: options.map(option => {
      const rules = option.entry.system?.rules ?? [];
      const meta = [];
      if ((card.kind === "familiar") && PET_ABILITIES.includes(option.entry.system?.slug)) meta.push(t("Companion.PetAbility"));
      if (rules.some(rule => rule.key === "ChoiceSet")) meta.push(t("Companion.AsksChoice"));
      return {
        uuid: option.value,
        name: option.label,
        search: option.label.toLowerCase(),
        selected: picked.has(option.value),
        meta: meta.join(" · ")
      };
    })
  };
}

/** The companion's line in its level's overview. */
export function companionItem(state, page, open) {
  const picks = companionEntry(state.plan, page.level)?.abilities ?? [];
  return {
    page: page.id,
    label: t(`Page.companion.Name.${page.card.kind}`),
    value: `${companionName(state, page.card.kind)} · ${t("Spells.Count", { taken: picks.length, need: page.card.count })}`,
    status: open ? "open" : "done",
    prereqs: []
  };
}

/* -------------------------------------------- */
/*  Changes                                     */
/* -------------------------------------------- */

/**
 * Take an ability for the companion of a level, or give it back. A full card takes nothing more,
 * and a pet takes pet abilities only.
 * @returns {false|void}
 */
export function toggleAbility(state, level, uuid) {
  const { plan, catalogue } = state;
  const found = cardAt(plan, catalogue, level, { create: true });
  if (!found) return false;
  const { card, entry } = found;
  const index = entry.abilities.indexOf(uuid);
  if (index >= 0) {
    entry.abilities.splice(index, 1);
    return;
  }
  if (!abilityOptions(card, catalogue).some(option => option.uuid === uuid)) return false;
  if (entry.abilities.length >= card.count) return false;
  entry.abilities.push(uuid);
}

/** Name the companion on the card that creates it. */
export function setCompanionName(plan, catalogue, level, name) {
  const found = cardAt(plan, catalogue, level, { create: true });
  if (!found?.card.first) return false;
  const value = String(name ?? "").trim().slice(0, NAME_LENGTH);
  if (found.entry.name === value) return false;
  found.entry.name = value;
}

/** Set the companion's image on the card that creates it. */
export function setCompanionImg(plan, catalogue, level, path) {
  const found = cardAt(plan, catalogue, level, { create: true });
  if (!found?.card.first || (typeof path !== "string")) return false;
  found.entry.img = path || null;
}
