/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The Review step: the character as the previews prepare it, and what is left before it can be
 * created. Read-only, like the rest of pages.js. Its numbers and languages are the start level's, as
 * the panel's are; the feats, the features and the spells are level 1's and say so when the start is
 * above it, since the Levels step shows the picks of twenty levels better than a card could.
 *
 * The panel beside it already shows HP, AC, Perception, the attributes, the saves, the class DC, a
 * caster's spell DC and spell attack, and the drone's numbers (its own tab), so Review leaves those
 * out. Attacks are the exception: the panel has no row for them.
 */

import { bonusSlot, slotsAt, slotLabel } from "../build/feat-slots.js";
import { casterOf, levelOneLists } from "../build/spellcasting.js";
import { attributeLabel, skillLabel, creditsText } from "../helpers.js";
import { previewInfo } from "../build/preview.js";
import { gearBudget, startLevelOf } from "../gear/wealth.js";
import { droneArrival } from "../build/drone.js";
import { droneReview } from "./drone.js";

const t = (key, data) => (data ? game.i18n.format(`SF2E_BUILDER.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.${key}`));

/**
 * @param {object} state  The builder's state.
 * @param {string[]} stepIds  The steps the rail shows, for the "go to" buttons.
 * @param {(step: string) => boolean} canOpen  Whether a step's Edit link leads anywhere.
 * @param {object} atStart  The preview at the start level, which the panel's numbers also read.
 */
export function reviewContext(state, stepIds, canOpen, atStart) {
  const { plan, preview, catalogue, issues } = state;
  const name = uuid => catalogue.byUuid.get(uuid)?.name ?? "";
  const answers = (state.info?.choices ?? []).filter(c => (c.status === "ok") && !c.preset && c.label);
  const answersOf = step => answers.filter(c => c.step === step).map(c => c.label);

  // What is left, by step, in the rail's order. Review's own (the name) shows under its field.
  const pending = issues.filter(issue => (issue.kind === "pending") && (issue.level <= 1));
  const open = stepIds
    .filter(step => step !== "review")
    .map(step => ({ step, label: t(`Steps.${step}`), items: pending.filter(issue => issue.step === step).map(issue => issue.text) }))
    .filter(group => group.items.length);

  // The choices the player may leave open, and what the rules don't allow and the GM may: never pending.
  const texts = open => [...new Set(issues.filter(issue => (issue.kind === "warning") && (!!issue.open === open) && (issue.level <= 1)).map(issue => issue.text))];

  // Notes (never pending) for what the sheet has to finish, once each however often it was taken.
  const reminders = [...new Set(issues.filter(issue => (issue.kind === "info") && issue.reminder && (issue.level <= 1)).map(issue => issue.text))];

  const key = preview.system.details.keyability?.value;
  const origin = [
    { step: "ancestry", label: t("Review.Ancestry"), value: [name(plan.ancestry), name(plan.heritage), ...answersOf("ancestry")].filter(Boolean).join(" · ") },
    { step: "background", label: t("Review.Background"), value: [name(plan.background), ...answersOf("background")].filter(Boolean).join(" · ") },
    { step: "class", label: t("Review.Class"), value: [name(plan.class), ...answersOf("class")].filter(Boolean).join(" · ") },
    { label: t("Review.Key"), value: key ? attributeLabel(key) : "" }
  ];

  // A created character's locked steps show what was written at level 1.
  const start = state.locked ? 1 : startLevelOf(plan);
  const shown = state.locked ? preview : atStart;
  const rank = value => game.i18n.localize(CONFIG.PF2E.proficiencyLevels[value] ?? "");
  const skills = [
    ...Object.entries(shown.skills ?? {})
      .filter(([, skill]) => skill.rank > 0)
      .map(([slug, skill]) => ({ label: skill.lore ? skill.label : skillLabel(slug), rank: rank(skill.rank), value: signed(skill.mod) }))
  ].sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));

  // The background's feat is granted, not picked, so no slot shows it.
  const background = catalogue.byUuid.get(plan.background);
  const feats = [
    ...slotsAt(preview, 1).map(slot => ({ label: slotLabel(slot), value: name(plan.levels?.[1]?.feats?.[slot.id]) })),
    ...Object.values(background?.system.items ?? {}).map(feat => ({ label: background.name, value: feat.name }))
  ];
  const features = preview.itemTypes.feat
    .filter(feat => ["classfeature", "ancestryfeature"].includes(feat.category) && !feat.flags[game.system.id]?.grantedBy)
    .map(feat => feat.name);

  const languages = [
    ...shown.system.build.languages.granted.map(granted => granted.slug),
    ...plan.languages,
    ...Object.entries(plan.levels ?? {}).filter(([level]) => (level > 1) && (level <= start)).flatMap(([, data]) => data.languages ?? [])
  ].map(slug => game.i18n.localize(CONFIG.PF2E.languages[(slug === "common") ? game.pf2e.settings.campaign.languages.commonLanguage : slug] ?? slug));

  // Each section links to the step it was chosen in, where that step still opens.
  const edit = Object.fromEntries(["ancestry", "drone", "skills", "feats", "spells", "equipment"]
    .map(step => [step, stepIds.includes(step) && canOpen(step)]));

  return {
    open,
    optional: texts(true),
    warnings: texts(false),
    reminders,
    name: issues.find(issue => (issue.step === "review") && (issue.kind === "pending"))?.text ?? "",
    edit,
    start: (start > 1) ? start : null,
    origin,
    skills,
    feats,
    features: features.join(" · "),
    languages: [...new Set(languages)].join(" · "),
    spells: spellRows(plan, preview, name),
    gear: gearRows(plan, preview),
    attacks: attackRows(atStart),
    drone: (droneArrival(atStart) !== null) ? droneReview(state) : null
  };
}

