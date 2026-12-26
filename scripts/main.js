/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { MODULE_ID, TOOLKIT_ID, FLAG_COMPANION_OF } from "./constants.js";
import { BuilderApp } from "./apps/builder-app.js";
import { loadCatalogue } from "./build/catalogue.js";
import { createDraft, ownDrafts, isUntouched } from "./build/draft.js";
import { registerActorQueries } from "./gm/actor-queries.js";
import { hideDraft, stampOldActors } from "./gm/sources.js";
import { registerSettings } from "./settings.js";
import { requestBlock } from "./gm/request.js";

/**
 * Open the builder window.
 * @param {Actor} [actor]  The character being built or planned. Without one, the user's unfinished
 *   draft is resumed, or a draft is created.
 */
async function openBuilder(actor) {
  // Start indexing the packs now, so the first step that needs them does not wait. A hover or
  // focus on an entry button usually started it already (see warmOnIntent).
  loadCatalogue().catch(error => console.error(error));
  try {
    actor ??= await resumeOrCreate();
  } catch (error) {
    ui.notifications.error(error.message);
    return;
  }
  if (actor) await BuilderApp.open(actor);
}

/**
 * A cold first open waits on the pack indexes for seconds, so they start loading on the first sign
 * that the builder is wanted: the pointer over, or the focus on, "Create character" or the sheet's
 * Builder button. Not at ready: every player would download the indexes in every session, builder
 * or not. loadCatalogue is idempotent, so the click that follows only waits for what is left.
 */
function warmOnIntent(event) {
  if (!event.target.closest?.(`.${MODULE_ID}-create, .${MODULE_ID}-open`)) return;
  document.removeEventListener("pointerover", warmOnIntent);
  document.removeEventListener("focusin", warmOnIntent);
  loadCatalogue().catch(error => console.error(error));
}
document.addEventListener("pointerover", warmOnIntent);
document.addEventListener("focusin", warmOnIntent);

/**
 * The draft "Create character" opens. Closing the builder keeps its draft, so creating one on
 * every click piled up actors: the user's unfinished drafts come first. Untouched drafts are all
 * alike, so the newest opens without a question; otherwise the user picks one or starts anew.
 * @returns {Promise<Actor|null>}  null when the user closes the dialog.
 */
async function resumeOrCreate() {
  const drafts = ownDrafts().sort((a, b) => (b._stats.modifiedTime ?? 0) - (a._stats.modifiedTime ?? 0));
  if (!drafts.length) return createDraft();
  if (drafts.every(isUntouched)) return drafts.reduce((a, b) => ((b._stats.createdTime ?? 0) > (a._stats.createdTime ?? 0) ? b : a));
  const progress = await Promise.all(drafts.map(draft => BuilderApp.progress(draft)));
  const choice = await foundry.applications.api.DialogV2.wait({
    classes: [MODULE_ID, TOOLKIT_ID, "sf-window", "themed", "theme-dark", `${MODULE_ID}-resume`],
    window: { title: "SF2E_BUILDER.Resume.Title" },
    content: `<p>${game.i18n.localize("SF2E_BUILDER.Resume.Prompt")}</p>`,
    // The label is set as text by DialogV2, so an actor's name needs no escaping here.
    buttons: [
      ...drafts.map((draft, index) => {
        const { className, done, total } = progress[index];
        return {
          action: `draft-${draft.id}`,
          label: game.i18n.format(`SF2E_BUILDER.Resume.${className ? "Draft" : "DraftNoClass"}`, { name: draft.name, className, done, total }),
          icon: "fa-solid fa-user-pen",
          // The draft touched last is the likely answer: the dialog's one primary.
          class: index === 0 ? "sf-btn is-primary" : "sf-btn",
          default: index === 0,
          callback: () => draft
        };
      }),
      { action: "new", label: "SF2E_BUILDER.Resume.New", icon: "fa-solid fa-plus", class: "sf-btn" }
    ]
  });
  return (choice === "new") ? createDraft() : choice;
}

Hooks.once("init", () => {
  registerSettings();
  registerActorQueries();
});

// On every client: the GM's creates the drafts of players without Create New Actors.
Hooks.on("preCreateActor", hideDraft);

// The active GM's client gives actors made by earlier versions the schema version they lack.
Hooks.once("ready", stampOldActors);

// Registered at load, not at ready: the Actor Directory first renders before ready fires.
Hooks.on("renderActorDirectory", (app, element) => {
  const footer = element.querySelector(".directory-footer");
  // The directory re-renders single parts, so the footer may still hold our button.
  if (!footer || footer.querySelector(`.${MODULE_ID}-create`)) return;

  const button = document.createElement("button");
  button.type = "button";
  button.className = `${MODULE_ID}-create`;
  const icon = document.createElement("i");
  icon.className = "fa-solid fa-user-astronaut";
  icon.inert = true;
  const label = document.createElement("span");
  label.textContent = game.i18n.localize("SF2E_BUILDER.Entry.CreateCharacter");
  button.append(icon, label);
  button.addEventListener("click", async () => {
    if (button.getAttribute("aria-busy") === "true") return;
    const block = createBlock();
    if (block) return ui.notifications.warn(`SF2E_BUILDER.GM.${block}`, { localize: true });
    // Finding or making the draft and the window's first render can take seconds; the button
    // shows at once that it was heard and takes no second click, which would race for a second
    // draft. Only that: the creation itself reports its steps inside the window (Create.Working).
    button.setAttribute("aria-busy", "true");
    icon.className = "fa-solid fa-spinner fa-spin";
    try {
      await openBuilder();
    } finally {
      button.removeAttribute("aria-busy");
      icon.className = "fa-solid fa-user-astronaut";
    }
  });
  updateCreateButton(button);
  footer.append(button);
});

/**
 * Why "Create character" can't open the builder now, or null. A user without Create New Actors gets
 * a new draft only with the Query Users permission and while a GM is connected, but one who holds a
 * draft can go on with it alone: it is theirs to edit, and only a new one needs the GM.
 */
function createBlock() {
  return ownDrafts().length ? null : requestBlock();
}

/**
 * The button stays in place and says what is missing instead of vanishing: it looks disabled (its
 * own class) but takes the click, which warns. Foundry's "disabled" class would swallow the click
 * before the handler.
 */
function updateCreateButton(button) {
  const block = createBlock();
  button.setAttribute("aria-disabled", String(!!block));
  button.classList.toggle(`${MODULE_ID}-unavailable`, !!block);
  if (block) button.dataset.tooltip = game.i18n.localize(`SF2E_BUILDER.GM.${block}`);
  else delete button.dataset.tooltip;
}

Hooks.on("userConnected", () => {
  const button = ui.actors?.element?.querySelector(`.${MODULE_ID}-create`);
  if (button) updateCreateButton(button);
});

// The system's character sheet is still AppV1, hence the header-button hook. A drone is a
// character too, but the builder builds it from its master's plan.
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  const { actor } = sheet;
  if (actor.type !== "character" || !actor.isOwner || actor.getFlag(MODULE_ID, FLAG_COMPANION_OF)) return;
  buttons.unshift({
    label: "SF2E_BUILDER.Entry.SheetButton",
    class: `${MODULE_ID}-open`,
    icon: "fa-solid fa-user-astronaut",
    onclick: () => openBuilder(actor)
  });
});
