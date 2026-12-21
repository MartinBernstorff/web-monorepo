import { expect, test } from "vitest";

import {
  IssueIdSchema,
  IssueIdentifierSchema,
  LabelIdSchema,
  MilestoneIdSchema,
  ProjectIdSchema,
  RelationIdSchema,
  StateIdSchema,
  StateNameSchema,
  TeamIdSchema,
  UserIdSchema,
} from "../../../shared/api/index.ts";
import type { Issue, Priority, StateType } from "../../../shared/api/index.ts";
import { NO_ASSIGNEE, NO_FACET_FILTERS, NO_MILESTONE } from "../../../shared/config/index.ts";
import type { PlanFilter } from "./plan-filter.ts";
import { transitiveBlockersOf, buildPlanGraph, descendantsOf } from "./plan-graph.ts";

const PROJECT = ProjectIdSchema.parse("project");
const OTHER_PROJECT = ProjectIdSchema.parse("other");
const LATER = MilestoneIdSchema.parse("later");

function issue(
  id: string,
  {
    blocks = [],
    stateType = "backlog",
    milestone = null,
    project = PROJECT,
    labels = [],
    priority = 0,
    assignee = null,
  }: {
    blocks?: string[];
    stateType?: StateType;
    milestone?: string | null;
    project?: typeof PROJECT;
    labels?: string[];
    priority?: Priority;
    assignee?: string | null;
  } = {},
): Issue {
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
    priority,
    estimate: null,
    dueDate: null,
    cycleId: null,
    cycleName: null,
    parent: null,
    assigneeId: assignee === null ? null : UserIdSchema.parse(assignee),
    teamId: TeamIdSchema.parse("team"),
    labelIds: labels.map((label) => LabelIdSchema.parse(label)),
    milestoneId: milestone === null ? null : MilestoneIdSchema.parse(milestone),
    milestoneName: null,
    projectId: project,
    projectName: project,
    blocks: blocks.map((blockedId) => ({
      relationId: RelationIdSchema.parse(`${id}->${blockedId}`),
      blockedId: IssueIdSchema.parse(blockedId),
    })),
  };
}

function summary(issues: Issue[], filter: Partial<PlanFilter> = {}) {
  const graph = buildPlanGraph({
    issues,
    projectId: PROJECT,
    filter: { ...NO_FACET_FILTERS, ...filter },
  });
  return {
    longest: graph.longestChain,
    nodes: Object.fromEntries(
      graph.nodes.map((node) => [node.issue.id, { kind: node.kind, chain: node.chain }]),
    ),
    edges: Object.fromEntries(
      graph.edges.map((edge) => [edge.relationId, { dashed: edge.dashed, chain: edge.chain }]),
    ),
  };
}

test("each node gets the length of the longest chain it is part of", () => {
  const result = summary([
    issue("a", { blocks: ["b", "d"] }),
    issue("b", { blocks: ["c"] }),
    issue("c"),
    issue("d"),
    issue("e"),
  ]);

  expect(result.longest).toBe(3);
  expect(result.nodes).toMatchObject({
    a: { chain: 3 },
    b: { chain: 3 },
    c: { chain: 3 },
    d: { chain: 2 },
    e: { chain: 1 },
  });
  expect(result.edges).toMatchObject({ "a->b": { chain: 3 }, "a->d": { chain: 2 } });
});

test("closed issues drop out of the chain", () => {
  const result = summary([
    issue("a", { blocks: ["b"], stateType: "completed" }),
    issue("b", { blocks: ["c"] }),
    issue("c"),
  ]);

  expect(Object.keys(result.nodes)).toEqual(["b", "c"]);
  expect(result.longest).toBe(2);
});

test("an issue in a hidden milestone stays, dashed, while it blocks a shown issue", () => {
  const result = summary(
    [
      issue("a", { blocks: ["b"] }),
      issue("b", { blocks: ["c"], milestone: "later" }),
      issue("c"),
      issue("d", { milestone: "later" }),
      issue("e", { blocks: ["d"] }),
    ],
    { milestones: { include: [], exclude: [LATER] } },
  );

  expect(result.nodes).toMatchObject({
    a: { kind: "included", chain: 3 },
    b: { kind: "filtered", chain: 3 },
    c: { kind: "included", chain: 3 },
    e: { kind: "included", chain: 1 },
  });
  expect(result.nodes).not.toHaveProperty("d");
  expect(result.edges).toMatchObject({ "a->b": { dashed: true }, "b->c": { dashed: true } });
});

test("issues without a milestone can be hidden", () => {
  const result = summary([issue("a"), issue("b", { milestone: "later" })], {
    milestones: { include: [], exclude: [NO_MILESTONE] },
  });

  expect(Object.keys(result.nodes)).toEqual(["b"]);
});

