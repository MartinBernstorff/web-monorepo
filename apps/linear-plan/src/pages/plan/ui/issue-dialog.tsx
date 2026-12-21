import { useLiveQuery } from "@tanstack/react-db";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Button,
  DateField,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  Input,
  IsoDateSchema,
  Kbd,
  PickerPopover,
  SelectCombobox,
  Textarea,
  useIsMobile,
} from "@web-monorepo/ui-lib";
import { useRef, useState } from "react";
import type { ReactNode } from "react";

import type {
  Issue,
  IssueId,
  Label,
  LabelId,
  MilestoneId,
  Project,
  ProjectId,
  User,
  UserId,
  WorkflowState,
} from "../../../shared/api/index.ts";
import type { PlanCollections } from "../api/collections.ts";
import { estimateLabel, estimateOptions } from "../model/estimates.ts";
import { stateFields, teamStates } from "../model/workflow-states.ts";
import { PRIORITIES } from "./priorities.ts";
import { StatusIcon } from "./status-icon.tsx";

export type NewIssueDirection = "before" | "after";

export type IssueDialogRequest =
  | { kind: "create"; direction: NewIssueDirection; reference: Issue }
  | { kind: "edit"; issue: Issue };

export type IssueFields = Pick<
  Issue,
  | "title"
  | "description"
  | "stateId"
  | "stateType"
  | "stateName"
  | "stateColor"
  | "priority"
  | "assigneeId"
  | "estimate"
  | "dueDate"
  | "cycleId"
  | "cycleName"
  | "parent"
  | "labelIds"
  | "projectId"
  | "projectName"
  | "milestoneId"
  | "milestoneName"
>;

export function editableFields(issue: Issue): IssueFields {
  return {
    title: issue.title,
    description: issue.description,
    stateId: issue.stateId,
    stateType: issue.stateType,
    stateName: issue.stateName,
    stateColor: issue.stateColor,
    priority: issue.priority,
    assigneeId: issue.assigneeId,
    estimate: issue.estimate,
    dueDate: issue.dueDate,
    cycleId: issue.cycleId,
    cycleName: issue.cycleName,
    parent: issue.parent,
    labelIds: issue.labelIds,
    projectId: issue.projectId,
    projectName: issue.projectName,
    milestoneId: issue.milestoneId,
    milestoneName: issue.milestoneName,
  };
}

const NONE = "none";
const NO_PROJECT = NONE;
const NO_MILESTONE = NONE;
const SUBMIT_HOTKEY = "Mod+Enter";
const LABELS_HOTKEY = "Mod+Shift+L";

function MilestoneField({
  collections,
  projectId,
  value,
  onChange,
}: {
  collections: PlanCollections;
  projectId: ProjectId;
  value: MilestoneId | null;
  onChange: (milestone: { id: MilestoneId; name: string } | null) => void;
}) {
  const { milestones } = collections.forProject(projectId);
  const milestoneList = useLiveQuery({
    query: (q) => q.from({ milestone: milestones }).orderBy(({ milestone }) => milestone.sortOrder),
  }).data;
  return (
    <SelectCombobox
      aria-label="Milestone"
      options={[
        { value: NO_MILESTONE, label: "No milestone" },
        ...milestoneList.map((milestone) => ({ value: milestone.id, label: milestone.name })),
      ]}
      value={value ?? NO_MILESTONE}
      onValueChange={(next) => {
        onChange(milestoneList.find((milestone) => milestone.id === next) ?? null);
      }}
    />
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm">
      {label}
      {children}
    </div>
  );
}

function todayIsoDate() {
  return IsoDateSchema.parse(new Date().toLocaleDateString("en-CA"));
}

