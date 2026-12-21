import type { Issue, IssueId, ProjectId, RelationId } from "../../../shared/api/index.ts";
import { matchesFilter } from "./plan-filter.ts";
import type { PlanFilter } from "./plan-filter.ts";

export type NodeKind = "included" | "filtered" | "external";

export type NodeSection = "graph" | "blockedOnlyByFiltered";

export type PlanNode = {
  issue: Issue;
  kind: NodeKind;
  section: NodeSection;
  chain: number;
  heat: number;
};

export type PlanEdge = {
  relationId: RelationId;
  from: IssueId;
  to: IssueId;
  dashed: boolean;
  chain: number;
  heat: number;
};

export type PlanGraph = {
  nodes: PlanNode[];
  edges: PlanEdge[];
  longestChain: number;
};

export const STATE_TYPE_ORDER: Issue["stateType"][] = [
  "triage",
  "backlog",
  "unstarted",
  "started",
  "completed",
  "canceled",
  "duplicate",
];

const CLOSED_STATES = new Set<Issue["stateType"]>(["completed", "canceled", "duplicate"]);

export function isOpen(issue: Issue) {
  return !CLOSED_STATES.has(issue.stateType);
}

type Edge = { relationId: RelationId; from: IssueId; to: IssueId };

function openEdges(open: ReadonlyMap<IssueId, Issue>): Edge[] {
  return [...open.values()].flatMap((issue) =>
    issue.blocks
      .filter((block) => open.has(block.blockedId))
      .map((block) => ({ relationId: block.relationId, from: issue.id, to: block.blockedId })),
  );
}

function groupBy(edges: readonly Edge[], key: (edge: Edge) => IssueId) {
  const groups = new Map<IssueId, Edge[]>();
  for (const edge of edges) {
    const list = groups.get(key(edge)) ?? [];
    list.push(edge);
    groups.set(key(edge), list);
  }
  return groups;
}

function ancestorsOf(start: Iterable<IssueId>, incoming: ReadonlyMap<IssueId, Edge[]>) {
  const seen = new Set<IssueId>(start);
  const stack = [...seen];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    for (const edge of incoming.get(id) ?? []) {
      if (!seen.has(edge.from)) {
        seen.add(edge.from);
        stack.push(edge.from);
      }
    }
  }
  return seen;
}

function acyclicOrder(ids: readonly IssueId[], outgoing: ReadonlyMap<IssueId, Edge[]>) {
  const state = new Map<IssueId, "visiting" | "done">();
  const order: IssueId[] = [];
  const backEdges = new Set<RelationId>();
  for (const root of ids) {
    if (state.has(root)) {
      continue;
    }
    const stack: { id: IssueId; next: number }[] = [{ id: root, next: 0 }];
    state.set(root, "visiting");
    while (stack.length > 0) {
      const frame = stack.at(-1);
      if (frame === undefined) {
        break;
      }
      const edge = outgoing.get(frame.id)?.[frame.next];
      if (edge === undefined) {
        state.set(frame.id, "done");
        order.push(frame.id);
        stack.pop();
        continue;
      }
      frame.next += 1;
      const target = state.get(edge.to);
      if (target === "visiting") {
        backEdges.add(edge.relationId);
      } else if (target === undefined) {
        state.set(edge.to, "visiting");
        stack.push({ id: edge.to, next: 0 });
      }
    }
  }
  return { topological: order.toReversed(), backEdges };
}

function heatOf(chain: number, longestChain: number) {
  return longestChain <= 1 ? 0 : Math.max(0, chain - 1) / (longestChain - 1);
}

