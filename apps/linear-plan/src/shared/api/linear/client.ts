import { z } from "zod";

import {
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

  constructor(message: string, unauthorized: boolean) {
    super(message);
    this.name = "LinearRequestError";
    this.unauthorized = unauthorized;
  }
}

const ErrorsSchema = z.object({
  errors: z.array(z.object({ message: z.string() })).min(1),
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
  assignee: z.object({ id: UserIdSchema }).nullable(),
  team: z.object({ id: TeamIdSchema }),
  labels: z.object({ nodes: z.array(z.object({ id: LabelIdSchema })) }),
  projectMilestone: z.object({ id: MilestoneIdSchema }).nullable(),
  project: z.object({ id: ProjectIdSchema, name: z.string() }).nullable(),
});
type RawIssueFields = z.infer<typeof RawIssueFieldsSchema>;

const RawProjectIssueSchema = RawIssueFieldsSchema.extend({
  relations: z.object({
    nodes: z.array(
      z.object({
        id: RelationIdSchema,
        type: z.string(),
        relatedIssue: RawIssueFieldsSchema.nullable(),
      }),
    ),
  }),
  inverseRelations: z.object({
    nodes: z.array(
      z.object({ id: RelationIdSchema, type: z.string(), issue: RawIssueFieldsSchema.nullable() }),
    ),
  }),
});
type RawProjectIssue = z.infer<typeof RawProjectIssueSchema>;

const ISSUE_FIELDS = `
fragment IssueFields on Issue {
  id identifier title description url
  state { id type name color }
  priority
  assignee { id }
  team { id }
  labels(first: 20) { nodes { id } }
  projectMilestone { id }
  project { id name }
}`;

const PROJECT_ISSUES_QUERY = `${ISSUE_FIELDS}
query ProjectIssues($projectId: String!, $after: String) {
  project(id: $projectId) {
    issues(first: 25, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        ...IssueFields
        relations(first: 20) { nodes { id type relatedIssue { ...IssueFields } } }
        inverseRelations(first: 20) { nodes { id type issue { ...IssueFields } } }
      }
    }
  }
}`;

const BLOCKS = "blocks";

function field(data: unknown, ...path: string[]) {
  return path.reduce<unknown>(
    (value, key) =>
      typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined,
    data,
  );
}

export function issuesFromProjectPages(pages: readonly RawProjectIssue[]): Issue[] {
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
        assigneeId: raw.assignee?.id ?? null,
        teamId: raw.team.id,
        labelIds: raw.labels.nodes.map((label) => label.id),
        milestoneId: raw.projectMilestone?.id ?? null,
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
  for (const raw of pages) {
    add(raw);
  }
  for (const raw of pages) {
    for (const relation of raw.relations.nodes) {
      if (relation.type === BLOCKS && relation.relatedIssue !== null) {
        add(relation.relatedIssue);
        addBlock(raw.id, relation.id, relation.relatedIssue.id);
      }
    }
    for (const relation of raw.inverseRelations.nodes) {
      if (relation.type === BLOCKS && relation.issue !== null) {
        add(relation.issue);
        addBlock(relation.issue.id, relation.id, raw.id);
      }
    }
  }
  return [...issues.values()];
}

export function createLinearClient(apiKey: LinearApiKey, fetchImpl: typeof fetch = fetch) {
  async function request<Data extends z.ZodType>(
    query: string,
    variables: Record<string, unknown>,
    schema: Data,
  ): Promise<z.output<Data>> {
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
      throw new LinearRequestError(message, response.status === 401);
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
      return issuesFromProjectPages(pages);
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

    async updateIssue(
      id: IssueId,
      input: {
        title?: string;
        description?: string | null;
        assigneeId?: UserId | null;
        stateId?: StateId;
        priority?: Priority;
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