/**
 * The cards of a locked step of a created character, for the same partial: Review's card of that
 * step, its own row first on the shared Origin card. The attributes have no card on Review, where
 * the panel's numbers are enough; here they are the step. The locked Review gets the cards of the
 * locked steps: Equipment and Drone still open, and show theirs. The numbers are level 1's, as the
 * panel's are.
 * @param {object} state
 * @param {object} review  The state's reviewContext.
 * @param {string} step  The locked step.
 */
export function lockedCards(state, review, step) {
  const { edit, origin, features, skills, languages, spells } = review;
  const cards = { edit, origin: null, skills: null, feats: null };
  const all = step === "review";
  if (all || ["ancestry", "background", "class"].includes(step)) {
    cards.origin = [...origin.filter(row => row.step === step), ...origin.filter(row => row.step !== step)];
    cards.features = features;
  }
  if (step === "attributes") {
    const { abilities, system } = state.preview;
    // Without a class sf2e still names Strength, as a default.
    const key = state.preview.class ? system.details.keyability?.value : null;
    cards.attributes = Object.keys(CONFIG.PF2E.abilities).map(slug => ({
      label: attributeLabel(slug), key: (slug === key) ? t("Review.Key") : "", value: signed(abilities[slug].mod)
    }));
  }
  if (all || (step === "skills")) Object.assign(cards, { skills, languages });
  if (all || (step === "feats")) {
    // Review leaves out the bonus feats a GM granted, but a feat missing here would read as not taken.
    const bonus = (state.plan.levels?.[1]?.bonusFeats ?? [])
      .map(({ uuid }, index) => ({ label: slotLabel(bonusSlot(1, index)), value: state.catalogue.byUuid.get(uuid)?.name ?? "" }));
    cards.feats = [...review.feats, ...bonus];
  }
  if (all || (step === "spells")) cards.spells = spells;
  return cards;
}

/**
 * One row per Strike with its attack bonus, unarmed ones last. An area weapon's attack is a save
 * against its DC, not a Strike, so it has no bonus to list. No damage: its formula is async, and
 * this context is not.
 */
function attackRows(preview) {
  const strikes = (preview.system.actions ?? []).filter(strike => (strike.type === "strike") && strike.visible);
  const unarmed = strike => strike.item?.category === "unarmed";
  return [...strikes.filter(strike => !unarmed(strike)), ...strikes.filter(unarmed)]
    .map(strike => ({ label: strike.label, value: signed(strike.totalModifier) }));
}

/** What the cart buys. The credits kept are the panel's "cr left". */
function gearRows(plan, preview) {
  const gear = previewInfo(preview)?.gear;
  if (!gear) return null;
  const { free } = gearBudget(plan, preview);
  return gear.lines.filter(line => !line.missing).map(line => {
    // sf2e puts most answers in the item's name; the others are added here.
    const answers = line.choices.filter(choice => (choice.status === "ok") && (choice.options.length > 1) && !line.name.includes(choice.label)).map(choice => choice.label);
    const name = answers.length ? `${line.name} (${answers.join(", ")})` : line.name;
    const { qty } = plan.gear.lines[line.index];
    return {
      label: (qty > 1) ? `${name} ×${qty}` : name,
      value: free.has(line.index) ? t("Gear.Free", { level: free.get(line.index).level }) : t("Gear.Credits", { credits: creditsText(line.credits) })
    };
  });
}


/** The spells a caster will know, one row per list. */
function spellRows(plan, preview, name) {
  const caster = casterOf(preview);
  if (!caster?.tradition) return null;
  const rows = levelOneLists(plan, caster).map(list => ({
    label: t(`Page.spells.Name.${list.id}`),
    value: [...list.granted, ...list.picked].map(name).filter(Boolean).join(" · ")
  }));
  if (caster.focus) rows.push({ label: t("Review.Focus"), value: name(caster.focus) || foundry.utils.fromUuidSync(caster.focus)?.name || "" });
  return {
    tradition: caster.tradition,
    label: game.i18n.localize(CONFIG.PF2E.magicTraditions[caster.tradition]),
    rows
  };
}

function signed(value) {
  return (value >= 0) ? `+${value}` : `${value}`;
}
