/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * The skill and language pages: what is trained or known already and where it comes from, and the
 * free picks the player makes, written to `plan.levels[1].skills` / `lores` and `plan.languages`. The
 * same picks at a later level are two sections of that level's overview.
 */

import { skillPicks, fixedLores, languagePicks, trainingPicks } from "../build/skills.js";
import { languageLabel, skillLabel, listText } from "../helpers.js";

const t = (key, data) => (data ? game.i18n.format(`SF2E_BUILDER.${key}`, data) : game.i18n.localize(`SF2E_BUILDER.${key}`));

/** The skill page's render data. */
export function skillsContext(state) {
  const { plan, preview } = state;
  const picks = skillPicks(plan, preview);
  const room = picks.taken < picks.allowed;
  const lores = fixedLores(preview).map(name => name.toLowerCase());
  const rows = Object.entries(CONFIG.PF2E.skills)
    .map(([slug, config]) => {
      const sources = picks.sources.get(slug);
      const picked = picks.skills.includes(slug);
      const status = sources ? (picked ? "duplicate" : "granted") : picked ? "selected" : room ? "available" : "unavailable";
      return {
        slug,
        label: skillLabel(slug),
        attribute: config.attribute.toUpperCase(),
        mod: signed(preview.skills[slug]?.mod ?? 0),
        status,
        source: sources ? t("State.GrantedBy", { source: listText(sources) }) : null
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));
  return {
    left: picks.allowed - picks.taken,
    allowed: picks.allowed,
    rows,
    fixedLores: fixedLores(preview).map(name => ({ name, source: t("State.GrantedBy", { source: preview.background.name }) })),
    // A Lore the background already trains is a conflict, as a duplicate skill is.
    lores: picks.lores.map((name, index) => ({ name, index, duplicate: lores.includes(name.toLowerCase()) })),
    canAddLore: room
  };
}

/**
 * Pick or drop a free skill. A skill something else trains already is refused.
 * @returns {false|{refused: string[]}|void}
 */
export function toggleSkill(state, slug) {
  const { plan, preview } = state;
  if (!(slug in CONFIG.PF2E.skills)) return false;
  const picks = skillPicks(plan, preview);
  const level = (plan.levels[1] ??= {});
  level.skills ??= {};
  if (picks.skills.includes(slug)) {
    delete level.skills[slug];
    return;
  }
  const sources = picks.sources.get(slug);
  if (sources) return { refused: sources };
  if (picks.taken >= picks.allowed) return false;
  level.skills[slug] = 1;
}

/**
 * Add a Lore as a free pick. "Piloting" is stored as "Piloting Lore", as sf2e names lores. Above
 * level 1 one Lore too many, or one already known, is taken and gets a warning (validate).
 */
export function addLore(state, text, level = 1) {
  const { plan, preview, planner } = state;
  let name = String(text ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!name) return false;
  if (!/\blore$/i.test(name)) name = `${name} Lore`;
  const later = level > 1;
  const picks = later ? trainingPicks(plan, planner, level) : skillPicks(plan, preview);
  const taken = [...picks.lores, ...(later ? [] : fixedLores(preview))].map(lore => lore.toLowerCase());
  if (taken.includes(name.toLowerCase()) || (!later && (picks.taken >= picks.allowed))) return false;
  const data = (plan.levels[level] ??= {});
  data.lores = [...(data.lores ?? []), name];
}

export function removeLore(plan, index, level = 1) {
  const lores = plan.levels[level]?.lores ?? [];
  if (!(index in lores)) return false;
  plan.levels[level].lores = lores.filter((_, i) => i !== index);
}

/**
 * The skills and Lores a level above 1 trains, or null when it gives none and none is picked. A skill
 * something else trains by then has no row, unless it is picked, which is marked. Rows stay open past
 * the count: one more is a warning. A level on the sheet shows only what was picked.
 */
export function trainingContext(state, level, readOnly) {
  const picks = trainingPicks(state.plan, state.planner, level);
  if (!picks.taken && (readOnly || !picks.allowed)) return null;
  const { sluggify } = game.pf2e.system;
  return {
    count: t("Spells.Count", { taken: picks.taken, need: picks.allowed }),
    rows: Object.keys(CONFIG.PF2E.skills)
      .map(slug => ({ slug, label: skillLabel(slug), picked: picks.skills.includes(slug), known: picks.isKnown(slug) }))
      .filter(row => row.picked || (!readOnly && !row.known))
      .map(row => ({ ...row, status: !row.picked ? "available" : row.known ? "duplicate" : "selected" }))
      .sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang)),
    lores: picks.lores.map((name, index) => ({ name, index, duplicate: picks.isKnown(sluggify(name)) }))
  };
}

