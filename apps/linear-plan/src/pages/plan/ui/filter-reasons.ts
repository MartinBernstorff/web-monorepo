import type { FilterMiss, filterMisses } from "../model/plan-filter.ts";

type Misses = ReturnType<typeof filterMisses>;
type Facet = keyof Misses;

export type FilterReason = { facet: string; text: string };

export type FacetNamer = { [F in Facet]: (value: MissValue<F>) => string };

type MissValue<F extends Facet> = Misses[F] extends FilterMiss<infer Value> | null ? Value : never;

const NOUNS: Record<Facet, { one: string; many: string }> = {
  milestone: { one: "Milestone", many: "milestones" },
  assignee: { one: "Assignee", many: "assignees" },
  labels: { one: "Label", many: "labels" },
  priority: { one: "Priority", many: "priorities" },
  status: { one: "Status", many: "statuses" },
};

const quoted = (names: readonly string[]) => names.map((name) => `“${name}”`).join(", ");

function reason<F extends Facet>(
  facet: F,
  miss: FilterMiss<MissValue<F>> | null,
  name: (value: MissValue<F>) => string,
): FilterReason[] {
  if (miss === null) {
    return [];
  }
  const noun = NOUNS[facet];
  if (miss.kind === "excluded") {
    const names = miss.values.map((value) => name(value));
    const verb = names.length === 1 ? "is" : "are";
    const subject = names.length === 1 ? noun.one : `${noun.one}s`;
    return [
      { facet: noun.one.toLowerCase(), text: `${subject} ${quoted(names)} ${verb} excluded.` },
    ];
  }
  const included = quoted(miss.included.map((value) => name(value)));
  return [
    { facet: noun.one.toLowerCase(), text: `Not in the included ${noun.many}: ${included}.` },
  ];
}

export function filterReasons(misses: Misses, name: FacetNamer): FilterReason[] {
  return [
    ...reason("milestone", misses.milestone, name.milestone),
    ...reason("assignee", misses.assignee, name.assignee),
    ...reason("labels", misses.labels, name.labels),
    ...reason("priority", misses.priority, name.priority),
    ...reason("status", misses.status, name.status),
  ];
}
