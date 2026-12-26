/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

export const MODULE_ID = "sf2e-builder";

/** The required module that holds the shared look: its class goes on every root of this one. */
export const TOOLKIT_ID = "sf2e-toolkit";

/** Actor flag key under which the build plan is stored. */
export const FLAG_PLAN = "plan";

/** Schema version of the stored plan. Bump it together with a migration of the stored shape. */
export const PLAN_VERSION = 1;

const TEMPLATE_ROOT = `modules/${MODULE_ID}/templates/builder`;

export const BUILDER_TEMPLATES = {
  header: `${TEMPLATE_ROOT}/header.hbs`,
  rail: `${TEMPLATE_ROOT}/rail.hbs`,
  main: `${TEMPLATE_ROOT}/main.hbs`,
  sheet: `${TEMPLATE_ROOT}/sheet.hbs`,
  board: `${TEMPLATE_ROOT}/board.hbs`,
  skills: `${TEMPLATE_ROOT}/skills.hbs`,
  languages: `${TEMPLATE_ROOT}/languages.hbs`,
  feats: `${TEMPLATE_ROOT}/feats.hbs`,
  spells: `${TEMPLATE_ROOT}/spells.hbs`,
  equipment: `${TEMPLATE_ROOT}/equipment.hbs`,
  review: `${TEMPLATE_ROOT}/review.hbs`,
  reviewCards: `${TEMPLATE_ROOT}/review-cards.hbs`,
  timeline: `${TEMPLATE_ROOT}/timeline.hbs`,
  level: `${TEMPLATE_ROOT}/level.hbs`,
  companion: `${TEMPLATE_ROOT}/companion.hbs`,
  drone: `${TEMPLATE_ROOT}/drone.hbs`,
  details: `${TEMPLATE_ROOT}/details.hbs`,
  prereqs: `${TEMPLATE_ROOT}/prereqs.hbs`,
  bonusFeats: `${TEMPLATE_ROOT}/bonus-feats.hbs`
};

/**
 * Font Awesome glyphs (core's set, `fa-solid`) for a card whose item has no art of its own, by
 * page type or kind. Each name was checked to render in core 14.371.
 */
export const ICONS = {
  cards: {
    ancestry: "fa-user",
    heritage: "fa-dna",
    background: "fa-book-open",
    class: "fa-user-astronaut",
    choice: "fa-diagram-project",
    chassis: "fa-robot"
  }
};

/** The highest level the level plan reaches. */
export const MAX_LEVEL = 20;

/** Setting keys: the world's starting wealth, and the browser's own window place and effects. */
export const SETTINGS = {
  startingWealth: "startingWealth",
  startingWealthCustom: "startingWealthCustom",
  windowPosition: "windowPosition",
  interfaceEffects: "interfaceEffects"
};

/**
 * Character Wealth (GM Core pg. 59 and 61): what a character starting at a level gets. Permanent
 * items are [item level, count]; currency and the lump sum are credits.
 */
export const CHARACTER_WEALTH = {
  1: { permanent: [], currency: 150, lumpSum: 150 },
  2: { permanent: [[1, 1]], currency: 200, lumpSum: 300 },
  3: { permanent: [[2, 1], [1, 2]], currency: 250, lumpSum: 750 },
  4: { permanent: [[3, 1], [2, 2], [1, 1]], currency: 300, lumpSum: 1400 },
  5: { permanent: [[4, 1], [3, 2], [2, 1], [1, 2]], currency: 500, lumpSum: 2700 },
  6: { permanent: [[5, 1], [4, 2], [3, 1], [2, 2]], currency: 800, lumpSum: 4500 },
  7: { permanent: [[6, 1], [5, 2], [4, 1], [3, 2]], currency: 1250, lumpSum: 7200 },
  8: { permanent: [[7, 1], [6, 2], [5, 1], [4, 2]], currency: 1800, lumpSum: 11000 },
  9: { permanent: [[8, 1], [7, 2], [6, 1], [5, 2]], currency: 2500, lumpSum: 16000 },
  10: { permanent: [[9, 1], [8, 2], [7, 1], [6, 2]], currency: 3500, lumpSum: 23000 },
  11: { permanent: [[10, 1], [9, 2], [8, 1], [7, 2]], currency: 5000, lumpSum: 32000 },
  12: { permanent: [[11, 1], [10, 2], [9, 1], [8, 2]], currency: 7000, lumpSum: 45000 },
  13: { permanent: [[12, 1], [11, 2], [10, 1], [9, 2]], currency: 10000, lumpSum: 64000 },
  14: { permanent: [[13, 1], [12, 2], [11, 1], [10, 2]], currency: 15000, lumpSum: 93000 },
  15: { permanent: [[14, 1], [13, 2], [12, 1], [11, 2]], currency: 22500, lumpSum: 135000 },
  16: { permanent: [[15, 1], [14, 2], [13, 1], [12, 2]], currency: 32500, lumpSum: 200000 },
  17: { permanent: [[16, 1], [15, 2], [14, 1], [13, 2]], currency: 50000, lumpSum: 300000 },
  18: { permanent: [[17, 1], [16, 2], [15, 1], [14, 2]], currency: 75000, lumpSum: 450000 },
  19: { permanent: [[18, 1], [17, 2], [16, 1], [15, 2]], currency: 120000, lumpSum: 690000 },
  20: { permanent: [[19, 1], [18, 2], [17, 1], [16, 2]], currency: 200000, lumpSum: 1120000 }
};

