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
import type { Issue } from "../../../shared/api/index.ts";
import { persistIssueChange } from "./collections.ts";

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
  assigneeId: null,
  teamId: TeamIdSchema.parse("team"),
  labelIds: [],
  milestoneId: null,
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
