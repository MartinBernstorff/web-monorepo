import { BaseEdge, getBezierPath } from "@xyflow/react";
import type { Edge, EdgeProps } from "@xyflow/react";

import type { PlanEdge } from "../model/plan-graph.ts";
import { heatEdgeStroke } from "./heat.ts";

export type BlocksFlowEdge = Edge<{ plan: PlanEdge }, "blocks">;

const BASE_WIDTH = 1.5;
const HEAT_WIDTH = 2.5;

export function BlocksEdge({
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<BlocksFlowEdge>) {
  const [path] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });
  const heat = data?.plan.heat ?? 0;
  return (
    <BaseEdge
      path={path}
      {...(markerEnd === undefined ? {} : { markerEnd })}
      interactionWidth={16}
      className="[stroke-width:var(--edge-width)] [stroke:var(--edge-stroke)] group-hover/edge:[stroke-width:calc(var(--edge-width)+2.5px)] group-hover/edge:[stroke:var(--color-foreground)]"
      style={{
        strokeDasharray: data?.plan.dashed === true ? "6 4" : undefined,
        "--edge-width": `${BASE_WIDTH + heat * HEAT_WIDTH}px`,
        "--edge-stroke": heatEdgeStroke(heat),
      }}
    />
  );
}
