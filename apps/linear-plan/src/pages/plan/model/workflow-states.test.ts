import { expect, test } from "vitest";

import { StateIdSchema, StateNameSchema, TeamIdSchema } from "../../../shared/api/index.ts";
import type { StateType, WorkflowState } from "../../../shared/api/index.ts";
import { teamStates } from "./workflow-states.ts";

const TEAM = TeamIdSchema.parse("team");
const OTHER = TeamIdSchema.parse("other");

function state(id: string, type: StateType, position: number, teamId = TEAM): WorkflowState {
  return {
    id: StateIdSchema.parse(id),
    name: StateNameSchema.parse(id),
    type,
    color: "#000",
    position,
    teamId,
  };
}

test("a team's states are ordered by type, then by position within a type", () => {
  const states = [
    state("done", "completed", 0),
    state("review", "started", 2),
    state("todo", "unstarted", 0),
    state("doing", "started", 1),
    state("elsewhere", "backlog", 0, OTHER),
    state("backlog", "backlog", 5),
  ];

  expect(teamStates(states, TEAM).map((item) => item.id)).toEqual([
    "backlog",
    "todo",
    "doing",
    "review",
    "done",
  ]);
});
