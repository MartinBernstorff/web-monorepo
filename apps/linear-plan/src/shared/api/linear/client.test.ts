import { expect, test } from "vitest";

import { LinearRequestError, createLinearClient } from "./client.ts";
import { LinearApiKeySchema, ProjectIdSchema } from "./schemas.ts";

const API_KEY = LinearApiKeySchema.parse("lin_api_test");
const PROJECT = ProjectIdSchema.parse("project");

function rawIssue(id: string) {
  return {
    id,
    identifier: `T-${id}`,
    title: id,
    description: null,
    url: `https://linear.app/x/issue/T-${id}`,
    state: { id: "todo", type: "unstarted", name: "Todo", color: "#000" },
    priority: 0,
    assignee: null,
    team: { id: "team" },
    labels: { nodes: [] },
    projectMilestone: null,
    project: { id: PROJECT, name: "Project" },
  };
}

function fakeFetch(respond: (query: string, variables: Record<string, unknown>) => unknown) {
  const requests: { query: string; variables: Record<string, unknown> }[] = [];
  const fetchImpl: typeof fetch = async (_input, init) => {
    const body: unknown = JSON.parse(String(init?.body));
    const query = String(Reflect.get(Object(body), "query"));
    const variables: Record<string, unknown> = Object(Reflect.get(Object(body), "variables"));
    requests.push({ query, variables });
    return new Response(JSON.stringify(respond(query, variables)));
  };
  return { requests, fetchImpl };
}

test("fetches blocking issues outside the project in one batch", async () => {
  const { requests, fetchImpl } = fakeFetch((query) =>
    query.includes("IssuesById")
      ? {
          data: {
            issues: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [rawIssue("outside-blocker"), rawIssue("outside-blocked")],
            },
          },
        }
      : {
          data: {
            project: {
              issues: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    ...rawIssue("a"),
                    relations: {
                      nodes: [
                        { id: "r1", type: "blocks", relatedIssue: { id: "b" } },
                        { id: "r2", type: "blocks", relatedIssue: { id: "outside-blocked" } },
                        { id: "r3", type: "related", relatedIssue: { id: "unrelated" } },
                      ],
                    },
                    inverseRelations: {
                      nodes: [{ id: "r4", type: "blocks", issue: { id: "outside-blocker" } }],
                    },
                  },
                  {
                    ...rawIssue("b"),
                    relations: { nodes: [] },
                    inverseRelations: {
                      nodes: [{ id: "r1", type: "blocks", issue: { id: "a" } }],
                    },
                  },
                ],
              },
            },
          },
        },
  );

  const issues = await createLinearClient(API_KEY, fetchImpl).projectIssues(PROJECT);

  expect(requests[1]?.variables["ids"]).toEqual(["outside-blocked", "outside-blocker"]);
  expect(
    Object.fromEntries(
      issues.map((issue) => [issue.id, issue.blocks.map((block) => block.blockedId)]),
    ),
  ).toEqual({
    a: ["b", "outside-blocked"],
    b: [],
    "outside-blocker": ["a"],
    "outside-blocked": [],
  });
});

test("skips the batch request when no blocking issue is outside the project", async () => {
  const { requests, fetchImpl } = fakeFetch(() => ({
    data: {
      project: {
        issues: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [{ ...rawIssue("a"), relations: { nodes: [] }, inverseRelations: { nodes: [] } }],
        },
      },
    },
  }));

  await createLinearClient(API_KEY, fetchImpl).projectIssues(PROJECT);

  expect(requests).toHaveLength(1);
});

test("flags rate-limit errors", async () => {
  const { fetchImpl } = fakeFetch(() => ({
    errors: [{ message: "Rate limit exceeded", extensions: { code: "RATELIMITED" } }],
  }));

  const error = await createLinearClient(API_KEY, fetchImpl)
    .viewerId()
    .catch((caught: unknown) => caught);

  expect(error).toBeInstanceOf(LinearRequestError);
  expect(error instanceof LinearRequestError && error.rateLimited).toBe(true);
});
