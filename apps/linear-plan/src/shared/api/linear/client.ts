import { IsoDateSchema } from "@web-monorepo/ui-lib";
import type { IsoDate } from "@web-monorepo/ui-lib";
import { z } from "zod";

import {
  CycleIdSchema,
  EstimateSchema,
  EstimationTypeSchema,
  IssueIdSchema,
  IssueIdentifierSchema,
  LabelIdSchema,
  LabelSchema,
  MilestoneIdSchema,
  MilestoneSchema,
  ProjectIdSchema,
  PrioritySchema,
  ProjectSchema,
  RelationIdSchema,
  StateIdSchema,
  StateNameSchema,
  StateTypeSchema,
  TeamIdSchema,
  UserIdSchema,
  UserSchema,
  WorkflowStateSchema,
} from "./schemas.ts";
import type {
  CycleId,
  Estimate,
  Issue,
  IssueId,
  LabelId,
  LinearApiKey,
  MilestoneId,
  Priority,
  ProjectId,
  RelationId,
  StateId,
  TeamId,
  UserId,
} from "./schemas.ts";

const LINEAR_GRAPHQL_URL = "https://api.linear.app/graphql";

export class LinearRequestError extends Error {
  readonly unauthorized: boolean;
  readonly rateLimited: boolean;
  readonly retryAfterMs: number | null;

  constructor(
    message: string,
    reason: { unauthorized: boolean; rateLimited: boolean; retryAfterMs: number | null },
  ) {
    super(message);
    this.name = "LinearRequestError";
    this.unauthorized = reason.unauthorized;
    this.rateLimited = reason.rateLimited;
    this.retryAfterMs = reason.retryAfterMs;
  }
}

const ErrorsSchema = z.object({
  errors: z
    .array(
      z.object({
        message: z.string(),
        extensions: z.object({ code: z.string().optional() }).optional(),
      }),
    )
    .min(1),
});

const PageInfoSchema = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() });

function connection<Item extends z.ZodType>(item: Item) {
  return z.object({ pageInfo: PageInfoSchema, nodes: z.array(item) });
}

const RawIssueFieldsSchema = z.object({
  id: IssueIdSchema,
  identifier: IssueIdentifierSchema,
  title: z.string(),
  description: z.string().nullable(),
  url: z.url(),
  state: z.object({
    id: StateIdSchema,
    type: StateTypeSchema,
    name: StateNameSchema,
    color: z.string(),
  }),
  priority: PrioritySchema,
  estimate: EstimateSchema.nullable(),
  dueDate: IsoDateSchema.nullable(),
  cycle: z
    .object({ id: CycleIdSchema, number: z.number(), name: z.string().nullable() })
    .nullable(),
  parent: z.object({ id: IssueIdSchema, identifier: IssueIdentifierSchema }).nullable(),
  assignee: z.object({ id: UserIdSchema }).nullable(),
  team: z.object({ id: TeamIdSchema }),
  labels: z.object({ nodes: z.array(z.object({ id: LabelIdSchema })) }),
  projectMilestone: z.object({ id: MilestoneIdSchema, name: z.string() }).nullable(),
  project: z.object({ id: ProjectIdSchema, name: z.string() }).nullable(),
});
type RawIssueFields = z.infer<typeof RawIssueFieldsSchema>;

const RawProjectIssueSchema = RawIssueFieldsSchema.extend({
  relations: z.object({
    nodes: z.array(
      z.object({
        id: RelationIdSchema,
        type: z.string(),
        relatedIssue: z.object({ id: IssueIdSchema }).nullable(),
      }),
    ),
  }),
  inverseRelations: z.object({
    nodes: z.array(
      z.object({
        id: RelationIdSchema,
        type: z.string(),
        issue: z.object({ id: IssueIdSchema }).nullable(),
      }),
    ),
  }),
});
type RawProjectIssue = z.infer<typeof RawProjectIssueSchema>;

const ISSUE_FIELDS = `
fragment IssueFields on Issue {
  id identifier title description url
  state { id type name color }
  priority estimate dueDate
  cycle { id number name }
  parent { id identifier }
  assignee { id }
  team { id }
  labels(first: 20) { nodes { id } }
  projectMilestone { id name }
  project { id name }
}`;