function LabelsField({
  labels,
  value,
  onToggle,
}: {
  labels: readonly Label[];
  value: readonly LabelId[];
  onToggle: (labelId: LabelId) => void;
}) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const chosen = labels.filter((label) => value.includes(label.id));
  return (
    <>
      <HotkeyButton
        type="button"
        hotkey={LABELS_HOTKEY}
        variant="outline"
        className="h-auto min-h-9 justify-start"
        aria-label="Labels"
        onClick={(event) => {
          setAnchor(event.currentTarget);
        }}
      >
        <span className="flex flex-1 flex-wrap gap-1.5">
          {chosen.length === 0 ? (
            <span className="text-muted-foreground">No labels</span>
          ) : (
            chosen.map((label) => (
              <span key={label.id} className="flex items-center gap-1 text-xs">
                <span className="size-2 rounded-full" style={{ backgroundColor: label.color }} />
                {label.name}
              </span>
            ))
          )}
        </span>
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
        placeholder="Labels…"
        options={labels.map((label) => ({ value: label.id, label: label.name }))}
        selected={value}
        onPick={onToggle}
      />
    </>
  );
}

function nullIfBlank(text: string) {
  return text.trim() === "" ? null : text;
}

function IssueForm({
  collections,
  request,
  projects,
  labels,
  states,
  users,
  issues,
  onClose,
  onSubmit,
}: {
  collections: PlanCollections;
  request: IssueDialogRequest;
  projects: readonly Project[];
  labels: readonly Label[];
  states: readonly WorkflowState[];
  users: readonly User[];
  issues: readonly Issue[];
  onClose: () => void;
  onSubmit: (request: IssueDialogRequest, fields: IssueFields) => void;
}) {
  const isMobile = useIsMobile();
  const titleRef = useRef<HTMLInputElement>(null);
  const source = request.kind === "edit" ? request.issue : request.reference;
  const team = useLiveQuery({ query: (q) => q.from({ team: collections.teams }) }).data.find(
    (candidate) => candidate.id === source.teamId,
  );
  const sourceStates = teamStates(states, source.teamId);
  const teamCycles = useLiveQuery({
    query: (q) => q.from({ cycle: collections.cycles }).orderBy(({ cycle }) => cycle.startsAt),
  }).data.filter((cycle) => cycle.teamId === source.teamId);

  const [fields, setFields] = useState<IssueFields>(() =>
    request.kind === "edit"
      ? editableFields(request.issue)
      : {
          ...editableFields(request.reference),
          title: "",
          description: null,
          priority: 0,
          assigneeId: null,
          estimate: null,
          dueDate: null,
          cycleId: null,
          cycleName: null,
          parent: null,
        },
  );
  const [defaultStateApplied, setDefaultStateApplied] = useState(request.kind === "edit");
  const defaultState = sourceStates.find((state) => state.id === team?.defaultStateId);
  if (!defaultStateApplied && defaultState !== undefined) {
    setDefaultStateApplied(true);
    setFields((current) => ({ ...current, ...stateFields(defaultState) }));
  }
  const [description, setDescription] = useState(fields.description ?? "");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const change = (next: Partial<IssueFields>) => {
    setFields((current) => ({ ...current, ...next }));
  };
  const titleProblem = fields.title.trim() === "" ? "Enter a title." : undefined;
  const teamLabels = labels.filter(
    (label) => label.teamId === null || label.teamId === source.teamId,
  );

  const estimates = team === undefined ? [] : estimateOptions(team);
  const estimateChoices = [
    ...estimates,
    ...(fields.estimate !== null && !estimates.includes(fields.estimate) ? [fields.estimate] : []),
  ];
  const cycleChoices = [
    ...teamCycles.map((cycle) => ({ id: cycle.id, name: cycle.name })),
    ...(fields.cycleId !== null && !teamCycles.some((cycle) => cycle.id === fields.cycleId)
      ? [{ id: fields.cycleId, name: fields.cycleName ?? "Past cycle" }]
      : []),
  ];
  const parentChoices = [
    ...issues
      .filter((issue) => request.kind !== "edit" || issue.id !== request.issue.id)
      .map((issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        label: `${issue.identifier} ${issue.title}`,
      })),
    ...(fields.parent !== null && !issues.some((issue) => issue.id === fields.parent?.id)
      ? [{ ...fields.parent, label: fields.parent.identifier }]
      : []),
  ];

  return (
    <DialogPopup initialFocus={titleRef} showCloseButton={false} className="sm:max-w-2xl">
      <HotkeysProvider scope="issue-dialog" exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            setIsSubmitted(true);
            if (titleProblem !== undefined) {
              return;
            }
            onSubmit(request, {
              ...fields,
              title: fields.title.trim(),
              description: nullIfBlank(description),
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {request.kind === "edit" ? (
                <a
                  href={request.issue.url}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline"
                >
                  Edit {request.issue.identifier}
                </a>
              ) : (
                `New issue ${request.direction} ${request.reference.identifier}`
              )}
            </DialogTitle>
            <DialogDescription>
              {request.kind === "edit"
                ? "Changes are saved to Linear and can be undone."
                : `${
                    request.direction === "before"
                      ? `It will block ${request.reference.identifier}.`
                      : `${request.reference.identifier} will block it.`
                  } It is created in the same team as ${request.reference.identifier}.`}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-3">
            <Field label="Title">
              <Input
                ref={titleRef}
                aria-label="Title"
                autoComplete="off"
                value={fields.title}
                aria-invalid={isSubmitted && titleProblem !== undefined ? true : undefined}
                onChange={(event) => {
                  change({ title: event.target.value });
                }}
              />
            </Field>
            <Field label="Description">
              <Textarea
                aria-label="Description"
                className="min-h-32"
                placeholder="What needs to happen, and why?"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                }}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Status">
                <SelectCombobox
                  aria-label="Status"
                  options={(sourceStates.length === 0
                    ? [
                        {
                          id: fields.stateId,
                          name: fields.stateName,
                          type: fields.stateType,
                          color: fields.stateColor,
                        },
                      ]
                    : sourceStates
                  ).map((state) => ({
                    value: state.id,
                    label: state.name,
                    leading: <StatusIcon type={state.type} color={state.color} />,
                  }))}
                  value={fields.stateId}
                  onValueChange={(next) => {
                    const state = sourceStates.find((candidate) => candidate.id === next);
                    if (state !== undefined) {
                      change(stateFields(state));
                    }
                  }}
                />
              </Field>
              <Field label="Priority">
                <SelectCombobox
                  aria-label="Priority"
                  options={PRIORITIES.map((priority) => ({
                    value: String(priority.value),
                    label: priority.label,
                  }))}
                  value={String(fields.priority)}
                  onValueChange={(next) => {
                    const priority = PRIORITIES.find(
                      (candidate) => String(candidate.value) === next,
                    );
                    if (priority !== undefined) {
                      change({ priority: priority.value });
                    }
                  }}
                />
              </Field>
              <Field label="Assignee">
                <SelectCombobox<UserId | typeof NONE>
                  aria-label="Assignee"
                  options={[
                    { value: NONE, label: "No assignee" },
                    ...users.map((user) => ({ value: user.id, label: user.displayName })),
                  ]}
                  value={fields.assigneeId ?? NONE}
                  onValueChange={(next) => {
                    change({ assigneeId: next === NONE ? null : next });
                  }}
                />
              </Field>
              <Field label="Estimate">
                {team?.estimationType === "notUsed" ? (
                  <Input aria-label="Estimate" disabled value="Estimates are off" readOnly />
                ) : (
                  <SelectCombobox
                    aria-label="Estimate"
                    options={[
                      { value: NONE, label: "No estimate" },
                      ...estimateChoices.map((estimate) => ({
                        value: String(estimate),
                        label: estimateLabel(team, estimate),
                      })),
                    ]}
                    value={fields.estimate === null ? NONE : String(fields.estimate)}
                    onValueChange={(next) => {
                      change({
                        estimate:
                          estimateChoices.find((estimate) => String(estimate) === next) ?? null,
                      });
                    }}
                  />
                )}
              </Field>
              <Field label="Due date">
                <DateField
                  label="Due date"
                  isLabelHidden
                  size="sm"
                  value={fields.dueDate ?? undefined}
                  today={todayIsoDate()}
                  onValueChange={(next) => {
                    change({ dueDate: next ?? null });
                  }}
                />
              </Field>
              <Field label="Cycle">
                <SelectCombobox
                  aria-label="Cycle"
                  options={[
                    { value: NONE, label: "No cycle" },
                    ...cycleChoices.map((cycle) => ({ value: cycle.id, label: cycle.name })),
                  ]}
                  value={fields.cycleId ?? NONE}
                  onValueChange={(next) => {
                    const cycle = cycleChoices.find((candidate) => candidate.id === next);
                    change({ cycleId: cycle?.id ?? null, cycleName: cycle?.name ?? null });
                  }}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Project">
                <SelectCombobox
                  aria-label="Project"
                  options={[
                    { value: NO_PROJECT, label: "No project" },
                    ...projects.map((project) => ({ value: project.id, label: project.name })),
                  ]}
                  value={fields.projectId ?? NO_PROJECT}
                  onValueChange={(next) => {
                    const project = projects.find((candidate) => candidate.id === next);
                    const keepMilestone = project?.id === source.projectId;
                    change({
                      projectId: project?.id ?? null,
                      projectName: project?.name ?? null,
                      milestoneId: keepMilestone ? source.milestoneId : null,
                      milestoneName: keepMilestone ? source.milestoneName : null,
                    });
                  }}
                />
              </Field>
              <Field label="Milestone">
                {fields.projectId === null ? (
                  <Input aria-label="Milestone" disabled value="Pick a project first" readOnly />
                ) : (
                  <MilestoneField
                    key={fields.projectId}
                    collections={collections}
                    projectId={fields.projectId}
                    value={fields.milestoneId}
                    onChange={(milestone) => {
                      change({
                        milestoneId: milestone?.id ?? null,
                        milestoneName: milestone?.name ?? null,
                      });
                    }}
                  />
                )}
              </Field>
              <Field label="Parent issue">
                <SelectCombobox<IssueId | typeof NONE>
                  aria-label="Parent issue"
                  options={[
                    { value: NONE, label: "No parent" },
                    ...parentChoices.map((parent) => ({ value: parent.id, label: parent.label })),
                  ]}
                  value={fields.parent?.id ?? NONE}
                  onValueChange={(next) => {
                    const parent = parentChoices.find((candidate) => candidate.id === next);
                    change({
                      parent:
                        parent === undefined
                          ? null
                          : { id: parent.id, identifier: parent.identifier },
                    });
                  }}
                />
              </Field>
            </div>
            <Field label="Labels">
              <LabelsField
                labels={teamLabels}
                value={fields.labelIds}
                onToggle={(labelId) => {
                  setFields((current) => ({
                    ...current,
                    labelIds: current.labelIds.includes(labelId)
                      ? current.labelIds.filter((id) => id !== labelId)
                      : [...current.labelIds, labelId],
                  }));
                }}
              />
            </Field>
            <p role="alert" className="min-h-5 text-sm text-destructive-foreground">
              {isSubmitted ? titleProblem : undefined}
            </p>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" aria-keyshortcuts="Escape" onClick={onClose}>
              Cancel
              {isMobile ? undefined : <Kbd aria-hidden="true">Esc</Kbd>}
            </Button>
            <HotkeyButton type="submit" hotkey={SUBMIT_HOTKEY}>
              {request.kind === "edit" ? "Save" : "Create issue"}
            </HotkeyButton>
          </DialogFooter>
        </form>
      </HotkeysProvider>
    </DialogPopup>
  );
}

export function IssueDialog({
  request,
  ...props
}: {
  request: IssueDialogRequest | null;
  collections: PlanCollections;
  projects: readonly Project[];
  labels: readonly Label[];
  states: readonly WorkflowState[];
  users: readonly User[];
  issues: readonly Issue[];
  onClose: () => void;
  onSubmit: (request: IssueDialogRequest, fields: IssueFields) => void;
}) {
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(next) => {
        if (!next) {
          props.onClose();
        }
      }}
    >
      {request === null ? undefined : <IssueForm {...props} request={request} />}
    </Dialog>
  );
}
