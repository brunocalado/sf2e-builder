/*!
 * SF2e Character Builder
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { coachText } from "../helpers.js";

/** Hints for the Review step: what is still open, or that the character is ready to create. */
export function hints(state) {
  const open = state.issues.filter(issue => (issue.kind === "pending") && (issue.level <= 1)).length;
  if (!open) return [coachText("Review.Ready")];
  return [coachText("Review.Open", { count: open })];
}
