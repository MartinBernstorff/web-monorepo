import { useLiveQuery } from "@tanstack/react-db";
import { useHotkey } from "@tanstack/react-hotkeys";
import {
  HotkeyButton,
  Kbd,
  KbdGroup,
  PickerPopover,
  runUndoable,
  showActionToast,
} from "@web-monorepo/ui-lib";
import type { PickerOption } from "@web-monorepo/ui-lib";
import {
  Background,
  Controls,
  MarkerType,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { useEffect, useState } from "react";

import {
  IssueIdSchema,
  IssueIdentifierSchema,
  RelationIdSchema,
} from "../../../shared/api/index.ts";
import type {
  Issue,
  IssueId,
  LabelId,
  MilestoneId,
  Priority,
  ProjectId,
  RelationId,
  StateId,
  UserId,
} from "../../../shared/api/index.ts";
import {
  CardFieldSchema,
  NO_ASSIGNEE,
  NO_FACET_FILTERS,
  NO_MILESTONE,
  readCardFields,
  readFacetFilters,
  writeCardFields,
  writeFacetFilters,
} from "../../../shared/config/index.ts";
import type { CardField, FacetFilters } from "../../../shared/config/index.ts";
import type { PlanCollections } from "../api/collections.ts";
import { CARD_FIELD_LABELS, cardHeight, toggleCardField } from "../model/card-fields.ts";
import { estimateLabel } from "../model/estimates.ts";
import { layoutKey, layoutPlan } from "../model/layout.ts";
import { activeFilterCount, filterMisses } from "../model/plan-filter.ts";
import type { Layout } from "../model/layout.ts";
import {
  transitiveBlockersOf,
  buildPlanGraph,
  descendantsOf,
  isOpen,
} from "../model/plan-graph.ts";
import { stateFields, teamStates } from "../model/workflow-states.ts";
import { BlocksEdge } from "./blocks-edge.tsx";
import { FacetFilterButtons } from "./facet-filters.tsx";
import { filterReasons } from "./filter-reasons.ts";
import type { FacetNamer } from "./filter-reasons.ts";
import type { BlocksFlowEdge } from "./blocks-edge.tsx";
import { heatEdgeStroke, heatFill, heatStroke } from "./heat.ts";
import { hoveredIssue, hoveredRelationId } from "./hovered.ts";
import { InProgressBandNode, IssueNode, LaneNode } from "./issue-node.tsx";
import { StatusIcon } from "./status-icon.tsx";
import { IssueDialog, editableFields } from "./issue-dialog.tsx";
import type { IssueDialogRequest, IssueFields, NewIssueDirection } from "./issue-dialog.tsx";
import type { InProgressBandFlowNode, IssueFlowNode, LaneFlowNode } from "./issue-node.tsx";
import { PRIORITIES, priorityLabel } from "./priorities.ts";

const NODE_TYPES = { issue: IssueNode, lane: LaneNode, inProgressBand: InProgressBandNode };
const EDGE_TYPES = { blocks: BlocksEdge };
const UNASSIGNED = "unassigned";
const NO_PROJECT = "none";
const WORKSPACE_LABEL = "workspace";
const NEW_ISSUE_URL = "https://linear.app";
const LEGEND_STEPS = [0, 0.25, 0.5, 0.75, 1];

type PickerKind =
  | "assignee"
  | "labels"
  | "blockedBy"
  | "blocking"
  | "project"
  | "milestone"
  | "status"
  | "priority";
type PickerState = { kind: PickerKind; issueId: IssueId; anchor: Element };

function persist(transaction: { when: (state: "settled") => Promise<unknown> }) {
  transaction.when("settled").catch((error: unknown) => {
    const reason = error instanceof Error ? ` ${error.message}` : "";
    showActionToast({ title: `Linear rejected the change, so it was undone.${reason}` });
  });
}

function newRelationId() {
  return RelationIdSchema.parse(crypto.randomUUID());
}

function draftIssue(reference: Issue, fields: IssueFields): Issue {
  return {
    ...fields,
    id: IssueIdSchema.parse(crypto.randomUUID()),
    identifier: IssueIdentifierSchema.parse("New"),
    url: NEW_ISSUE_URL,
    teamId: reference.teamId,
    blocks: [],
  };
}

function sameFields(a: IssueFields, b: IssueFields) {
  const sameLabels =
    a.labelIds.length === b.labelIds.length && a.labelIds.every((id) => b.labelIds.includes(id));
  return (
    sameLabels && JSON.stringify({ ...a, labelIds: [] }) === JSON.stringify({ ...b, labelIds: [] })
  );
}

function useLayout(graph: ReturnType<typeof buildPlanGraph>, nodeHeight: number) {
  const key = layoutKey(graph, nodeHeight);
  const [layout, setLayout] = useState<{ key: string; value: Layout } | null>(null);
  const currentKey = layout?.key;
  useEffect(() => {
    if (currentKey === key) {
      return;
    }
    let cancelled = false;
    const run = async () => {
      const value = await layoutPlan(graph, nodeHeight);
      if (!cancelled) {
        setLayout({ key, value });
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [graph, nodeHeight, key, currentKey]);
  return layout?.value;
}

function CardFieldsButton({
  fields,
  onChange,
}: {
  fields: readonly CardField[];
  onChange: (fields: readonly CardField[]) => void;
}) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  return (
    <>
      <HotkeyButton
        hotkey="Shift+C"
        size="sm"
        variant="outline"
        onClick={(event) => {
          setAnchor(event.currentTarget);
        }}
      >
        Card fields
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
        placeholder="Show on cards…"
        options={CardFieldSchema.options.map((field) => ({
          value: field,
          label: CARD_FIELD_LABELS[field],
        }))}
        selected={fields}
        onPick={(field) => {
          onChange(toggleCardField(fields, field));
        }}
      />
    </>
  );
}

function FitButton() {
  const { fitView } = useReactFlow();
  return (
    <HotkeyButton
      hotkey="F"
      size="sm"
      variant="outline"
      onClick={() => {
        void fitView({ duration: 200 });
      }}
    >
      Fit
    </HotkeyButton>
  );
}

function Legend({ longestChain }: { longestChain: number }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-background/95 p-3 text-xs shadow-sm">
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">Chain length</span>
        <span>1</span>
        <span className="flex">
          {LEGEND_STEPS.map((heat) => (
            <span
              key={heat}
              className="h-3 w-5 border-2 first:rounded-s last:rounded-e"
              style={{ backgroundColor: heatFill(heat), borderColor: heatStroke(heat) }}
            />
          ))}
        </span>
        <span>{longestChain}</span>
      </div>
      <div className="flex items-center gap-2">
        <span className="flex h-5 w-7 items-center justify-center rounded-sm bg-sky-500/15 ring-1 ring-sky-500/40 ring-inset">
          <span className="h-3 w-5 rounded-sm border-4 bg-card" />
        </span>
        <span className="text-muted-foreground">Blue band, thick border: in progress</span>
      </div>
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 text-muted-foreground">
        <span className="col-span-2 font-medium text-foreground">Hover an issue</span>
        <Kbd>I</Kbd>
        <span>Assign to me</span>
        <Kbd>⌥ W</Kbd>
        <span>Assign to me + workspace label</span>
        <Kbd>⇧ A</Kbd>
        <span>Assign…</span>
        <Kbd>S</Kbd>
        <span>Status…</span>
        <Kbd>P</Kbd>
        <span>Priority…</span>
        <Kbd>L</Kbd>
        <span>Labels…</span>
        <Kbd>⇧ P</Kbd>
        <span>Project…</span>
        <Kbd>⇧ M</Kbd>
        <span>Milestone…</span>
        <KbdGroup>
          <Kbd>M</Kbd>
          <Kbd>B</Kbd>
        </KbdGroup>
        <span>Blocked by…</span>
        <Kbd>B</Kbd>
        <span>New issue before…</span>
        <Kbd>A</Kbd>
        <span>New issue after…</span>
        <Kbd>E</Kbd>
        <span>Edit (or click)</span>
        <span className="col-span-2 mt-1 font-medium text-foreground">Hover an arrow</span>
        <Kbd>D</Kbd>
        <span>Remove the relation</span>
      </div>
    </div>
  );
}

function MilestonePicker({
  collections,
  issue,
  projectId,
  open,
  onOpenChange,
  anchor,
  onPick,
}: {
  collections: PlanCollections;
  issue: Issue;
  projectId: ProjectId;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: Element;
  onPick: (milestone: { id: MilestoneId; name: string } | null) => void;
}) {
  const { milestones } = collections.forProject(projectId);
  const milestoneList = useLiveQuery({
    query: (q) => q.from({ milestone: milestones }).orderBy(({ milestone }) => milestone.sortOrder),
  }).data;
  return (
    <PickerPopover
      open={open}
      onOpenChange={onOpenChange}
      anchor={anchor}
      placeholder={`Milestone for ${issue.identifier}…`}
      options={[
        { value: NO_MILESTONE, label: "No milestone" },
        ...milestoneList.map((milestone) => ({ value: milestone.id, label: milestone.name })),
      ]}
      selected={[issue.milestoneId ?? NO_MILESTONE]}
      onPick={(value) => {
        onPick(milestoneList.find((milestone) => milestone.id === value) ?? null);
      }}
    />
  );
}

export function ProjectPlan({
  collections,
  projectId,
}: {
  collections: PlanCollections;
  projectId: ProjectId;
}) {
  const { issues, milestones, createIssue } = collections.forProject(projectId);
  const projects = useLiveQuery({
    query: (q) =>
      q.from({ project: collections.projects }).orderBy(({ project }) => project.updatedAt, "desc"),
  }).data;
  const issueQuery = useLiveQuery({ query: (q) => q.from({ issue: issues }) });
  const issueList = issueQuery.data;
  const milestoneList = useLiveQuery({
    query: (q) => q.from({ milestone: milestones }).orderBy(({ milestone }) => milestone.sortOrder),
  }).data;
  const users = useLiveQuery({
    query: (q) => q.from({ user: collections.users }).orderBy(({ user }) => user.name),
  }).data;
  const labels = useLiveQuery({
    query: (q) => q.from({ label: collections.labels }).orderBy(({ label }) => label.name),
  }).data;
  const states = useLiveQuery({ query: (q) => q.from({ state: collections.states }) }).data;
  const teams = useLiveQuery({ query: (q) => q.from({ team: collections.teams }) }).data;
  const viewerId = useLiveQuery({ query: (q) => q.from({ viewer: collections.viewer }) }).data[0]
    ?.id;

  const [facetFilters, setFacetFilters] = useState(() => readFacetFilters(projectId));
  const [cardFields, setCardFields] = useState(() => readCardFields(projectId));
  const nodeHeight = cardHeight(cardFields);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [dialog, setDialog] = useState<IssueDialogRequest | null>(null);

  const graph = buildPlanGraph({ issues: issueList, projectId, filter: facetFilters });
  const projectIssues = issueList.filter((issue) => issue.projectId === projectId && isOpen(issue));
  const layout = useLayout(graph, nodeHeight);

  const issueById = new Map(issueList.map((issue) => [issue.id, issue]));
  const userById = new Map(users.map((user) => [user.id, user]));
  const labelById = new Map(labels.map((label) => [label.id, label]));
  const stateById = new Map(states.map((state) => [state.id, state]));
  const teamById = new Map(teams.map((team) => [team.id, team]));

  const changeFacetFilters = (next: FacetFilters) => {
    setFacetFilters(next);
    writeFacetFilters(projectId, next);
  };

  const changeCardFields = (next: readonly CardField[]) => {
    setCardFields(next);
    writeCardFields(projectId, next);
  };

  const userName = (id: UserId | null) =>
    id === null ? null : (userById.get(id)?.displayName ?? "Unknown user");

  const setAssignee = (issue: Issue, assigneeId: UserId | null) => {
    const previous = issue.assigneeId;
    if (previous === assigneeId) {
      return;
    }
    runUndoable({
      message:
        assigneeId === null
          ? `Unassigned ${issue.identifier}`
          : `Assigned ${issue.identifier} to ${userName(assigneeId)}`,
      apply: () => {
        persist(
          issues.update(issue.id, (draft) => {
            draft.assigneeId = assigneeId;
          }),
        );
      },
      revert: () => {
        persist(
          issues.update(issue.id, (draft) => {
            draft.assigneeId = previous;
          }),
        );
      },
    });
  };

  const setStatus = (issue: Issue, stateId: StateId) => {
    const state = stateById.get(stateId);
    if (state === undefined || issue.stateId === stateId) {
      return;
    }
    const previous = {
      stateId: issue.stateId,
      stateType: issue.stateType,
      stateName: issue.stateName,
      stateColor: issue.stateColor,
    };
    const apply = (values: typeof previous) => {
      persist(
        issues.update(issue.id, (draft) => {
          draft.stateId = values.stateId;
          draft.stateType = values.stateType;
          draft.stateName = values.stateName;
          draft.stateColor = values.stateColor;
        }),
      );
    };
    runUndoable({
      message: `Moved ${issue.identifier} to ${state.name}`,
      apply: () => {
        apply(stateFields(state));
      },
      revert: () => {
        apply(previous);
      },
    });
  };

  const setPriority = (issue: Issue, priority: Priority) => {
    const previous = issue.priority;
    if (previous === priority) {
      return;
    }
    const label = PRIORITIES.find((candidate) => candidate.value === priority)?.label ?? "";
    const apply = (value: Priority) => {
      persist(
        issues.update(issue.id, (draft) => {
          draft.priority = value;
        }),
      );
    };
    runUndoable({
      message: `Set ${issue.identifier} to ${label}`,
      apply: () => {
        apply(priority);
      },
      revert: () => {
        apply(previous);
      },
    });
  };

  const takeForWorkspace = (issue: Issue) => {
    const label = labels.find(
      (candidate) =>
        candidate.name.toLowerCase() === WORKSPACE_LABEL &&
        (candidate.teamId === null || candidate.teamId === issue.teamId),
    );
    if (label === undefined || viewerId === undefined) {
      showActionToast({ title: `No “${WORKSPACE_LABEL}” label for ${issue.identifier}’s team` });
      return;
    }
    if (issue.assigneeId === viewerId && issue.labelIds.includes(label.id)) {
      return;
    }
    const previous = { assigneeId: issue.assigneeId, labelIds: issue.labelIds };
    const next = {
      assigneeId: viewerId,
      labelIds: issue.labelIds.includes(label.id) ? issue.labelIds : [...issue.labelIds, label.id],
    };
    const apply = (values: typeof previous) => {
      persist(
        issues.update(issue.id, (draft) => {
          draft.assigneeId = values.assigneeId;
          draft.labelIds = values.labelIds;
        }),
      );
    };
    runUndoable({
      message: `Took ${issue.identifier} into a workspace`,
      apply: () => {
        apply(next);
      },
      revert: () => {
        apply(previous);
      },
    });
  };

  const toggleLabel = (issue: Issue, labelId: LabelId) => {
    const name = labelById.get(labelId)?.name ?? "label";
    const add = () => {
      persist(
        issues.update(issue.id, (draft) => {
          draft.labelIds = [...draft.labelIds.filter((id) => id !== labelId), labelId];
        }),
      );
    };
    const remove = () => {
      persist(
        issues.update(issue.id, (draft) => {
          draft.labelIds = draft.labelIds.filter((id) => id !== labelId);
        }),
      );
    };
    const has = issue.labelIds.includes(labelId);
    runUndoable({
      message: has
        ? `Removed ${name} from ${issue.identifier}`
        : `Added ${name} to ${issue.identifier}`,
      apply: has ? remove : add,
      revert: has ? add : remove,
    });
  };

  const addBlock = (blocker: Issue, blockedId: IssueId) => {
    const relationId = newRelationId();
    persist(
      issues.update(blocker.id, (draft) => {
        draft.blocks = [...draft.blocks, { relationId, blockedId }];
      }),
    );
    return relationId;
  };

  const removeBlock = (blockerId: IssueId, relationId: RelationId) => {
    persist(
      issues.update(blockerId, (draft) => {
        draft.blocks = draft.blocks.filter((block) => block.relationId !== relationId);
      }),
    );
  };

  const addBlocker = (blocked: Issue, blocker: Issue) => {
    let relationId: RelationId | undefined;
    runUndoable({
      message: `${blocked.identifier} is blocked by ${blocker.identifier}`,
      apply: () => {
        relationId = addBlock(blocker, blocked.id);
      },
      revert: () => {
        if (relationId !== undefined) {
          removeBlock(blocker.id, relationId);
        }
      },
    });
  };

  const removeRelation = (relationId: RelationId) => {
    const blocker = issueList.find((issue) =>
      issue.blocks.some((block) => block.relationId === relationId),
    );
    const block = blocker?.blocks.find((candidate) => candidate.relationId === relationId);
    if (blocker === undefined || block === undefined) {
      return;
    }
    const blocked = issueById.get(block.blockedId);
    runUndoable({
      message: `${blocker.identifier} no longer blocks ${blocked?.identifier ?? "that issue"}`,
      apply: () => {
        removeBlock(blocker.id, relationId);
      },
      revert: () => {
        addBlock(blocker, block.blockedId);
      },
    });
  };

  const setProject = (issue: Issue, nextProjectId: ProjectId | null) => {
    if (issue.projectId === nextProjectId) {
      return;
    }
    const previous = {
      projectId: issue.projectId,
      projectName: issue.projectName,
      milestoneId: issue.milestoneId,
      milestoneName: issue.milestoneName,
    };
    const next = {
      projectId: nextProjectId,
      projectName: projects.find((project) => project.id === nextProjectId)?.name ?? null,
      milestoneId: null,
      milestoneName: null,
    };
    const apply = (values: typeof previous) => {
      persist(
        issues.update(issue.id, (draft) => {
          draft.projectId = values.projectId;
          draft.projectName = values.projectName;
          draft.milestoneId = values.milestoneId;
          draft.milestoneName = values.milestoneName;
        }),
      );
    };
    runUndoable({
      message:
        next.projectName === null
          ? `Removed ${issue.identifier} from its project`
          : `Moved ${issue.identifier} to ${next.projectName}`,
      apply: () => {
        apply(next);
      },
      revert: () => {
        apply(previous);
      },
    });
  };

  const setMilestone = (issue: Issue, milestone: { id: MilestoneId; name: string } | null) => {
    if (issue.milestoneId === (milestone?.id ?? null)) {
      return;
    }
    const previous = { milestoneId: issue.milestoneId, milestoneName: issue.milestoneName };
    const next = { milestoneId: milestone?.id ?? null, milestoneName: milestone?.name ?? null };
    const apply = (values: typeof previous) => {
      persist(
        issues.update(issue.id, (draft) => {
          draft.milestoneId = values.milestoneId;
          draft.milestoneName = values.milestoneName;
        }),
      );
    };
    runUndoable({
      message:
        milestone === null
          ? `Removed ${issue.identifier} from its milestone`
          : `Moved ${issue.identifier} to ${milestone.name}`,
      apply: () => {
        apply(next);
      },
      revert: () => {
        apply(previous);
      },
    });
  };

  const editIssue = (issue: Issue, fields: IssueFields) => {
    const before = editableFields(issue);
    if (sameFields(before, fields)) {
      return;
    }
    const apply = (values: IssueFields) => {
      persist(
        issues.update(issue.id, (draft) => {
          Object.assign(draft, values);
        }),
      );
    };
    runUndoable({
      message: `Saved ${issue.identifier}`,
      apply: () => {
        apply(fields);
      },
      revert: () => {
        apply(before);
      },
    });
  };

  const addIssue = (direction: NewIssueDirection, reference: Issue, fields: IssueFields) => {
    const draft = draftIssue(reference, fields);
    const relationId = newRelationId();
    const issue =
      direction === "before"
        ? { ...draft, blocks: [{ relationId, blockedId: reference.id }] }
        : draft;
    runUndoable({
      message: `Created “${fields.title}” ${direction} ${reference.identifier}`,
      apply: () => {
        persist(
          createIssue({
            issue,
            stateId: fields.stateId,
            blockedBy: direction === "after" ? { issueId: reference.id, relationId } : null,
          }),
        );
      },
      revert: () => {
        if (issues.has(issue.id)) {
          persist(issues.delete(issue.id));
        }
      },
    });
  };

  const openNewIssue = (direction: NewIssueDirection) => {
    const target = hoveredIssue();
    const reference = target === undefined ? undefined : issueById.get(target.id);
    if (reference !== undefined) {
      setDialog({ kind: "create", direction, reference });
    }
  };

  const openEdit = (id: string) => {
    const issue = issueById.get(IssueIdSchema.parse(id));
    if (issue !== undefined) {
      setDialog({ kind: "edit", issue });
    }
  };

  const openPicker = (kind: PickerKind) => {
    const target = hoveredIssue();
    if (target !== undefined && issueById.has(target.id)) {
      setPicker({ kind, issueId: target.id, anchor: target.element });
    }
  };

  const hotkeysEnabled = picker === null && dialog === null;
  useHotkey(
    "I",
    () => {
      const target = hoveredIssue();
      const issue = target === undefined ? undefined : issueById.get(target.id);
      if (issue !== undefined && viewerId !== undefined) {
        setAssignee(issue, issue.assigneeId === viewerId ? null : viewerId);
      }
    },
    { enabled: hotkeysEnabled },
  );
  useHotkey(
    "W",
    () => {
      const target = hoveredIssue();
      const issue = target === undefined ? undefined : issueById.get(target.id);
      if (issue !== undefined) {
        takeForWorkspace(issue);
      }
    },
    { enabled: hotkeysEnabled },
  );
  useHotkey("Shift+A", () => openPicker("assignee"), { enabled: hotkeysEnabled });
  useHotkey("Shift+P", () => openPicker("project"), { enabled: hotkeysEnabled });
  useHotkey(
    "Shift+M",
    () => {
      const target = hoveredIssue();
      const issue = target === undefined ? undefined : issueById.get(target.id);
      if (issue?.projectId === null) {
        showActionToast({ title: `${issue.identifier} has no project, so it has no milestones.` });
        return;
      }
      openPicker("milestone");
    },
    { enabled: hotkeysEnabled },
  );
  useHotkey("B", () => openNewIssue("before"), { enabled: hotkeysEnabled });
  const editHovered = () => {
    const target = hoveredIssue();
    if (target !== undefined) {
      openEdit(target.id);
    }
  };
  useHotkey("Enter", editHovered, { enabled: hotkeysEnabled, ignoreInputs: true });
  useHotkey("E", editHovered, { enabled: hotkeysEnabled });
  useHotkey("A", () => openNewIssue("after"), { enabled: hotkeysEnabled });
  useHotkey("L", () => openPicker("labels"), { enabled: hotkeysEnabled });
  useHotkey("S", () => openPicker("status"), { enabled: hotkeysEnabled });
  useHotkey("P", () => openPicker("priority"), { enabled: hotkeysEnabled });
  useHotkey(["M", "B"], () => openPicker("blockedBy"), { enabled: hotkeysEnabled });
  useHotkey(["M", "X"], () => openPicker("blocking"), { enabled: hotkeysEnabled });
  useHotkey(
    "D",
    () => {
      const relationId = hoveredRelationId();
      if (relationId !== undefined) {
        removeRelation(relationId);
      }
    },
    { enabled: hotkeysEnabled },
  );

  const milestoneById = new Map(milestoneList.map((milestone) => [milestone.id, milestone]));
  const namer: FacetNamer = {
    milestone: (key) =>
      key === NO_MILESTONE ? "No milestone" : (milestoneById.get(key)?.name ?? "Unknown milestone"),
    assignee: (key) => (key === NO_ASSIGNEE ? "No assignee" : (userName(key) ?? "Unknown user")),
    labels: (id) => labelById.get(id)?.name ?? "Unknown label",
    priority: priorityLabel,
    status: (name) => name,
  };

  const flowNodes: (IssueFlowNode | LaneFlowNode | InProgressBandFlowNode)[] = (
    layout?.inProgressBands ?? []
  ).map((band) => ({
    id: `in-progress-band:${band.x},${band.y}`,
    type: "inProgressBand",
    position: { x: band.x, y: band.y },
    width: band.width,
    height: band.height,
    zIndex: -1,
    selectable: false,
    style: { pointerEvents: "none" },
    data: {},
  }));
  const lanes = [
    {
      id: "lane:unconnected",
      position: layout?.unconnectedLane,
      label: "Not blocking or blocked by anything",
    },
    {
      id: "lane:blocked-only-by-filtered",
      position: layout?.blockedOnlyByFilteredLane,
      label: "Blocked only by filtered-out issues",
    },
  ];
  for (const lane of lanes) {
    if (lane.position !== null && lane.position !== undefined) {
      flowNodes.push({
        id: lane.id,
        type: "lane",
        position: lane.position,
        data: { label: lane.label },
        selectable: false,
      });
    }
  }
  for (const node of graph.nodes) {
    const position = layout?.positions.get(node.issue.id);
    if (position !== undefined) {
      flowNodes.push({
        id: node.issue.id,
        type: "issue",
        position,
        style: { pointerEvents: "all" },
        className: "hover:z-1000!",
        data: {
          plan: node,
          fields: cardFields,
          height: nodeHeight,
          assigneeName: userName(node.issue.assigneeId),
          estimateLabel:
            node.issue.estimate === null
              ? null
              : estimateLabel(teamById.get(node.issue.teamId), node.issue.estimate),
          labels: node.issue.labelIds.flatMap((id) => labelById.get(id) ?? []),
          filterReasons:
            node.kind === "filtered"
              ? filterReasons(filterMisses(node.issue, facetFilters), namer)
              : [],
        },
      });
    }
  }
  const flowEdges: BlocksFlowEdge[] = graph.edges.map((edge) => ({
    id: edge.relationId,
    type: "blocks",
    source: edge.from,
    target: edge.to,
    className: "group/edge pointer-events-auto!",
    markerEnd: { type: MarkerType.ArrowClosed, color: heatEdgeStroke(edge.heat) },
    data: { plan: edge },
  }));

  const pickedIssue = picker === null ? undefined : issueById.get(picker.issueId);
  const closePicker = (open: boolean) => {
    if (!open) {
      setPicker(null);
    }
  };

  const renderPicker = () => {
    if (picker === null || pickedIssue === undefined) {
      return;
    }
    const shared = { open: true, onOpenChange: closePicker, anchor: picker.anchor };
    if (picker.kind === "assignee") {
      const options: PickerOption<UserId | typeof UNASSIGNED>[] = [
        { value: UNASSIGNED, label: "No assignee" },
        ...users
          .toSorted((a, b) => Number(b.id === viewerId) - Number(a.id === viewerId))
          .map((user) => ({
            value: user.id,
            label: user.displayName,
            detail: user.id === viewerId ? "me" : user.name,
          })),
      ];
      return (
        <PickerPopover
          {...shared}
          placeholder={`Assign ${pickedIssue.identifier} to…`}
          options={options}
          selected={[pickedIssue.assigneeId ?? UNASSIGNED]}
          onPick={(value) => {
            setAssignee(pickedIssue, value === UNASSIGNED ? null : value);
          }}
        />
      );
    }
    if (picker.kind === "project") {
      return (
        <PickerPopover
          {...shared}
          placeholder={`Move ${pickedIssue.identifier} to project…`}
          options={[
            { value: NO_PROJECT, label: "No project" },
            ...projects.map((project) => ({ value: project.id, label: project.name })),
          ]}
          selected={[pickedIssue.projectId ?? NO_PROJECT]}
          onPick={(value) => {
            setProject(pickedIssue, value === NO_PROJECT ? null : value);
          }}
        />
      );
    }
    if (picker.kind === "milestone") {
      if (pickedIssue.projectId === null) {
        return;
      }
      return (
        <MilestonePicker
          {...shared}
          collections={collections}
          issue={pickedIssue}
          projectId={pickedIssue.projectId}
          onPick={(milestone) => {
            setMilestone(pickedIssue, milestone);
          }}
        />
      );
    }
    if (picker.kind === "status") {
      return (
        <PickerPopover
          {...shared}
          placeholder={`Status for ${pickedIssue.identifier}…`}
          numberHotkeys
          options={teamStates(states, pickedIssue.teamId).map((state) => ({
            value: state.id,
            label: state.name,
            leading: <StatusIcon type={state.type} color={state.color} />,
          }))}
          selected={[pickedIssue.stateId]}
          onPick={(stateId) => {
            setStatus(pickedIssue, stateId);
          }}
        />
      );
    }
    if (picker.kind === "priority") {
      return (
        <PickerPopover
          {...shared}
          placeholder={`Priority for ${pickedIssue.identifier}…`}
          numberHotkeys
          options={PRIORITIES.map((priority) => ({
            value: String(priority.value),
            label: priority.label,
          }))}
          selected={[String(pickedIssue.priority)]}
          onPick={(value) => {
            const priority = PRIORITIES.find((candidate) => String(candidate.value) === value);
            if (priority !== undefined) {
              setPriority(pickedIssue, priority.value);
            }
          }}
        />
      );
    }
    if (picker.kind === "labels") {
      return (
        <PickerPopover
          {...shared}
          closeOnPick={false}
          placeholder={`Labels for ${pickedIssue.identifier}…`}
          options={labels
            .filter((label) => label.teamId === null || label.teamId === pickedIssue.teamId)
            .map((label) => ({ value: label.id, label: label.name }))}
          selected={pickedIssue.labelIds}
          onPick={(labelId) => {
            const latest = issues.get(pickedIssue.id);
            if (latest !== undefined) {
              toggleLabel(latest, labelId);
            }
          }}
        />
      );
    }
    if (picker.kind === "blocking") {
      const excluded = transitiveBlockersOf(issueList, pickedIssue.id);
      const candidates = issueList.filter(
        (issue) =>
          isOpen(issue) &&
          !excluded.has(issue.id) &&
          !pickedIssue.blocks.some((block) => block.blockedId === issue.id),
      );
      return (
        <PickerPopover
          {...shared}
          placeholder={`${pickedIssue.identifier} is blocking…`}
          options={candidates.map((issue) => ({
            value: issue.id,
            label: `${issue.identifier} ${issue.title}`,
            detail: issue.projectId === projectId ? undefined : (issue.projectName ?? undefined),
          }))}
          selected={[]}
          onPick={(blockedId) => {
            const blocked = issueById.get(blockedId);
            if (blocked !== undefined) {
              addBlocker(blocked, pickedIssue);
            }
          }}
        />
      );
    }
    const excluded = descendantsOf(issueList, pickedIssue.id);
    const candidates = issueList.filter(
      (issue) =>
        isOpen(issue) &&
        !excluded.has(issue.id) &&
        !issue.blocks.some((block) => block.blockedId === pickedIssue.id),
    );
    return (
      <PickerPopover
        {...shared}
        placeholder={`${pickedIssue.identifier} is blocked by…`}
        options={candidates.map((issue) => ({
          value: issue.id,
          label: `${issue.identifier} ${issue.title}`,
          detail: issue.projectId === projectId ? undefined : (issue.projectName ?? undefined),
        }))}
        selected={[]}
        onPick={(blockerId) => {
          const blocker = issueById.get(blockerId);
          if (blocker !== undefined) {
            addBlocker(pickedIssue, blocker);
          }
        }}
      />
    );
  };

  return (
    <ReactFlowProvider>
      <div className="flex min-h-12 flex-wrap items-center gap-2 border-b px-3 py-2">
        <FacetFilterButtons
          issues={projectIssues}
          labels={labels}
          milestones={milestoneList}
          users={users}
          viewerId={viewerId}
          filters={facetFilters}
          onChange={changeFacetFilters}
        />
        <HotkeyButton
          hotkey="0"
          size="sm"
          variant="ghost"
          disabled={activeFilterCount(facetFilters) === 0}
          onClick={() => {
            changeFacetFilters(NO_FACET_FILTERS);
          }}
        >
          Clear filters
        </HotkeyButton>
        <CardFieldsButton fields={cardFields} onChange={changeCardFields} />
        <span className="ms-auto text-muted-foreground text-sm tabular-nums">
          Longest chain: {graph.longestChain}
        </span>
        <FitButton />
      </div>
      <div className="relative min-h-0 flex-1">
        {issueQuery.isLoading || layout === undefined ? (
          <div className="grid h-full place-items-center text-muted-foreground text-sm">
            Loading issues…
          </div>
        ) : (
          <ReactFlow<IssueFlowNode | LaneFlowNode | InProgressBandFlowNode, BlocksFlowEdge>
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            fitView
            onNodeClick={(event, node) => {
              const clickedLink =
                event.target instanceof Element && event.target.closest("a") !== null;
              if (node.type === "issue" && !clickedLink) {
                openEdit(node.id);
              }
            }}
            minZoom={0.1}
            proOptions={{ hideAttribution: true }}
          >
            <Background />
            <Controls showInteractive={false} />
            <Panel position="bottom-right">
              <Legend longestChain={graph.longestChain} />
            </Panel>
          </ReactFlow>
        )}
      </div>
      {renderPicker()}
      <IssueDialog
        request={dialog}
        collections={collections}
        projects={projects}
        labels={labels}
        states={states}
        users={users}
        issues={issueList}
        onClose={() => {
          setDialog(null);
        }}
        onSubmit={(request, fields) => {
          if (request.kind === "edit") {
            const latest = issues.get(request.issue.id) ?? request.issue;
            editIssue(latest, fields);
          } else {
            addIssue(request.direction, request.reference, fields);
          }
          setDialog(null);
        }}
      />
    </ReactFlowProvider>
  );
}
