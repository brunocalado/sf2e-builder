/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { MODULE_ID, TOOLKIT_ID, BUILDER_TEMPLATES, MAX_LEVEL, SETTINGS } from "../constants.js";
import { startLevelOf } from "../gear/wealth.js";
import { loadCatalogue, loadGear } from "../build/catalogue.js";
import { buildPreview, previewInfo } from "../build/preview.js";
import { validate } from "../build/validate.js";
import { loadPrerequisiteData } from "../build/prerequisites.js";
import { createPlan, readPlan, savePlan } from "../build/plan-store.js";
import { canDiscard } from "../build/draft.js";
import { discardActor, requestBlock, canRevealCharacter, revealBlock, revealCharacter } from "../gm/request.js";
import { pageList, pageName, nextPage, pageOptions, pageContext, railContext, sheetContext, sheetPreview, visibleSteps, sameValue, openWhenLocked, lockedContext, stepProgress } from "./pages.js";
import { toggleBoost, toggleAlternate } from "./attributes.js";
import { toggleSkill, addLore, removeLore, toggleLanguage, toggleLevelLanguage, toggleTraining } from "./skills.js";
import { chooseFeat, removeBonusFeat, setBonusNote } from "./feats.js";
import { bonusSlot } from "../build/feat-slots.js";
import { itemDescription, itemOf } from "./details.js";
import { toggleSpell } from "./spells.js";
import { addLine, changeQty, removeLine, setGrade, setLineChoice, setSlot, setStartLevel, toggleWorn } from "./equipment.js";
import { toggleIncrease, toggleLevelBoost } from "./levels.js";
import { toggleAbility, setCompanionName, setCompanionImg } from "./companion.js";
import { syncCompanions } from "../build/companions.js";
import { familiarOf } from "../gm/sources.js";
import { createFromPlan, applyGear, applyLevel } from "../build/apply.js";
import { droneArrival, droneOf, droneProblems } from "../build/drone.js";
import { createDrone, catchUpDrone } from "../build/drone-apply.js";
import {
  arrivalOf, chooseChassis, clickDronePick, droneData, droneName, droneReadOnly, droneSheet, planCards, removeDronePick,
  setChassisChoice, setDroneImg, setDroneName, setDronePath, setPickChoice, syncDrone
} from "./drone.js";
import { readActor, reconcile } from "../build/read-back.js";
import { canObserve, coachText, BoldText, skillLabel, listText, pluralText } from "../helpers.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const ABC_TYPES = ["ancestry", "heritage", "background", "class"];
const SAVE_DELAY = 600;
/** How long typing in a name field rests before the name is committed. */
const NAME_DELAY = 400;

/**
 * The sheet's own fields Review edits beside the name, with the sheet's labels for them (sf2e
 * 1.7.2). They are written to the actor and never kept in the plan, so read-back has nothing to
 * read. Four optional texts don't earn a step of their own, with its rail line and "done" mark.
 * The height, the weight and the Biography tab's prose stay on the sheet, the better editor for
 * them. So does the deity: it is an Item that choice predicates read, so it would need a list, a
 * place in the preview and a source at creation, not a text field.
 */
const DETAIL_FIELDS = {
  gender: "PF2E.GenderPronoun",
  age: "PF2E.Age",
  ethnicity: "PF2E.Ethnicity",
  nationality: "PF2E.Nationality"
};

/** How long "Created …" shows before the window closes and the sheet opens. */
const CREATED_DELAY = 1200;
/** A drag moves the window many times a second: its place is stored once it rests. */
const POSITION_DELAY = 500;
/**
 * The window's one size, which the stylesheet is written for. It fits a browser on a 1920 x 1080
 * screen (912px of page under the tabs, the address and the bookmarks) above Foundry's hotbar, and
 * leaves a card page two columns of cards.
 */
const WINDOW_SIZE = { width: 1600, height: 830 };
/** The room core's `max-height` for windows leaves for the hotbar: 1.5 x its 52px (14.371). */
const HOTBAR_ROOM = 78;
/** How long a control a checklist item led to stays outlined. */
const FLAG_DURATION = 1600;
/** How long a page's cards take to rise in: the longest delay plus one card's animation. */
const ENTER_DURATION = 560;