/** Pick or drop a trained skill of a level above 1. */
export function toggleTraining(plan, level, slug) {
  if (!(slug in CONFIG.PF2E.skills)) return false;
  const skills = ((plan.levels[level] ??= {}).skills ??= {});
  if (skills[slug]) delete skills[slug];
  else skills[slug] = 1;
}

/* -------------------------------------------- */
/*  Languages                                   */
/* -------------------------------------------- */

/**
 * The languages known for free (`build.languages.granted`) and the ones to pick, common first.
 * sf2e's "common" is the campaign's common language (Pact Common), so that one is not offered
 * again when "common" is granted.
 */
export function languagesContext(state) {
  const { plan, preview } = state;
  const { value, max, granted } = preview.system.build.languages;
  const rarities = game.pf2e.settings.campaign.languages;
  const known = new Set(granted.map(g => g.slug));
  if (known.has("common")) known.add(rarities.commonLanguage);
  const room = value < max;
  const status = slug => plan.languages.includes(slug) ? "selected" : room ? "available" : "unavailable";
  return {
    left: max - value,
    max,
    granted: granted.map(g => ({
      label: (g.slug === "common") ? t("Languages.Common", { language: languageLabel(rarities.commonLanguage) }) : languageLabel(g.slug),
      source: g.source
    })),
    groups: languageGroups(slug => !known.has(slug), status)
  };
}

/** The languages of the campaign that pass, by rarity, each with its status. */
function languageGroups(isOffered, status) {
  const rarities = game.pf2e.settings.campaign.languages;
  const offered = rarity => [...(rarities[rarity] ?? [])]
    .filter(slug => (slug in CONFIG.PF2E.languages) && (slug !== "common") && isOffered(slug))
    .map(slug => ({ slug, label: languageLabel(slug), status: status(slug) }))
    .sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));
  return [
    { label: t("Languages.CommonGroup"), languages: offered("common") },
    { label: t("Languages.UncommonGroup"), languages: offered("uncommon") },
    { label: t("Languages.RareGroup"), languages: offered("rare") }
  ].filter(group => group.languages.length);
}

/** The languages a level above 1 gives, under the rules of trainingContext. */
export function levelLanguagesContext(state, level, readOnly) {
  const { languages, known, allowed } = languagePicks(state.plan, state.planner, level);
  if (!languages.length && (readOnly || !allowed)) return null;
  const picked = new Set(languages);
  return {
    count: t("Spells.Count", { taken: languages.length, need: allowed }),
    groups: languageGroups(slug => picked.has(slug) || (!readOnly && !known.has(slug)),
      slug => !picked.has(slug) ? "available" : known.has(slug) ? "duplicate" : "selected")
  };
}

/** Pick or drop a language of a level above 1. */
export function toggleLevelLanguage(plan, level, slug) {
  if (!(slug in CONFIG.PF2E.languages)) return false;
  const data = (plan.levels[level] ??= {});
  const languages = data.languages ?? [];
  data.languages = languages.includes(slug) ? languages.filter(own => own !== slug) : [...languages, slug];
}

export function toggleLanguage(state, slug) {
  const { plan, preview } = state;
  if (!(slug in CONFIG.PF2E.languages)) return false;
  if (plan.languages.includes(slug)) {
    plan.languages = plan.languages.filter(l => l !== slug);
    return;
  }
  const { value, max } = preview.system.build.languages;
  if (value >= max) return false;
  plan.languages = [...plan.languages, slug];
}

function signed(value) {
  return (value >= 0) ? `+${value}` : `${value}`;
}
