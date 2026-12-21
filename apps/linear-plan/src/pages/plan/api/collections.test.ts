import { expect, test } from "vitest";

import { IsoDateSchema } from "@web-monorepo/ui-lib";
import {
  CycleIdSchema,
  EstimateSchema,
  IssueIdSchema,
  IssueIdentifierSchema,
  LabelIdSchema,
  LinearRequestError,
  MilestoneIdSchema,
  ProjectIdSchema,
  RelationIdSchema,
  StateIdSchema,
  StateNameSchema,
  TeamIdSchema,
  UserIdSchema,
} from "../../../shared/api/index.ts";
import type { Issue } from "../../../shared/api/index.ts";
import { loadErrorTitle, persistIssueChange, retryDelay, shouldRetry } from "./collections.ts";

const A = IssueIdSchema.parse("a");
const B = IssueIdSchema.parse("b");
const OLD = RelationIdSchema.parse("old");
const NEW = RelationIdSchema.parse("new");

const issue: Issue = {
  id: A,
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
  blocks: [{ relationId: OLD, blockedId: B }],
};

function recordingWriter() {
  const calls: unknown[] = [];
  return {
    calls,
    writer: {
      updateIssue: (...args: unknown[]) => {
        calls.push(["updateIssue", ...args]);
        return Promise.resolve();
      },
      createBlocksRelation: (...args: unknown[]) => {
        calls.push(["createBlocksRelation", ...args]);
        return Promise.resolve();
      },
      deleteRelation: (...args: unknown[]) => {
        calls.push(["deleteRelation", ...args]);
        return Promise.resolve();
      },
    },
  };
}

test("only changed fields are sent to Linear", async () => {
  const { calls, writer } = recordingWriter();
  const me = UserIdSchema.parse("me");
  const label = LabelIdSchema.parse("label");
  const done = StateIdSchema.parse("done");

  await persistIssueChange(writer, issue, { ...issue, title: "renamed" });
  await persistIssueChange(writer, issue, { ...issue, description: "why" });
  await persistIssueChange(writer, issue, { ...issue, assigneeId: me });
  await persistIssueChange(writer, issue, { ...issue, labelIds: [label] });
  await persistIssueChange(writer, issue, {
    ...issue,
    stateId: done,
    stateType: "completed",
    stateName: StateNameSchema.parse("Done"),
    stateColor: "#0f0",
  });
  await persistIssueChange(writer, issue, { ...issue, priority: 2 });

  expect(calls).toEqual([
    ["updateIssue", A, { title: "renamed" }],
    ["updateIssue", A, { description: "why" }],
    ["updateIssue", A, { assigneeId: me }],
    ["updateIssue", A, { labelIds: [label] }],
    ["updateIssue", A, { stateId: done }],
    ["updateIssue", A, { priority: 2 }],
  ]);
});

test("status, priority, estimate, due date, cycle and parent are sent by their Linear input names", async () => {
  const { calls, writer } = recordingWriter();
  const state = StateIdSchema.parse("done");
  const cycle = CycleIdSchema.parse("cycle");
  const estimate = EstimateSchema.parse(3);
  const dueDate = IsoDateSchema.parse("2027-01-15");

  await persistIssueChange(writer, issue, {
    ...issue,
    stateId: state,
    priority: 2,
    estimate,
    dueDate,
    cycleId: cycle,
    parent: { id: B, identifier: IssueIdentifierSchema.parse("A-2") },
  });
  await persistIssueChange(
    writer,
    { ...issue, parent: { id: B, identifier: IssueIdentifierSchema.parse("A-2") } },
    issue,
  );

  expect(calls).toEqual([
    [
      "updateIssue",
      A,
      { stateId: state, priority: 2, estimate, dueDate, cycleId: cycle, parentId: B },
    ],
    ["updateIssue", A, { parentId: null }],
  ]);
});

test("moving to another project also sends the milestone; a milestone change alone sends just it", async () => {
  const { calls, writer } = recordingWriter();
  const project = ProjectIdSchema.parse("project");
  const milestone = MilestoneIdSchema.parse("milestone");

  await persistIssueChange(writer, issue, { ...issue, projectId: project });
  await persistIssueChange(writer, issue, { ...issue, milestoneId: milestone });

  expect(calls).toEqual([
    ["updateIssue", A, { projectId: project, projectMilestoneId: null }],
    ["updateIssue", A, { projectMilestoneId: milestone }],
  ]);
});

test("added and removed blocks become relation writes", async () => {
  const { calls, writer } = recordingWriter();

  await persistIssueChange(writer, issue, {
    ...issue,
    blocks: [{ relationId: NEW, blockedId: B }],
  });

  expect(calls).toEqual([
    ["createBlocksRelation", { id: NEW, blockerId: A, blockedId: B }],
    ["deleteRelation", OLD],
  ]);
});

function rateLimited(retryAfterMs: number | null) {
  return new LinearRequestError("Rate limited", {
    unauthorized: false,
    rateLimited: true,
    retryAfterMs,
  });
}

test("retries a rate-limited query once, after Retry-After", () => {
  expect(shouldRetry(0, rateLimited(20_000))).toBe(true);
  expect(retryDelay(0, rateLimited(20_000))).toBe(20_000);
  expect(shouldRetry(1, rateLimited(20_000))).toBe(false);
});

test("does not retry a rate-limited query without Retry-After or with a long wait", () => {
  expect(shouldRetry(0, rateLimited(null))).toBe(false);
  expect(shouldRetry(0, rateLimited(3_600_000))).toBe(false);
});

test("does not retry an unauthorized query", () => {
  const unauthorized = new LinearRequestError("Unauthorized", {
    unauthorized: true,
    rateLimited: false,
    retryAfterMs: null,
  });
  expect(shouldRetry(0, unauthorized)).toBe(false);
});

test("says when a rate limit lifts", () => {
  const now = new Date(2026, 0, 1, 14, 0, 0);
  const until = new Date(2026, 0, 1, 14, 12, 0).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  expect(loadErrorTitle(rateLimited(720_000), now)).toBe(
    `Rate limited by Linear until ${until} (in 12 min)`,
  );
  expect(loadErrorTitle(rateLimited(5_000), now)).toContain("(in 1 min)");
});

test("says a rate limit without Retry-After lifts later", () => {
  expect(loadErrorTitle(rateLimited(null))).toBe(
    "Rate limited by Linear. Try again in a few minutes.",
  );
});

test("shows other load errors as is", () => {
  expect(loadErrorTitle(new Error("Linear responded 500"))).toBe(
    "Couldn’t load from Linear: Linear responded 500",
  );
});
