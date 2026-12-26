/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The Equipment step: the gear packs as tabs of a list, and a cart spent from the starting credits.
 * The list reads the gear index; the cart reads the preview, where every line is priced and
 * prepared by sf2e (see build/preview.js and gear/price.js).
 *
 * The cart is `plan.gear.lines`: [{ uuid, qty, grade, worn?, slot?, choices? }]. `grade: null` keeps the
 * entry's own grade; `worn` exists only on armor, and at most one armor is worn. `slot` puts a
 * permanent item in one of the free slots of a start above level 1 (see gear/wealth.js); a line in
 * a slot is always one item. `choices` answers what the item asks when it is created, by flag.
 * `plan.gear.startLevel` is the level the character is created at.
 */

import { previewInfo } from "../build/preview.js";
import { indexCredits } from "../gear/price.js";
import { gearBudget, isPermanent, startLevelOf, startingWealth } from "../gear/wealth.js";
import { MAX_LEVEL } from "../constants.js";
import { creditsText, searchText } from "../helpers.js";

/** The list's tabs, in order, and which entries each holds. */
export const GEAR_TABS = [
  { id: "weapons", test: entry => entry.type === "weapon" },
  { id: "armor", test: entry => entry.type === "armor" },
  { id: "shields", test: entry => entry.type === "shield" },
  { id: "gear", test: entry => (entry.type === "equipment") && !isImplant(entry) },
  { id: "augmentations", test: entry => (entry.type === "equipment") && isImplant(entry) },
  { id: "consumables", test: entry => entry.type === "consumable" },
  { id: "ammo", test: entry => entry.type === "ammo" },
  { id: "containers", test: entry => entry.type === "backpack" }
];

/**
 * Item types whose grade the cart can change. Ammo is not one of them, whatever its name says: a
 * "Battery (Commercial)" has no `system.grade` to set.
 */
const GRADED = new Set(["weapon", "armor", "shield"]);

const t = (key, data) => (data ? game.i18n.format(`SF2E_BUILDER.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.${key}`));

/**
 * Whether a cart line of this entry offers a grade. The packs sell some items as one document per
 * grade, with the grade at the end of the name: the grenades, three other weapons (Stun Stick,
 * Grenade Launcher, Hardlight Handwraps) and two shields (Independent Obstructobot, Firewall
 * Projector), 158 entries in sf2e 1.7.2. Another grade does not turn one into the next: the name
 * stays, and sf2e either adds the grade's price to the document's own (a tactical "Electromag
 * Grenade (Paragon)" is 50,350 credits, not 50,000) or ignores it (Stun Stick, the shields).
 *
 * The name is the only mark they share: the `consumable` trait misses 22 of them, and most hold
 * `system.grade: "commercial"` whatever their name says. It is compared with the client's labels
 * and with the keys, which are the English words: a translated system may read untranslated packs.
 */
function hasGradeChoice(entry) {
  if (!entry || !GRADED.has(entry.type) || !entry.system?.grade) return false;
  const name = entry.name.toLowerCase();
  return !Object.entries(CONFIG.PF2E.grades).flatMap(([key, label]) => [key, game.i18n.localize(label).toLowerCase()])
    .some(grade => name.endsWith(`(${grade})`));
}

function isImplant(entry) {
  return entry.system?.usage?.value === "implanted";
}

/**
 * The page's render data.
 * @param {object} state
 * @param {{tab: string, affordable: boolean, readOnly: boolean, suggest: ?{armed: boolean, open: boolean}}} view
 *   `suggest` is the user's own fold of the suggestion box (see `suggestion`).
 */
