/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The feat slots a preview's `actor.feats` builds, and which catalogue feats fit them. The slots
 * come from the class item's schedule through sf2e's own `CharacterFeats`, never from a table here.
 */

/**
 * @typedef {object} FeatSlot
 * @property {string} id        "ancestry-1", "class-2"…
 * @property {string} groupId
 * @property {number} level
 * @property {object} filter    The slot's or its group's `{ categories, traits, omitTraits, conjunction }`;
 *                              an extra slot's (extra-slots.js) also `skills` its feat's prerequisites name.
 * @property {Item|null} feat   The feat the preview put there.
 */

/**
 * The player-chosen slots at one level. Slots whose id is not `<group>-<level>` are left out: the
 * skill group's background slot is filled by the background's own grant.
 * @param {Actor} preview
 * @param {number} level
 * @returns {FeatSlot[]}
 */
export function slotsAt(preview, level) {
  const slots = [];
  for (const group of preview.feats ?? []) {
    if (!group.slotted) continue;
    for (const slot of Object.values(group.slots)) {
      if (!slot || (slot.level !== level) || (slot.id !== `${group.id}-${level}`)) continue;
      const filter = atLevel(preview, slot, slot.filter ?? group.filter ?? {});
      slots.push({ id: slot.id, groupId: group.id, level, filter, feat: slot.feat ?? null });
    }
  }
  return slots;
}

/**
 * The categories a feat with no `system.location` lands under Bonus Feats with: CharacterFeats
 * files a class or ancestry feature under its own group, and keeps boons and curses out of every
 * group.
 */
const BONUS_CATEGORIES = ["ancestry", "class", "general", "skill", "bonus"];

/**
 * A bonus feat of the plan as a slot: the `index`th entry of the level's `bonusFeats`, which takes
 * any feat of the level or lower. sf2e has no such slot; the feat is written with no location.
 * @param {number} level
 * @param {number} index
 * @returns {FeatSlot & {index: number}}
 */
export function bonusSlot(level, index) {
  return { id: `bonus-${level}-${index}`, groupId: "bonus", level, index, filter: { categories: BONUS_CATEGORIES }, feat: null };
}

/**
 * The class and free-archetype groups take a dedication until the actor holds one, then archetype
 * feats (CharacterFeats). The system reads that off the whole actor; a preview built ahead to level
 * 20 holds the dedications of later levels too, so a slot counts only the dedications taken before
 * it, or at its level in another slot.
 */
function atLevel(preview, slot, filter) {
  const traits = filter.traits ?? [];
  if (!traits.includes("dedication") && !traits.includes("archetype")) return filter;
  const held = preview.itemTypes.feat.some(feat => feat.system.traits.value.includes("dedication")
    && (feat.system.location !== slot.id) && ((feat.system.level?.taken ?? 1) <= slot.level));
  const want = held ? "archetype" : "dedication";
  return { ...filter, traits: traits.map(trait => (["dedication", "archetype"].includes(trait) ? want : trait)) };
}

/**
 * Whether a catalogue feat may go in a slot: its category, its traits as the slot's filter reads
 * them (any of the traits unless the filter says "and"), and its level. FeatGroup#insertFeat checks
 * the category only.
 * @param {object} entry  A catalogue index entry.
 * @param {FeatSlot} slot
 */
export function fitsSlot(entry, slot) {
  const system = entry?.system;
  if (!system) return false;
  const { categories = [], traits = [], omitTraits = [], conjunction } = slot.filter;
  if (categories.length && !categories.includes(system.category)) return false;
  if ((system.level?.value ?? 0) > slot.level) return false;
  if (slot.filter.skills?.length && !namesSkill(system, slot.filter.skills)) return false;
  const own = system.traits?.value ?? [];
  if (omitTraits.some(trait => own.includes(trait))) return false;
  if (!traits.length) return true;
  return (conjunction === "and") ? traits.every(trait => own.includes(trait)) : traits.some(trait => own.includes(trait));
}

/**
 * Whether a feat's prerequisites name one of the skills ("trained in Computers"): a skill feat
 * "for" a skill, as Mechanic's Ingenuity's extra feat asks. The text is all there is to read.
 */
function namesSkill(system, skills) {
  const texts = (system.prerequisites?.value ?? []).map(p => String(p.value ?? "").toLowerCase());
  return skills.some(slug => {
    const label = game.i18n.localize(CONFIG.PF2E.skills[slug]?.label ?? slug).toLowerCase();
    const word = new RegExp(`\\b${RegExp.escape(label)}\\b`);
    return texts.some(text => word.test(text));
  });
}

/**
 * How many times a character may take a feat. A pack's index leaves `maxTakable` out when it is the
 * schema's initial 1, and holds null for a feat with no limit (Assurance), which sf2e prepares as Infinity.
 */
export function timesTakable(system) {
  return (system.maxTakable === undefined) ? 1 : (system.maxTakable ?? Infinity);
}

/** "Ancestry feat" for a slot's group. */
export function slotLabel(slot) {
  const key = `SF2E_BUILDER.Feats.Slot.${slot.groupId}`;
  return game.i18n.has(key) ? game.i18n.localize(key) : slot.groupId;
}
