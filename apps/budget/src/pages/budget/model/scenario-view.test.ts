import { describe, expect, test } from "vitest";

import { ScenarioIdSchema, ScenarioSchema } from "../../../entities/budget/index.ts";
import {
  ScenarioViewSchema,
  editScenario,
  resolveScenarioView,
  toggleScenario,
} from "./scenario-view.ts";

const scenarios = ["kid", "car", "leave"].map((id) =>
  ScenarioSchema.parse({ id, name: id, color: "orange", overrides: {}, categories: [] }),
);

describe("scenario view", () => {
  test("unknown scenarios are ignored and the last active one is edited by default", () => {
    const { active, target } = resolveScenarioView(
      ScenarioViewSchema.parse({ scenarios: ["kid", "gone", "car"] }),
      scenarios,
    );

    expect(active.map((scenario) => scenario.id)).toEqual(["kid", "car"]);
    expect(target?.id).toBe("car");
  });

  test.each([
    ["turning on the first scenario edits it", {}, "kid", { scenarios: ["kid"], editing: "kid" }],
    [
      "turning on another scenario keeps editing the current one",
      { scenarios: ["kid"], editing: "kid" },
      "car",
      { scenarios: ["kid", "car"], editing: "kid" },
    ],
    [
      "turning off the edited scenario edits the last remaining one",
      { scenarios: ["kid", "car", "leave"], editing: "car" },
      "car",
      { scenarios: ["kid", "leave"], editing: "leave" },
    ],
    [
      "turning off another scenario keeps editing the current one",
      { scenarios: ["kid", "car", "leave"], editing: "kid" },
      "leave",
      { scenarios: ["kid", "car"], editing: "kid" },
    ],
    ["turning off the last scenario shows the real budget", { scenarios: ["kid"] }, "kid", {}],
  ])("toggle: %s", (_name, view, id, expected) => {
    const resolved = resolveScenarioView(ScenarioViewSchema.parse(view), scenarios);

    expect(toggleScenario(resolved, ScenarioIdSchema.parse(id))).toEqual(expected);
  });

  test.each([
    [
      "editing an applied scenario keeps the others applied",
      { scenarios: ["kid", "car"], editing: "car" },
      "kid",
      { scenarios: ["kid", "car"], editing: "kid" },
    ],
    [
      "editing a scenario that is off turns it on",
      { scenarios: ["kid"], editing: "kid" },
      "car",
      { scenarios: ["kid", "car"], editing: "car" },
    ],
  ])("edit: %s", (_name, view, id, expected) => {
    const resolved = resolveScenarioView(ScenarioViewSchema.parse(view), scenarios);

    expect(editScenario(resolved, ScenarioIdSchema.parse(id))).toEqual(expected);
  });
});