export class BuilderApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-builder-{id}`,
    classes: [MODULE_ID, TOOLKIT_ID],
    window: { title: "SF2E_BUILDER.Builder.Title", resizable: false },
    position: { ...WINDOW_SIZE },
    // The header's close button needs no action: ApplicationV2 handles data-action="close" itself.
    actions: {
      choose: BuilderApp.#onChoose,
      undoOrigin: BuilderApp.#onUndoOrigin,
      next: BuilderApp.#onNext,
      back: BuilderApp.#onBack,
      step: BuilderApp.#onStep,
      compare: BuilderApp.#onCompare,
      discard: BuilderApp.#onDiscard,
      boost: BuilderApp.#onBoost,
      alternate: BuilderApp.#onAlternate,
      skill: BuilderApp.#onSkill,
      addLore: BuilderApp.#onAddLore,
      removeLore: BuilderApp.#onRemoveLore,
      language: BuilderApp.#onLanguage,
      spell: BuilderApp.#onSpell,
      gearTab: BuilderApp.#onGearTab,
      gearAffordable: BuilderApp.#onGearAffordable,
      gearAdd: BuilderApp.#onGearAdd,
      gearAddBoth: BuilderApp.#onGearAddBoth,
      gearQty: BuilderApp.#onGearQty,
      gearRemove: BuilderApp.#onGearRemove,
      gearWorn: BuilderApp.#onGearWorn,
      create: BuilderApp.#onCreate,
      finishGear: BuilderApp.#onFinishGear,
      level: BuilderApp.#onLevel,
      goPage: BuilderApp.#onGoPage,
      finishItem: BuilderApp.#onFinishItem,
      increase: BuilderApp.#onIncrease,
      levelBoost: BuilderApp.#onLevelBoost,
      levelUp: BuilderApp.#onLevelUp,
      bonusAdd: BuilderApp.#onBonusAdd,
      bonusRemove: BuilderApp.#onBonusRemove,
      ability: BuilderApp.#onAbility,
      companionImg: BuilderApp.#onCompanionImg,
      dronePick: BuilderApp.#onDronePick,
      droneRemove: BuilderApp.#onDroneRemove,
      dronePath: BuilderApp.#onDronePath,
      droneImg: BuilderApp.#onDroneImg,
      droneHeader: BuilderApp.#onDroneHeader,
      sheetTab: BuilderApp.#onSheetTab,
      clearFilter: BuilderApp.#onClearFilter,
      portrait: BuilderApp.#onPortrait,
      gearInfo: BuilderApp.#onGearInfo,
      openItem: BuilderApp.#onOpenItem,
      ownCharacter: BuilderApp.#onOwnCharacter
    }
  };

  static PARTS = {
    header: { template: BUILDER_TEMPLATES.header },
    rail: { template: BUILDER_TEMPLATES.rail },
    main: {
      template: BUILDER_TEMPLATES.main,
      templates: [BUILDER_TEMPLATES.board, BUILDER_TEMPLATES.skills, BUILDER_TEMPLATES.languages, BUILDER_TEMPLATES.feats, BUILDER_TEMPLATES.spells, BUILDER_TEMPLATES.equipment, BUILDER_TEMPLATES.review, BUILDER_TEMPLATES.reviewCards, BUILDER_TEMPLATES.timeline, BUILDER_TEMPLATES.level, BUILDER_TEMPLATES.companion, BUILDER_TEMPLATES.drone, BUILDER_TEMPLATES.details, BUILDER_TEMPLATES.prereqs, BUILDER_TEMPLATES.bonusFeats],
      scrollable: [".step-body", ".feat-list", ".choice-column", ".gear-cart", ".gear-lines"]
    },
    sheet: { template: BUILDER_TEMPLATES.sheet, scrollable: [""] }
  };

  /**
   * Open the builder on an actor, or bring forward the window already open on it: two windows
   * saving one plan would overwrite each other.
   * @param {Actor} actor
   */
  static open(actor) {
    const id = `${MODULE_ID}-builder-${actor.id}`;
    const open = foundry.applications.instances.get(id);
    if (open) return open.render({ force: true });
    return new this({ actor, id, position: BuilderApp.#openPosition() }).render({ force: true });
  }

  /**
   * How far a draft's level 1 has got, counted the way the rail counts it, without opening a
   * window: for the dialog that offers the user's unfinished drafts. It leaves out the check a
   * start above level 1 makes on the level plan, which needs the level-20 preview, too slow to
   * build for every draft.
   * @param {Actor} actor
   * @returns {Promise<{className: string|null, done: number, total: number}>}
   */
  static async progress(actor) {
    const catalogue = await loadCatalogue();
    await loadPrerequisiteData().catch(error => console.error(error));
    const plan = readPlan(actor) ?? createPlan();
    const preview = await buildPreview(plan, { name: actor.name, img: actor.img, level: 1 });
    const state = { plan, catalogue, preview, info: previewInfo(preview), locked: null };
    state.issues = [...validate(plan, preview, catalogue), ...nameIssues(actor)];
    return { className: catalogue.byUuid.get(plan.class)?.name ?? null, ...stepProgress(state) };
  }

  /**
   * Where a new window opens: where the last one was left, or in the middle of the screen the first
   * time. Only the place: a value stored before the size was fixed may still hold one.
   */
  static #openPosition() {
    const { left, top } = game.settings.get(MODULE_ID, SETTINGS.windowPosition) ?? {};
    return (left === undefined) ? {} : { left, top };
  }

  constructor({ actor, ...options } = {}) {
    super(options);
    this.actor = actor;
  }

  /** The builder's state, read by pages.js and the coach. */
  #state = null;

  /** The current page's id; when it vanishes (a choice that no longer exists), its step's first page. */
  #pageId = "pick:ancestry";

  /** The current page's option values, by the cards' `data-index`. */
  #values = [];

  #compare = false;
  #filter = "";
  #gearTab = "weapons";
  #affordable = false;

  /** The user's own fold of the Equipment step's suggestion box, as `{armed, open}` (equipment.js). */
  #gearSuggest = null;

  /**
   * Every item the Equipment step's tabs hold (after "affordable only"), as `{tab, text}`: the
   * list renders one tab, but every tab's count follows the filter.
   */
  #gearSearch = null;

  #resetScroll = false;

  /** The `data-index` of the card just clicked: the render the pick ends in sweeps it once. */
  #picked = null;

  /**
   * The drone row just clicked, as `{kind, slug, top}` (`top` its distance from the top of the
   * list): the render the pick ends in scrolls the list so the row is there again.
   */
  #keepRow = null;

  #saveTimer = null;
  #saving = null;
  #discarded = false;
  #creating = false;

  /** The created character's name, once creation succeeded: the main part shows it until the window closes. */
  #created = null;

  /** The right panel's tab, "character" or "drone"; null follows the page (the drone's pages show the drone). */
  #sheetTab = null;

  /** Actions run one after another: each reads the state the previous one left. */
  #queue = Promise.resolve();

  /** Queued actions not yet finished: the busy marks stay until the last one is done. */
  #pending = 0;

  #positionTimer = null;

  /** The id of this window's `userConnected` hook, while it is open. */
  #userHook = null;

  #nameTimer = null;

  /** The actor's name when a name field took the focus: Escape goes back to it. */
  #nameBefore = null;

  /** The part holding the name or detail field being typed in, left unrendered until the focus leaves its fields. */
  #fieldHeld = null;

  /** The last write of a detail field: each waits for the one before, and a render waits for them all. */
  #detailsSaved = Promise.resolve();

  /** The option last clicked on this page: the details panel goes back to it after a hover. */
  #detailsKey = null;

  /**
   * Whether a card page's details panel has opened. Until an option is clicked or reached by
   * keyboard the cards take the whole width; once open, the panel stays open until the page changes.
   */
  #panelOpen = false;

  /** An option picked from the keyboard: the render replaces it, so the new one takes the focus. */
  #refocus = null;

  /**
   * Watches the page's list for a change of size (the details panel opening beside it narrows its
   * cards), which can end or start its "More below". One at a time: each render of the
   * page replaces the list, and closing the window disconnects the last.
   */
  #moreObserver = null;

  /**
   * Whether the finished character becomes the user's own (User#character), as the Review step's
   * box says. Null until that box is first shown; kept here, not in the plan, so a re-render of
   * Review (a GM connecting, the name committing) never resets a box the user changed.
   */
  #ownCharacter = null;

  /** The equipment rows whose description is open, by item UUID. */
  #gearOpen = new Set();

  /** The control a checklist item names (`{attr, value}`), flagged once its page has rendered. */
  #flag = null;

  /**
   * The steps the rail showed when the window opened, and every step opened since. A step that
   * appears later (Spells after a caster class, Drone after the Drone exocortex) is not among
   * them: the checklist calls it new until it is opened.
   */
  #knownSteps = null;

  /** Whether the checklist's "Done" group is open: the sheet re-renders on every pick. */
  #doneOpen = false;

  /** The right panel's numbers as last rendered, by panel and label: a changed one counts to its new value. */
  #lastNumbers = new Map();

  /* -------------------------------------------- */
  /*  State                                       */
  /* -------------------------------------------- */

  async #load() {
    const catalogue = await loadCatalogue();
    // The gear packs load after the feats and spells, in the background, for the Equipment step.
    loadGear().catch(error => console.error(error));
    // Without it the checker reads New Epiphany's connection prerequisite as unknown.
    await loadPrerequisiteData().catch(error => console.error(error));
    let stored = readPlan(this.actor);
    const actorLevel = this.actor.system.details.level?.value ?? 0;
    // A character that already has its ancestry, background or class is created: its level-1
    // steps are shown, not edited. One built on the sheet has no plan yet, and one levelled on the
    // sheet has levels its plan does not know: both are read back from the actor, which is the
    // truth for every level it has reached. There is deliberately no way to unlock level 1 here:
    // re-applying it would delete the ancestry, background and class and re-run creation over an
    // actor that has since gained items, HP and effects. Level-1 changes are made on the sheet,
    // and this read-back carries them into the builder each time it opens.
    const built = this.actor.items.some(item => ABC_TYPES.includes(item.type));
    let kept = [];
    let reread = false;
    if (built) {
      const read = await readActor(this.actor, stored);
      kept = read.kept;
      if (!stored) {
        stored = read.plan;
        reread = true;
      } else {
        const result = reconcile(stored, read.plan, actorLevel, read.known);
        if (result.changed) {
          stored = result.plan;
          reread = true;
        }
      }
    }
    const locked = built ? "Created" : null;
    // A created character whose equipment step failed: its Review step finishes the equipment.
    const gearOpen = (locked === "Created") && !!stored.gear && !stored.gear.applied;
    this.#state = {
      plan: stored ?? createPlan(), catalogue, summaries: new Map(), locked, gearOpen, issues: [], kept,
      // Levels already on the sheet; a draft is level 0 until it is created.
      actorLevel,
      // The level plan's level-20 preview is built once its step is first opened, then on every
      // change; a created character needs it at once, for its "Level up" button.
      wantsPlanner: built, planner: null, plannerInfo: null, plannerIssues: [], levelView: null
    };
    await this.#rebuild();
    if (reread && this.actor.isOwner) this.#saveSoon();
    if (built && !gearOpen) {
      this.#pageId = `level:${Math.clamp(actorLevel + 1, 2, MAX_LEVEL)}`;
      return;
    }
    // Resume where the plan stops: the first page still waiting for an answer.
    const { plan, issues } = this.#state;
    const pendingOn = (step, pageKey) => issues.some(issue => (issue.kind === "pending") && (issue.level <= 1)
      && (issue.step === step) && ((pageKey === undefined) || (issue.page === pageKey)));
    const open = pageList(this.#state).find(page => {
      if (page.kind === "pick") return !plan[page.type];
      if (page.kind === "key") return !plan.boosts.keyAbility;
      if (page.kind === "board") return pendingOn("attributes");
      if ((page.kind === "skills") || (page.kind === "languages")) return pendingOn("skills", page.kind);
      if (page.kind === "feat") return pendingOn("feats", page.slot.id);
      if (page.kind === "spells") return pendingOn("spells", page.list);
      if (page.kind === "equipment") return pendingOn("equipment");
      // Nothing waits for the drone, but a plan that stopped there resumes there.
      if ((page.kind === "chassis") || (page.kind === "drone")) return issues.some(issue => (issue.kind === "warning") && (issue.page === page.id));
      if (page.kind === "review") return true;
      if (page.kind === "bonus") return false;
      return ["missing", "invalid"].includes(page.choice.status);
    });
    this.#pageId = open?.id ?? "pick:ancestry";
  }

  async #rebuild() {
    const state = this.#state;
    const options = { name: this.actor.name, img: this.actor.img };
    state.preview = await buildPreview(state.plan, { ...options, level: 1 });
    state.info = previewInfo(state.preview);
    state.issues = validate(state.plan, state.preview, state.catalogue, this.#validateOptions());
    // A start above level 1 needs every planned level up to it, so it reads the level plan.
    const start = startLevelOf(state.plan);
    const creating = !state.locked || state.gearOpen;
    if (creating && (start > 1)) state.wantsPlanner = true;
    await this.#rebuildPlanner();
    state.startView = null;
    if (!creating || (start <= 1)) return;
    const planned = state.plannerIssues.filter(issue => (issue.level > Math.max(state.actorLevel, 1)) && (issue.level <= start));
    const open = planned.filter(issue => issue.kind === "pending").length;
    const optional = planned.filter(issue => (issue.kind === "warning") && issue.open).length;
    if (optional) state.issues.push({ step: "levels", level: 1, kind: "warning", open: true, count: optional, text: pluralText("SF2E_BUILDER.Validate.StartOptional", optional, { level: start }) });
    if (open) state.issues.push({ step: "equipment", level: 1, kind: "pending", text: pluralText("SF2E_BUILDER.Validate.Gear.StartOpen", open, { level: start }) });
    state.startView = await buildPreview(state.plan, { ...options, level: start });
  }

  /**
   * The name is the actor's, not the plan's, so `validate` never sees it: a draft still called by
   * its default name, or by none, has one more thing to finish before it can be created. Cheap,
   * so it runs on every render rather than after each rebuild.
   */
  #checkName() {
    const state = this.#state;
    state.issues = state.issues.filter(issue => issue.step !== "review");
    if (state.locked) return;
    state.issues.push(...nameIssues(this.actor));
  }

  /**
   * The level plan reads one preview built to level 20: its slots, the ChoiceSets of every level,
   * and its issues, each at the level it belongs to.
   */
  async #rebuildPlanner() {
    const state = this.#state;
    if (!state.wantsPlanner || !state.plan.class) {
      Object.assign(state, { planner: null, plannerInfo: null, plannerIssues: [] });
      return;
    }
    state.planner = await buildPreview(state.plan, { level: MAX_LEVEL, name: this.actor.name, img: this.actor.img });
    state.plannerInfo = previewInfo(state.planner);
    state.plannerIssues = validate(state.plan, state.planner, state.catalogue, this.#validateOptions());
  }

  /** What `validate` reads off the actor rather than the plan: its level and the one its drone stands at. */
  #validateOptions() {
    return { droneLevel: droneOf(this.actor)?.system.details.level.value ?? 0, reached: this.#state.actorLevel };
  }

  /** The previews "At this level" compares: the level and the one before, kept until the plan changes. */
  async #levelView(level) {
    const state = this.#state;
    if (!state.planner) {
      state.levelView = null;
      return;
    }
    const key = `${level}|${JSON.stringify(state.plan)}`;
    if (state.levelView?.key === key) return;
    const options = { name: this.actor.name, img: this.actor.img };
    const before = (level === 2) ? state.preview : await buildPreview(state.plan, { ...options, level: level - 1 });
    const after = await buildPreview(state.plan, { ...options, level });
    state.levelView = { key, level, before, after };
  }

  #currentPage() {
    const pages = pageList(this.#state);
    const page = pages.find(p => p.id === this.#pageId);
    if (page) return { page, pages };
    const step = this.#pageId.startsWith("choice:") ? null : this.#pageId.split(":")[1];
    return { page: pages.find(p => p.step === step) ?? pages[0], pages };
  }

  /**
   * Change the plan, rebuild the preview, and drop every answer the change made unreachable: a
   * ChoiceSet the previous preview met and the new one does not (the Mystic's connection after
   * Mystic → Soldier). Answers the level-1 preview never meets are kept.
   *
   * A change of ancestry, heritage, background or class (`origin`) clears picks made elsewhere, so
   * the plan is kept as it was: the right panel says what was cleared and offers it back. Undo rather
   * than a confirmation, which would interrupt a player comparing classes by clicking them. Any other
   * change accepts the clearing.
   */
  #change(mutate, target, origin = null) {
    this.#busy(target);
    this.#queue = this.#queue.then(async () => {
      const state = this.#state;
      // The planner's preview meets every level's ChoiceSets; without it, level 1's only.
      const choices = () => (state.plannerInfo ?? state.info).choices;
      const before = new Set(choices().map(c => c.key));
      const kept = origin ? foundry.utils.deepClone(state.plan) : null;
      const result = mutate(state.plan);
      if (result === false) return;
      // A refused pick changes nothing; the coach says why.
      if (result?.notice) {
        state.notice = result.notice;
        await this.render({ parts: ["sheet"] });
        return;
      }
      state.notice = null;
      // A Familiar, Pet or Mechanic drone feat placed, moved or taken out changes the companion cards.
      syncCompanions(state.plan, state.catalogue);
      await this.#rebuild();
      // The drone's cards also depend on the level it arrives at, which the preview says.
      if (syncDrone(state)) await this.#rebuild();
      const after = new Set(choices().map(c => c.key));
      for (const key of before) if (!after.has(key)) delete state.plan.choices[key];
      // Trying a third class keeps the first plan: the player is still comparing.
      const undone = (origin && (state.undo?.origin === origin)) ? state.undo.plan : kept;
      const losses = origin ? planLosses(undone, state.plan, origin, state.catalogue) : [];
      state.undo = losses.length ? { origin, plan: undone, losses } : null;
      this.#saveSoon();
      await this.render();
    }).catch(error => {
      console.error(error);
      ui.notifications.error("SF2E_BUILDER.Builder.Error", { localize: true });
    }).finally(() => this.#idle());
    return this.#queue;
  }

  #go(pageId, target) {
    this.#busy(target);
    this.#queue = this.#queue.then(async () => {
      // A filter belongs to one list: typed on the ancestry feats it would empty the class feats.
      // A pick re-renders the same page through #change and keeps it.
      if (pageId !== this.#pageId) {
        this.#filter = "";
        // What the details panel and the equipment rows showed belongs to the page that was left.
        this.#detailsKey = null;
        this.#panelOpen = false;
        this.#refocus = null;
        this.#gearOpen.clear();
        // The page of a bonus feat being added lasts while the player is on it.
        if (pageId !== `feat:${this.#state.bonusDraft}`) this.#state.bonusDraft = null;
      }
      this.#pageId = pageId;
      this.#state.notice = null;
      this.#sheetTab = null;
      this.#compare = false;
      this.#resetScroll = true;
      await this.render();
    }).catch(error => console.error(error)).finally(() => this.#idle());
    return this.#queue;
  }

  /**
   * Mark the clicked control and the page busy at once, before the queued work starts: a rebuild
   * can take a moment, and a click that shows nothing reads as a missed click. The render that
   * ends the work replaces the marked elements; #idle clears what a run that did not render left.
   */
  #busy(target) {
    this.#pending++;
    target?.classList.add("is-busy");
    target?.setAttribute("aria-busy", "true");
    this.element?.querySelector(".builder-main")?.classList.add("is-loading");
  }

  #idle() {
    if (--this.#pending > 0) return;
    // A pick that was refused or changed nothing rendered no page: its sweep must not wait for a
    // later render, which would cross a card nobody just picked.
    this.#picked = null;
    this.#keepRow = null;
    for (const element of this.element?.querySelectorAll(".is-busy") ?? []) {
      element.classList.remove("is-busy");
      element.removeAttribute("aria-busy");
    }
    this.element?.querySelector(".builder-main")?.classList.remove("is-loading");
  }

  /* -------------------------------------------- */
  /*  Saving                                      */
  /* -------------------------------------------- */

  #saveSoon() {
    clearTimeout(this.#saveTimer);
    this.#setSaveState("saving");
    this.#saveTimer = setTimeout(() => this.#save(), SAVE_DELAY);
  }

  async #save() {
    clearTimeout(this.#saveTimer);
    this.#saveTimer = null;
    if (this.#discarded || !game.actors.has(this.actor.id)) return;
    const plan = foundry.utils.deepClone(this.#state.plan);
    this.#saving = savePlan(this.actor, plan)
      .then(() => this.#setSaveState("saved"))
      .catch(error => {
        console.error(error);
        this.#setSaveState("failed");
      });
    await this.#saving;
  }

  /** Save now if a save is waiting. */
  async #flush() {
    if (this.#saveTimer) await this.#save();
    else await this.#saving;
  }

  #setSaveState(status) {
    const element = this.element?.querySelector(".save-state");
    if (!element) return;
    element.dataset.status = status;
    element.querySelector("span").textContent = game.i18n.localize(`SF2E_BUILDER.Header.Save.${status}`);
  }

  /** @override */
  async _preClose(options) {
    await super._preClose(options);
    await this.#queue;
    await this.#flush();
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    Hooks.off("userConnected", this.#userHook);
    this.#moreObserver?.disconnect();
    this.#moreObserver = null;
    // A tooltip anchored to an element of this window is left on screen when the element goes.
    game.tooltip.deactivate();
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // A GM connecting or leaving decides whether a player can create the character (the Review
    // step's button). Not during a creation, nor under a field still being typed in there.
    this.#userHook = Hooks.on("userConnected", user => {
      if (user.isGM && !this.#creating && (this.#state?.page?.kind === "review")) this.#renderAroundTyping(["main"]);
    });
    // A press anywhere else in the window folds an open "Why it matters". Bound once on the window
    // element, which outlives the main part's renders, so it looks the box up each time.
    this.element.addEventListener("pointerdown", event => {
      const why = this.element.querySelector("details.why[open]");
      if (why && !why.contains(event.target)) why.open = false;
    });
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    // Only the main part renders after creation, and the state no longer describes the actor.
    if (this.#created) return Object.assign(context, { created: game.i18n.format("SF2E_BUILDER.Create.Created", { name: this.#created }) });
    if (!this.#state) await this.#load();
    const state = this.#state;
    // Every render, since the actor may also be renamed from its sheet while the builder is open.
    this.#checkName();
    let { page, pages } = this.#currentPage();
    // The Equipment step offers the start levels whose planned choices are made: it reads the plan too.
    if (((page.step === "levels") || ((page.step === "equipment") && state.plan.class)) && !state.wantsPlanner) {
      state.wantsPlanner = true;
      await this.#rebuildPlanner();
      ({ page, pages } = this.#currentPage());
    }
    if (page.step === "levels") await this.#levelView(page.level);
    this.#pageId = page.id;
    state.page = page;
    // The companion the character already has: the builder links it instead of creating another.
    state.familiar = familiarOf(this.actor) ?? null;
    state.drone = droneOf(this.actor) ?? null;
    state.gearView = { tab: this.#gearTab, affordable: this.#affordable, readOnly: !!state.locked && !state.gearOpen, suggest: this.#gearSuggest };

    const { options: values, summaries } = await pageOptions(state, page);
    state.summaries = summaries;
    this.#values = values.map(o => o.value);

    const index = pages.indexOf(page);
    const steps = visibleSteps(state);
    const { page: next, open } = nextPage(state, page, pages);
    const nextStep = steps[steps.findIndex(s => s.id === page.step) + 1];
    // A created character moves only between the pages it still opens.
    const reachable = target => !!target && (!state.locked || openWhenLocked(state, target.step));
    const pageData = pageContext(state, page, values, { compare: this.#compare });
    this.#gearSearch = pageData.gear?.search ?? null;
    const visible = steps.map(step => step.id);
    this.#knownSteps ??= new Set(visible);
    this.#knownSteps.add(page.step);
    const newSteps = new Set(visible.filter(id => !this.#knownSteps.has(id)));
    // Creating or finishing the character lets the other players see it, which for a user who is
    // not a GM takes a GM's client that can be asked (revealCharacter): the button waits and says
    // what is missing, rather than stopping halfway through.
    const block = revealBlock(this.actor);
    const blocked = block ? game.i18n.localize(`SF2E_BUILDER.GM.${block}`) : "";
    return Object.assign(context, {
      locked: (state.locked && !openWhenLocked(state, page.step)) ? lockedContext(state, page) : null,
      name: this.#fieldName,
      defaultName: game.i18n.localize("SF2E_BUILDER.Preview.DefaultName"),
      portrait: (page.kind === "review") ? { img: this.actor.img, canBrowse: game.user.can("FILES_BROWSE") } : null,
      identity: (page.kind === "review") ? Object.entries(DETAIL_FIELDS).map(([field, label]) => ({
        field, label, value: this.actor.system.details[field]?.value ?? ""
      })) : null,
      // Not offered to a GM, who may be building for somebody else; on by default only for a user
      // who has no character yet, so one already assigned is never replaced unasked.
      ownCharacter: ((page.kind === "review") && !game.user.isGM) ? { checked: this.#ownCharacter ??= !game.user.character } : null,
      // The level being built: a draft stays at level 0 until it is created.
      level: state.locked ? Math.max(state.actorLevel, 1) : startLevelOf(state.plan),
      levelUp: this.#levelUpContext(),
      drone: this.#droneHeader(),
      canDiscard: canDiscard(this.actor),
      rail: railContext(state, page.step),
      page: pageData,
      // The first page has no Back at all; one a created character cannot reach shows it disabled.
      back: pages[index - 1] ? { enabled: reachable(pages[index - 1]) } : null,
      create: (page.kind === "review") ? (state.gearOpen ? {
        action: "finishGear",
        label: (state.actorLevel < startLevelOf(state.plan))
          ? game.i18n.format("SF2E_BUILDER.Create.FinishLevels", { from: state.actorLevel + 1, to: startLevelOf(state.plan) })
          : game.i18n.localize("SF2E_BUILDER.Create.Finish"),
        disabled: !!blocked || this.#creating || state.issues.some(issue => (issue.kind === "pending") && (issue.step === "equipment")),
        reason: blocked
      } : {
        action: "create",
        label: game.i18n.localize("SF2E_BUILDER.Create.Button"),
        disabled: !!blocked || this.#creating || state.issues.some(issue => (issue.kind === "pending") && (issue.level <= 1)),
        reason: blocked
      }) : null,
      next: next
        ? {
          label: open
            ? game.i18n.format("SF2E_BUILDER.Foot.FinishLevel", { level: page.level, count: open })
            : game.i18n.format("SF2E_BUILDER.Foot.Continue", { name: pageName(next) }),
          disabled: !reachable(next)
        }
        : nextStep
          ? { label: game.i18n.format("SF2E_BUILDER.Foot.Continue", { name: game.i18n.localize(`SF2E_BUILDER.Steps.${nextStep.id}`) }), disabled: true }
          : { label: game.i18n.localize("SF2E_BUILDER.Foot.End"), disabled: true },
      sheet: { ...sheetContext(state, page, this.actor.name, newSteps), kept: state.kept, ...(await this.#droneTab(page)) },
      doneOpen: this.#doneOpen,
      // In the template, not only in #bindPanels: core restores the list's scroll before
      // _onRender, and a list laid out without the panel is shorter, so its scroll would be cut.
      reading: this.#panelOpen,
      filter: this.#filter
    });
  }

  /**
   * Keep the one size. Core would clamp it to a smaller screen, so there the whole window is drawn
   * smaller instead: one layout to maintain, whatever the screen. Core calls this again when the
   * browser is resized. A detached window has no hotbar to leave room for.
   * @override
   */
  _updatePosition(position) {
    const page = this.element?.ownerDocument ?? document;
    const { clientWidth, clientHeight } = page.documentElement;
    const height = clientHeight - ((page === document) ? HOTBAR_ROOM : 0);
    const scale = Math.min(1, clientWidth / WINDOW_SIZE.width, height / WINDOW_SIZE.height);
    return super._updatePosition({ ...position, ...WINDOW_SIZE, scale });
  }

  /**
   * Store where the window is once a move rests: ApplicationV2's drag handler calls setPosition
   * (14.371). A minimized window is not where to reopen.
   * @override
   */
  _onPosition(position) {
    super._onPosition(position);
    if (this.minimized) return;
    clearTimeout(this.#positionTimer);
    this.#positionTimer = setTimeout(() => {
      if (!this.rendered || this.minimized) return;
      const { left, top } = this.position;
      game.settings.set(MODULE_ID, SETTINGS.windowPosition, { left, top });
    }, POSITION_DELAY);
  }

  /**
   * The header's "Level up to N" button, for the owner of a created character: N is always the
   * next level, and the button waits until the plan's level N has nothing left to choose. What may stay
   * open and what there is to check with the GM are said beside it and hold nothing back.
   */
  #levelUpContext() {
    const state = this.#state;
    const level = state.actorLevel + 1;
    if ((state.locked !== "Created") || state.gearOpen || (state.actorLevel < 1) || (level > MAX_LEVEL)
      || !state.plan.class || !this.actor.isOwner) return null;
    const issues = state.plannerIssues.filter(issue => issue.level === level);
    const open = issues.filter(issue => issue.kind === "pending").length;
    const notes = [
      ["LevelUpOptional", issues.filter(issue => (issue.kind === "warning") && issue.open).length],
      ["LevelUpWarnings", issues.filter(issue => (issue.kind === "warning") && !issue.open).length]
    ].filter(([, count]) => count).map(([key, count]) => pluralText(`SF2E_BUILDER.Header.${key}`, count, { level }));
    return {
      level,
      label: game.i18n.format("SF2E_BUILDER.Header.LevelUp", { level }),
      disabled: this.#creating || !state.planner || (open > 0),
      tooltip: open ? pluralText("SF2E_BUILDER.Header.LevelUpOpen", open, { level }) : notes.join(" ")
    };
  }

  /**
   * The header's drone button, for the owner of a created character with the Drone exocortex:
   * "Create Rivet" when the character has no drone (one that failed or was left open when it came,
   * or a Mechanic built on the sheet), "Bring Rivet to level N" when the drone stayed behind. It
   * waits only for what the drone cannot be written without (droneProblems' `stops`); picks not made
   * are said beside it.
   */
  #droneHeader() {
    const state = this.#state;
    if ((state.locked !== "Created") || state.gearOpen || (state.actorLevel < 1) || !this.actor.isOwner) return null;
    if ((arrivalOf(state) === null) || (droneArrival(this.actor) === null)) return null;
    const held = state.drone?.system.details.level.value ?? 0;
    if (state.drone && (held >= state.actorLevel)) return null;
    const name = droneName(state);
    const problems = this.#droneProblems(state.actorLevel).filter(problem => problem.level > held);
    const open = problems.filter(problem => problem.stops).length;
    // Creating a drone goes through the GM's client; bringing one up to level does not.
    const block = !state.drone && requestBlock();
    const blocked = (block === "NoGM") ? game.i18n.format("SF2E_BUILDER.Header.DroneNoGM", { name })
      : block ? game.i18n.localize(`SF2E_BUILDER.GM.${block}`) : "";
    return {
      label: game.i18n.format(state.drone ? "SF2E_BUILDER.Header.DroneBring" : "SF2E_BUILDER.Header.DroneCreate", { name, level: state.actorLevel }),
      disabled: this.#creating || (open > 0) || !!block,
      tooltip: open ? pluralText("SF2E_BUILDER.Header.DroneOpen", open, { name })
        : (blocked || (problems.length ? game.i18n.format("SF2E_BUILDER.Header.DronePicks", { name }) : ""))
    };
  }

  /** What the plan's drone still misses up to a level. */
  #droneProblems(level) {
    const state = this.#state;
    return droneProblems(droneData(state.plan), planCards(state), level, state.catalogue.drones);
  }

  /**
   * Create the drone the level just written brings: at creation for a Mechanic, at the level of
   * Mechanic Dedication otherwise. One with something still open, or that fails, leaves the character
   * as it is: the header's "Create" button makes it later.
   */
  async #bringDrone(target) {
    const { plan } = this.#state;
    const level = this.actor.system.details.level.value;
    if ((droneArrival(this.actor) !== level) || (arrivalOf(this.#state) === null) || droneOf(this.actor)) return;
    const name = droneName(this.#state);
    if (this.#droneProblems(level).length) {
      ui.notifications.info(game.i18n.format("SF2E_BUILDER.Create.Drone.Later", { name }));
      return;
    }
    try {
      target.querySelector("span").textContent = game.i18n.format("SF2E_BUILDER.Create.Drone.Working", { name });
      await createDrone(this.actor, plan);
    } catch (error) {
      console.error(error);
      ui.notifications.error(game.i18n.format("SF2E_BUILDER.Create.Drone.Failed", { name, error: error.message }));
    }
  }

  /**
   * The right panel's tabs, from the level the Drone exocortex comes at, and the drone tab's numbers:
   * the drone as the plan builds it at the level the panel shows.
   */
  async #droneTab(page) {
    const state = this.#state;
    // The level the character's numbers show: a level page's, the start level on Equipment and
    // Review, the created character's own level elsewhere.
    const level = (page.step === "levels") ? page.level
      : (["equipment", "review"].includes(page.step) && !state.locked) ? startLevelOf(state.plan)
        : Math.max(state.actorLevel, 1);
    const arrival = arrivalOf(state);
    if ((arrival === null) || (arrival > level)) return { tabs: null, drone: null };
    const tab = this.#sheetTab ?? (((page.kind === "chassis") || (page.kind === "drone")) ? "drone" : "character");
    const tabs = [
      { id: "character", label: game.i18n.localize("SF2E_BUILDER.Sheet.Character"), active: tab === "character" },
      { id: "drone", label: droneName(state), active: tab === "drone" }
    ];
    if (tab !== "drone") return { tabs, drone: null };
    return { tabs, drone: await droneSheet(state, level) };
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    // Set on every render, so the first one needs nothing else; the setting's onChange covers an
    // open window.
    this.element.classList.toggle("no-fx", !game.settings.get(MODULE_ID, SETTINGS.interfaceEffects));
    // Only the elements of the parts just rendered get listeners: a part the render left out keeps
    // its elements and the listeners they hold. Typing the name renders the header, the rail and the
    // sheet but not the page, whose cards would otherwise gain one more listener per keystroke.
    const rendered = options.parts.map(part => this.parts[part]).filter(Boolean);
    const all = selector => rendered.flatMap(part => [...part.querySelectorAll(selector)]);
    const one = selector => all(selector)[0] ?? null;
    // The cards are articles (they hold headings and paragraphs), so Enter and Space click them here.
    for (const card of all(".choice[data-action=choose]")) {
      card.addEventListener("keydown", event => {
        if ((event.key !== "Enter") && (event.key !== " ")) return;
        event.preventDefault();
        card.click();
      });
    }
    // Core shows a data-tooltip on pointerenter only, never on focus. A skill row cuts its source
    // with an ellipsis and keeps the whole text in its tooltip, so keyboard users get it here.
    for (const row of all(".skill-row[data-tooltip]")) {
      row.addEventListener("focus", () => game.tooltip.activate(row));
      row.addEventListener("blur", () => { if (game.tooltip.element === row) game.tooltip.deactivate(); });
    }
    // "Why it matters" opens only when asked (opened by itself on a first visit, its popover would
    // cover the first card) and Escape folds it. Core's Escape would close the window.
    one("details.why")?.addEventListener("keydown", event => {
      if ((event.key !== "Escape") || !event.currentTarget.open) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.open = false;
    });
    // The header and the Review page hold the same name. It commits as it is typed, once the
    // typing rests, and at once on Enter or blur; Escape takes back the whole edit.
    for (const input of all("input[name=name]")) {
      input.addEventListener("focus", () => {
        this.#nameBefore = this.actor.name;
      });
      input.addEventListener("input", () => {
        clearTimeout(this.#nameTimer);
        this.#nameTimer = setTimeout(() => this.#rename(input, { typing: true }), NAME_DELAY);
      });
      input.addEventListener("change", () => {
        clearTimeout(this.#nameTimer);
        this.#rename(input);
      });
      input.addEventListener("blur", event => this.#releaseHeld(event));
      input.addEventListener("keydown", event => {
        if (event.key === "Enter") {
          event.preventDefault();
          input.blur();
        } else if (event.key === "Escape") {
          // Core's Escape would close the window; here it only undoes the edit, which the typing
          // may already have committed.
          event.preventDefault();
          event.stopPropagation();
          clearTimeout(this.#nameTimer);
          input.value = this.#nameBefore ?? this.actor.name;
          input.blur();
          this.#rename(input);
        }
      });
    }
    // Nothing else in the window shows a detail, so its write renders nothing.
    for (const input of all(".review-detail input")) {
      input.addEventListener("change", () => {
        input.value = input.value.trim();
        const update = { [input.name]: input.value };
        this.#detailsSaved = this.#detailsSaved.then(() => this.actor.update(update)).catch(error => console.error(error));
      });
      input.addEventListener("blur", event => this.#releaseHeld(event));
      input.addEventListener("keydown", event => {
        if (event.key === "Enter") {
          event.preventDefault();
          input.blur();
        } else if (event.key === "Escape") {
          // As in the name field: undo the edit instead of closing the window.
          event.preventDefault();
          event.stopPropagation();
          input.value = foundry.utils.getProperty(this.actor, input.name) ?? "";
          input.blur();
        }
      });
    }
    // The part holding the field being typed in was not rendered: what follows the name there is
    // set on the live elements.
    if ((this.#fieldHeld === "main") && !options.parts.includes("main")) {
      const open = context.page?.review?.name;
      const create = this.element.querySelector('[data-action="create"]');
      if (create && context.create) create.disabled = context.create.disabled;
      const foot = this.element.querySelector(".step-foot p");
      if (foot) foot.textContent = context.page.context ?? "";
      const field = this.element.querySelector(".review input[name=name]");
      const note = this.element.querySelector(".review-name-open");
      if (open) field?.setAttribute("aria-invalid", "true");
      else field?.removeAttribute("aria-invalid");
      if (open && note) field?.setAttribute("aria-describedby", note.id);
      else field?.removeAttribute("aria-describedby");
      if (note) note.hidden = !open;
    }
    one("input[name=companionName]")?.addEventListener("change", event => {
      const { value } = event.currentTarget;
      const page = this.#state.page;
      if (this.#onSheet(page)) return;
      this.#change(plan => setCompanionName(plan, this.#state.catalogue, page.level, value));
    });
    for (const input of all("input[name=bonusNote]")) {
      input.addEventListener("change", event => {
        const { value, dataset } = event.currentTarget;
        const level = Number(dataset.level);
        if (!this.#bonusEditable(level)) return;
        this.#change(plan => setBonusNote(plan, level, Number(dataset.index), value));
      });
      input.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        input.blur();
      });
    }
    one("input[name=droneName]")?.addEventListener("change", event => {
      const { value } = event.currentTarget;
      if (droneReadOnly(this.#state, 1)) return;
      this.#change(plan => setDroneName(plan, value));
    });
    for (const select of all("select[name=droneChoice]")) {
      select.addEventListener("change", event => {
        const { value, dataset } = event.currentTarget;
        if (droneReadOnly(this.#state, 1)) return;
        this.#change(plan => setChassisChoice(plan, this.#state.catalogue.drones, dataset.flag, value));
      });
    }
    for (const select of all("select[name=dronePickChoice]")) {
      select.addEventListener("change", event => {
        const { value, dataset } = event.currentTarget;
        const page = this.#state.page;
        if (page.kind !== "drone") return;
        this.#change(() => setPickChoice(this.#state, page.level, dataset.key, Number(dataset.index), value));
      });
    }
    // A new page opens at the top. The list scroll positions ApplicationV2 restores (PARTS.main
    // scrollable) belong to the page that was left: the feat list of one slot carried its scroll
    // into the next slot and into the gear list. Reset before #bindPanels, which then brings a
    // selected row into view.
    if (this.#resetScroll) {
      this.#resetScroll = false;
      const main = this.element.querySelector(".builder-main");
      for (const element of main?.querySelectorAll(".step-body, .feat-list, .choice-column") ?? []) element.scrollTop = 0;
      // The cards rise in under this class. It goes once they have, so a card a filter hides and
      // shows again later does not rise in a second time. The gate is set from here because CSS
      // alone cannot tell a page opening from a pick: both rebuild the same DOM, and a bare
      // animation on the cards replays on every re-render and on a card coming back from hidden
      // (170 starts on the Background page for one pick).
      const body = main?.querySelector(".step-body");
      body?.classList.add("is-entering");
      setTimeout(() => body?.classList.remove("is-entering"), ENTER_DURATION);
    }
    // A pick re-renders the whole page, the same DOM a page opening builds: only the card the pick
    // was made on is swept, once.
    if ((this.#picked !== null) && options.parts.includes("main")) {
      one(`.choice.is-selected[data-index="${this.#picked}"]`)?.classList.add("is-just-picked");
      this.#picked = null;
    }
    if (this.#keepRow && options.parts.includes("main")) this.#keepRowInPlace();
    if (options.parts.includes("main")) this.#bindPanels();
    for (const select of all("select.gear-grade")) {
      select.addEventListener("change", event => {
        const { value, dataset } = event.currentTarget;
        this.#change(plan => setGrade(plan, Number(dataset.index), value, this.#state.gear));
      });
    }
    for (const select of all("select.gear-choice")) {
      select.addEventListener("change", event => {
        const { value, dataset } = event.currentTarget;
        const index = Number(dataset.index);
        const choice = previewInfo(this.#state.preview).gear.lines[index]?.choices.find(({ flag }) => flag === dataset.flag);
        this.#change(plan => setLineChoice(plan, index, dataset.flag, value ? choice?.options[Number(value)]?.value : undefined));
      });
    }
    for (const select of all("select.gear-slot-select")) {
      select.addEventListener("change", event => {
        const { value, dataset } = event.currentTarget;
        this.#change(plan => setSlot(plan, Number(dataset.index), value));
      });
    }
    one("select.gear-start-level")?.addEventListener("change", event => {
      const { value } = event.currentTarget;
      this.#change(plan => setStartLevel(plan, value));
    });
    const filter = one(".choice-filter input");
    if (filter) {
      filter.addEventListener("input", event => {
        // Typed while the cards still rise in, a card shown again would rise in on its own.
        this.element.querySelector(".step-body")?.classList.remove("is-entering");
        this.#filter = event.currentTarget.value;
        this.#applyFilter();
      });
      this.#applyFilter();
    }
    const done = one(".finish-done-group");
    done?.addEventListener("toggle", () => {
      this.#doneOpen = done.open;
    });
    // Also fires for the `open` the template wrote, which records the state it already has.
    const suggest = one("details.gear-suggest");
    suggest?.addEventListener("toggle", () => {
      this.#gearSuggest = { armed: suggest.dataset.armed === "true", open: suggest.open };
    });
    if (this.#flag) {
      this.#flagTarget(this.#flag);
      this.#flag = null;
    }
    this.#markNumbers();
  }

  /**
   * Marks each number of the right panel that differs from the last render with `is-changed`, which
   * the stylesheet answers with a short fade. The number itself is written once, by the template,
   * and never counts: HP, AC and Perception change in the same task as the saves and the rest of
   * the panel, and no value the character never has is shown on the way.
   *
   * Why it does not count: the panel used to count a tile from its old value to the new one over a
   * quarter of a second while the saves beside it already showed the new state, so for that moment
   * the panel contradicted itself, and two reviews read the count as stale data. Counting also
   * breaks the shared motion rule that a one-shot effect animates `opacity` and `transform` only.
   * Weighed and left out: a shorter count (it still shows values the character never has), counting
   * the saves too (more wrong numbers for longer), and speeding up the first pick of a class (it
   * loads the class's documents once, and the card already shows it is busy). The summary has no
   * loading state either: nothing is loading, its values are known at render.
   *
   * Called from `_onRender`. The first render of a number marks nothing, and `is-changed` is only
   * ever on an element a render has just created, so a re-render that changes nothing replays
   * nothing. A number is keyed by its tile's label, so the label has to keep its meaning from render
   * to render (the panel's tiles are always HP, AC and Perception). The stylesheet draws the fade
   * only without a reduced-motion preference and with "Interface effects" on.
   */
  #markNumbers() {
    for (const element of this.element.querySelectorAll(".builder-sheet [data-number]")) {
      const label = element.nextElementSibling?.textContent.trim();
      const key = `${element.closest(".sheet-drone") ? "drone" : "character"}:${label}`;
      const text = element.dataset.number;
      const before = this.#lastNumbers.get(key);
      this.#lastNumbers.set(key, text);
      if ((before !== undefined) && (before !== text)) element.classList.add("is-changed");
    }
  }

  /**
   * Bring the control a checklist item names into view, outline it for a moment and give it the
   * keyboard focus. A row that is not itself focusable gives the focus to its first control. One
   * taller than the page (a level's skill increases) goes to its top: centred, it hid that control.
   */
  #flagTarget({ attr, value }) {
    const main = this.element.querySelector(".builder-main");
    const element = [...(main?.querySelectorAll(`[${attr}]`) ?? [])].find(el => el.getAttribute(attr) === value);
    if (!element) return;
    const tall = element.offsetHeight > (element.closest(".step-body")?.clientHeight ?? Infinity);
    element.scrollIntoView({ block: tall ? "start" : "center" });
    element.classList.add("is-flagged");
    const focusable = element.matches("button, input, select, [tabindex]") ? element
      : element.querySelector("button:not(:disabled), input, select, [tabindex]");
    focusable?.focus({ preventScroll: true });
    setTimeout(() => element.classList.remove("is-flagged"), FLAG_DURATION);
  }

  /**
   * Hide the cards or rows whose search text (`data-search`) does not hold every word typed; the
   * background list has 170. A group whose cards are all hidden hides its label too, and the
   * equipment tabs count what the filter leaves in each. A filter that hides every row says so,
   * with a button that clears it. Typing never re-renders: this runs on the rendered list. The
   * feats suggested in the details panel are filtered the same way, but never counted as rows.
   *
   * On the Equipment step an empty tab names, as buttons, the other tabs that hold a match. The
   * page does not switch tab by itself while the user types: that would move the list under them
   * and take a re-render, which takes the focus from the filter. Nor does it list every tab's
   * matches at once: it renders one tab by design, 2,100 rows otherwise.
   */
  #applyFilter() {
    const words = this.#filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = text => words.every(word => text.includes(word));
    let rows = 0;
    let shown = 0;
    for (const card of this.element.querySelectorAll(".step-body [data-search]")) {
      card.hidden = !matches(card.dataset.search);
      rows++;
      if (!card.hidden) shown++;
    }
    for (const grid of this.element.querySelectorAll(".step-body .choice-grid")) {
      const label = grid.previousElementSibling;
      if (!label?.matches(".group-label")) continue;
      const hidden = !grid.querySelector("[data-search]:not([hidden])");
      label.hidden = hidden;
      grid.hidden = hidden;
    }
    const picks = [...this.element.querySelectorAll(".details-empty [data-pick-search]")];
    if (picks.length) {
      for (const pick of picks) pick.hidden = !matches(pick.dataset.pickSearch);
      const none = picks.every(pick => pick.hidden);
      this.element.querySelector(".details-fits").hidden = none;
      this.element.querySelector(".details-none").hidden = !none;
    }
    const elsewhere = [];
    let current = null;
    // The matches "Affordable only" hides, in every tab.
    let dear = 0;
    if (this.#gearSearch) {
      for (const count of this.element.querySelectorAll(".gear-tab[data-tab] .gear-count")) {
        const button = count.closest(".gear-tab");
        const tab = button.dataset.tab;
        const n = this.#gearSearch.filter(entry => (entry.tab === tab) && !entry.dear && matches(entry.text)).length;
        count.textContent = n;
        if (button.classList.contains("is-selected")) current = button.dataset.label;
        else if (n) elsewhere.push({ tab, label: button.dataset.label, n });
      }
      dear = this.#gearSearch.filter(entry => entry.dear && matches(entry.text)).length;
    }
    const text = words.join(" ");
    // While the filter has text the results start at the top of the list, under no suggestion, and
    // the tabs show their counts: then they say where the matches are. Empty, the counts are hidden
    // so the tabs take fewer rows and the list more.
    const suggest = this.element.querySelector(".gear-suggest-row");
    if (suggest) suggest.hidden = !!text;
    this.element.querySelector(".gear-tabs")?.classList.toggle("is-filtering", !!text);
    const empty = this.element.querySelector(".step-body .filter-empty");
    if (!empty) {
      this.#updateMore();
      return;
    }
    // A list with no rows at all keeps its own "nothing to choose" line, unless its price is what
    // hides a match.
    empty.hidden = !text || !(rows || dear) || (shown > 0);
    const none = this.element.querySelector(".gear-list .feat-empty:not(.filter-empty)");
    if (none) none.hidden = !empty.hidden;
    // The buttons are rebuilt on every keystroke and never re-render, so the filter keeps the focus.
    empty.querySelectorAll(".filter-elsewhere").forEach(button => button.remove());
    if (!empty.hidden) {
      empty.querySelector(".filter-empty-text").textContent = (dear && !elsewhere.length)
        ? pluralText("SF2E_BUILDER.Gear.FilterDear", dear, { text: this.#filter.trim() })
        : current ? game.i18n.format("SF2E_BUILDER.Gear.FilterEmpty", { tab: current.toLowerCase(), text: this.#filter.trim() })
        : game.i18n.format(`SF2E_BUILDER.Filter.Empty.${empty.dataset.noun}`, { text: this.#filter.trim() });
      // The tabs that have matches are offered as buttons; the filter never jumps to the only one
      // itself, because the list would move under the typist and the filter would lose the focus.
      const clear = empty.querySelector(".filter-clear");
      const offer = (label, data) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sf-btn filter-elsewhere";
        Object.assign(button.dataset, data);
        const text = document.createElement("span");
        text.textContent = label;
        button.append(text);
        clear.before(button);
      };
      for (const { tab, label, n } of elsewhere) {
        offer(game.i18n.format("SF2E_BUILDER.Gear.FilterElsewhere", { count: n, tab: label }), { action: "gearTab", tab });
      }
      if (dear) offer(game.i18n.localize("SF2E_BUILDER.Gear.FilterShowDear"), { action: "gearAffordable" });
    }
    this.#updateMore();
  }

  /**
   * Whether the list can scroll further down: its panel then fades the list's end and says so.
   * Only a list followed by its "More below" cue (the card pages and the feat pages); the other
   * lists keep their plain end.
   */
  #updateMore(list = this.element.querySelector(".builder-main .details-list")) {
    if (!list?.nextElementSibling?.matches(".more-below")) return;
    const more = (list.scrollHeight - list.clientHeight - list.scrollTop) > 1;
    list.parentElement.classList.toggle("has-more", more);
  }

  /**
   * Scroll the drone page's list so the row just clicked is where it was. A pick or an unpick
   * adds or takes away a line above the rows (the section's picks), and core's restore of the
   * list's scroll (PARTS.main scrollable, before _onRender) keeps the old scrollTop, which would
   * move every row under the pointer by that line. Only as far as the list can scroll: an unpick
   * with the list at its top still moves the row up.
   */
  #keepRowInPlace() {
    const { kind, slug, top } = this.#keepRow;
    this.#keepRow = null;
    const list = this.element.querySelector(".builder-main .details-list");
    const row = list?.querySelector(`.feat-row[data-kind="${CSS.escape(kind)}"][data-slug="${CSS.escape(slug)}"]`);
    if (row) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - top;
  }

  /** The Lore field adds on Enter; every choice page's options fill the details panel. */
  #bindPanels() {
    const lore = this.element.querySelector(".lore-add input");
    lore?.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.#addLore();
    });

    // Rows are list items (they hold a heading and lines), so Enter and Space click them here.
    for (const row of this.element.querySelectorAll(".feat-row[role=button]")) {
      row.addEventListener("keydown", event => {
        if ((event.key !== "Enter") && (event.key !== " ")) return;
        event.preventDefault();
        row.click();
      });
    }

    for (const button of this.element.querySelectorAll(".gear-more")) {
      if (this.#gearOpen.has(button.dataset.uuid)) this.#toggleGearRow(button, true);
    }

    // The previous page's list is gone, and a page without one keeps no observer.
    this.#moreObserver?.disconnect();
    this.#moreObserver = null;

    // Hover, focus and click show an option; leaving the list brings back the one clicked last,
    // or the selected one, so a hover never leaves the panel on something not chosen. Touch has
    // no hover: a tap is a click.
    const list = this.element.querySelector(".builder-main .details-list");
    if (!list || !this.element.querySelector(".details-panel")) return;
    // A card page opens its panel on the first option clicked or reached by keyboard (feat pages
    // keep theirs open: it lists what fits). A hover does not open it: the cards would move under
    // the pointer. Nor does a mouse press, which focuses the card before the click: the cards
    // moving then would put another one under the pointer, and the click would pick that one.
    const panel = list.parentElement;
    const onDemand = panel.matches(".choice-panel");
    const reading = () => !onDemand || panel.classList.contains("is-reading");
    const open = option => {
      this.#panelOpen = true;
      panel.classList.add("is-reading");
      // One column becomes two: the option goes on being where the user is looking.
      option?.scrollIntoView({ block: "nearest" });
    };
    for (const option of list.querySelectorAll("[data-details]")) {
      option.addEventListener("mouseenter", () => {
        if (reading()) this.#showDetails(option);
      });
      option.addEventListener("focus", () => {
        if (!reading()) {
          if (!option.matches(":focus-visible")) return;
          open(option);
        }
        this.#showDetails(option);
      });
      option.addEventListener("click", () => {
        this.#detailsKey = detailsKey(option);
        if (option === document.activeElement) this.#refocus = this.#detailsKey;
        if (!reading()) open(option);
        this.#showDetails(option);
      });
    }
    list.addEventListener("mouseleave", () => {
      if (reading()) this.#restoreDetails(list);
    });
    list.addEventListener("focusout", event => {
      if (reading() && !list.contains(event.relatedTarget)) this.#restoreDetails(list);
    });
    if (this.#refocus) {
      [...list.querySelectorAll("[data-details]")].find(option => detailsKey(option) === this.#refocus)?.focus();
      this.#refocus = null;
    }
    const shown = this.#restoreDetails(list);
    // In the task of the render, so a page that opens on a pick is never drawn without its panel.
    if (shown && !reading()) open();
    // Opening the page again starts the list at the top: bring the chosen option into view.
    if (shown?.classList.contains("is-selected") && !list.scrollTop) shown.scrollIntoView({ block: "nearest" });
    // Scrolling, a filter (#applyFilter) and a change of the list's height can each start or end
    // "More below"; a re-render replaces the list, its scroll listener with it.
    if (!list.nextElementSibling?.matches(".more-below")) return;
    this.#updateMore(list);
    list.addEventListener("scroll", () => this.#updateMore(list), { passive: true });
    this.#moreObserver = new ResizeObserver(() => this.#updateMore(list));
    this.#moreObserver.observe(list);
  }

  /**
   * Show what the panel rests on: the option that has the focus, the one clicked last on this
   * page, the first selected one, or the empty state. A drone page has no suggestions for the
   * empty state to list, so with nothing picked it shows its first option, which is not a pick.
   * @returns {HTMLElement|null}  The option shown.
   */
  #restoreDetails(list) {
    const options = [...list.querySelectorAll("[data-details]")];
    const focused = options.find(option => option === document.activeElement);
    const option = focused
      ?? (this.#detailsKey && options.find(o => detailsKey(o) === this.#detailsKey))
      ?? options.find(o => o.classList.contains("is-selected"))
      ?? (list.matches(".drone-column") ? options[0] : undefined);
    if (option) this.#showDetails(option);
    else this.#showEmptyDetails();
    return option ?? null;
  }

  #showEmptyDetails() {
    const panel = this.element.querySelector(".details-panel");
    if (!panel) return;
    panel.dataset.key = "";
    panel.querySelector(".details-shown").hidden = true;
    panel.querySelector(".details-empty").hidden = false;
  }

  /**
   * Fill the details panel with an option: its name and the lines the option marks with
   * `data-detail` (meta, boosts, prerequisites, fit), then its item's whole description, read for
   * the character the sheet panel shows (the item itself is fetched once per session).
   */
  async #showDetails(option) {
    const panel = this.element.querySelector(".details-panel");
    if (!panel) return;
    const key = detailsKey(option);
    const shown = panel.querySelector(".details-shown");
    // A picked feat's unmet prerequisite is a warning, an unpicked one grey: the copied lines carry no row
    // class, so the panel says which it is showing.
    shown.querySelector(".details-facts").classList.toggle("is-picked", option.classList.contains("is-selected"));
    if ((panel.dataset.key === key) && !shown.hidden) return;
    panel.dataset.key = key;
    panel.scrollTop = 0;
    shown.hidden = false;
    panel.querySelector(".details-empty").hidden = true;
    shown.querySelector(".feat-detail-name").textContent = option.querySelector("[data-detail-name]")?.textContent.trim() ?? "";
    shown.querySelector(".details-facts").replaceChildren(...[...option.querySelectorAll("[data-detail]")].map(line => {
      const copy = line.cloneNode(true);
      copy.removeAttribute("data-detail");
      return copy;
    }));
    const body = shown.querySelector(".feat-detail-body");
    const uuid = option.dataset.uuid;
    body.dataset.uuid = uuid ?? "";
    body.replaceChildren();
    const sheet = shown.querySelector(".details-sheet");
    if (sheet) sheet.dataset.uuid = uuid ?? "";
    if (!uuid) return;
    body.classList.add("is-loading");
    const html = await itemDescription(uuid, sheetPreview(this.#state, this.#currentPage().page)).catch(error => {
      console.error(error);
      return "";
    });
    // Another option may have been shown while this one loaded.
    if (body.dataset.uuid !== uuid) return;
    body.classList.remove("is-loading");
    body.innerHTML = html;
  }

  /** Open or close an equipment row's description, in place under the row. */
  async #toggleGearRow(button, open) {
    const row = button.closest(".gear-row");
    const description = row?.querySelector(".gear-desc");
    if (!description) return;
    const uuid = button.dataset.uuid;
    button.setAttribute("aria-expanded", String(open));
    description.hidden = !open;
    row.querySelector(".gear-sheet").hidden = !open;
    if (open) this.#gearOpen.add(uuid);
    else this.#gearOpen.delete(uuid);
    if (!open || description.dataset.loaded) return;
    description.dataset.loaded = "true";
    description.classList.add("is-loading");
    description.innerHTML = await itemDescription(uuid, sheetPreview(this.#state, this.#currentPage().page)).catch(error => {
      console.error(error);
      return "";
    });
    description.classList.remove("is-loading");
  }

  /**
   * What the name fields show. A draft without a name of its own is called "New character": as a
   * value that read as a name already typed while Review asks for one, so the field is empty and the
   * default is its placeholder. The actor keeps the default name: core refuses a blank one, and
   * `isUntouched` (draft.js) knows an untouched draft by it. A created character may well be called
   * that, and shows it.
   */
  get #fieldName() {
    return (!this.#state.locked && isUnnamed(this.actor)) ? "" : this.actor.name;
  }

  /**
   * Rename the actor from either name field. A blank name is not a name: the field gets the current
   * one back, unless it is still being typed in, where blank is a name being replaced.
   * @param {HTMLInputElement} input
   * @param {object} [options]
   * @param {boolean} [options.typing]  Committed while typing rather than on Enter or blur.
   */
  async #rename(input, { typing = false } = {}) {
    const value = input.value.trim();
    if (!value || (value === this.actor.name)) {
      if (!typing) input.value = this.#fieldName;
      return;
    }
    // Core renames the actor alone (14.371): a draft's token follows it, as does a created
    // character's token that still had the actor's name.
    const update = { name: value };
    if (!this.#state.locked || (this.actor.prototypeToken.name === this.actor.name)) update["prototypeToken.name"] = value;
    await this.actor.update(update);
    // The step list's Review line follows the name; on Review the pending count and the Create
    // button do too.
    await this.#renderAroundTyping(["header", "rail", "sheet", ...((this.#state.page?.kind === "review") ? ["main"] : [])]);
  }

  /**
   * Render these parts except the one whose name or detail field is being typed in: the render
   * would put back the committed value and move the caret under the keys still coming. That part
   * renders once the focus leaves its fields.
   * @param {string[]} parts
   */
  async #renderAroundTyping(parts) {
    // Leaving a field by pressing a button renders the page under the press: the button would be
    // replaced before its release and the click lost ("Create character" needed a second one).
    // The timeout lets the click, which follows the release, go first.
    if (this.element?.querySelector("button:active")) {
      await new Promise(resolve => window.addEventListener("pointerup", () => setTimeout(resolve), { once: true, capture: true }));
    }
    // That click may have started the creation, which renders when it ends.
    if (this.#creating) return;
    this.#fieldHeld = typingPart(this.element?.querySelector(":focus"));
    await this.render({ parts: parts.filter(part => part !== this.#fieldHeld) });
  }

  /**
   * Render the part held back while a field of it was typed in. Tab from the name to a detail, or
   * from one detail to the next, stays in the part and keeps it held.
   * @param {FocusEvent} event  The field's blur.
   */
  async #releaseHeld(event) {
    const part = this.#fieldHeld;
    if (!part || (typingPart(event.relatedTarget) === part)) return;
    this.#fieldHeld = null;
    // A detail is written as its field is left: rendered before that lands, the field would go
    // back to the old value.
    await this.#detailsSaved;
    await this.#renderAroundTyping([part]);
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /** A level already on the sheet is shown, not edited: the plan would no longer match the actor. */
  #onSheet(page) {
    return (page.step === "levels") && (page.level <= this.#state.actorLevel);
  }

  static #onChoose(event, target) {
    const value = this.#values[Number(target.dataset.index)];
    if (value === undefined) return;
    const page = this.#state.page;
    // The chassis stays open until the drone exists, whatever level the character has reached.
    if ((page.kind === "chassis") ? droneReadOnly(this.#state, 1) : this.#onSheet(page)) return;
    this.#picked = target.closest(".choice")?.dataset.index ?? null;
    return this.#change(plan => choose(plan, page, value, this.#state.catalogue), target, (page.kind === "pick") ? page.type : null);
  }

  /** Put back the plan as it was before the ancestry, heritage, background or class changed. */
  static #onUndoOrigin(event, target) {
    const { undo } = this.#state;
    if (undo) return this.#change(() => {
      this.#state.plan = undo.plan;
    }, target);
  }

  static #onNext(event, target) {
    const { page, pages } = this.#currentPage();
    const { page: next } = nextPage(this.#state, page, pages);
    if (next) return this.#go(next.id, target);
  }

  static #onBack(event, target) {
    const { page, pages } = this.#currentPage();
    const previous = pages[pages.indexOf(page) - 1];
    if (previous) return this.#go(previous.id, target);
  }

  static #onStep(event, target) {
    const first = pageList(this.#state).find(p => p.step === target.dataset.step);
    if (first) return this.#go(first.id, target);
  }

  static #onBoost(event, target) {
    return this.#change(() => toggleBoost(this.#state, target.dataset.row, target.dataset.attribute), target);
  }

  static #onAlternate(event, target) {
    return this.#change(plan => toggleAlternate(plan), target);
  }

  static #onSkill(event, target) {
    const slug = target.dataset.skill;
    const { page } = this.#state;
    if (page.kind === "level") return this.#onSheet(page) ? undefined : this.#change(plan => toggleTraining(plan, page.level, slug), target);
    return this.#change(() => {
      const result = toggleSkill(this.#state, slug);
      if (!result?.refused) return result;
      return { notice: coachText("Skills.Refused", { skill: new BoldText(skillLabel(slug)), sources: listText(result.refused) }) };
    }, target);
  }

  static #onAddLore(event, target) {
    return this.#addLore(target);
  }

  /** Add what the Lore field holds: at level 1 on the Skills page, else at the level whose overview is open. */
  #addLore(target) {
    const { page } = this.#state;
    if (this.#onSheet(page)) return;
    const input = this.element.querySelector(".lore-add input");
    return this.#change(() => addLore(this.#state, input?.value, page.level), target);
  }

  static #onRemoveLore(event, target) {
    const { page } = this.#state;
    if (this.#onSheet(page)) return;
    return this.#change(plan => removeLore(plan, Number(target.dataset.index), page.level), target);
  }

  static #onLanguage(event, target) {
    const { page } = this.#state;
    if (page.kind === "level") {
      return this.#onSheet(page) ? undefined : this.#change(plan => toggleLevelLanguage(plan, page.level, target.dataset.language), target);
    }
    return this.#change(() => toggleLanguage(this.#state, target.dataset.language), target);
  }

  static #onSpell(event, target) {
    const page = this.#state.page;
    if (this.#onSheet(page)) return;
    return this.#change(() => toggleSpell(this.#state, page, target.dataset.uuid), target);
  }

  static #onGearTab(event, target) {
    if (this.#gearTab === target.dataset.tab) return;
    this.#gearTab = target.dataset.tab;
    this.#resetScroll = true;
    return this.render({ parts: ["main"] });
  }

  static async #onGearAffordable(event, target) {
    this.#affordable = !this.#affordable;
    await this.render({ parts: ["main"] });
    // The filter's own button ("Show items over your budget") is gone after the render: the focus
    // goes back to where the player typed.
    if (target.matches(".filter-elsewhere")) this.element.querySelector(".choice-filter input")?.focus();
  }

  static #onGearAdd(event, target) {
    const entry = this.#state.gear?.byUuid.get(target.dataset.uuid);
    if (entry) return this.#change(plan => addLine(plan, entry), target);
  }

  /** The suggestion strip's "Add both": its two items, in one change. */
  static #onGearAddBoth(event, target) {
    const entries = target.dataset.uuids.split(" ").map(uuid => this.#state.gear?.byUuid.get(uuid)).filter(Boolean);
    if (entries.length) return this.#change(plan => {
      for (const entry of entries) addLine(plan, entry);
    }, target);
  }

  static #onGearQty(event, target) {
    return this.#change(plan => changeQty(plan, Number(target.dataset.index), Number(target.dataset.delta)), target);
  }

  static #onGearRemove(event, target) {
    return this.#change(plan => removeLine(plan, Number(target.dataset.index)), target);
  }

  static #onGearWorn(event, target) {
    return this.#change(plan => toggleWorn(plan, Number(target.dataset.index)), target);
  }

  /**
   * Create the character on the draft, then write its equipment. The window stays open, its
   * controls off, until the six steps are done; then it closes and the system's sheet opens. A
   * failed creation leaves the draft as it was; a failure after it (letting the other players see
   * the character, the levels above 1, the equipment) leaves the character created, and the Review
   * step's button becomes "Finish equipment".
   */
  static async #onCreate(event, target) {
    if (this.#creating) return;
    let created = false;
    // Closing waits for the queue, so the window is closed after this run of it, not inside it.
    const run = this.#queue = this.#queue.then(async () => {
      const state = this.#state;
      if (state.issues.some(issue => (issue.kind === "pending") && (issue.level <= 1)) || !canRevealCharacter(this.actor)) return;
      this.#creating = true;
      this.element.classList.add("is-creating");
      target.disabled = true;
      const onStep = step => {
        target.querySelector("span").textContent = game.i18n.format("SF2E_BUILDER.Create.Working", { step });
      };
      try {
        // The gear key marks a plan whose equipment is still to be written, so a failed gear step
        // can be finished later even with nothing in the cart.
        if (!state.plan.gear) {
          state.plan.gear = { lines: [] };
          await this.#save();
        } else await this.#flush();
        await createFromPlan(this.actor, state.plan, { onStep });
      } catch (error) {
        this.#creating = false;
        this.element?.classList.remove("is-creating");
        ui.notifications.error(error.message);
        await this.render();
        return;
      }
      try {
        // The draft was hidden from the other players (hideDraft); the character is not. Before
        // the drone and the familiar, which copy their master's ownership when they are created.
        await revealCharacter(this.actor);
        await this.#bringDrone(target);
        // A start above level 1 is a level-1 character levelled up to it (GM Core, Starting at a
        // Higher Level); its gear comes last, bought at that level.
        await this.#levelToStart(target);
        onStep(6);
        await applyGear(this.actor, state.plan);
      } catch (error) {
        Object.assign(state, { locked: "Created", gearOpen: true, actorLevel: this.actor.system.details.level?.value ?? 1 });
        this.#creating = false;
        this.element?.classList.remove("is-creating");
        this.#pageId = "review";
        ui.notifications.error(error.message);
        await this.#rebuild();
        await this.render();
        return;
      }
      created = true;
    }).catch(error => console.error(error));
    await run;
    if (!created) return;
    await this.#claimCharacter();
    // No notification here: the page rendered next says "Created {name}. Opening the sheet…" in a
    // role="status" region, which a screen reader hears, and a toast over the window covered the
    // first tab of the sheet that opens behind it. #onFinishGear closes the window at once and has
    // no such page, so it keeps its notification.
    this.#created = this.actor.name;
    await this.render({ parts: ["main"] });
    await new Promise(resolve => setTimeout(resolve, CREATED_DELAY));
    await this.close();
    this.actor.sheet.render(true);
  }

  /**
   * Make the finished character the user's own if the Review step's box says so. Core never sets
   * User#character, and a player without one has no default speaker or token. Called where a
   * creation ends with everything written, from "Create character" or from "Finish equipment":
   * a creation that stopped halfway is not the user's character yet. A failure leaves the
   * character created.
   */
  async #claimCharacter() {
    if (game.user.isGM || !this.#ownCharacter) return;
    try {
      await game.user.update({ character: this.actor.id });
    } catch (error) {
      console.error(error);
      ui.notifications.warn(game.i18n.format("SF2E_BUILDER.Review.OwnFailed", { name: this.actor.name, error: error.message }));
    }
  }

  /**
   * Apply the planned levels from the character's level up to the plan's start level, one at a
   * time. A failure leaves the character at the last level written, and the next run resumes there.
   */
  async #levelToStart(target) {
    const start = startLevelOf(this.#state.plan);
    for (let level = this.actor.system.details.level.value + 1; level <= start; level++) {
      target.querySelector("span").textContent = game.i18n.format("SF2E_BUILDER.Create.WorkingLevel", { level, start });
      await applyLevel(this.actor, this.#state.plan, level);
      this.#state.actorLevel = level;
      await this.#bringDrone(target);
    }
  }

  /**
   * Finish a character whose creation stopped after it was created: letting the other players see
   * it if that is what stopped, the levels up to its start level that are still to apply, then its
   * equipment.
   */
  static async #onFinishGear(event, target) {
    if (this.#creating) return;
    let done = false;
    const run = this.#queue = this.#queue.then(async () => {
      const state = this.#state;
      if (!state.gearOpen || state.issues.some(issue => (issue.kind === "pending") && (issue.step === "equipment")) || !canRevealCharacter(this.actor)) return;
      this.#creating = true;
      this.element.classList.add("is-creating");
      target.disabled = true;
      try {
        await this.#flush();
        await revealCharacter(this.actor);
        await this.#levelToStart(target);
        target.querySelector("span").textContent = game.i18n.format("SF2E_BUILDER.Create.Working", { step: 6 });
        await applyGear(this.actor, state.plan);
      } catch (error) {
        state.actorLevel = this.actor.system.details.level?.value ?? state.actorLevel;
        this.#creating = false;
        this.element?.classList.remove("is-creating");
        ui.notifications.error(error.message);
        await this.#rebuild();
        await this.render();
        return;
      }
      state.gearOpen = false;
      done = true;
    }).catch(error => console.error(error));
    await run;
    if (!done) return;
    await this.#claimCharacter();
    ui.notifications.info(game.i18n.format("SF2E_BUILDER.Create.Done", { name: this.actor.name }));
    await this.close();
    this.actor.sheet.render(true);
  }

  /**
   * Apply the plan's next level to the character. The window stays open, its controls off, until
   * the level is written; a failure leaves the character as it was.
   */
  static async #onLevelUp(event, target) {
    if (this.#creating) return;
    const run = this.#queue = this.#queue.then(async () => {
      const state = this.#state;
      const level = state.actorLevel + 1;
      if (!this.#levelUpContext() || this.#levelUpContext().disabled) return;
      this.#creating = true;
      this.element.classList.add("is-creating");
      target.disabled = true;
      target.querySelector("span").textContent = game.i18n.localize("SF2E_BUILDER.Header.LevelUpWorking");
      let done = false;
      try {
        await this.#flush();
        await applyLevel(this.actor, state.plan, level);
        done = true;
        await this.#bringDrone(target);
      } catch (error) {
        ui.notifications.error(error.message);
      } finally {
        this.#creating = false;
        this.element?.classList.remove("is-creating");
      }
      state.actorLevel = this.actor.system.details.level?.value ?? state.actorLevel;
      if (done) {
        ui.notifications.info(game.i18n.format("SF2E_BUILDER.Create.LevelUp.Done", { name: this.actor.name, level }));
        this.#pageId = `level:${Math.clamp(level + 1, 2, MAX_LEVEL)}`;
      }
      state.levelView = null;
      await this.#rebuild();
      await this.render();
    }).catch(error => console.error(error));
    await run;
  }

  /** A column of the timeline: its level's overview; level 1 is the Review page. */
  static #onLevel(event, target) {
    const level = Number(target.dataset.level);
    if (level > 1) return this.#go(`level:${level}`, target);
    if (!this.#state.locked || openWhenLocked(this.#state, "review")) return this.#go("review", target);
  }

  static #onGoPage(event, target) {
    if (pageList(this.#state).some(page => page.id === target.dataset.page)) return this.#go(target.dataset.page, target);
  }

  /** A checklist item: open the page that resolves it, then flag the control that does. */
  static #onFinishItem(event, target) {
    const { page, targetAttr, targetValue } = target.dataset;
    if (!pageList(this.#state).some(p => p.id === page)) return;
    this.#flag = targetAttr ? { attr: targetAttr, value: targetValue } : null;
    // A filter typed on that page could hide the control.
    this.#filter = "";
    return this.#go(page, target);
  }

  /** "Add bonus feat": the feat page of the level's next bonus feat, which choosing a feat adds. */
  static #onBonusAdd(event, target) {
    const level = Number(target.dataset.level);
    if (!this.#bonusEditable(level)) return;
    const slot = bonusSlot(level, this.#state.plan.levels?.[level]?.bonusFeats?.length ?? 0);
    this.#state.bonusDraft = slot.id;
    return this.#go(`feat:${slot.id}`, target);
  }

  static #onBonusRemove(event, target) {
    const level = Number(target.dataset.level);
    if (!this.#bonusEditable(level)) return;
    return this.#change(plan => removeBonusFeat(plan, level, Number(target.dataset.index)), target);
  }

  /** Bonus feats change on levels the sheet has not reached, and on level 1 only before creation. */
  #bonusEditable(level) {
    const state = this.#state;
    return (level > 1) ? (level > state.actorLevel) : !state.locked;
  }

  static #onIncrease(event, target) {
    const page = this.#state.page;
    if (this.#onSheet(page)) return;
    return this.#change(() => toggleIncrease(this.#state, page.level, target.dataset.skill, target.dataset.extra), target);
  }

  static #onAbility(event, target) {
    const page = this.#state.page;
    if ((page.kind !== "companion") || this.#onSheet(page)) return;
    return this.#change(() => toggleAbility(this.#state, page.level, target.dataset.uuid), target);
  }

  /** A customization, specialization or path of the drone page. */
  static #onDronePick(event, target) {
    const page = this.#state.page;
    if (page.kind !== "drone") return;
    const list = target.closest(".details-list");
    if (list) this.#keepRow = { kind: target.dataset.kind, slug: target.dataset.slug, top: target.getBoundingClientRect().top - list.getBoundingClientRect().top };
    return this.#change(() => clickDronePick(this.#state, page.level, target.dataset.kind, target.dataset.slug), target);
  }

  static #onDroneRemove(event, target) {
    const page = this.#state.page;
    if (page.kind !== "drone") return;
    return this.#change(() => removeDronePick(this.#state, page.level, target.dataset.key, Number(target.dataset.index)), target);
  }

  static #onDronePath(event, target) {
    const page = this.#state.page;
    if (page.kind !== "drone") return;
    return this.#change(() => setDronePath(this.#state, page.level, target.dataset.path), target);
  }

  /** Pick the drone's image; users who may not browse files never see the button. */
  static #onDroneImg() {
    if ((this.#state.page.kind !== "drone") || droneReadOnly(this.#state, 1)) return;
    const FilePickerClass = foundry.applications.apps.FilePicker.implementation ?? foundry.applications.apps.FilePicker;
    const picker = new FilePickerClass({
      type: "image",
      current: droneData(this.#state.plan)?.img ?? "",
      callback: path => this.#change(plan => setDroneImg(plan, path))
    });
    return picker.render({ force: true });
  }

  /** Pick the character's portrait; users who may not browse files never see the button. */
  static #onPortrait() {
    if (!game.user.can("FILES_BROWSE")) return;
    const FilePickerClass = foundry.applications.apps.FilePicker.implementation ?? foundry.applications.apps.FilePicker;
    const picker = new FilePickerClass({
      type: "image",
      current: this.actor.img,
      callback: async path => {
        // The token follows the portrait only while it still shows the default art (sf2e 1.7.2):
        // a draft's token always follows, as does one that showed the old portrait.
        const update = { img: path };
        if (!this.#state.locked || (this.actor.prototypeToken.texture.src === this.actor.img)) update["prototypeToken.texture.src"] = path;
        await this.actor.update(update);
        await this.render({ parts: ["main"] });
      }
    });
    return picker.render({ force: true });
  }

  /** Empty the filter and show the whole list again, without a render. */
  static #onClearFilter() {
    this.#filter = "";
    const input = this.element.querySelector(".choice-filter input");
    if (input) input.value = "";
    this.#applyFilter();
    input?.focus();
  }

  static #onOwnCharacter(event, target) {
    this.#ownCharacter = target.checked;
  }

  static #onGearInfo(event, target) {
    return this.#toggleGearRow(target, target.getAttribute("aria-expanded") !== "true");
  }

  /**
   * Open the system's own sheet of an item whose description is being read: a weapon's damage, an
   * armor's bonus or a spell's cast time is on it and not in the description. From a pack, a player
   * sees it without editing it.
   */
  static async #onOpenItem(event, target) {
    const item = await itemOf(target.dataset.uuid);
    if (canObserve(item)) item.sheet.render(true);
  }

  static #onSheetTab(event, target) {
    if (this.#sheetTab === target.dataset.tab) return;
    this.#sheetTab = target.dataset.tab;
    return this.render({ parts: ["sheet"] });
  }

  /**
   * Create the drone of a created character, or bring it to the character's level. The window stays
   * open, its controls off, until it is done.
   */
  static async #onDroneHeader(event, target) {
    if (this.#creating) return;
    const run = this.#queue = this.#queue.then(async () => {
      const state = this.#state;
      const header = this.#droneHeader();
      if (!header || header.disabled) return;
      const name = droneName(state);
      const existed = !!state.drone;
      this.#creating = true;
      this.element.classList.add("is-creating");
      target.disabled = true;
      target.querySelector("span").textContent = game.i18n.format("SF2E_BUILDER.Create.Drone.Working", { name });
      try {
        await this.#flush();
        const drone = existed ? await catchUpDrone(this.actor, state.plan, state.catalogue) : await createDrone(this.actor, state.plan);
        ui.notifications.info(game.i18n.format(existed ? "SF2E_BUILDER.Create.Drone.Brought" : "SF2E_BUILDER.Create.Drone.Done", { name: drone.name, level: drone.system.details.level.value }));
      } catch (error) {
        console.error(error);
        ui.notifications.error(game.i18n.format("SF2E_BUILDER.Create.Drone.Failed", { name, error: error.message }));
      } finally {
        this.#creating = false;
        this.element?.classList.remove("is-creating");
      }
      await this.render();
    }).catch(error => console.error(error));
    await run;
  }

  /** Pick the companion's image; users who may not browse files never see the button. */
  static #onCompanionImg() {
    const page = this.#state.page;
    if ((page.kind !== "companion") || this.#onSheet(page)) return;
    const FilePickerClass = foundry.applications.apps.FilePicker.implementation ?? foundry.applications.apps.FilePicker;
    const current = this.#state.plan.levels?.[page.level]?.companions?.[page.card.kind]?.img ?? "";
    const picker = new FilePickerClass({
      type: "image",
      current,
      callback: path => this.#change(plan => setCompanionImg(plan, this.#state.catalogue, page.level, path))
    });
    return picker.render({ force: true });
  }

  static #onLevelBoost(event, target) {
    const page = this.#state.page;
    if (this.#onSheet(page)) return;
    return this.#change(plan => toggleLevelBoost(plan, page.level, target.dataset.attribute), target);
  }

  static #onCompare() {
    this.#compare = !this.#compare;
    return this.render({ parts: ["main"] });
  }

  static async #onDiscard() {
    if (this.#creating || !canDiscard(this.actor)) return;
    const confirmed = await game.modules.get(TOOLKIT_ID).api.confirm({
      module: MODULE_ID,
      title: "SF2E_BUILDER.Header.Discard",
      text: game.i18n.format("SF2E_BUILDER.Header.DiscardConfirm", { name: this.actor.name }),
      yes: "SF2E_BUILDER.Header.Discard",
      no: "SF2E_BUILDER.Header.DiscardKeep"
    });
    if (!confirmed) return;
    this.#discarded = true;
    try {
      await discardActor(this.actor);
    } catch (error) {
      this.#discarded = false;
      this.#saveSoon();
      ui.notifications.error(error.message);
      return;
    }
    clearTimeout(this.#saveTimer);
    this.#saveTimer = null;
    await this.close();
  }
}

