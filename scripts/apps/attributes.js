/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The attribute board: the level-1 boost sources in rows, the six attributes in columns. Each row
 * reads the prepared preview for what is fixed and the plan for what the player picked, and a click
 * writes the same plan paths the system's Attribute Builder writes on the items.
 */

import { attributeLabel, listText, pluralText } from "../helpers.js";

export const ATTRIBUTES = ["str", "dex", "con", "int", "wis", "cha"];
const LEVEL_ONE_BOOSTS = 4;

const t = (key, data) => (data ? game.i18n.format(`SF2E_BUILDER.Board.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.Board.${key}`));

/**
 * The rows, in the order sf2e applies them (CharacterPF2e#prepareBuildData): ancestry, its free
 * flaw when it has one, its voluntary flaws, background, class key attribute, level 1. Each row:
 * { id, label, source, boosts: fixed boosts, flaws: fixed flaws, slots: free slots [{ key, values }],
 *   chosen: picked attributes, kind: "boost"|"flaw", optional }
 */
function boardRows(state) {
  const { plan, preview } = state;
  const rows = [];
  const ancestry = preview.ancestry;
  if (ancestry) {
    const alternate = plan.boosts.ancestryAlternate;
    if (alternate) {
      rows.push({
        id: "ancestry", label: t("Row.ancestry"), source: ancestry.name, kind: "boost", boosts: [], flaws: [],
        slots: [0, 1].map(key => ({ key, values: ATTRIBUTES })), chosen: [...alternate]
      });
    } else {
      const slots = Object.entries(ancestry.system.boosts);
      rows.push({
        id: "ancestry", label: t("Row.ancestry"), source: ancestry.name, kind: "boost",
        boosts: slots.filter(([, slot]) => slot.value.length === 1).map(([, slot]) => slot.value[0]),
        flaws: Object.values(ancestry.system.flaws).filter(slot => slot.value.length === 1).map(slot => slot.value[0]),
        slots: slots.filter(([, slot]) => slot.value.length > 1).map(([key, slot]) => ({ key, values: slot.value })),
        chosen: slots.filter(([key, slot]) => (slot.value.length > 1) && plan.boosts.ancestry[key]).map(([key]) => plan.boosts.ancestry[key])
      });
      // A flaw slot that offers more than one attribute is the player's to place (Lashunta: "free").
      const flawSlots = Object.entries(ancestry.system.flaws).filter(([, slot]) => slot.value.length > 1);
      if (flawSlots.length) {
        const picked = plan.boosts.ancestryFlaws ?? {};
        rows.push({
          id: "ancestryFlaw", label: t("Row.ancestryFlaw"), source: ancestry.name, kind: "flaw", boosts: [], flaws: [],
          slots: flawSlots.map(([key, slot]) => ({ key, values: slot.value })),
          chosen: flawSlots.filter(([key]) => picked[key]).map(([key]) => picked[key])
        });
      }
    }
    // Remaster voluntary flaws: any attributes, each once, with nothing in return.
    rows.push({
      id: "voluntary", label: t("Row.voluntary"), source: t("Optional"), kind: "flaw", optional: true, boosts: [], flaws: [],
      slots: ATTRIBUTES.map(key => ({ key, values: ATTRIBUTES })), chosen: [...plan.boosts.voluntaryFlaws]
    });
  }
  const background = preview.background;
  if (background) {
    const slots = Object.entries(background.system.boosts);
    rows.push({
      id: "background", label: t("Row.background"), source: background.name, kind: "boost", flaws: [],
      boosts: slots.filter(([, slot]) => slot.value.length === 1).map(([, slot]) => slot.value[0]),
      slots: slots.filter(([, slot]) => slot.value.length > 1).map(([key, slot]) => ({ key, values: slot.value })),
      chosen: slots.filter(([key, slot]) => (slot.value.length > 1) && plan.boosts.background[key]).map(([key]) => plan.boosts.background[key])
    });
  }
  const cls = preview.class;
  if (cls) {
    const options = cls.system.keyAbility.value;
    const single = options.length === 1;
    rows.push({
      id: "class", label: t("Row.class"), source: cls.name, kind: "boost", flaws: [],
      boosts: single ? [...options] : [],
      slots: single ? [] : [{ key: "key", values: options }],
      chosen: (!single && plan.boosts.keyAbility) ? [plan.boosts.keyAbility] : []
    });
  }
  rows.push({
    id: "level1", label: t("Row.level1"), source: t("Free"), kind: "boost", boosts: [], flaws: [],
    slots: Array.from({ length: LEVEL_ONE_BOOSTS }, (_, key) => ({ key, values: ATTRIBUTES })),
    chosen: [...(plan.boosts.levels[1] ?? [])]
  });
  return rows;
}

