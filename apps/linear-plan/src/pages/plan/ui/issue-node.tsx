import { Handle, Position } from "@xyflow/react";
import type { Node, NodeProps } from "@xyflow/react";
import { cn } from "@web-monorepo/ui-lib";

import type { Label } from "../../../shared/api/index.ts";
import type { PlanNode } from "../model/plan-graph.ts";
import { NODE_HEIGHT, NODE_WIDTH } from "../model/layout.ts";
import type { FilterReason } from "./filter-reasons.ts";
import { heatFill, heatStroke } from "./heat.ts";

export type IssueNodeData = {
  plan: PlanNode;
  assigneeName: string | null;
  labels: Label[];
  filterReasons: FilterReason[];
};

export type IssueFlowNode = Node<IssueNodeData, "issue">;

const MAX_LABELS = 3;

export function IssueNode({ data }: NodeProps<IssueFlowNode>) {
  const { plan, assigneeName, labels, filterReasons } = data;
  const { issue } = plan;
  const muted = plan.kind !== "included";
  return (
    <div
      style={{
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        backgroundColor: muted ? undefined : heatFill(plan.heat),
        borderColor: heatStroke(plan.heat),
      }}
      className={cn(
        "flex cursor-pointer flex-col gap-1 rounded-lg bg-card px-2.5 py-1.5 text-card-foreground text-xs shadow-xs transition-shadow hover:ring-2 hover:ring-ring",
        issue.stateType === "started" ? "border-4" : "border-2",
        plan.kind === "filtered" && "border-dashed text-muted-foreground",
        plan.kind === "external" && "opacity-60",
      )}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} className="opacity-0" />
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: issue.stateColor }}
        />
        <a
          href={issue.url}
          target="_blank"
          rel="noreferrer"
          className="nodrag font-mono hover:underline"
        >
          {issue.identifier}
        </a>
        {plan.kind === "filtered" && filterReasons.length > 0 ? (
          <span className="group/why relative min-w-0">
            <span className="block truncate rounded-full border border-dashed px-1.5 text-[10px] leading-4 group-hover/why:border-solid group-hover/why:border-foreground group-hover/why:text-foreground">
              Filtered: {[...new Set(filterReasons.map((reason) => reason.facet))].join(", ")}
            </span>
            <span
              role="tooltip"
              className="absolute top-full left-0 z-10 mt-1 hidden w-64 flex-col gap-1 rounded-md border bg-popover p-2 text-popover-foreground shadow-md group-hover/why:flex"
            >
              <span className="font-medium">Hidden by your filters</span>
              {filterReasons.map((reason) => (
                <span key={reason.text}>{reason.text}</span>
              ))}
              <span className="text-muted-foreground">
                Shown dashed because it blocks an issue that is shown.
              </span>
            </span>
          </span>
        ) : undefined}
        {plan.kind === "external" ? (
          <span className="truncate italic">{issue.projectName ?? "No project"}</span>
        ) : undefined}
        <span
          className="ms-auto shrink-0 rounded px-1 font-medium tabular-nums"
          title={`Longest chain through this issue: ${plan.chain}`}
        >
          {plan.chain}
        </span>
      </div>
      <div className="line-clamp-2 font-medium leading-snug" title={issue.title}>
        {issue.title}
      </div>
      <div className="mt-auto flex min-w-0 items-center gap-1 text-muted-foreground">
        <span className="truncate">{assigneeName ?? "Unassigned"}</span>
        <span className="ms-auto flex min-w-0 gap-1">
          {labels.slice(0, MAX_LABELS).map((label) => (
            <span
              key={label.id}
              className="flex items-center gap-1 truncate rounded-full border px-1.5"
            >
              <span
                aria-hidden="true"
                className="size-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: label.color }}
              />
              {label.name}
            </span>
          ))}
          {labels.length > MAX_LABELS ? <span>+{labels.length - MAX_LABELS}</span> : undefined}
        </span>
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} className="opacity-0" />
    </div>
  );
}

export type LaneFlowNode = Node<{ label: string }, "lane">;

export function LaneNode({ data }: NodeProps<LaneFlowNode>) {
  return <div className="font-medium text-muted-foreground text-sm">{data.label}</div>;
}