export function equipmentContext(state, { tab, affordable, readOnly, suggest }) {
  const { plan, preview, gear } = state;
  const priced = previewInfo(preview)?.gear ?? { lines: [] };
  const budget = gearBudget(plan, preview) ?? { wealth: startingWealth(startLevelOf(plan)), spent: 0, left: 0, free: new Map(), taken: new Set() };
  const { wealth, free } = budget;
  const left = budget.left;
  const lines = plan.gear?.lines ?? [];
  const usedSlots = new Map([...free].map(([index, slot]) => [slot.id, index]));

  const cart = lines.map((line, index) => {
    const price = priced.lines[index];
    const entry = gear?.byUuid.get(line.uuid);
    const current = line.grade ?? entry?.system?.grade;
    const slot = free.get(index);
    // A permanent item may go in any slot no other line holds; the list says which it fits. The type
    // alone decides, so a grenade keeps the list: the GM may give one in place of a permanent item.
    const slots = (!readOnly && wealth.slots.length && price && !price.missing && isPermanent({ type: price.type })) ? [
      { value: "", label: t("Gear.PaidCredits"), selected: !slot },
      ...wealth.slots.filter(s => !usedSlots.has(s.id) || (usedSlots.get(s.id) === index)).map(s => ({
        value: s.id,
        label: t((price.level <= s.level) ? "Gear.SlotOption" : "Gear.SlotOptionTooLow", { level: s.level }),
        selected: slot?.id === s.id
      }))
    ] : null;
    return {
      index,
      name: price?.missing ? t("Gear.Gone") : (price?.name || entry?.name || ""),
      missing: !!price?.missing,
      open: !!price?.choices.some(({ status }) => !["ok", "inactive"].includes(status)),
      qty: line.qty,
      inSlot: !!slot,
      slots,
      price: slot ? t("Gear.Free", { level: slot.level }) : t("Gear.Credits", { credits: creditsText(price?.credits ?? 0) }),
      grades: (!readOnly && hasGradeChoice(entry)) ? Object.entries(CONFIG.PF2E.grades).map(([value, label]) => ({
        value, label: game.i18n.localize(label), selected: value === current
      })) : null,
      // A choice with one option left is answered by itself, as the system's prompt does.
      choices: readOnly ? [] : (price?.choices ?? []).filter(choice => !choice.preset && (choice.status !== "inactive") && (choice.options.length > 1))
        .map(({ flag, prompt, status, answer, options }) => ({
          flag,
          label: prompt ? game.i18n.localize(prompt) : t("Gear.ChoiceLabel"),
          options: [
            { value: "", label: t("Gear.Choose"), selected: status !== "ok" },
            // By position: a value may be an object, which an <option> cannot hold.
            ...options.map((option, i) => ({ value: i, label: option.label, selected: (status === "ok") && foundry.utils.objectsEqual({ value: option.value }, { value: answer }) }))
          ]
        })),
      armor: entry?.type === "armor",
      worn: !!line.worn
    };
  });

  const context = {
    readOnly,
    cart,
    empty: !cart.length,
    start: startContext(state, wealth.level, readOnly),
    slotList: wealth.slots.length ? wealth.slots.map(s => {
      const index = usedSlots.get(s.id);
      return { label: t("Gear.SlotLabel", { level: s.level }), item: (index === undefined) ? null : cart[index].name };
    }) : null,
    budget: creditsText(wealth.credits),
    spent: creditsText(budget.spent),
    left: creditsText(Math.max(left, 0)),
    over: (left < 0) ? creditsText(-left) : null,
    affordable
  };
  if (readOnly || !gear) return context;

  const inTab = GEAR_TABS.find(t => t.id === tab) ?? GEAR_TABS[0];
  const all = [...gear.byUuid.values()].map(entry => {
    const price = indexCredits(entry);
    return { entry, text: gearText(entry), price, dear: affordable && (price > left) };
  });
  // What the filter counts in every tab, the one not shown included, and the matches "Affordable
  // only" hides, which it names when no other is left (BuilderApp#applyFilter).
  context.search = all.map(({ entry, text, dear }) => ({ tab: GEAR_TABS.find(({ test }) => test(entry))?.id, text, dear }));
  context.tabs = GEAR_TABS.map(({ id }) => ({
    id, label: t(`Gear.Tab.${id}`), current: id === inTab.id, count: context.search.filter(entry => (entry.tab === id) && !entry.dear).length
  }));
  const inCart = new Set(lines.map(line => line.uuid));
  context.suggestion = suggestion(state, inCart, wealth.credits, left, suggest);
  context.rows = all.filter(({ entry, dear }) => !dear && inTab.test(entry))
    .sort(({ entry: a }, { entry: b }) => ((a.system?.level?.value ?? 0) - (b.system?.level?.value ?? 0)) || a.name.localeCompare(b.name, game.i18n.lang))
    .map(({ entry, text, price }) => ({
      uuid: entry.uuid,
      name: entry.name,
      search: text,
      level: entry.system?.level?.value ?? 0,
      price: priceText(price, entry.system?.price?.per),
      bulk: bulkText(entry.system?.bulk?.value),
      rarity: ((entry.system?.traits?.rarity ?? "common") !== "common") ? game.i18n.localize(CONFIG.PF2E.rarityTraits[entry.system.traits.rarity]) : null,
      fit: fitLine(preview, entry),
      short: shortText(plan, wealth, entry, price, left),
      inCart: inCart.has(entry.uuid)
    }));
  return context;
}