test("issues in other projects show when they block or are blocked by a shown issue", () => {
  const result = summary([
    issue("x", { blocks: ["a"], project: OTHER_PROJECT }),
    issue("a", { blocks: ["y"] }),
    issue("y", { project: OTHER_PROJECT }),
    issue("z", { project: OTHER_PROJECT }),
  ]);

  expect(result.nodes).toEqual({
    x: { kind: "external", chain: 3 },
    a: { kind: "included", chain: 3 },
    y: { kind: "external", chain: 3 },
  });
});

test("a cycle neither hangs nor inflates the chain", () => {
  const result = summary([issue("a", { blocks: ["b"] }), issue("b", { blocks: ["a"] })]);

  expect(result.longest).toBe(2);
  expect(Object.keys(result.edges)).toHaveLength(2);
});

test("descendants include everything an issue transitively blocks", () => {
  const issues = [issue("a", { blocks: ["b"] }), issue("b", { blocks: ["c"] }), issue("c")];

  expect([...descendantsOf(issues, IssueIdSchema.parse("a"))]).toEqual(["a", "b", "c"]);
});

test("transitive blockers include everything that transitively blocks an issue", () => {
  const issues = [
    issue("a", { blocks: ["b"] }),
    issue("b", { blocks: ["c"] }),
    issue("c"),
    issue("d"),
  ];

  expect([...transitiveBlockersOf(issues, IssueIdSchema.parse("c"))]).toEqual(["c", "b", "a"]);
});

test("label, priority and status filters include and exclude, keeping filtered blockers dashed", () => {
  const bug = LabelIdSchema.parse("bug");
  const issues = [
    issue("a", { blocks: ["b"], labels: ["chore"] }),
    issue("b", { labels: ["bug"], priority: 1 }),
    issue("c", { labels: ["bug"], priority: 4 }),
    issue("d", { stateType: "started" }),
  ];

  expect(summary(issues, { labels: { include: [bug], exclude: [] } }).nodes).toEqual({
    a: { kind: "filtered", chain: 2 },
    b: { kind: "included", chain: 2 },
    c: { kind: "included", chain: 1 },
  });
  expect(Object.keys(summary(issues, { labels: { include: [], exclude: [bug] } }).nodes)).toEqual([
    "a",
    "d",
  ]);
  expect(Object.keys(summary(issues, { priorities: { include: [], exclude: [4] } }).nodes)).toEqual(
    ["a", "b", "d"],
  );
  expect(
    Object.keys(
      summary(issues, {
        statuses: { include: [StateNameSchema.parse("started")], exclude: [] },
      }).nodes,
    ),
  ).toEqual(["d"]);
});

test("the assignee filter includes and excludes people and unassigned issues", () => {
  const me = UserIdSchema.parse("me");
  const issues = [issue("a", { assignee: "me" }), issue("b", { assignee: "you" }), issue("c")];

  expect(
    Object.keys(summary(issues, { assignees: { include: [me, NO_ASSIGNEE], exclude: [] } }).nodes),
  ).toEqual(["a", "c"]);
  expect(
    Object.keys(summary(issues, { assignees: { include: [], exclude: [NO_ASSIGNEE] } }).nodes),
  ).toEqual(["a", "b"]);
});

test("including a milestone shows only its issues and the blockers between them", () => {
  const result = summary(
    [
      issue("a", { blocks: ["b"], milestone: "later" }),
      issue("b", { blocks: ["c"] }),
      issue("c", { milestone: "later" }),
      issue("d"),
    ],
    { milestones: { include: [LATER], exclude: [] } },
  );

  expect(result.nodes).toEqual({
    a: { kind: "included", chain: 3 },
    b: { kind: "filtered", chain: 3 },
    c: { kind: "included", chain: 3 },
  });
});

test("an issue blocked only by filtered issues moves to its own section with them", () => {
  const graph = buildPlanGraph({
    issues: [
      issue("f", { blocks: ["g", "x"], milestone: "later" }),
      issue("g", { blocks: ["b"], milestone: "later" }),
      issue("b"),
      issue("a", { blocks: ["c"] }),
      issue("c"),
      issue("h", { blocks: ["x"], milestone: "later" }),
      issue("x", { blocks: ["c"] }),
    ],
    projectId: PROJECT,
    filter: { ...NO_FACET_FILTERS, milestones: { include: [], exclude: [LATER] } },
  });

  expect(Object.fromEntries(graph.nodes.map((node) => [node.issue.id, node.section]))).toEqual({
    f: "graph",
    g: "blockedOnlyByFiltered",
    b: "blockedOnlyByFiltered",
    a: "graph",
    c: "graph",
    h: "graph",
    x: "graph",
  });
  expect(graph.edges.map((edge) => edge.relationId)).toEqual([
    "f->g",
    "f->x",
    "g->b",
    "a->c",
    "h->x",
    "x->c",
  ]);
});
