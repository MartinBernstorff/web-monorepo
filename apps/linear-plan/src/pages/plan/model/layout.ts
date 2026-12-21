import ELK from "elkjs/lib/elk.bundled.js";

import type { IssueId } from "../../../shared/api/index.ts";
import type { PlanGraph } from "./plan-graph.ts";

export const NODE_WIDTH = 260;
export const NODE_HEIGHT = 96;
const GAP = 24;
const LANE_GAP = 96;
const MIN_LANE_COLUMNS = 4;

export type Position = { x: number; y: number };

export type Layout = {
  positions: ReadonlyMap<IssueId, Position>;
  unconnectedLane: Position | null;
};

const elk = new ELK();

export function layoutKey(graph: PlanGraph) {
  const nodes = graph.nodes.map((node) => node.issue.id).toSorted();
  const edges = graph.edges.map((edge) => `${edge.from}>${edge.to}`).toSorted();
  return `${nodes.join(",")}|${edges.join(",")}`;
}

export async function layoutPlan(graph: PlanGraph): Promise<Layout> {
  const connected = new Set(graph.edges.flatMap((edge) => [edge.from, edge.to]));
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
    children: graph.nodes
      .filter((node) => connected.has(node.issue.id))
      .map((node) => ({ id: node.issue.id, width: NODE_WIDTH, height: NODE_HEIGHT })),
    edges: graph.edges.map((edge) => ({
      id: edge.relationId,
      sources: [edge.from],
      targets: [edge.to],
    })),
  });

  const positions = new Map<IssueId, Position>();
  for (const node of graph.nodes) {
    const placed = result.children?.find((child) => child.id === node.issue.id);
    if (placed !== undefined) {
      positions.set(node.issue.id, { x: placed.x ?? 0, y: placed.y ?? 0 });
    }
  }

  const unconnected = graph.nodes.filter((node) => !connected.has(node.issue.id));
  if (unconnected.length === 0) {
    return { positions, unconnectedLane: null };
  }
  const connectedBottom = Math.max(0, ...[...positions.values()].map((p) => p.y + NODE_HEIGHT));
  const laneTop = connected.size === 0 ? 0 : connectedBottom + LANE_GAP;
  const columns = Math.max(MIN_LANE_COLUMNS, Math.ceil(Math.sqrt(unconnected.length)));
  for (const [index, node] of unconnected.entries()) {
    positions.set(node.issue.id, {
      x: (index % columns) * (NODE_WIDTH + GAP),
      y: laneTop + Math.floor(index / columns) * (NODE_HEIGHT + GAP),
    });
  }
  return { positions, unconnectedLane: { x: 0, y: laneTop - 32 } };
}