/** What the filter matches on an item: its name, traits, damage type, group and category. */
function gearText(entry) {
  const { traits, damage, group, category } = entry.system ?? {};
  const config = CONFIG.PF2E;
  const labels = config.Item.documentClasses[entry.type]?.validTraits ?? {};
  // Only weapons and armor have a group; a consumable's category is in a table of its own.
  const groups = (entry.type === "armor") ? config.armorGroups : config.weaponGroups;
  const categories = { weapon: config.weaponCategories, armor: config.armorCategories, consumable: config.consumableCategories }[entry.type];
  const fact = (table, slug) => slug ? [slug, game.i18n.localize(table?.[slug] ?? slug)] : [];
  return searchText(entry.name, (traits?.value ?? []).flatMap(trait => fact(labels, trait)),
    fact(config.damageTypes, damage?.damageType), fact(groups, group), fact(categories, category));
}

/**
 * "Costs 1 cr more than you have left" on an item the credits left would pay for and don't cover;
 * nothing on one that `addLine` would put in a free slot, which costs no credits. A note, not a
 * block: Add stays enabled, because a player may add first and take something out after, and the
 * cart, the footer, the rail and the Coach already say "over budget". No level warning either: at
 * level 1 the rules cap nothing (`levelCap` is null there on purpose), and the price does the job.
 */
function shortText(plan, wealth, entry, price, left) {
  const short = price - Math.max(left, 0);
  if ((short <= 0) || freeSlotFor(plan, wealth, entry)) return null;
  return t("Gear.Short", { credits: creditsText(short) });
}

/** An item that asks a choice: each one bought is a line of its own, with an answer of its own. */
function asksChoice(entry) {
  return (entry.system?.rules ?? []).some(rule => rule.key === "ChoiceSet");
}

/**
 * "Suggested for <class>" (D2 in the ux plan, design-notes): the lowest-priced armor of the
 * highest category the character is trained in, and the lowest-priced ranged weapon of the highest
 * weapon category, common, commercial and item level 0. A category whose cheapest item costs more
 * than the starting credits gives way to the next one down: a Soldier's cheapest heavy armor is
 * 200 cr against 150. Not the cheapest of every category: a Soldier should be pointed at the armor
 * the class is for. A rule stated on the strip, not a ranking; nothing is added without a click.
 * Hidden once the cart holds either, and with no class yet.
 *
 * Open while the cart holds no armor and no weapon, folded to its title once it holds one: open,
 * it pushes the list's first items down by two rows. Folding it from the start would hide it from
 * the player it is for, one who does not know what to buy. The page re-renders on every Add, so a fold or open by the
 * user (`fold`) holds until the cart gains or loses its armor and weapons, or it would undo itself
 * on the next Add.
 */
