import type { HotkeyChord } from "@tanstack/react-hotkeys";
import { HotkeyButton, PickerPopover } from "@web-monorepo/ui-lib";
import { useState } from "react";
import type { ReactNode } from "react";

import type {
  Issue,
  Label,
  Milestone,
  Priority,
  StateName,
  User,
  UserId,
} from "../../../shared/api/index.ts";
import { NO_ASSIGNEE, NO_MILESTONE } from "../../../shared/config/index.ts";
import type {
  AssigneeFilterKey,
  FacetFilters,
  MilestoneFilterKey,
} from "../../../shared/config/index.ts";
import { cycleFacet, facetMark, milestoneKey } from "../model/plan-filter.ts";
import { STATE_TYPE_ORDER } from "../model/plan-graph.ts";
import type { Facet, FacetMark } from "../model/plan-filter.ts";

type FacetOption<Value> = {
  key: string;
  value: Value;
  label: string;
  color?: string | undefined;
  count: number;
};

export const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 1, label: "Urgent" },
  { value: 2, label: "High" },
  { value: 3, label: "Medium" },
  { value: 4, label: "Low" },
  { value: 0, label: "No priority" },
];

function MarkGlyph({ mark }: { mark: FacetMark | undefined }) {
  if (mark === "include") {
    return <span className="w-3 shrink-0 font-semibold text-emerald-600">+</span>;
  }
  if (mark === "exclude") {
    return <span className="w-3 shrink-0 font-semibold text-red-600">−</span>;
  }
  return <span className="w-3 shrink-0" />;
}

function ColorDot({ color }: { color: string | undefined }) {
  return color === undefined ? undefined : (
    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
  );
}

function FacetFilter<Value>({
  name,
  hotkey,
  facet,
  options,
  onChange,
}: {
  name: string;
  hotkey: HotkeyChord;
  facet: Facet<Value>;
  options: readonly FacetOption<Value>[];
  onChange: (facet: Facet<Value>) => void;
}) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const byKey = new Map(options.map((option) => [option.key, option]));
  const summary: ReactNode[] = [];
  if (facet.include.length > 0) {
    summary.push(
      <span key="include" className="text-emerald-600 tabular-nums">
        +{facet.include.length}
      </span>,
    );
  }
  if (facet.exclude.length > 0) {
    summary.push(
      <span key="exclude" className="text-red-600 tabular-nums">
        −{facet.exclude.length}
      </span>,
    );
  }

  return (
    <>
      <HotkeyButton
        hotkey={hotkey}
        size="sm"
        variant={summary.length > 0 ? "secondary" : "outline"}
        onClick={(event) => {
          setAnchor(event.currentTarget);
        }}
      >
        {name}
        {summary}
      </HotkeyButton>
      <PickerPopover
        open={anchor !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAnchor(null);
          }
        }}
        anchor={anchor}
        closeOnPick={false}
        placeholder={`${name}: pick to include, again to exclude`}
        options={options.map((option) => ({
          value: option.key,
          label: option.label,
          leading: (
            <>
              <MarkGlyph mark={facetMark(facet, option.value)} />
              <ColorDot color={option.color} />
            </>
          ),
          detail: `(${option.count})`,
        }))}
        selected={[]}
        onPick={(key) => {
          const option = byKey.get(key);
          if (option !== undefined) {
            onChange(cycleFacet(facet, option.value));
          }
        }}
      />
    </>
  );
}

