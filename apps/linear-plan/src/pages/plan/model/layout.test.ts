import { expect, test } from "vitest";

import {
  IssueIdSchema,
  IssueIdentifierSchema,
  ProjectIdSchema,
  RelationIdSchema,
  StateIdSchema,
  StateNameSchema,
  TeamIdSchema,
} from "../../../shared/api/index.ts";
import type { Issue, StateType } from "../../../shared/api/index.ts";
import { DEFAULT_CARD_FIELDS, NO_FACET_FILTERS } from "../../../shared/config/index.ts";
import { cardHeight } from "./card-fields.ts";
import { layoutPlan } from "./layout.ts";
import { buildPlanGraph } from "./plan-graph.ts";

const PROJECT = ProjectIdSchema.parse("project");

function issue(id: string, stateType: StateType, blocks: string[] = []): Issue {
  return {
    id: IssueIdSchema.parse(id),
    identifier: IssueIdentifierSchema.parse(id.toUpperCase()),
    title: id,
    description: null,
    url: `https://linear.app/x/issue/${id}`,
    stateId: StateIdSchema.parse(stateType),
    stateType,
    stateName: StateNameSchema.parse(stateType),
    stateColor: "#000",
    priority: 0,
    estimate: null,
    dueDate: null,
    cycleId: null,
    cycleName: null,
    parent: null,
    assigneeId: null,
    teamId: TeamIdSchema.parse("team"),
    labelIds: [],
    milestoneId: null,
    milestoneName: null,
    projectId: PROJECT,
    projectName: PROJECT,
    blocks: blocks.map((blockedId) => ({
      relationId: RelationIdSchema.parse(`${id}->${blockedId}`),
      blockedId: IssueIdSchema.parse(blockedId),
    })),
  };
}

async function columnsOf(issues: Issue[]) {
  const graph = buildPlanGraph({ issues, projectId: PROJECT, filter: NO_FACET_FILTERS });
  const { positions } = await layoutPlan(graph, cardHeight(DEFAULT_CARD_FIELDS));
  const xs = [...positions.values()].map((position) => position.x);
  const left = Math.min(...xs);
  return Object.fromEntries(
    [...positions].map(([id, position]) => [id, position.x === left ? "left" : "right"]),
  );
}

test("in-progress issues are pinned to the leftmost column, even when blocked", async () => {
  const columns = await columnsOf([
    issue("a", "unstarted", ["b"]),
    issue("b", "started", ["c"]),
    issue("c", "unstarted"),
    issue("d", "unstarted", ["e"]),
    issue("e", "unstarted"),
  ]);
  expect(columns).toMatchObject({ a: "right", b: "left", c: "right", d: "left", e: "right" });
});

test("an in-progress issue blocking another in-progress issue still lays out", async () => {
  const columns = await columnsOf([
    issue("a", "started", ["b"]),
    issue("b", "started", ["c"]),
    issue("c", "unstarted"),
  ]);
  expect(columns).toMatchObject({ a: "left", b: "left", c: "right" });
});

async function bandsOf(issues: Issue[]) {
  const graph = buildPlanGraph({ issues, projectId: PROJECT, filter: NO_FACET_FILTERS });
  const layout = await layoutPlan(graph, cardHeight(DEFAULT_CARD_FIELDS));
  const covers = (id: string) => {
    const position = layout.positions.get(IssueIdSchema.parse(id));
    return layout.inProgressBands.some(
      (band) =>
        position !== undefined &&
        band.x < position.x &&
        position.x < band.x + band.width &&
        band.y < position.y &&
        position.y < band.y + band.height,
    );
  };
  return { bands: layout.inProgressBands, covers };
}

test("adjacent in-progress issues share one band that covers only them", async () => {
  const { bands, covers } = await bandsOf([
    issue("a", "started", ["c"]),
    issue("b", "started", ["c"]),
    issue("c", "unstarted"),
  ]);
  expect(bands).toHaveLength(1);
  expect([covers("a"), covers("b"), covers("c")]).toEqual([true, true, false]);
});

test("in-progress issues without relations get their own band rows in the lane", async () => {
  const { bands, covers } = await bandsOf([
    issue("a", "unstarted"),
    issue("b", "started"),
    issue("c", "unstarted"),
    issue("d", "started"),
  ]);
  expect(bands).toHaveLength(1);
  expect([covers("a"), covers("b"), covers("c"), covers("d")]).toEqual([false, true, false, true]);
});

test("there are no bands without in-progress issues", async () => {
  const { bands } = await bandsOf([issue("a", "unstarted", ["b"]), issue("b", "unstarted")]);
  expect(bands).toEqual([]);
});
