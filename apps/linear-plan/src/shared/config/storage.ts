import { z } from "zod";

import {
  LabelIdSchema,
  LinearApiKeySchema,
  MilestoneIdSchema,
  PrioritySchema,
  ProjectIdSchema,
  StateNameSchema,
  UserIdSchema,
} from "../api/index.ts";
import type { LinearApiKey, ProjectId } from "../api/index.ts";
import { parseJson } from "../lib/json.ts";

type ConfigStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const API_KEY = "linear-plan:api-key";
const PROJECT_KEY = "linear-plan:project";
const hiddenMilestonesKey = (projectId: ProjectId) => `linear-plan:hidden-milestones:${projectId}`;
const facetFiltersKey = (projectId: ProjectId) => `linear-plan:facet-filters:${projectId}`;
const cardFieldsKey = (projectId: ProjectId) => `linear-plan:card-fields:${projectId}`;

export const CardFieldSchema = z.enum([
  "status",
  "priority",
  "assignee",
  "labels",
  "project",
  "milestone",
  "estimate",
  "dueDate",
  "cycle",
  "parent",
  "description",
]);
export type CardField = z.infer<typeof CardFieldSchema>;

export const DEFAULT_CARD_FIELDS: readonly CardField[] = [
  "status",
  "priority",
  "assignee",
  "labels",
  "project",
];

export const NO_MILESTONE = "none";
export const MilestoneFilterKeySchema = z.union([MilestoneIdSchema, z.literal(NO_MILESTONE)]);
export type MilestoneFilterKey = z.infer<typeof MilestoneFilterKeySchema>;

export const NO_ASSIGNEE = "unassigned";
export const AssigneeFilterKeySchema = z.union([UserIdSchema, z.literal(NO_ASSIGNEE)]);
export type AssigneeFilterKey = z.infer<typeof AssigneeFilterKeySchema>;

function facetSchema<Value extends z.ZodType>(value: Value) {
  return z.object({ include: z.array(value), exclude: z.array(value) });
}

export const FacetFiltersSchema = z.object({
  labels: facetSchema(LabelIdSchema),
  priorities: facetSchema(PrioritySchema),
  statuses: facetSchema(StateNameSchema),
  assignees: facetSchema(AssigneeFilterKeySchema).default({ include: [], exclude: [] }),
  milestones: facetSchema(MilestoneFilterKeySchema),
});

const StoredFacetFiltersSchema = FacetFiltersSchema.extend({
  milestones: facetSchema(MilestoneFilterKeySchema).optional(),
});
export type FacetFilters = z.infer<typeof FacetFiltersSchema>;

export const NO_FACET_FILTERS: FacetFilters = {
  labels: { include: [], exclude: [] },
  priorities: { include: [], exclude: [] },
  statuses: { include: [], exclude: [] },
  assignees: { include: [], exclude: [] },
  milestones: { include: [], exclude: [] },
};

function read<Schema extends z.ZodType>(storage: ConfigStorage, key: string, schema: Schema) {
  const parsed = schema.safeParse(parseJson(storage.getItem(key)));
  return parsed.success ? parsed.data : undefined;
}

export function readApiKey(storage: ConfigStorage = window.localStorage) {
  return read(storage, API_KEY, LinearApiKeySchema);
}

export function writeApiKey(apiKey: LinearApiKey, storage: ConfigStorage = window.localStorage) {
  storage.setItem(API_KEY, JSON.stringify(apiKey));
}

export function forgetApiKey(storage: ConfigStorage = window.localStorage) {
  storage.removeItem(API_KEY);
}

export function readProjectId(storage: ConfigStorage = window.localStorage) {
  return read(storage, PROJECT_KEY, ProjectIdSchema);
}

export function writeProjectId(projectId: ProjectId, storage: ConfigStorage = window.localStorage) {
  storage.setItem(PROJECT_KEY, JSON.stringify(projectId));
}

export function readFacetFilters(
  projectId: ProjectId,
  storage: ConfigStorage = window.localStorage,
): FacetFilters {
  const stored = read(storage, facetFiltersKey(projectId), StoredFacetFiltersSchema);
  const legacyHidden =
    read(storage, hiddenMilestonesKey(projectId), z.array(MilestoneFilterKeySchema)) ?? [];
  return {
    ...NO_FACET_FILTERS,
    ...stored,
    milestones: stored?.milestones ?? { include: [], exclude: legacyHidden },
  };
}

export function writeFacetFilters(
  projectId: ProjectId,
  filters: FacetFilters,
  storage: ConfigStorage = window.localStorage,
) {
  storage.setItem(facetFiltersKey(projectId), JSON.stringify(filters));
  storage.removeItem(hiddenMilestonesKey(projectId));
}

export function readCardFields(
  projectId: ProjectId,
  storage: ConfigStorage = window.localStorage,
): readonly CardField[] {
  return read(storage, cardFieldsKey(projectId), z.array(CardFieldSchema)) ?? DEFAULT_CARD_FIELDS;
}

export function writeCardFields(
  projectId: ProjectId,
  fields: readonly CardField[],
  storage: ConfigStorage = window.localStorage,
) {
  storage.setItem(cardFieldsKey(projectId), JSON.stringify(fields));
}