function countBy<Key>(keys: Iterable<Key>) {
  const counts = new Map<Key, number>();
  for (const key of keys) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function labelOptions(
  issues: readonly Issue[],
  labels: readonly Label[],
  facet: Facet<Label["id"]>,
) {
  const counts = countBy(issues.flatMap((issue) => issue.labelIds));
  return labels
    .filter(
      (label) =>
        counts.has(label.id) ||
        facet.include.includes(label.id) ||
        facet.exclude.includes(label.id),
    )
    .map((label) => ({
      key: label.id,
      value: label.id,
      label: label.name,
      color: label.color,
      count: counts.get(label.id) ?? 0,
    }));
}

function priorityOptions(issues: readonly Issue[]) {
  const counts = countBy(issues.map((issue) => issue.priority));
  return PRIORITIES.map((priority) => ({
    key: String(priority.value),
    value: priority.value,
    label: priority.label,
    count: counts.get(priority.value) ?? 0,
  }));
}

function statusOptions(issues: readonly Issue[], facet: Facet<StateName>) {
  const counts = countBy(issues.map((issue) => issue.stateName));
  const states = new Map<StateName, { color: string | undefined; order: number }>();
  for (const issue of issues) {
    states.set(issue.stateName, {
      color: issue.stateColor,
      order: STATE_TYPE_ORDER.indexOf(issue.stateType),
    });
  }
  for (const name of [...facet.include, ...facet.exclude]) {
    if (!states.has(name)) {
      states.set(name, { color: undefined, order: STATE_TYPE_ORDER.length });
    }
  }
  return [...states]
    .toSorted(([a, left], [b, right]) => left.order - right.order || a.localeCompare(b))
    .map(([name, state]) => ({
      key: name,
      value: name,
      label: name,
      color: state.color,
      count: counts.get(name) ?? 0,
    }));
}

function milestoneOptions(
  issues: readonly Issue[],
  milestones: readonly Milestone[],
  facet: Facet<MilestoneFilterKey>,
): FacetOption<MilestoneFilterKey>[] {
  const counts = countBy(issues.map((issue) => milestoneKey(issue)));
  const relevant = (key: MilestoneFilterKey) =>
    counts.has(key) || facet.include.includes(key) || facet.exclude.includes(key);
  const options: FacetOption<MilestoneFilterKey>[] = milestones
    .filter((milestone) => relevant(milestone.id))
    .map((milestone) => ({
      key: milestone.id,
      value: milestone.id,
      label: milestone.name,
      count: counts.get(milestone.id) ?? 0,
    }));
  if (relevant(NO_MILESTONE)) {
    options.push({
      key: NO_MILESTONE,
      value: NO_MILESTONE,
      label: "No milestone",
      count: counts.get(NO_MILESTONE) ?? 0,
    });
  }
  return options;
}

function assigneeOptions(
  issues: readonly Issue[],
  users: readonly User[],
  viewerId: UserId | undefined,
  facet: Facet<AssigneeFilterKey>,
): FacetOption<AssigneeFilterKey>[] {
  const counts = countBy(issues.map((issue): AssigneeFilterKey => issue.assigneeId ?? NO_ASSIGNEE));
  const relevant = (key: AssigneeFilterKey) =>
    counts.has(key) || facet.include.includes(key) || facet.exclude.includes(key);
  const people = users
    .filter((user) => relevant(user.id))
    .toSorted((a, b) => Number(b.id === viewerId) - Number(a.id === viewerId))
    .map((user) => ({
      key: user.id,
      value: user.id,
      label: user.id === viewerId ? `${user.displayName} (me)` : user.displayName,
      count: counts.get(user.id) ?? 0,
    }));
  return [
    {
      key: NO_ASSIGNEE,
      value: NO_ASSIGNEE,
      label: "No assignee",
      count: counts.get(NO_ASSIGNEE) ?? 0,
    },
    ...people,
  ];
}

export function FacetFilterButtons({
  issues,
  labels,
  milestones,
  users,
  viewerId,
  filters,
  onChange,
}: {
  issues: readonly Issue[];
  labels: readonly Label[];
  milestones: readonly Milestone[];
  users: readonly User[];
  viewerId: UserId | undefined;
  filters: FacetFilters;
  onChange: (filters: FacetFilters) => void;
}) {
  return (
    <>
      <FacetFilter
        name="Milestone"
        hotkey="Shift+M"
        facet={filters.milestones}
        options={milestoneOptions(issues, milestones, filters.milestones)}
        onChange={(facet) => {
          onChange({ ...filters, milestones: facet });
        }}
      />
      <FacetFilter
        name="Assignee"
        hotkey="Shift+U"
        facet={filters.assignees}
        options={assigneeOptions(issues, users, viewerId, filters.assignees)}
        onChange={(facet) => {
          onChange({ ...filters, assignees: facet });
        }}
      />
      <FacetFilter
        name="Labels"
        hotkey="Shift+L"
        facet={filters.labels}
        options={labelOptions(issues, labels, filters.labels)}
        onChange={(facet) => {
          onChange({ ...filters, labels: facet });
        }}
      />
      <FacetFilter
        name="Priority"
        hotkey="Shift+R"
        facet={filters.priorities}
        options={priorityOptions(issues)}
        onChange={(facet) => {
          onChange({ ...filters, priorities: facet });
        }}
      />
      <FacetFilter
        name="Status"
        hotkey="Shift+S"
        facet={filters.statuses}
        options={statusOptions(issues, filters.statuses)}
        onChange={(facet) => {
          onChange({ ...filters, statuses: facet });
        }}
      />
    </>
  );
}