/**
 * Put each attribute in a slot that offers it, every slot used once; the most restricted slots
 * are tried first. Null when no placement exists.
 * @returns {Record<string, string>|null}  slot key → attribute
 */
function placeBoosts(slots, attributes) {
  const ordered = [...slots].sort((a, b) => a.values.length - b.values.length);
  const placed = {};
  const used = new Set();
  const place = index => {
    if (index === attributes.length) return true;
    for (const slot of ordered) {
      if (used.has(slot.key) || !slot.values.includes(attributes[index])) continue;
      used.add(slot.key);
      placed[slot.key] = attributes[index];
      if (place(index + 1)) return true;
      used.delete(slot.key);
      delete placed[slot.key];
    }
    return false;
  };
  return place(0) ? placed : null;
}

/** Whether a row can take one more pick of an attribute. */
function canPick(row, attribute) {
  if (row.chosen.includes(attribute) || row.chosen.length >= row.slots.length) return false;
  if (row.boosts.includes(attribute)) return false;
  // No two flaws on one attribute: the ancestry's own flaws, fixed or free, and the voluntary ones.
  if ((row.kind === "flaw") && row.blocked?.includes(attribute)) return false;
  return !!placeBoosts(row.slots, [...row.chosen, attribute]);
}

/** Whether a slot takes any attribute. */
const isFree = slot => slot.values.length === ATTRIBUTES.length;

/**
 * What a named row lets the player place, read under its source: "Charisma or Wisdom, plus 1
 * free", "Dexterity and Intelligence, plus 1 free", "2 free boosts". Level 1 and the voluntary
 * flaws say it in their source already.
 */
function offerText(row) {
  if (row.optional || (row.id === "level1")) return "";
  const free = row.slots.filter(isFree).length;
  const named = [
    ...row.boosts.map(attributeLabel),
    ...row.slots.filter(slot => !isFree(slot)).map(slot => listText(slot.values.map(attributeLabel), "disjunction"))
  ];
  if (!free) return listText(named);
  const freeText = pluralText(`SF2E_BUILDER.Card.${(row.kind === "flaw") ? "FreeFlaws" : "FreeBoosts"}`, free);
  return named.length ? t("Offer", { list: listText(named), count: free }) : freeText;
}

/** Who a row's picks come from, for the cell labels: the source's name, or the row's own label. */
const rowName = row => (["ancestry", "ancestryFlaw", "background", "class"].includes(row.id) ? row.source : row.label);

/** Why a row can't take an attribute: it is full, another flaw holds it, or no slot offers it. */
function unavailableText(row, attribute) {
  const data = { source: rowName(row), attribute: attributeLabel(attribute) };
  const flaw = row.kind === "flaw";
  if (row.slots.length && (row.chosen.length >= row.slots.length)) return t(flaw ? "Why.FullFlaw" : "Why.FullBoost", data);
  if (flaw && row.blocked?.includes(attribute)) return t("Why.Flawed", data);
  // Restricted slots left once the picks are placed: "Acquistive has only Charisma or Wisdom left".
  const placed = placeBoosts(row.slots, row.chosen) ?? {};
  const open = [...new Set(row.slots.filter(slot => !(slot.key in placed)).flatMap(slot => slot.values))];
  if (open.length && (open.length < ATTRIBUTES.length)) {
    return t("Why.Left", { ...data, attributes: listText(open.map(attributeLabel), "disjunction") });
  }
  return t(flaw ? "Why.CannotFlaw" : "Why.CannotBoost", data);
}

/**
 * The slot a pick of an available cell would fill, on a row that mixes a restricted slot with
 * free ones, so the player sees which one a pick spends ("Takes the free boost"). Empty elsewhere.
 */
function landsText(row, attribute) {
  if (!row.slots.some(isFree) || row.slots.every(isFree)) return "";
  const placed = placeBoosts(row.slots, [...row.chosen, attribute]);
  const slot = row.slots.find(s => placed?.[s.key] === attribute);
  if (!slot) return "";
  return isFree(slot) ? t("Lands.Free") : t("Lands.Slot", { slot: listText(slot.values.map(attributeLabel), "disjunction") });
}

