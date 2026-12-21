import ELK from "elkjs/lib/elk.bundled.js";

import type { IssueId } from "../../../shared/api/index.ts";
import type { NodeSection, PlanGraph, PlanNode } from "./plan-graph.ts";

export const NODE_WIDTH = 260;
const GAP = 24;
const LANE_GAP = 96;
const MIN_LANE_COLUMNS = 4;

export type Position = { x: number; y: number };

export type Layout = {
  positions: ReadonlyMap<IssueId, Position>;
  unconnectedLane: Position | null;
  blockedOnlyByFilteredLane: Position | null;
};

const elk = new ELK();

const isInProgress = (node: PlanNode) => node.issue.stateType === "started";

const PINNED_FIRST = { "elk.layered.layering.layerConstraint": "FIRST" };

export function layoutKey(graph: PlanGraph, nodeHeight: number) {
  const nodes = graph.nodes.map((node) => node.issue.id).toSorted();
  const edges = graph.edges.map((edge) => `${edge.from}>${edge.to}`).toSorted();
  const inProgress = graph.nodes
    .filter(isInProgress)
    .map((node) => node.issue.id)
    .toSorted();
  return `${nodeHeight}|${nodes.join(",")}|${edges.join(",")}|${inProgress.join(",")}`;
}

export async function layoutPlan(graph: PlanGraph, nodeHeight: number): Promise<Layout> {
  const connected = new Set(graph.edges.flatMap((edge) => [edge.from, edge.to]));
  const inSection = (section: NodeSection) =>
    new Set(graph.nodes.filter((node) => node.section === section).map((node) => node.issue.id));
  const mainIds = inSection("graph");
  const filteredLaneIds = inSection("blockedOnlyByFiltered");

  const positions = new Map<IssueId, Position>();
  for (const [id, position] of await layoutLayered(graph, mainIds, connected, nodeHeight)) {
    positions.set(id, position);
  }

  const unconnected = graph.nodes
    .filter((node) => mainIds.has(node.issue.id) && !connected.has(node.issue.id))
    .toSorted((a, b) => Number(isInProgress(b)) - Number(isInProgress(a)));
  const unconnectedLane = placeGrid(positions, unconnected, nodeHeight);

  if (filteredLaneIds.size === 0) {
    return { positions, unconnectedLane, blockedOnlyByFilteredLane: null };
  }
  const laneTop = bottomOf(positions, nodeHeight);
  for (const [id, position] of await layoutLayered(
    graph,
    filteredLaneIds,
    filteredLaneIds,
    nodeHeight,
  )) {
    positions.set(id, { x: position.x, y: laneTop + position.y });
  }
  return { positions, unconnectedLane, blockedOnlyByFilteredLane: { x: 0, y: laneTop - 32 } };
}

async function layoutLayered(
  graph: PlanGraph,
  ids: ReadonlySet<IssueId>,
  connected: ReadonlySet<IssueId>,
  nodeHeight: number,
) {
  const inProgress = new Set(graph.nodes.filter(isInProgress).map((node) => node.issue.id));
  const result = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": String(GAP),
      "elk.layered.spacing.nodeNodeBetweenLayers": "64",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.separateConnectedComponents": "true",
    },
    children: [...ids]
      .filter((id) => connected.has(id))
      .map((id) => ({
        id,
        width: NODE_WIDTH,
        height: nodeHeight,
        layoutOptions: inProgress.has(id) ? PINNED_FIRST : {},
      })),
    edges: graph.edges
      .filter((edge) => ids.has(edge.from) && ids.has(edge.to))
      .filter((edge) => !(inProgress.has(edge.from) && inProgress.has(edge.to)))
      .map((edge) => ({ id: edge.relationId, sources: [edge.from], targets: [edge.to] })),
  });
  const positions = new Map<IssueId, Position>();
  for (const node of graph.nodes) {
    const placed = result.children?.find((child) => child.id === node.issue.id);
    if (placed !== undefined) {
      positions.set(node.issue.id, { x: placed.x ?? 0, y: placed.y ?? 0 });
    }
  }
  return positions;
}

function bottomOf(positions: ReadonlyMap<IssueId, Position>, nodeHeight: number) {
  return positions.size === 0
    ? 0
    : Math.max(...[...positions.values()].map((p) => p.y + nodeHeight)) + LANE_GAP;
}

function placeGrid(
  positions: Map<IssueId, Position>,
  nodes: readonly PlanNode[],
  nodeHeight: number,
) {
  if (nodes.length === 0) {
    return null;
  }
  const laneTop = bottomOf(positions, nodeHeight);
  const columns = Math.max(MIN_LANE_COLUMNS, Math.ceil(Math.sqrt(nodes.length)));
  for (const [index, node] of nodes.entries()) {
    positions.set(node.issue.id, {
      x: (index % columns) * (NODE_WIDTH + GAP),
      y: laneTop + Math.floor(index / columns) * (nodeHeight + GAP),
    });
  }
  return { x: 0, y: laneTop - 32 };
}