/** The part of the name or detail field this element is, or null for any other element. */
function typingPart(element) {
  if (!element?.matches("input[name=name], .review-detail input")) return null;
  return element.closest("[data-application-part]")?.dataset.applicationPart ?? null;
}

/** Whether a draft is still called by its default name, or by none. */
function isUnnamed(actor) {
  const name = actor.name.trim();
  return !name || (name === game.i18n.localize("SF2E_BUILDER.Preview.DefaultName"));
}

/** The name issue of a draft without a name of its own. */
function nameIssues(actor) {
  if (!isUnnamed(actor)) return [];
  return [{
    step: "review", level: 1, kind: "pending", page: "review", target: { attr: "name", value: "name" },
    text: game.i18n.localize("SF2E_BUILDER.Review.NameNeeded")
  }];
}

/**
 * Write one answer into the plan. A new ancestry, background or class clears the attribute
 * choices made on the old one, and a heritage of another ancestry.
 * @returns {false|void}  false when nothing changed.
 */
function choose(plan, page, value, catalogue) {
  if (page.kind === "feat") return chooseFeat(plan, page.slot, value);
  if (page.kind === "chassis") return chooseChassis(plan, catalogue.drones, value);
  if (page.kind === "choice") {
    if (sameValue(plan.choices[page.choice.key], value)) return false;
    plan.choices[page.choice.key] = value;
    return;
  }
  if (page.kind === "key") {
    if (plan.boosts.keyAbility === value) return false;
    plan.boosts.keyAbility = value;
    return;
  }
  if (plan[page.type] === value) return false;
  plan[page.type] = value;
  if (page.type === "ancestry") {
    const heritageAncestry = catalogue.byUuid.get(plan.heritage)?.system?.ancestry;
    if (heritageAncestry && (heritageAncestry.uuid !== value)) plan.heritage = null;
    Object.assign(plan.boosts, { ancestry: {}, ancestryFlaws: {}, ancestryAlternate: null, voluntaryFlaws: [] });
    dropFeats(plan, slot => slot.startsWith("ancestry-"));
  } else if (page.type === "background") plan.boosts.background = {};
  else if (page.type === "class") {
    plan.boosts.keyAbility = null;
    // The class sets the slot schedule and the class feats' trait: only the ancestry feat survives.
    dropFeats(plan, slot => !slot.startsWith("ancestry-"));
    // Spells belong to the class's tradition and table.
    for (const data of Object.values(plan.levels ?? {})) {
      delete data.spells;
      delete data.signature;
    }
  }
}