/** Each flaw row's blocked attributes: those another flaw row already flaws. */
function blockFlaws(rows) {
  const flawed = row => (row.kind === "flaw") ? [...row.flaws, ...row.chosen] : row.flaws;
  for (const row of rows) {
    if (row.kind !== "flaw") continue;
    row.blocked = rows.filter(other => other !== row).flatMap(flawed);
  }
}

/** The board's render data. */
export function boardContext(state) {
  const rows = boardRows(state);
  const ancestryRow = rows.find(row => row.id === "ancestry");
  blockFlaws(rows);

  // Running modifiers, as CharacterPF2e#prepareBuildData adds them: a boost is +1, or +½ from +4.
  const mods = Object.fromEntries(ATTRIBUTES.map(attribute => [attribute, 0]));
  let partial = false;
  const outRows = rows.map(row => {
    const cells = ATTRIBUTES.map(attribute => {
      const fixedBoost = row.boosts.includes(attribute);
      const fixedFlaw = row.flaws.includes(attribute);
      const picked = row.chosen.includes(attribute);
      let text = "";
      if (fixedBoost || ((row.kind === "boost") && picked)) {
        const half = mods[attribute] >= 4;
        partial ||= half;
        mods[attribute] += half ? 0.5 : 1;
        text = half ? "+½" : "+1";
      }
      if (fixedFlaw || ((row.kind === "flaw") && picked)) {
        mods[attribute] -= 1;
        text = text ? `${text} −1` : "−1";
      }
      // A flaw can still take a free boost, which cancels it. A fixed boost or flaw is granted.
      const status = fixedBoost ? "granted" : picked ? "selected" : canPick(row, attribute) ? "available" : fixedFlaw ? "granted" : "unavailable";
      const name = `${row.label}: ${attributeLabel(attribute)}`;
      let note = "";
      if (status === "granted") note = game.i18n.format("SF2E_BUILDER.State.GrantedBy", { source: rowName(row) });
      else if (status === "unavailable") note = unavailableText(row, attribute);
      else if (status === "available") note = landsText(row, attribute);
      return {
        attribute, text, status, note,
        clickable: (status === "selected") || (status === "available"),
        label: note ? `${name}. ${note}` : name
      };
    });
    const left = row.optional ? 0 : row.slots.length - row.chosen.length;
    return { id: row.id, kind: row.kind, label: row.label, source: row.source, offer: offerText(row), cells, left, optional: !!row.optional };
  });

  const totals = ATTRIBUTES.map(attribute => {
    const raw = Math.clamp(mods[attribute], -5, 10);
    const mod = state.preview.abilities?.[attribute]?.mod ?? Math.trunc(raw);
    return { attribute, text: signed(mod), half: raw !== Math.trunc(raw) };
  });

  return {
    columns: ATTRIBUTES.map(attribute => ({ attribute, short: attribute.toUpperCase(), label: attributeLabel(attribute) })),
    rows: outRows,
    totals,
    partial,
    alternate: !!state.plan.boosts.ancestryAlternate,
    hasAncestry: !!ancestryRow
  };
}

/**
 * Toggle a pick on a row.
 * @returns {false|void}  false when nothing changed.
 */
export function toggleBoost(state, rowId, attribute) {
  const { plan } = state;
  const rows = boardRows(state);
  const row = rows.find(r => r.id === rowId);
  if (!row || !ATTRIBUTES.includes(attribute)) return false;
  blockFlaws(rows);
  let chosen;
  if (row.chosen.includes(attribute)) chosen = row.chosen.filter(a => a !== attribute);
  else if (canPick(row, attribute)) chosen = [...row.chosen, attribute];
  else return false;

  if (row.id === "ancestry") {
    if (plan.boosts.ancestryAlternate) plan.boosts.ancestryAlternate = chosen;
    else plan.boosts.ancestry = placeBoosts(row.slots, chosen);
  } else if (row.id === "ancestryFlaw") plan.boosts.ancestryFlaws = placeBoosts(row.slots, chosen);
  else if (row.id === "voluntary") plan.boosts.voluntaryFlaws = chosen;
  else if (row.id === "background") plan.boosts.background = placeBoosts(row.slots, chosen);
  else if (row.id === "class") plan.boosts.keyAbility = chosen[0] ?? null;
  else plan.boosts.levels[1] = chosen;
}

/** Switch the ancestry between its own boosts and flaws and the two free alternate boosts. */
export function toggleAlternate(plan) {
  plan.boosts.ancestryAlternate = plan.boosts.ancestryAlternate ? null : [];
}

function signed(value) {
  return (value >= 0) ? `+${value}` : `${value}`;
}
