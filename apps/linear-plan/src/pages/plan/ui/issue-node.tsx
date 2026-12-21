import { Handle, Position } from "@xyflow/react";
import type { Node, NodeProps } from "@xyflow/react";
import { cn, formatIsoDate } from "@web-monorepo/ui-lib";
import type { IsoDate } from "@web-monorepo/ui-lib";
import {
  BoxIcon,
  CalendarIcon,
  DiamondIcon,
  RefreshCwIcon,
  TriangleIcon,
  CornerLeftUpIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { Label } from "../../../shared/api/index.ts";
import type { CardField } from "../../../shared/config/index.ts";
import { CARD_FIELD_LABELS, DETAIL_COLUMNS, detailFields } from "../model/card-fields.ts";
import type { DetailField } from "../model/card-fields.ts";
import { NODE_WIDTH } from "../model/layout.ts";
import type { PlanNode } from "../model/plan-graph.ts";
import type { FilterReason } from "./filter-reasons.ts";
import { heatFill, heatStroke } from "./heat.ts";
import { priorityLabel } from "./priorities.ts";
import { PriorityIcon } from "./priority-icon.tsx";
import { StatusIcon } from "./status-icon.tsx";

export type IssueNodeData = {
  plan: PlanNode;
  fields: readonly CardField[];
  height: number;
  assigneeName: string | null;
  estimateLabel: string | null;
  labels: Label[];
  filterReasons: FilterReason[];
};

export type IssueFlowNode = Node<IssueNodeData, "issue">;

const MAX_LABELS = 3;

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function formatShortDate(isoDate: IsoDate) {
  const [year = 0, month = 1, day = 1] = isoDate.split("-").map(Number);
  return shortDate.format(new Date(year, month - 1, day));
}

const DETAIL_ICONS: Record<DetailField, LucideIcon> = {
  milestone: DiamondIcon,
  estimate: TriangleIcon,
  dueDate: CalendarIcon,
  cycle: RefreshCwIcon,
  parent: CornerLeftUpIcon,
};

function detailTitle(field: DetailField, data: IssueNodeData) {
  const { dueDate } = data.plan.issue;
  if (field === "dueDate" && dueDate !== null) {
    return formatIsoDate(dueDate);
  }
  return detailText(field, data) ?? "none";
}

function detailText(field: DetailField, data: IssueNodeData) {
  const { issue } = data.plan;
  switch (field) {
    case "milestone": {
      return issue.milestoneName;
    }
    case "estimate": {
      return data.estimateLabel;
    }
    case "dueDate": {
      return issue.dueDate === null ? null : formatShortDate(issue.dueDate);
    }
    case "cycle": {
      return issue.cycleName;
    }
    case "parent": {
      return issue.parent?.identifier ?? null;
    }
  }
}

function Detail({ field, data }: { field: DetailField; data: IssueNodeData }) {
  const Icon = DETAIL_ICONS[field];
  const text = detailText(field, data);
  return (
    <span
      className={cn("flex min-w-0 items-center gap-1", text === null && "opacity-50")}
      title={`${CARD_FIELD_LABELS[field]}: ${detailTitle(field, data)}`}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      <span className="truncate">{text ?? "–"}</span>
    </span>
  );
}

function FilteredPill({ filterReasons }: { filterReasons: FilterReason[] }) {
  return (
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
  );
}

export function IssueNode({ data }: NodeProps<IssueFlowNode>) {
  const { plan, fields, height, assigneeName, labels, filterReasons } = data;
  const { issue } = plan;
  const muted = plan.kind !== "included";
  const shows = (field: CardField) => fields.includes(field);
  const details = detailFields(fields);
  return (
    <div
      style={{
        width: NODE_WIDTH,
        height,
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
      <div className="flex h-5 shrink-0 items-center gap-1.5 text-muted-foreground">
        {shows("priority") ? (
          <PriorityIcon
            priority={issue.priority}
            label={`Priority: ${priorityLabel(issue.priority)}`}
          />
        ) : undefined}
        {shows("status") ? (
          <span title={`Status: ${issue.stateName}`} className="flex shrink-0 items-center">
            <StatusIcon type={issue.stateType} color={issue.stateColor} />
            <span className="sr-only">Status: {issue.stateName}</span>
          </span>
        ) : undefined}
        <a
          href={issue.url}
          target="_blank"
          rel="noreferrer"
          className="nodrag font-mono hover:underline"
        >
          {issue.identifier}
        </a>
        {plan.kind === "filtered" && filterReasons.length > 0 ? (
          <FilteredPill filterReasons={filterReasons} />
        ) : undefined}
        {shows("project") && plan.kind === "external" ? (
          <span
            className="flex min-w-0 items-center gap-1 rounded-full border px-1.5 text-[10px] leading-4"
            title={`Project: ${issue.projectName ?? "No project"}`}
          >
            <BoxIcon aria-hidden="true" className="size-2.5 shrink-0" />
            <span className="truncate">{issue.projectName ?? "No project"}</span>
          </span>
        ) : undefined}
        <span
          className="ms-auto shrink-0 rounded px-1 font-medium tabular-nums"
          title={`Longest chain through this issue: ${plan.chain}`}
        >
          {plan.chain}
        </span>
      </div>
      <div className="line-clamp-2 shrink-0 font-medium leading-snug" title={issue.title}>
        {issue.title}
      </div>
      {shows("description") ? (
        <div className="line-clamp-2 h-8 shrink-0 text-muted-foreground leading-4">
          {issue.description ?? "No description"}
        </div>
      ) : undefined}
      {details.length > 0 ? (
        <div
          className="mt-auto grid gap-x-2 gap-y-1 text-muted-foreground"
          style={{ gridTemplateColumns: `repeat(${DETAIL_COLUMNS}, minmax(0, 1fr))` }}
        >
          {details.map((field) => (
            <Detail key={field} field={field} data={data} />
          ))}
        </div>
      ) : undefined}
      {shows("assignee") || shows("labels") ? (
        <div
          className={cn(
            "flex h-[18px] min-w-0 items-center gap-1 text-muted-foreground",
            details.length === 0 && "mt-auto",
          )}
        >
          {shows("assignee") ? (
            <span className="truncate">{assigneeName ?? "Unassigned"}</span>
          ) : undefined}
          {shows("labels") ? (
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
          ) : undefined}
        </div>
      ) : undefined}
      <Handle type="source" position={Position.Right} isConnectable={false} className="opacity-0" />
    </div>
  );
}

export type LaneFlowNode = Node<{ label: string }, "lane">;

export function LaneNode({ data }: NodeProps<LaneFlowNode>) {
  return <div className="font-medium text-muted-foreground text-sm">{data.label}</div>;
}

export type InProgressBandFlowNode = Node<Record<string, never>, "inProgressBand">;

export function InProgressBandNode() {
  return <div className="size-full rounded-xl bg-sky-500/15 ring-1 ring-sky-500/40 ring-inset" />;
}
