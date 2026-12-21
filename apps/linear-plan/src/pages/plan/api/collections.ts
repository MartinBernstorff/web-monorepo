import { QueryCache, QueryClient } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { createCollection, createOptimisticAction } from "@tanstack/react-db";
import { showActionToast } from "@web-monorepo/ui-lib";

import { LinearRequestError } from "../../../shared/api/index.ts";
import type {
  Issue,
  LinearClient,
  ProjectId,
  RelationId,
  StateId,
} from "../../../shared/api/index.ts";

const ISSUE_REFRESH_INTERVAL_MS = 120_000;
const STALE_TIME_MS = 300_000;
const MAX_RETRIES = 2;

const MAX_RATE_LIMIT_WAIT_MS = 300_000;

export function shouldRetry(failureCount: number, error: Error) {
  if (error instanceof LinearRequestError && error.unauthorized) {
    return false;
  }
  if (error instanceof LinearRequestError && error.rateLimited) {
    return (
      failureCount < 1 &&
      error.retryAfterMs !== null &&
      error.retryAfterMs <= MAX_RATE_LIMIT_WAIT_MS
    );
  }
  return failureCount < MAX_RETRIES;
}

export function retryDelay(failureCount: number, error: Error) {
  if (error instanceof LinearRequestError && error.retryAfterMs !== null) {
    return error.retryAfterMs;
  }
  return Math.min(1000 * 2 ** failureCount, 30_000);
}

export function loadErrorTitle(error: Error, now: Date = new Date()) {
  if (!(error instanceof LinearRequestError) || !error.rateLimited) {
    return `Couldn’t load from Linear: ${error.message}`;
  }
  if (error.retryAfterMs === null) {
    return "Rate limited by Linear. Try again in a few minutes.";
  }
  const until = new Date(now.getTime() + error.retryAfterMs);
  const time = until.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const minutes = Math.max(1, Math.ceil(error.retryAfterMs / 60_000));
  return `Rate limited by Linear until ${time} (in ${minutes} min)`;
}

type IssueWriter = Pick<LinearClient, "updateIssue" | "createBlocksRelation" | "deleteRelation">;

function issueUpdateInput(before: Issue, after: Issue) {
  const sameLabels =
    before.labelIds.length === after.labelIds.length &&
    before.labelIds.every((id) => after.labelIds.includes(id));
  const sameProject = before.projectId === after.projectId;
  return {
    ...(before.title === after.title ? {} : { title: after.title }),
    ...(before.description === after.description ? {} : { description: after.description }),
    ...(before.stateId === after.stateId ? {} : { stateId: after.stateId }),
    ...(before.priority === after.priority ? {} : { priority: after.priority }),
    ...(before.estimate === after.estimate ? {} : { estimate: after.estimate }),
    ...(before.dueDate === after.dueDate ? {} : { dueDate: after.dueDate }),
    ...(before.cycleId === after.cycleId ? {} : { cycleId: after.cycleId }),
    ...(before.parent?.id === after.parent?.id ? {} : { parentId: after.parent?.id ?? null }),
    ...(before.assigneeId === after.assigneeId ? {} : { assigneeId: after.assigneeId }),
    ...(sameLabels ? {} : { labelIds: after.labelIds }),
    ...(sameProject ? {} : { projectId: after.projectId }),
    ...(sameProject && before.milestoneId === after.milestoneId
      ? {}
      : { projectMilestoneId: after.milestoneId }),
  };
}

export async function persistIssueChange(client: IssueWriter, before: Issue, after: Issue) {
  const input = issueUpdateInput(before, after);
  if (Object.keys(input).length > 0) {
    await client.updateIssue(after.id, input);
  }
  const beforeIds = new Set(before.blocks.map((block) => block.relationId));
  const afterIds = new Set(after.blocks.map((block) => block.relationId));
  await Promise.all([
    ...after.blocks
      .filter((block) => !beforeIds.has(block.relationId))
      .map((block) =>
        client.createBlocksRelation({
          id: block.relationId,
          blockerId: after.id,
          blockedId: block.blockedId,
        }),
      ),
    ...before.blocks
      .filter((block) => !afterIds.has(block.relationId))
      .map((block) => client.deleteRelation(block.relationId)),
  ]);
}

export type NewIssue = {
  issue: Issue;
  stateId: StateId | null;
  blockedBy: { issueId: Issue["id"]; relationId: RelationId } | null;
};