function suggestion(state, inCart, credits, left, fold) {
  const { plan, preview, gear, catalogue } = state;
  const className = catalogue?.byUuid.get(plan.class)?.name;
  if (!className) return null;
  const proficiencies = preview.system.proficiencies ?? {};
  const trained = (group, category) => (proficiencies[group]?.[category]?.rank ?? 0) > 0;
  // Ancestral armors cost 0 and are not sold; grenades are weapons with the consumable trait.
  const cheapest = (type, test) => gear.byType[type]
    .filter(entry => ((entry.system?.level?.value ?? 0) === 0) && ((entry.system?.traits?.rarity ?? "common") === "common")
      && (entry.system?.grade === "commercial") && !(entry.system?.traits?.value ?? []).includes("consumable")
      && !asksChoice(entry) && (indexCredits(entry) > 0) && test(entry))
    .map(entry => ({ entry, price: indexCredits(entry) }))
    .sort((a, b) => (a.price - b.price) || a.entry.name.localeCompare(b.entry.name, game.i18n.lang))[0];
  const best = (group, categories, type, test) => {
    for (const category of categories.filter(category => trained(group, category))) {
      const pick = cheapest(type, entry => (entry.system.category === category) && test(entry));
      if (pick && (pick.price <= credits)) return pick;
    }
    return null;
  };
  const picks = [
    best("defenses", ["heavy", "medium", "light"], "armor", () => true),
    best("attacks", ["martial", "simple"], "weapon", entry => entry.system.range)
  ].filter(Boolean);
  if (!picks.length || picks.some(({ entry }) => inCart.has(entry.uuid))) return null;
  const armed = (plan.gear?.lines ?? []).some(line => ["armor", "weapon"].includes(gear.byUuid.get(line.uuid)?.type));
  return {
    armed,
    open: (fold?.armed === armed) ? fold.open : !armed,
    title: t("Gear.Suggest.Title", { class: className }),
    items: picks.map(({ entry, price }) => ({
      uuid: entry.uuid, name: entry.name, price: priceText(price, entry.system?.price?.per), fit: fitLine(preview, entry)?.text
    })),
    both: (picks.length === 2) && (picks[0].price + picks[1].price <= left) ? picks.map(({ entry }) => entry.uuid).join(" ") : null
  };
}

/**
 * "Start at level N": the levels whose planned choices are all made, the current one always. A
 * created character whose creation stopped partway cannot start below the level it reached.
 */
function startContext(state, current, readOnly) {
  if (readOnly) return (current > 1) ? { readOnly: t("Gear.StartAt", { level: current }) } : null;
  const lowest = Math.max(state.actorLevel ?? 0, 1);
  const open = new Set((state.plannerIssues ?? []).filter(issue => (issue.kind === "pending") && (issue.level > 1)).map(issue => issue.level));
  const options = [];
  for (let level = lowest; level <= MAX_LEVEL; level++) {
    const ready = state.planner ? ![...open].some(at => at <= level) : level === 1;
    if (ready || (level === current)) options.push({ value: level, label: t("Gear.StartOption", { level }), selected: level === current });
  }
  return { options, hint: options.length === 1 };
}

/** "Trained: light armor", "Untrained: advanced weapon"; nothing for what needs no proficiency. */
function fitLine(preview, entry) {
  const category = entry.system?.category;
  let rank;
  let what;
  if ((entry.type === "weapon") && CONFIG.PF2E.weaponCategories[category]) {
    rank = preview.system.proficiencies?.attacks?.[category]?.rank ?? 0;
    what = game.i18n.localize(CONFIG.PF2E.weaponCategories[category]).toLowerCase();
  } else if ((entry.type === "armor") && CONFIG.PF2E.armorCategories[category]) {
    rank = preview.system.proficiencies?.defenses?.[category]?.rank ?? 0;
    what = game.i18n.localize(CONFIG.PF2E.armorCategories[category]).toLowerCase();
  } else return null;
  return { text: `${game.i18n.localize(CONFIG.PF2E.proficiencyLevels[rank])}: ${what}`, trained: rank > 0 };
}

function priceText(value, per) {
  const text = t("Gear.Credits", { credits: creditsText(value) });
  return (per > 1) ? t("Gear.Per", { price: text, per }) : text;
}

function bulkText(value) {
  if (!value) return "—";
  return (value < 1) ? "L" : String(value);
}

/* -------------------------------------------- */
/*  Changes to the cart                         */
/* -------------------------------------------- */

/**
 * Add one of an item. Another of a line already in the cart raises its quantity, unless the item asks
 * a choice, which the second may answer otherwise. Above level 1, a
 * permanent item goes in the lowest free slot it fits, if any.
 */
