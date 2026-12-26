/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { MODULE_ID, SETTINGS } from "./constants.js";

/** The module's settings. Registered at init. */
export function registerSettings() {
  game.settings.register(MODULE_ID, SETTINGS.startingWealth, {
    name: "SF2E_BUILDER.Settings.StartingWealth.Name",
    hint: "SF2E_BUILDER.Settings.StartingWealth.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      items: "SF2E_BUILDER.Settings.StartingWealth.items",
      lumpSum: "SF2E_BUILDER.Settings.StartingWealth.lumpSum",
      custom: "SF2E_BUILDER.Settings.StartingWealth.custom"
    },
    default: "items"
  });
  game.settings.register(MODULE_ID, SETTINGS.startingWealthCustom, {
    name: "SF2E_BUILDER.Settings.StartingWealthCustom.Name",
    hint: "SF2E_BUILDER.Settings.StartingWealthCustom.Hint",
    scope: "world",
    config: true,
    type: Number,
    default: 150
  });
  // A window's place belongs to a screen, so it is a client setting: per browser, never game data.
  game.settings.register(MODULE_ID, SETTINGS.windowPosition, {
    scope: "client",
    config: false,
    type: Object,
    default: null
  });
  // Motion comfort belongs to the person at the screen: a client setting, like the window's place.
  game.settings.register(MODULE_ID, SETTINGS.interfaceEffects, {
    name: "SF2E_BUILDER.Settings.InterfaceEffects.Name",
    hint: "SF2E_BUILDER.Settings.InterfaceEffects.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: value => {
      for (const app of foundry.applications.instances.values()) {
        if (app.element?.classList.contains(MODULE_ID)) app.element.classList.toggle("no-fx", !value);
      }
    }
  });
}
