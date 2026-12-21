import { CardFieldSchema } from "../../../shared/config/index.ts";
import type { CardField } from "../../../shared/config/index.ts";

export const CARD_FIELD_LABELS: Record<CardField, string> = {
  status: "Status",
  priority: "Priority",
  assignee: "Assignee",
  labels: "Labels",
  project: "Project (when not this project)",
  milestone: "Milestone",
  estimate: "Estimate",
  dueDate: "Due date",
  cycle: "Cycle",
  parent: "Parent issue",
  description: "Description",
};

export const DETAIL_FIELDS = ["milestone", "estimate", "dueDate", "cycle", "parent"] as const;
export type DetailField = (typeof DETAIL_FIELDS)[number];
export const DETAIL_COLUMNS = 3;

const BASE_HEIGHT = 76;
const ROW_HEIGHT = 22;
const DESCRIPTION_HEIGHT = 36;

export function detailFields(fields: readonly CardField[]): DetailField[] {
  return DETAIL_FIELDS.filter((field) => fields.includes(field));
}

export function cardHeight(fields: readonly CardField[]) {
  const detailRows = Math.ceil(detailFields(fields).length / DETAIL_COLUMNS);
  const peopleRow = fields.includes("assignee") || fields.includes("labels") ? 1 : 0;
  const description = fields.includes("description") ? DESCRIPTION_HEIGHT : 0;
  return BASE_HEIGHT + (detailRows + peopleRow) * ROW_HEIGHT + description;
}

export function toggleCardField(fields: readonly CardField[], field: CardField) {
  const next = fields.includes(field)
    ? fields.filter((candidate) => candidate !== field)
    : [...fields, field];
  return CardFieldSchema.options.filter((candidate) => next.includes(candidate));
}
