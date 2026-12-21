import { expect, test } from "vitest";
import { z } from "zod";

import { LinearRequestError, createLinearClient, retryAfterMs } from "./client.ts";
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
    estimate: null,
    dueDate: null,
    cycle: null,
    parent: null,
    assignee: null,
    team: { id: "team" },
    labels: { nodes: [] },
    projectMilestone: null,
    project: { id: PROJECT, name: "Project" },
  };
}

const RequestSchema = z.object({
  query: z.string(),
  variables: z.record(z.string(), z.unknown()),
});

function fakeFetch(responses: unknown[], init: ResponseInit = {}) {
  const requests: z.infer<typeof RequestSchema>[] = [];
  const fetchImpl: typeof fetch = (_input, request) => {
    requests.push(RequestSchema.parse(JSON.parse(String(request?.body))));
    return Promise.resolve(new Response(JSON.stringify(responses[requests.length - 1]), init));
  };
  return { requests, fetchImpl };
}

test("fetches blocking issues outside the project in one batch", async () => {
  const { requests, fetchImpl } = fakeFetch([
    {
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
    {
      data: {
        issues: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [rawIssue("outside-blocker"), rawIssue("outside-blocked")],
        },
      },
    },
  ]);

  const issues = await createLinearClient(API_KEY, fetchImpl).projectIssues(PROJECT);

  expect(requests[1]?.query).toContain("IssuesById");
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
  const { requests, fetchImpl } = fakeFetch([
    {
      data: {
        project: {
          issues: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [
              { ...rawIssue("a"), relations: { nodes: [] }, inverseRelations: { nodes: [] } },
            ],
          },
        },
      },
    },
  ]);

  await createLinearClient(API_KEY, fetchImpl).projectIssues(PROJECT);

  expect(requests).toHaveLength(1);
});

test("flags rate-limit errors", async () => {
  const { fetchImpl } = fakeFetch([
    { errors: [{ message: "Rate limit exceeded", extensions: { code: "RATELIMITED" } }] },
  ]);

  const viewer = createLinearClient(API_KEY, fetchImpl).viewerId();

  await expect(viewer).rejects.toBeInstanceOf(LinearRequestError);
  await expect(viewer).rejects.toMatchObject({ rateLimited: true });
});

test.each([
  { header: null, expected: null },
  { header: "", expected: null },
  { header: "30", expected: 30_000 },
  { header: "Thu, 01 Jan 1970 00:01:00 GMT", expected: 50_000 },
  { header: "Thu, 01 Jan 1970 00:00:00 GMT", expected: 0 },
  { header: "soon", expected: null },
])("reads Retry-After $header as $expected ms", ({ header, expected }) => {
  expect(retryAfterMs(header, 10_000)).toBe(expected);
});

test("holds back requests until Retry-After has passed", async () => {
  let clock = 0;
  const { requests, fetchImpl } = fakeFetch(
    [{ errors: [{ message: "Rate limit exceeded" }] }, { data: { viewer: { id: "me" } } }],
    { status: 429, headers: { "Retry-After": "10" } },
  );
  const client = createLinearClient(API_KEY, fetchImpl, () => clock);

  await expect(client.viewerId()).rejects.toMatchObject({ retryAfterMs: 10_000 });
  clock = 4_000;
  await expect(client.viewerId()).rejects.toMatchObject({
    rateLimited: true,
    retryAfterMs: 6_000,
  });
  expect(requests).toHaveLength(1);

  clock = 10_000;
  await client.viewerId().catch(() => null);
  expect(requests).toHaveLength(2);
});