export function buildPlanGraph({
  issues,
  projectId,
  filter,
}: {
  issues: readonly Issue[];
  projectId: ProjectId;
  filter: PlanFilter;
}): PlanGraph {
  const open = new Map(issues.filter((issue) => isOpen(issue)).map((issue) => [issue.id, issue]));
  const allEdges = openEdges(open);
  const incoming = groupBy(allEdges, (edge) => edge.to);
  const inProject = (issue: Issue) => issue.projectId === projectId;
  const included = [...open.values()]
    .filter((issue) => inProject(issue) && matchesFilter(issue, filter))
    .map((issue) => issue.id);
  const includedSet = new Set(included);
  const isFilteredIssue = (id: IssueId) => {
    const issue = open.get(id);
    return issue !== undefined && inProject(issue) && !includedSet.has(id);
  };

  const shownAround = (shown: readonly IssueId[]) => {
    const shownSet = new Set(shown);
    const result = ancestorsOf(shown, incoming);
    for (const edge of allEdges) {
      const blocked = open.get(edge.to);
      if (shownSet.has(edge.from) && blocked !== undefined && !inProject(blocked)) {
        result.add(edge.to);
      }
    }
    return result;
  };

  const fullyDisplayed = shownAround(included);
  const blocksDisplayed = new Set(
    allEdges
      .filter((edge) => fullyDisplayed.has(edge.from) && fullyDisplayed.has(edge.to))
      .map((edge) => edge.from),
  );
  const blockedOnlyByFiltered = new Set(
    included.filter((id) => {
      if (!incoming.has(id) || blocksDisplayed.has(id)) {
        return false;
      }
      const blockers = [...ancestorsOf([id], incoming)].filter((other) => other !== id);
      return blockers.every((other) => isFilteredIssue(other));
    }),
  );

  const displayed = shownAround(included.filter((id) => !blockedOnlyByFiltered.has(id)));
  const inFilteredLane = new Set(
    [...ancestorsOf(blockedOnlyByFiltered, incoming)].filter((id) => !displayed.has(id)),
  );
  for (const id of inFilteredLane) {
    displayed.add(id);
  }

  const kindOf = (issue: Issue): NodeKind => {
    if (!inProject(issue)) {
      return "external";
    }
    return includedSet.has(issue.id) ? "included" : "filtered";
  };

  const ids = [...open.keys()].filter((id) => displayed.has(id));
  const edges = allEdges.filter((edge) => displayed.has(edge.from) && displayed.has(edge.to));
  const outgoing = groupBy(edges, (edge) => edge.from);
  const { topological, backEdges } = acyclicOrder(ids, outgoing);
  const dagEdges = edges.filter((edge) => !backEdges.has(edge.relationId));
  const dagIncoming = groupBy(dagEdges, (edge) => edge.to);
  const dagOutgoing = groupBy(dagEdges, (edge) => edge.from);

  const before = new Map<IssueId, number>();
  for (const id of topological) {
    const longest = Math.max(0, ...(dagIncoming.get(id) ?? []).map((e) => before.get(e.from) ?? 0));
    before.set(id, longest + 1);
  }
  const after = new Map<IssueId, number>();
  for (const id of topological.toReversed()) {
    const longest = Math.max(0, ...(dagOutgoing.get(id) ?? []).map((e) => after.get(e.to) ?? 0));
    after.set(id, longest + 1);
  }

  const nodeChain = (id: IssueId) => (before.get(id) ?? 1) + (after.get(id) ?? 1) - 1;
  const longestChain = Math.max(1, ...ids.map((id) => nodeChain(id)));

  return {
    longestChain,
    nodes: ids.flatMap((id) => {
      const issue = open.get(id);
      if (issue === undefined) {
        return [];
      }
      const chain = nodeChain(id);
      return [
        {
          issue,
          kind: kindOf(issue),
          section: inFilteredLane.has(id) ? "blockedOnlyByFiltered" : "graph",
          chain,
          heat: heatOf(chain, longestChain),
        } satisfies PlanNode,
      ];
    }),
    edges: edges.map((edge) => {
      const chain = backEdges.has(edge.relationId)
        ? 0
        : (before.get(edge.from) ?? 1) + (after.get(edge.to) ?? 1);
      return {
        relationId: edge.relationId,
        from: edge.from,
        to: edge.to,
        dashed: isFilteredIssue(edge.from) || isFilteredIssue(edge.to),
        chain,
        heat: heatOf(chain, longestChain),
      };
    }),
  };
}

export function descendantsOf(issues: readonly Issue[], start: IssueId) {
  const byId = new Map(issues.map((issue) => [issue.id, issue]));
  const seen = new Set<IssueId>([start]);
  const stack = [start];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    for (const block of byId.get(id)?.blocks ?? []) {
      if (!seen.has(block.blockedId)) {
        seen.add(block.blockedId);
        stack.push(block.blockedId);
      }
    }
  }
  return seen;
}

export function transitiveBlockersOf(issues: readonly Issue[], start: IssueId) {
  const directBlockers = new Map<IssueId, IssueId[]>();
  for (const issue of issues) {
    for (const block of issue.blocks) {
      directBlockers.set(block.blockedId, [
        ...(directBlockers.get(block.blockedId) ?? []),
        issue.id,
      ]);
    }
  }
  const seen = new Set<IssueId>([start]);
  const stack = [start];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    for (const blockerId of directBlockers.get(id) ?? []) {
      if (!seen.has(blockerId)) {
        seen.add(blockerId);
        stack.push(blockerId);
      }
    }
  }
  return seen;
}
