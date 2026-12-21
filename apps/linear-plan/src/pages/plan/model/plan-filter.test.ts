import { expect, test } from "vitest";

import {
  IssueIdSchema,
  IssueIdentifierSchema,
  LabelIdSchema,
  StateIdSchema,
  StateNameSchema,
  TeamIdSchema,
} from "../../../shared/api/index.ts";
import type { Issue } from "../../../shared/api/index.ts";
import { NO_FACET_FILTERS } from "../../../shared/config/index.ts";
import { cycleFacet, filterMisses } from "./plan-filter.ts";

const ISSUE: Issue = {
  id: IssueIdSchema.parse("a"),
  identifier: IssueIdentifierSchema.parse("A-1"),
  title: "A",
  description: null,
  url: "https://linear.app/x/issue/A-1",
  stateId: StateIdSchema.parse("backlog"),
  stateType: "backlog",
  stateName: StateNameSchema.parse("Backlog"),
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
  projectId: null,
  projectName: null,
  blocks: [],
};

test("cycling a facet value goes from neutral to include to exclude and back", () => {
  const neutral = { include: ["x"], exclude: [] };
  const included = cycleFacet(neutral, "y");
  const excluded = cycleFacet(included, "y");

  expect(included).toEqual({ include: ["x", "y"], exclude: [] });
  expect(excluded).toEqual({ include: ["x"], exclude: ["y"] });
  expect(cycleFacet(excluded, "y")).toEqual(neutral);
});

test("filter misses say which values excluded an issue, or which it lacked", () => {
  const bug = LabelIdSchema.parse("bug");
  const chore = LabelIdSchema.parse("chore");
  const issue = {
    ...ISSUE,
    labelIds: [bug],
    stateName: StateNameSchema.parse("Backlog"),
  };

  const misses = filterMisses(issue, {
    ...NO_FACET_FILTERS,
    labels: { include: [], exclude: [bug] },
    statuses: { include: [StateNameSchema.parse("Todo")], exclude: [] },
    priorities: { include: [], exclude: [4] },
  });

  expect(misses).toEqual({
    milestone: null,
    assignee: null,
    labels: { kind: "excluded", values: [bug] },
    priority: null,
    status: { kind: "notIncluded", included: ["Todo"] },
  });
  expect(filterMisses({ ...issue, labelIds: [chore] }, NO_FACET_FILTERS).labels).toBeNull();
});
