import { z } from "zod";

export const LinearApiKeySchema = z.string().trim().startsWith("lin_api_").brand<"LinearApiKey">();
export type LinearApiKey = z.infer<typeof LinearApiKeySchema>;

export const IssueIdSchema = z.string().min(1).brand<"IssueId">();
export type IssueId = z.infer<typeof IssueIdSchema>;

export const IssueIdentifierSchema = z.string().min(1).brand<"IssueIdentifier">();

export const UserIdSchema = z.string().min(1).brand<"UserId">();
export type UserId = z.infer<typeof UserIdSchema>;

export const TeamIdSchema = z.string().min(1).brand<"TeamId">();
export type TeamId = z.infer<typeof TeamIdSchema>;

export const LabelIdSchema = z.string().min(1).brand<"LabelId">();
export type LabelId = z.infer<typeof LabelIdSchema>;

export const MilestoneIdSchema = z.string().min(1).brand<"MilestoneId">();
export type MilestoneId = z.infer<typeof MilestoneIdSchema>;

export const ProjectIdSchema = z.string().min(1).brand<"ProjectId">();
export type ProjectId = z.infer<typeof ProjectIdSchema>;

export const RelationIdSchema = z.string().min(1).brand<"RelationId">();
export type RelationId = z.infer<typeof RelationIdSchema>;

export const StateTypeSchema = z.enum([
  "triage",
  "backlog",
  "unstarted",
  "started",
  "completed",
  "canceled",
  "duplicate",
]);
export type StateType = z.infer<typeof StateTypeSchema>;

export const StateIdSchema = z.string().min(1).brand<"StateId">();
export type StateId = z.infer<typeof StateIdSchema>;

export const StateNameSchema = z.string().brand<"StateName">();
export type StateName = z.infer<typeof StateNameSchema>;

export const PrioritySchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type Priority = z.infer<typeof PrioritySchema>;

export const BlockSchema = z.object({
  relationId: RelationIdSchema,
  blockedId: IssueIdSchema,
});
export type Block = z.infer<typeof BlockSchema>;

export const IssueSchema = z.object({
  id: IssueIdSchema,
  identifier: IssueIdentifierSchema,
  title: z.string(),
  description: z.string().nullable(),
  url: z.url(),
  stateId: StateIdSchema,
  stateType: StateTypeSchema,
  stateName: StateNameSchema,
  stateColor: z.string(),
  priority: PrioritySchema,
  assigneeId: UserIdSchema.nullable(),
  teamId: TeamIdSchema,
  labelIds: z.array(LabelIdSchema),
  milestoneId: MilestoneIdSchema.nullable(),
  projectId: ProjectIdSchema.nullable(),
  projectName: z.string().nullable(),
  blocks: z.array(BlockSchema),
});
export type Issue = z.infer<typeof IssueSchema>;

export const ProjectSchema = z.object({
  id: ProjectIdSchema,
  name: z.string(),
  updatedAt: z.iso.datetime(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const MilestoneSchema = z.object({
  id: MilestoneIdSchema,
  name: z.string(),
  sortOrder: z.number(),
});
export type Milestone = z.infer<typeof MilestoneSchema>;

export const LabelSchema = z.object({
  id: LabelIdSchema,
  name: z.string(),
  color: z.string(),
  teamId: TeamIdSchema.nullable(),
});
export type Label = z.infer<typeof LabelSchema>;

export const UserSchema = z.object({
  id: UserIdSchema,
  name: z.string(),
  displayName: z.string(),
});
export type User = z.infer<typeof UserSchema>;

export const WorkflowStateSchema = z.object({
  id: StateIdSchema,
  name: StateNameSchema,
  type: StateTypeSchema,
  color: z.string(),
  position: z.number(),
  teamId: TeamIdSchema,
});
export type WorkflowState = z.infer<typeof WorkflowStateSchema>;