/**
 * Queries the builder sends to the active GM's client, which creates and deletes actors for players
 * and lets the other players see a character once it is created.
 */
export const QUERY_CREATE = `${MODULE_ID}.createActor`;
export const QUERY_DISCARD = `${MODULE_ID}.discardActor`;
export const QUERY_REVEAL = `${MODULE_ID}.revealCharacter`;

/**
 * The refusals of the GM's client a player can act on, as keys under SF2E_BUILDER.GM. Only the
 * message of a handler's error reaches the asking client, with no class and no data (measured on
 * 14.371), so the handler throws "<key> <limit> <count>" and the asking client makes the sentence.
 */
export const LIMIT_REFUSALS = { held: "TooManyDrafts", session: "SessionLimit", companions: "CompanionLimit" };

/** Actor flag keys the GM's client writes on an actor it creates for a user. */
export const FLAG_CREATED_FOR = "createdFor";
/**
 * What the builder created the actor as ("draft", "familiar", "drone"). It is not cleared when the
 * character is created: a "draft" is unfinished only while it is still level 0. Renaming it on the
 * finished character would read better, but `canDiscard` and the GM's `discardActor` already
 * require level 0, and a rename is a change of the stored shape, with a migration, for no change
 * in behaviour.
 */
export const FLAG_KIND = "kind";

/** The feats that give or change a character's companion, by slug. */
export const COMPANION_FEATS = {
  familiar: "familiar",
  pet: "pet",
  enhanced: "enhanced-familiar",
  incredible: "incredible-familiar"
};

/** This module's pack of robot companion items, which a Mechanic's drone is built from. */
export const DRONE_PACK = `${MODULE_ID}.drones`;

/** Actor flag key on a drone: the id of the character it belongs to. */
export const FLAG_COMPANION_OF = "companionOf";

/** The slugs a drone is found and built by: the Mechanic's side, then the pack's. */
export const DRONE = {
  // The Mechanic's Drone exocortex class feature.
  exocortex: "drone",
  class: "robot-companion",
  tactical: "tactical-robot-companion",
  advanced: { burly: "advanced-robot-companion-burly", deft: "advanced-robot-companion-deft" },
  superior: "superior-robot-companion",
  // The Mechanic feats that advance the drone, give it customizations, or give it an action.
  feats: {
    commercial: "commercial-customization",
    tacticalDrone: "tactical-drone",
    tactical: "tactical-customization",
    advancedDrone: "advanced-drone",
    advanced: "advanced-customization",
    superiorDrone: "superior-drone",
    superior: "superior-customization",
    highVoltage: "high-voltage",
    rocketBoosters: "rocket-boosters",
    spinningBlades: "spinning-blades"
  },
  // Customizations the rules let a robot take more than once, with a different skill each time.
  // Tech Core: "can take this customization repeatedly" or "more than once".
  repeatable: ["skill-module", "expertise-module", "integrated-weapon-mount", "maneuver-module", "optimized-avoidance", "resistant-panels"]
};

/**
 * Customizations whose text says the drone must also have one of others, by slug. Data and not
 * parsed from the descriptions: the pack holds two such items. A mark, never a block: the GM's
 * client builds the drone either way.
 */
export const DRONE_REQUIRES = {
  "linguistic-upload": ["artificial-personality", "sapient"],
  "glow-up": ["artificial-personality", "sapient"]
};

/**
 * Class features whose text gives slots their item has no rules for, by the feature's slug: at each
 * of `levels`, one more skill increase that may raise only `skills`, and one more skill feat whose
 * prerequisites name one of them (build/extra-slots.js). Mechanic's Ingenuity, Tech Core.
 */
