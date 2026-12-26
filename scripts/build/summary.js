/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

/**
 * Short, plain-text summaries of compendium and world items for cards and the comparison table: a
 * blurb, the description's labelled lines ("Tradition occult", "Connection Skill Occultism"), the
 * tradition a rule sets and the skills a rule trains.
 *
 * The catalogue's indexes hold no descriptions, so the documents are fetched, one request per pack
 * for every UUID asked together, and the summaries kept for the session. A hundred backgrounds
 * took 200 ms (measured 2026-12-11); one request per item took about 80 ms each. A world Item is
 * already on the client and is read from `game.items`.
 */

import { clearOnRebuild } from "./catalogue.js";
import { canObserve } from "../helpers.js";

const cache = new Map();
clearOnRebuild(() => cache.clear());

/**
 * @typedef {object} ItemSummary
 * @property {string} name
 * @property {string} type      The item's document type ("feat", "heritage"…).
 * @property {string} blurb       The description's first sentence.
 * @property {{label: string, text: string}[]} facts  Paragraphs that open with a bold label.
 * @property {string|null} tradition  A magical tradition a rule of the item sets.
 * @property {string[]} trains    Skill slugs a rule of the item trains.
 * @property {object} system      The item's system data, for the coach.
 */

/**
 * @param {string[]} uuids  Compendium and world item UUIDs; anything else, and a world Item the user
 *   may not observe, is skipped.
 * @returns {Promise<Map<string, ItemSummary>>}
 */
export async function summarize(uuids) {
  const missing = [...new Set(uuids)].filter(uuid => (typeof uuid === "string") && !cache.has(uuid));
  const byPack = new Map();
  for (const uuid of missing) {
    const parsed = foundry.utils.parseUuid(uuid);
    if (!parsed?.collection || (parsed.type !== "Item") || parsed.embedded?.length) continue;
    if (parsed.collection === game.items) {
      const item = game.items.get(parsed.id);
      cache.set(uuid, Promise.resolve(canObserve(item) ? summaryOf(item) : null));
      continue;
    }
    const ids = byPack.get(parsed.collection) ?? [];
    ids.push(parsed.id);
    byPack.set(parsed.collection, ids);
  }
  await Promise.all([...byPack].map(async ([pack, ids]) => {
    const promise = pack.getDocuments({ _id__in: ids }).then(docs => new Map(docs.map(doc => [doc.uuid, summaryOf(doc)])));
    for (const id of ids) {
      const uuid = `Compendium.${pack.collection}.Item.${id}`;
      cache.set(uuid, promise.then(found => found.get(uuid) ?? null));
    }
    // A failed fetch is forgotten so the next call asks again.
    promise.catch(() => { for (const id of ids) cache.delete(`Compendium.${pack.collection}.Item.${id}`); });
    await promise;
  }));
  const summaries = new Map();
  for (const uuid of uuids) {
    const summary = await cache.get(uuid);
    if (summary) summaries.set(uuid, summary);
  }
  return summaries;
}

function summaryOf(doc) {
  const { body } = new DOMParser().parseFromString(plainLinks(doc.system.description?.value ?? ""), "text/html");
  const facts = [];
  let blurb = "";
  for (const paragraph of body.querySelectorAll("p")) {
    const text = paragraph.textContent.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const lead = paragraph.firstElementChild;
    const opensWithLabel = (lead?.tagName === "STRONG") && (paragraph.firstChild === lead);
    const label = opensWithLabel ? lead.textContent.replace(/[:\s]+$/, "").trim() : "";
    // A label alone with a list of plain items under it (the Healing connection's spells) reads as
    // the line the other connections write inline, "cantrip: Stabilize; 1st: Heal", so the
    // comparison gives it the row it gives theirs. Items that are paragraphs (a Technomancer
    // language's "1st: Protection") are facts of their own already.
    const next = paragraph.nextElementSibling;
    const list = (next?.matches("ul, ol") && !next.querySelector("p")) ? next : null;
    const listed = (label && list && (text.length <= label.length + 1))
      ? [...list.children].map(item => item.textContent.replace(/\s+/g, " ").trim().replace(/;$/, "")).filter(Boolean).join("; ")
      : "";
    // A label over 30 characters is prose in bold, not a label: "Basic Jailbreak (3rd)—…" or a raw
    // `@UUID` link (19 such over 560 class and ancestry features, 2026-12-15), which a higher limit
    // would let in. A final parenthesis is not counted: "Desperate Repair (drone exocortex)" is a
    // 16-character name and what the Drone exocortex gives, missing from the comparison while the
    // parenthesis counted.
    const short = label.replace(/ \([^()]*\)$/, "").length <= 30;
    if (label && short && listed) facts.push({ label, text: listed });
    else if (label && short && (text.length > label.length + 1)) {
      facts.push({ label, text: text.slice(lead.textContent.length).replace(/^[:\s]+/, "") });
    } else if (!blurb) blurb = firstSentence(text);
  }

  let tradition = null;
  const trains = [];
  for (const rule of doc.system.rules ?? []) {
    if ((rule.key !== "ActiveEffectLike") || (typeof rule.path !== "string")) continue;
    if (/^flags\.system\.[^.]+\.tradition$/.test(rule.path) && (typeof rule.value === "string")) tradition = rule.value;
    const skill = rule.path.match(/^system\.skills\.([^.]+)\.rank$/)?.[1];
    if (skill && (Number(rule.value) >= 1) && (skill in CONFIG.PF2E.skills)) trains.push(skill);
  }
  const traditionFact = facts.find(fact => /^tradition$/i.test(fact.label))?.text.toLowerCase();
  if (!tradition && (traditionFact in CONFIG.PF2E.magicTraditions)) tradition = traditionFact;

  return { name: doc.name, type: doc.type, blurb, facts, tradition, trains, system: doc.system.toObject?.() ?? doc.system };
}

/** Enricher syntax as the text it would show: `@UUID[…]{Label}` → `Label`. */
function plainLinks(html) {
  return html
    .replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1")
    .replace(/@UUID\[[^\]]*?\.([^.\]]+)\]/g, "")
    .replace(/@\w+\[[^\]]*\]/g, "")
    .replace(/\[\[[^\]]*\]\]/g, "");
}

/**
 * The first sentence of plain text, whole: never cut inside it, so a card shows it or nothing.
 * A sentence ends at ".", "!" or "?", with an optional closing quote or parenthesis, then the end
 * of the text or whitespace and a character that is not a lowercase letter. So "1.5" (no space),
 * "25 ft. away" and "their Get 'Em! directive" (lowercase next) do not end one; an abbreviation
 * followed by a capital ("e.g. Absalom") does, a miss no sf2e item showed (2026-12-14, 6212
 * paragraphs). The first 20 characters never end one, so a one-word line runs on. The text is
 * the paragraph's `textContent`, its HTML already gone.
 */
export function firstSentence(text) {
  const match = text.match(/^.{20,}?[.!?]["”’)]?(?=\s+[^\s\p{Ll}]|\s*$)/u);
  return match ? match[0] : text;
}
