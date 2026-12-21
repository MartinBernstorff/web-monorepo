import { useLiveQuery } from "@tanstack/react-db";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  Input,
  Kbd,
  PickerPopover,
  SelectCombobox,
  Textarea,
  useIsMobile,
} from "@web-monorepo/ui-lib";
import type { SelectComboboxOption } from "@web-monorepo/ui-lib";
import { useRef, useState } from "react";

import type {
  Issue,
  Label,
  LabelId,
  MilestoneId,
  Project,
  ProjectId,
  StateId,
  WorkflowState,
} from "../../../shared/api/index.ts";
import type { PlanCollections } from "../api/collections.ts";
import { teamStates } from "../model/workflow-states.ts";
import { StatusIcon } from "./status-icon.tsx";

export type NewIssueDirection = "before" | "after";

export type IssueDialogRequest =
  | { kind: "create"; direction: NewIssueDirection; reference: Issue }
  | { kind: "edit"; issue: Issue };

export type IssueFields = {
  title: string;
  description: string | null;
  labelIds: LabelId[];
  stateId: StateId | null;
  projectId: ProjectId | null;
  milestoneId: MilestoneId | null;
};

const NO_PROJECT = "none";
const NO_MILESTONE = "none";
const DEFAULT_STATE = "default";
const DEFAULT_STATE_OPTION = { value: DEFAULT_STATE, label: "Team default" } as const;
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
  onChange: (milestoneId: MilestoneId | null) => void;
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
        onChange(next === NO_MILESTONE ? null : next);
      }}
    />
  );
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
  onClose,
  onSubmit,
}: {
  collections: PlanCollections;
  request: IssueDialogRequest;
  projects: readonly Project[];
  labels: readonly Label[];
  states: readonly WorkflowState[];
  onClose: () => void;
  onSubmit: (request: IssueDialogRequest, fields: IssueFields) => void;
}) {
  const isMobile = useIsMobile();
  const titleRef = useRef<HTMLInputElement>(null);
  const source = request.kind === "edit" ? request.issue : request.reference;
  const [title, setTitle] = useState(request.kind === "edit" ? request.issue.title : "");
  const [description, setDescription] = useState(
    request.kind === "edit" ? (request.issue.description ?? "") : "",
  );
  const [projectId, setProjectId] = useState(source.projectId);
  const [milestoneId, setMilestoneId] = useState(source.milestoneId);
  const [labelIds, setLabelIds] = useState(source.labelIds);
  const [stateId, setStateId] = useState(request.kind === "edit" ? request.issue.stateId : null);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const titleProblem = title.trim() === "" ? "Enter a title." : undefined;
  const statusOptions: SelectComboboxOption<StateId | typeof DEFAULT_STATE>[] = [
    ...(request.kind === "create" ? [DEFAULT_STATE_OPTION] : []),
    ...teamStates(states, source.teamId).map((state) => ({
      value: state.id,
      label: state.name,
      leading: <StatusIcon type={state.type} color={state.color} />,
    })),
  ];
  const teamLabels = labels.filter(
    (label) => label.teamId === null || label.teamId === source.teamId,
  );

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
              title: title.trim(),
              description: nullIfBlank(description),
              labelIds,
              stateId,
              projectId,
              milestoneId,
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
            <div className="flex flex-col gap-1 text-sm">
              Title
              <Input
                ref={titleRef}
                aria-label="Title"
                autoComplete="off"
                value={title}
                aria-invalid={isSubmitted && titleProblem !== undefined ? true : undefined}
                onChange={(event) => {
                  setTitle(event.target.value);
                }}
              />
            </div>
            <div className="flex flex-col gap-1 text-sm">
              Description
              <Textarea
                aria-label="Description"
                className="min-h-48"
                placeholder="What needs to happen, and why?"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                }}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1 text-sm">
                Status
                <SelectCombobox
                  aria-label="Status"
                  options={statusOptions}
                  value={stateId ?? DEFAULT_STATE}
                  onValueChange={(next) => {
                    setStateId(next === DEFAULT_STATE ? null : next);
                  }}
                />
              </div>
              <div className="flex flex-col gap-1 text-sm">
                Project
                <SelectCombobox
                  aria-label="Project"
                  options={[
                    { value: NO_PROJECT, label: "No project" },
                    ...projects.map((project) => ({ value: project.id, label: project.name })),
                  ]}
                  value={projectId ?? NO_PROJECT}
                  onValueChange={(next) => {
                    const nextProject = next === NO_PROJECT ? null : next;
                    setProjectId(nextProject);
                    setMilestoneId(nextProject === source.projectId ? source.milestoneId : null);
                  }}
                />
              </div>
              <div className="flex flex-col gap-1 text-sm">
                Milestone
                {projectId === null ? (
                  <Input aria-label="Milestone" disabled value="Pick a project first" readOnly />
                ) : (
                  <MilestoneField
                    key={projectId}
                    collections={collections}
                    projectId={projectId}
                    value={milestoneId}
                    onChange={setMilestoneId}
                  />
                )}
              </div>
            </div>
            <div className="flex flex-col gap-1 text-sm">
              Labels
              <LabelsField
                labels={teamLabels}
                value={labelIds}
                onToggle={(labelId) => {
                  setLabelIds((current) =>
                    current.includes(labelId)
                      ? current.filter((id) => id !== labelId)
                      : [...current, labelId],
                  );
                }}
              />
            </div>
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