export const EXTRA_SLOTS = {
  "mechanics-ingenuity": { levels: [3, 7, 15], skills: ["computers", "crafting"] }
};

/**
 * Dedication feats whose "Special" line lets them be taken while another dedication is still open, by
 * slug, with that other one. The feats of either archetype count towards completing both.
 */
export const PAIRED_DEDICATIONS = {
  "xenodruid-dedication": "mystic-dedication",
  "grenadier-dedication": "soldier-dedication",
  "franchise-manager-dedication": "abadar-corp-rep-dedication",
  "starfinder-field-agent-dedication": "xenoarchaeologist-dedication"
};

/**
 * Feats that count towards an archetype and whose item does not say so, by slug, with the level the
 * archetype gives them at. The first four are "Additional Feats" (Player Core p.174), which only the
 * archetype's journal page lists: below that level the feat was taken as a class feat, not from the
 * archetype. Iomedae's Barrage is an archetype feat that holds no prerequisite in sf2e 1.7.2.
 */
export const ARCHETYPE_FEATS = {
  "menacing-laughter": { dedication: "space-pirate-dedication", level: 4 },
  "twin-draw": { dedication: "space-pirate-dedication", level: 6 },
  "opening-volley": { dedication: "space-pirate-dedication", level: 10 },
  "danger-awareness": { dedication: "starfinder-field-agent-dedication", level: 4 },
  "iomedaes-barrage": { dedication: "knight-of-golarion-dedication", level: 10 }
};

/**
 * Class features and feats whose text asks for a choice the item has no way to hold (no ChoiceSet,
 * no rule element reads it): Custom Rig's second toolkit, Ancestral Cantrip's cantrip. Review and
 * the level overview list them as notes, so the player does not finish a character believing it is
 * done. A picker was weighed and refused: an innate cantrip needs a spellcasting entry of its own,
 * which build/spellcasting.js builds for a class only, and the ancestry's cantrips live in a journal
 * page; the toolkit changes nothing the system computes, so recording it as an item or flag buys
 * nothing.
 *
 * The same went for the formulas the crafting feats let you choose (Grenade Specialist's two, four
 * each from Serum, Tech and Magical Crafting, Hot Ride's four vehicles): sf2e keeps them in the
 * sheet's crafting tab, so a picker here would be a second one over about 1,100 items for the sake
 * of four feats. A note does the job, as it does for Custom Rig.
 *
 * Convertible Chassis gives the drone a second chassis, and the builder does not build it: two
 * chassis on one `character` would add up (attribute modifiers, Strikes, Speeds), and which one the
 * drone begins the day as is a daily choice made on the sheet.
 *
 * Divine Bond, Xenodruid Bond and Magitech Core train a skill the item does not name: the deity's,
 * the order's Lore, the cantrip's tradition.
 *
 * The rest ask for a skill, a Lore, a cantrip or a spell in their text alone (read in sf2e 1.7.2): the
 * player adds it on the sheet. Born Singing and Claws of the Artist are not here: the feats they
 * grant hold the ChoiceSet, which the builder asks. The skill of Ingenious Inventor is in
 * UNRULED_TRAINING; its line here is the feat it gives with that skill.
 */
export const SHEET_REMINDERS = [
  "custom-rig", "ancestral-cantrip", "convertible-chassis",
  "grenade-specialist", "serum-crafting", "tech-crafting", "magical-crafting", "hot-ride",
  "divine-bond", "xenodruid-bond", "magitech-core",
  "additional-lore", "abadar-corp-rep-dedication", "congregants-acumen", "esoteric-education",
  "innovative-scientist", "starfinder-field-agent-dedication", "historian", "knight-of-golarion-dedication",
  "ingenious-inventor", "automatic-knowledge", "cross-research",
  "adapted-cantrip", "cantrip-expansion", "ancestral-magic", "elebrian-cantrip", "death-touched-caster",
  "divine-etched-shell", "magitech-nanites", "loosed-psychic", "a-life-for-a-life", "god-vessel",
  "mystic-dedication", "witchwarper-dedication", "technomancer-dedication"
];

/** The levels at which Additional Lore raises its Lore by one rank. */
export const LORE_INCREASE_LEVELS = [3, 7, 15];

/**
 * Feats that give Additional Lore in their text alone. Whatever gives it with a GrantItem (some 50
 * feats, heritages and backgrounds in sf2e 1.7.2) is read from the rule.
 */
export const LORE_FEATS = ["innovative-scientist", "sro-lore", "verthani-lore", "voracious-reader"];