function createProjectCollections(
  client: LinearClient,
  queryClient: QueryClient,
  projectId: ProjectId,
) {
  const issues = createCollection(
    queryCollectionOptions({
      id: `issues:${projectId}`,
      queryKey: ["issues", projectId],
      queryFn: () => client.projectIssues(projectId),
      queryClient,
      getKey: (issue) => issue.id,
      refetchInterval: ISSUE_REFRESH_INTERVAL_MS,
      onUpdate: async ({ transaction }) => {
        await Promise.all(
          transaction.mutations.map((mutation) =>
            persistIssueChange(client, mutation.original, mutation.modified),
          ),
        );
        await issues.utils.writeUpdate(transaction.mutations.map((mutation) => mutation.modified));
      },
      onDelete: async ({ transaction }) => {
        await Promise.all(
          transaction.mutations.map((mutation) => client.deleteIssue(mutation.original.id)),
        );
        await issues.utils.writeDelete(transaction.mutations.map((mutation) => mutation.key));
      },
    }),
  );
  const createIssue = createOptimisticAction<NewIssue>({
    onMutate: ({ issue, blockedBy }) => {
      issues.insert(issue);
      if (blockedBy !== null) {
        issues.update(blockedBy.issueId, (draft) => {
          draft.blocks.push({ relationId: blockedBy.relationId, blockedId: issue.id });
        });
      }
    },
    mutationFn: async ({ issue, stateId, blockedBy }) => {
      await client.createIssue({
        id: issue.id,
        teamId: issue.teamId,
        title: issue.title,
        description: issue.description,
        ...(stateId === null ? {} : { stateId }),
        priority: issue.priority,
        estimate: issue.estimate,
        dueDate: issue.dueDate,
        cycleId: issue.cycleId,
        parentId: issue.parent?.id ?? null,
        assigneeId: issue.assigneeId,
        labelIds: issue.labelIds,
        projectId: issue.projectId,
        projectMilestoneId: issue.milestoneId,
      });
      await Promise.all([
        ...issue.blocks.map((block) =>
          client.createBlocksRelation({
            id: block.relationId,
            blockerId: issue.id,
            blockedId: block.blockedId,
          }),
        ),
        ...(blockedBy === null
          ? []
          : [
              client.createBlocksRelation({
                id: blockedBy.relationId,
                blockerId: blockedBy.issueId,
                blockedId: issue.id,
              }),
            ]),
      ]);
      await issues.utils.refetch();
    },
  });
  const milestones = createCollection(
    queryCollectionOptions({
      id: `milestones:${projectId}`,
      queryKey: ["milestones", projectId],
      queryFn: () => client.milestones(projectId),
      queryClient,
      getKey: (milestone) => milestone.id,
    }),
  );
  return { issues, milestones, createIssue };
}

export type ProjectCollections = ReturnType<typeof createProjectCollections>;

export function createPlanCollections(client: LinearClient) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { staleTime: STALE_TIME_MS, retry: shouldRetry, retryDelay },
    },
    queryCache: new QueryCache({
      onError: (error) => {
        showActionToast({ title: loadErrorTitle(error) });
      },
    }),
  });
  const byProject = new Map<ProjectId, ProjectCollections>();
  return {
    client,
    projects: createCollection(
      queryCollectionOptions({
        id: "projects",
        queryKey: ["projects"],
        queryFn: () => client.projects(),
        queryClient,
        getKey: (project) => project.id,
      }),
    ),
    labels: createCollection(
      queryCollectionOptions({
        id: "labels",
        queryKey: ["labels"],
        queryFn: () => client.labels(),
        queryClient,
        getKey: (label) => label.id,
      }),
    ),
    states: createCollection(
      queryCollectionOptions({
        id: "states",
        queryKey: ["states"],
        queryFn: () => client.workflowStates(),
        queryClient,
        getKey: (state) => state.id,
      }),
    ),
    users: createCollection(
      queryCollectionOptions({
        id: "users",
        queryKey: ["users"],
        queryFn: () => client.users(),
        queryClient,
        getKey: (user) => user.id,
      }),
    ),
    teams: createCollection(
      queryCollectionOptions({
        id: "teams",
        queryKey: ["teams"],
        queryFn: () => client.teams(),
        queryClient,
        getKey: (team) => team.id,
      }),
    ),
    cycles: createCollection(
      queryCollectionOptions({
        id: "cycles",
        queryKey: ["cycles"],
        queryFn: () => client.cycles(),
        queryClient,
        getKey: (cycle) => cycle.id,
      }),
    ),
    viewer: createCollection(
      queryCollectionOptions({
        id: "viewer",
        queryKey: ["viewer"],
        queryFn: async () => [{ id: await client.viewerId() }],
        queryClient,
        getKey: (viewer) => viewer.id,
      }),
    ),
    forProject(projectId: ProjectId) {
      const existing = byProject.get(projectId);
      if (existing !== undefined) {
        return existing;
      }
      const created = createProjectCollections(client, queryClient, projectId);
      byProject.set(projectId, created);
      return created;
    },
  };
}

export type PlanCollections = ReturnType<typeof createPlanCollections>;