export function addLine(plan, entry) {
  plan.gear ??= { lines: [] };
  const lines = plan.gear.lines;
  const slot = freeSlotFor(plan, startingWealth(startLevelOf(plan)), entry);
  if (slot) {
    const line = { uuid: entry.uuid, qty: 1, grade: null, slot: slot.id };
    if (entry.type === "armor") line.worn = !lines.some(other => other.worn);
    lines.push(line);
    return;
  }
  const same = !asksChoice(entry) && lines.find(line => (line.uuid === entry.uuid) && !line.grade && !line.slot && (entry.type !== "armor"));
  if (same) {
    same.qty += 1;
    return;
  }
  const line = { uuid: entry.uuid, qty: 1, grade: null };
  // The first armor bought is worn: that is what a new character walks out of the shop with.
  if (entry.type === "armor") line.worn = !lines.some(other => other.worn);
  lines.push(line);
}

/** The lowest free slot `addLine` would put an entry in, or undefined: it is paid with credits. */
function freeSlotFor(plan, wealth, entry) {
  if (!isPermanent({ type: entry.type, traits: entry.system?.traits?.value })) return undefined;
  const level = entry.system?.level?.value ?? 0;
  const held = new Set((plan.gear?.lines ?? []).map(line => line.slot).filter(Boolean));
  return wealth.slots.filter(s => !held.has(s.id) && (level <= s.level)).sort((a, b) => a.level - b.level)[0];
}

/** Change a line's quantity by `delta`; at 0 the line leaves the cart. */
export function changeQty(plan, index, delta) {
  const line = plan.gear?.lines[index];
  // A slot holds one item: take it out of the slot to buy more.
  if (!line || (line.slot && (delta > 0))) return false;
  line.qty += delta;
  if (line.qty < 1) plan.gear.lines.splice(index, 1);
}

export function removeLine(plan, index) {
  if (!plan.gear?.lines[index]) return false;
  plan.gear.lines.splice(index, 1);
}

/**
 * Set a line's grade; the entry's own grade is stored as null. Refused where the cart offers none.
 * A grade stored on such a line by an earlier version stays, with its price, until the line is removed.
 */
export function setGrade(plan, index, grade, gear) {
  const line = plan.gear?.lines[index];
  const entry = gear?.byUuid.get(line?.uuid);
  if (!hasGradeChoice(entry) || !Object.hasOwn(CONFIG.PF2E.grades, grade)) return false;
  const value = (grade === entry.system.grade) ? null : grade;
  if (line.grade === value) return false;
  line.grade = value;
}

/** Answer a choice of a line's item; `value` undefined takes the answer back. */
export function setLineChoice(plan, index, flag, value) {
  const line = plan.gear?.lines[index];
  if (!line || (line.choices?.[flag] === value)) return false;
  if (value === undefined) delete line.choices[flag];
  else (line.choices ??= {})[flag] = value;
}

/** Wear an armor, or take it off; wearing one takes off the others. */
export function toggleWorn(plan, index) {
  const line = plan.gear?.lines[index];
  if (!line || !("worn" in line)) return false;
  const worn = !line.worn;
  for (const other of plan.gear.lines) if ("worn" in other) other.worn = false;
  line.worn = worn;
}

/** Put a line in a slot, or pay for it with credits (`slot` ""). A slot holds one item. */
export function setSlot(plan, index, slot) {
  const line = plan.gear?.lines[index];
  if (!line || ((line.slot ?? "") === slot)) return false;
  if (!slot) {
    delete line.slot;
    return;
  }
  if (!startingWealth(startLevelOf(plan)).slots.some(s => s.id === slot)) return false;
  for (const other of plan.gear.lines) if (other.slot === slot) delete other.slot;
  line.slot = slot;
  line.qty = 1;
}

/** Choose the level the character is created at. Slots it no longer has are given up. */
export function setStartLevel(plan, level) {
  level = Math.clamp(Number(level) || 1, 1, MAX_LEVEL);
  plan.gear ??= { lines: [] };
  if (startLevelOf(plan) === level) return false;
  if (level > 1) plan.gear.startLevel = level;
  else delete plan.gear.startLevel;
  const slots = new Set(startingWealth(level).slots.map(s => s.id));
  for (const line of plan.gear.lines) if (line.slot && !slots.has(line.slot)) delete line.slot;
}