/**
 * A feat that trains a skill the character already has trains another one of their choice instead, one
 * for each such skill (Player Core p.184): build/skills.js counts that from the rules of whatever the
 * character holds, so only the feats whose text says something else are named here. Read in the sf2e
 * 1.7.2 data; to be read again when the system adds feats.
 *   all      one skill, and only when the character has every one of these;
 *   always   this many skills besides, whatever the character has;
 *   from     the replacement is one of these;
 *   rank     the feat gives this rank, and the other skill when the character has it already;
 *   none     a feat or a higher rank in place of a skill, or a training that lasts one day.
 * Matching the sentence in the description was refused: it has at least six wordings, a translation
 * module changes them all, and a miss would be silent.
 */
export const REPLACED_TRAINING = {
  "broodless": { all: ["deception", "thievery"] },
  "envoy-dedication": { all: ["deception", "diplomacy", "intimidation"], always: 1 },
  "ingenious-inventor": { all: ["computers", "crafting"] },
  "mechanic-dedication": { all: ["computers", "crafting"] },
  "preys-prowess": { all: ["athletics", "survival"] },
  "retrotech": { all: ["computers", "crafting"] },
  "roll-model": { all: ["diplomacy", "performance"] },
  "soul-soother": { all: ["diplomacy", "medicine"] },
  "veteran-traveler": { all: ["nature", "survival"] },
  "magic-collate-ball": { from: ["arcana", "nature", "occultism", "religion"] },
  "biowaste-schmiowaste": { rank: 2 },
  "adaptable-intellect": { none: true },
  "harmonic-sensitivity": { none: true },
  "memory-recovery": { none: true },
  "pick-on-someone-my-size": { none: true },
  "savvy-architect": { none: true },
  "technomagical-scrapper": { none: true }
};

/**
 * The skills a feat's text trains that its item has no working rule for in sf2e 1.7.2, by slug:
 * nothing is trained, so a note sends the player to the sheet. The rank is not written here, since the
 * rule would come twice once sf2e has it. With `all` above, the feat trains one of them, not each.
 */
export const UNRULED_TRAINING = {
  "beastie-blood": ["nature"],
  "extended-family": ["diplomacy"],
  "generic-dictionary": ["computers"],
  "in-hylaxs-name": ["religion"],
  "ingenious-inventor": ["computers", "crafting"],
  "jungle-adaptation": ["nature", "survival"],
  "land-feet-first": ["acrobatics"],
  "magically-melodious": ["performance"],
  "menacing-huff": ["intimidation"],
  "peacekeeper": ["diplomacy"],
  "preys-prowess": ["athletics", "survival"],
  "sro-lore": ["crafting", "nature"],
  "studious-engineer": ["crafting"],
  "talented-tracker": ["survival"],
  "unreadable": ["deception"],
  "urbanite": ["acrobatics"],
  "verthani-lore": ["crafting", "society"],
  "x-hat-firewalker-frame": ["computers"]
};

const HACKING_TOOLKITS = ["hacking-toolkit-commercial", "hacking-toolkit-tactical", "hacking-toolkit-advanced"];

/**
 * Feats whose text asks for a tool in hand: the equipment slugs that serve (`gear`), the key of the
 * tool's name in the note (`tool`) and the feature that counts as one too (`or`). Nothing else
 * would say so: the equipment step does not read feats. Custom Rig names a second toolkit the
 * Mechanic chooses on the sheet, so it serves both toolkit feats.
 *
 * The list is by hand and three feats long on purpose: the need is in the feat's "Requirements"
 * line, which is prose, and parsing prose to find three feats would be less reliable than naming
 * them. A cart without the tool does not block creation either, only gets a note: the medkit or
 * toolkit can be bought later, on the sheet.
 */
export const FEAT_GEAR = {
  "battle-medicine": { gear: ["medkit-commercial", "medkit-tactical"], tool: "medkit" },
  "digital-diversion": { gear: HACKING_TOOLKITS, tool: "hackingToolkit", or: "custom-rig" },
  "combat-hack": { gear: HACKING_TOOLKITS, tool: "hackingToolkit", or: "custom-rig" }
};

/** The grades of drone customizations, lowest first. */
export const DRONE_GRADES = ["commercial", "tactical", "advanced", "superior"];

/** The abilities the Pet feat offers, by slug; a familiar may take these and every other familiar ability. */
export const PET_ABILITIES = [
  "amphibious", "burrower", "climber", "darkvision", "echolocation",
  "fast-movement", "flier", "manual-dexterity", "scent", "tough"
];