const PROJECT_ISSUES_QUERY = `${ISSUE_FIELDS}
query ProjectIssues($projectId: String!, $after: String) {
  project(id: $projectId) {
    issues(first: 50, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        ...IssueFields
        relations(first: 20) { nodes { id type relatedIssue { id } } }
        inverseRelations(first: 20) { nodes { id type issue { id } } }
      }
    }
  }
}`;

const ISSUES_BY_ID_QUERY = `${ISSUE_FIELDS}
query IssuesById($ids: [ID!]!, $after: String) {
  issues(first: 100, after: $after, filter: { id: { in: $ids } }) {
    pageInfo { hasNextPage endCursor }
    nodes { ...IssueFields }
  }
}`;

const BLOCKS = "blocks";
const RATE_LIMITED = "RATELIMITED";

export function cycleName(cycle: { number: number; name: string | null }) {
  return cycle.name ?? `Cycle ${cycle.number}`;
}

function field(data: unknown, ...path: string[]) {
  return path.reduce<unknown>(
    (value, key) =>
      typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined,
    data,
  );
}

function blockingNeighbourIds(pages: readonly RawProjectIssue[]): IssueId[] {
  const inProject = new Set(pages.map((raw) => raw.id));
  const neighbours = pages.flatMap((raw) => [
    ...raw.relations.nodes.flatMap((relation) =>
      relation.type === BLOCKS && relation.relatedIssue !== null ? [relation.relatedIssue.id] : [],
    ),
    ...raw.inverseRelations.nodes.flatMap((relation) =>
      relation.type === BLOCKS && relation.issue !== null ? [relation.issue.id] : [],
    ),
  ]);
  return [...new Set(neighbours)].filter((id) => !inProject.has(id));
}

export function issuesFromProjectPages(
  pages: readonly RawProjectIssue[],
  neighbours: readonly RawIssueFields[],
): Issue[] {
  const issues = new Map<IssueId, Issue>();
  const add = (raw: RawIssueFields) => {
    if (!issues.has(raw.id)) {
      issues.set(raw.id, {
        id: raw.id,
        identifier: raw.identifier,
        title: raw.title,
        description: raw.description,
        url: raw.url,
        stateId: raw.state.id,
        stateType: raw.state.type,
        stateName: raw.state.name,
        stateColor: raw.state.color,
        priority: raw.priority,
        estimate: raw.estimate,
        dueDate: raw.dueDate,
        cycleId: raw.cycle?.id ?? null,
        cycleName: raw.cycle === null ? null : cycleName(raw.cycle),
        parent: raw.parent,
        assigneeId: raw.assignee?.id ?? null,
        teamId: raw.team.id,
        labelIds: raw.labels.nodes.map((label) => label.id),
        milestoneId: raw.projectMilestone?.id ?? null,
        milestoneName: raw.projectMilestone?.name ?? null,
        projectId: raw.project?.id ?? null,
        projectName: raw.project?.name ?? null,
        blocks: [],
      });
    }
  };
  const addBlock = (blockerId: IssueId, relationId: RelationId, blockedId: IssueId) => {
    const blocker = issues.get(blockerId);
    if (blocker !== undefined && !blocker.blocks.some((block) => block.relationId === relationId)) {
      blocker.blocks.push({ relationId, blockedId });
    }
  };
  for (const raw of [...pages, ...neighbours]) {
    add(raw);
  }
  for (const raw of pages) {
    for (const relation of raw.relations.nodes) {
      if (
        relation.type === BLOCKS &&
        relation.relatedIssue !== null &&
        issues.has(relation.relatedIssue.id)
      ) {
        addBlock(raw.id, relation.id, relation.relatedIssue.id);
      }
    }
    for (const relation of raw.inverseRelations.nodes) {
      if (relation.type === BLOCKS && relation.issue !== null) {
        addBlock(relation.issue.id, relation.id, raw.id);
      }
    }
  }
  return [...issues.values()];
}

