import type { Issue } from "../../../shared/api/index.ts";
import { NO_ASSIGNEE, NO_MILESTONE } from "../../../shared/config/index.ts";
import type {
  AssigneeFilterKey,
  FacetFilters,
  MilestoneFilterKey,
} from "../../../shared/config/index.ts";

export type PlanFilter = FacetFilters;

export type Facet<Value> = { include: Value[]; exclude: Value[] };

export type FacetMark = "include" | "exclude";

export function milestoneKey(issue: Issue): MilestoneFilterKey {
  return issue.milestoneId ?? NO_MILESTONE;
}

function matchesFacet<Value>(facet: Facet<Value>, values: readonly Value[]) {
  const included = facet.include.length === 0 || values.some((v) => facet.include.includes(v));
  return included && !values.some((value) => facet.exclude.includes(value));
}

export function matchesFilter(issue: Issue, filter: PlanFilter) {
  return (
    matchesFacet(filter.milestones, [milestoneKey(issue)]) &&
    matchesFacet(filter.labels, issue.labelIds) &&
    matchesFacet(filter.priorities, [issue.priority]) &&
    matchesFacet(filter.statuses, [issue.stateName]) &&
    matchesFacet(filter.assignees, [issue.assigneeId ?? NO_ASSIGNEE])
  );
}

export type FilterMiss<Value> =
  | { kind: "excluded"; values: Value[] }
  | { kind: "notIncluded"; included: Value[] };

function facetMiss<Value>(facet: Facet<Value>, values: readonly Value[]): FilterMiss<Value> | null {
  const excluded = values.filter((value) => facet.exclude.includes(value));
  if (excluded.length > 0) {
    return { kind: "excluded", values: excluded };
  }
  if (facet.include.length > 0 && !values.some((value) => facet.include.includes(value))) {
    return { kind: "notIncluded", included: facet.include };
  }
  return null;
}

export function filterMisses(issue: Issue, filter: PlanFilter) {
  return {
    milestone: facetMiss(filter.milestones, [milestoneKey(issue)]),
    assignee: facetMiss<AssigneeFilterKey>(filter.assignees, [issue.assigneeId ?? NO_ASSIGNEE]),
    labels: facetMiss(filter.labels, issue.labelIds),
    priority: facetMiss(filter.priorities, [issue.priority]),
    status: facetMiss(filter.statuses, [issue.stateName]),
  };
}

export function facetMark<Value>(facet: Facet<Value>, value: Value): FacetMark | undefined {
  if (facet.include.includes(value)) {
    return "include";
  }
  return facet.exclude.includes(value) ? "exclude" : undefined;
}

export function cycleFacet<Value>(facet: Facet<Value>, value: Value): Facet<Value> {
  const include = facet.include.filter((other) => other !== value);
  const exclude = facet.exclude.filter((other) => other !== value);
  const mark = facetMark(facet, value);
  if (mark === undefined) {
    return { include: [...include, value], exclude };
  }
  if (mark === "include") {
    return { include, exclude: [...exclude, value] };
  }
  return { include, exclude };
}

export function activeFilterCount(filter: PlanFilter) {
  return [
    filter.milestones,
    filter.labels,
    filter.priorities,
    filter.statuses,
    filter.assignees,
  ].reduce<number>((sum, facet) => sum + facet.include.length + facet.exclude.length, 0);
}