/** What tells one option of a page from another: its item, its index, or its drone path or slug. */
function detailsKey(option) {
  const { uuid, index, path, slug } = option.dataset;
  return uuid || index || path || slug || "";
}

/** Remove the planned feats, at every level, in the slots a new ancestry or class makes wrong. */
function dropFeats(plan, test) {
  for (const data of Object.values(plan.levels ?? {})) {
    const feats = data.feats;
    if (!feats) continue;
    for (const slot of Object.keys(feats)) if (test(slot)) delete feats[slot];
  }
}

/**
 * What a change of ancestry, heritage, background or class took out of the plan, as short texts. The
 * pick itself is not among them: the player just made it.
 * @param {object} before
 * @param {object} after
 * @param {string} origin  The pick that changed: "ancestry", "heritage", "background" or "class".
 * @param {Catalogue} catalogue
 * @returns {string[]}
 */
function planLosses(before, after, origin, catalogue) {
  const losses = [];
  const count = (key, amount) => {
    if (amount > 0) losses.push(pluralText(`SF2E_BUILDER.Undo.${key}`, amount));
  };
  /** How many keys of an object are filled before and empty after. */
  const gone = (was, is) => Object.keys(was ?? {}).filter(key => was[key] && !is?.[key]).length;
  /** The same over an object of every level's data. */
  const goneAtLevels = field => Object.entries(before.levels ?? {})
    .reduce((sum, [level, data]) => sum + gone(data[field], after.levels?.[level]?.[field]), 0);

  if ((origin !== "heritage") && before.heritage && !after.heritage) {
    losses.push(catalogue.byUuid.get(before.heritage)?.name ?? game.i18n.localize("SF2E_BUILDER.Page.heritage.Name"));
  }
  const was = before.boosts;
  const is = after.boosts;
  count("Boosts", gone(was.ancestry, is.ancestry) + gone(was.background, is.background) + gone(was.ancestryAlternate, is.ancestryAlternate));
  count("Flaws", gone(was.ancestryFlaws, is.ancestryFlaws) + gone(was.voluntaryFlaws, is.voluntaryFlaws));
  if (was.keyAbility && !is.keyAbility) losses.push(game.i18n.localize("SF2E_BUILDER.Undo.Key"));
  count("Feats", goneAtLevels("feats"));
  // The Technomancer's prepared spells are spells of the database: counted there.
  const spells = plan => Object.values(plan.levels ?? {})
    .reduce((sum, { spells: lists }) => sum + [lists?.cantrips, ...Object.values(lists?.ranks ?? {})].flat().filter(Boolean).length, 0);
  count("Spells", spells(before) - spells(after));
  count("Signature", goneAtLevels("signature"));
  count("Choices", Object.keys(before.choices).filter(key => !(key in after.choices)).length);
  if (companionPicks(after) < companionPicks(before)) losses.push(game.i18n.localize("SF2E_BUILDER.Undo.Companions"));
  return losses;
}

/** How many picks a plan holds for a familiar, a pet or a drone. */
function companionPicks({ levels, companions }) {
  const drone = companions?.drone;
  return [
    ...Object.values(levels ?? {}).flatMap(data => Object.values(data.companions ?? {}).map(card => card.abilities)),
    ...Object.values(drone?.customizations ?? {}),
    ...Object.values(drone?.specializations ?? {})
  ].flat().filter(Boolean).length + (drone?.path ? 1 : 0);
}