export function retryAfterMs(header: string | null, now: number): number | null {
  if (header === null || header.trim() === "") {
    return null;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

export function createLinearClient(
  apiKey: LinearApiKey,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
) {
  let blockedUntil = 0;

  async function request<Data extends z.ZodType>(
    query: string,
    variables: Record<string, unknown>,
    schema: Data,
  ): Promise<z.output<Data>> {
    const waitMs = blockedUntil - now();
    if (waitMs > 0) {
      throw new LinearRequestError("Rate limited by Linear", {
        unauthorized: false,
        rateLimited: true,
        retryAfterMs: waitMs,
      });
    }
    const response = await fetchImpl(LINEAR_GRAPHQL_URL, {
      method: "POST",
      headers: { Authorization: apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    const body: unknown = await response.json().catch(() => null);
    const errors = ErrorsSchema.safeParse(body);
    if (!response.ok || errors.success) {
      const message = errors.success
        ? errors.data.errors.map((error) => error.message).join("; ")
        : `Linear responded ${response.status}`;
      const rateLimited =
        response.status === 429 ||
        (errors.success &&
          errors.data.errors.some((error) => error.extensions?.code === RATE_LIMITED));
      const retryAfter = rateLimited
        ? retryAfterMs(response.headers.get("Retry-After"), now())
        : null;
      if (retryAfter !== null) {
        blockedUntil = now() + retryAfter;
      }
      throw new LinearRequestError(message, {
        unauthorized: response.status === 401,
        rateLimited,
        retryAfterMs: retryAfter,
      });
    }
    return schema.parse(z.object({ data: z.unknown() }).parse(body).data);
  }

  async function paginate<Item extends z.ZodType>(
    query: string,
    variables: Record<string, unknown>,
    pick: (data: unknown) => unknown,
    item: Item,
    after: string | null = null,
  ): Promise<z.output<Item>[]> {
    const page = connection(item).parse(
      pick(await request(query, { ...variables, after }, z.unknown())),
    );
    const next = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    const rest = next === null ? [] : await paginate(query, variables, pick, item, next);
    return [...page.nodes, ...rest];
  }

  return {
    async viewerId(): Promise<UserId> {
      const data = await request(
        "query Viewer { viewer { id } }",
        {},
        z.object({ viewer: z.object({ id: UserIdSchema }) }),
      );
      return data.viewer.id;
    },

    projects() {
      return paginate(
        `query Projects($after: String) {
          projects(first: 100, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes { id name updatedAt }
          }
        }`,
        {},
        (data) => field(data, "projects"),
        ProjectSchema,
      );
    },

    async projectIssues(projectId: ProjectId) {
      const pages = await paginate(
        PROJECT_ISSUES_QUERY,
        { projectId },
        (data) => field(data, "project", "issues"),
        RawProjectIssueSchema,
      );
      const ids = blockingNeighbourIds(pages);
      const neighbours =
        ids.length === 0
          ? []
          : await paginate(
              ISSUES_BY_ID_QUERY,
              { ids },
              (data) => field(data, "issues"),
              RawIssueFieldsSchema,
            );
      return issuesFromProjectPages(pages, neighbours);
    },

    milestones(projectId: ProjectId) {
      return paginate(
        `query Milestones($projectId: String!, $after: String) {
          project(id: $projectId) {
            projectMilestones(first: 100, after: $after) {
              pageInfo { hasNextPage endCursor }
              nodes { id name sortOrder }
            }
          }
        }`,
        { projectId },
        (data) => field(data, "project", "projectMilestones"),
        MilestoneSchema,
      );
    },

    async labels() {
      const raw = await paginate(
        `query Labels($after: String) {
          issueLabels(first: 250, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes { id name color isGroup team { id } }
          }
        }`,
        {},
        (data) => field(data, "issueLabels"),
        LabelSchema.omit({ teamId: true }).extend({
          isGroup: z.boolean(),
          team: z.object({ id: TeamIdSchema }).nullable(),
        }),
      );
      return raw
        .filter((label) => !label.isGroup)
        .map((label) => ({
          id: label.id,
          name: label.name,
          color: label.color,
          teamId: label.team?.id ?? null,
        }));
    },

    async workflowStates() {
      const raw = await paginate(
        `query WorkflowStates($after: String) {
          workflowStates(first: 250, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes { id name type color position team { id } }
          }
        }`,
        {},
        (data) => field(data, "workflowStates"),
        WorkflowStateSchema.omit({ teamId: true }).extend({
          team: z.object({ id: TeamIdSchema }),
        }),
      );
      return raw.map((state) => ({
        id: state.id,
        name: state.name,
        type: state.type,
        color: state.color,
        position: state.position,
        teamId: state.team.id,
      }));
    },

    users() {
      return paginate(
        `query Users($after: String) {
          users(first: 250, after: $after, filter: { active: { eq: true } }) {
            pageInfo { hasNextPage endCursor }
            nodes { id name displayName }
          }
        }`,
        {},
        (data) => field(data, "users"),
        UserSchema,
      );
    },

    async teams() {
      const raw = await paginate(
        `query Teams($after: String) {
          teams(first: 100, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes {
              id name issueEstimationType issueEstimationAllowZero issueEstimationExtended
              defaultIssueState { id }
            }
          }
        }`,
        {},
        (data) => field(data, "teams"),
        z.object({
          id: TeamIdSchema,
          name: z.string(),
          issueEstimationType: EstimationTypeSchema,
          issueEstimationAllowZero: z.boolean(),
          issueEstimationExtended: z.boolean(),
          defaultIssueState: z.object({ id: StateIdSchema }).nullable(),
        }),
      );
      return raw.map((team) => ({
        id: team.id,
        name: team.name,
        estimationType: team.issueEstimationType,
        estimationAllowZero: team.issueEstimationAllowZero,
        estimationExtended: team.issueEstimationExtended,
        defaultStateId: team.defaultIssueState?.id ?? null,
      }));
    },

    async cycles() {
      const raw = await paginate(
        `query Cycles($after: String) {
          cycles(first: 250, after: $after, filter: { isPast: { eq: false } }) {
            pageInfo { hasNextPage endCursor }
            nodes { id number name startsAt team { id } }
          }
        }`,
        {},
        (data) => field(data, "cycles"),
        z.object({
          id: CycleIdSchema,
          number: z.number(),
          name: z.string().nullable(),
          startsAt: z.iso.datetime(),
          team: z.object({ id: TeamIdSchema }),
        }),
      );
      return raw.map((cycle) => ({
        id: cycle.id,
        name: cycleName(cycle),
        startsAt: cycle.startsAt,
        teamId: cycle.team.id,
      }));
    },

    async updateIssue(
      id: IssueId,
      input: {
        title?: string;
        description?: string | null;
        stateId?: StateId;
        priority?: Priority;
        estimate?: Estimate | null;
        dueDate?: IsoDate | null;
        cycleId?: CycleId | null;
        parentId?: IssueId | null;
        assigneeId?: UserId | null;
        labelIds?: readonly LabelId[];
        projectId?: ProjectId | null;
        projectMilestoneId?: MilestoneId | null;
      },
    ) {
      await request(
        `mutation UpdateIssue($id: String!, $input: IssueUpdateInput!) {
          issueUpdate(id: $id, input: $input) { success }
        }`,
        { id, input },
        z.unknown(),
      );
    },

    async createIssue(input: {
      id: IssueId;
      teamId: TeamId;
      title: string;
      description: string | null;
      stateId?: StateId;
      priority: Priority;
      estimate: Estimate | null;
      dueDate: IsoDate | null;
      cycleId: CycleId | null;
      parentId: IssueId | null;
      assigneeId: UserId | null;
      labelIds: readonly LabelId[];
      projectId: ProjectId | null;
      projectMilestoneId: MilestoneId | null;
    }) {
      await request(
        `mutation CreateIssue($input: IssueCreateInput!) {
          issueCreate(input: $input) { success }
        }`,
        { input },
        z.unknown(),
      );
    },

    async deleteIssue(id: IssueId) {
      await request(
        `mutation DeleteIssue($id: String!) { issueDelete(id: $id) { success } }`,
        { id },
        z.unknown(),
      );
    },

    async createBlocksRelation(relation: {
      id: RelationId;
      blockerId: IssueId;
      blockedId: IssueId;
    }) {
      await request(
        `mutation CreateRelation($input: IssueRelationCreateInput!) {
          issueRelationCreate(input: $input) { success }
        }`,
        {
          input: {
            id: relation.id,
            issueId: relation.blockerId,
            relatedIssueId: relation.blockedId,
            type: BLOCKS,
          },
        },
        z.unknown(),
      );
    },

    async deleteRelation(id: RelationId) {
      await request(
        `mutation DeleteRelation($id: String!) { issueRelationDelete(id: $id) { success } }`,
        { id },
        z.unknown(),
      );
    },
  };
}

export type LinearClient = ReturnType<typeof createLinearClient>;
