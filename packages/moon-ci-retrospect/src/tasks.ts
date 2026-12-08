export type ActionStatus =
  | "running"
  | "passed"
  | "failed"
  | "timed-out"
  | "aborted"
  | "invalid"
  | "failed-and-abort"
  | "skipped"
  | "cached"
  | "cached-from-remote";

export type Duration = { secs: number; nanos: number };

type Operation = {
  meta: { type: "task-execution"; command: string } | { type: Exclude<string, "task-execution"> };
};

export type Action = {
  status: ActionStatus;
  node:
    | { action: "run-task"; params: { target: string } }
    | { action: Exclude<string, "run-task"> };
  operations: Operation[];
  duration: Duration | null;
};

export type MoonReport = { actions: Action[] };

export type TaskInfo = {
  project: string;
  task: string;
  command: string | undefined;
  status: ActionStatus;
  duration: Duration | null;
};

const failedStatuses: ReadonlySet<ActionStatus> = new Set([
  "failed",
  "timed-out",
  "aborted",
  "invalid",
  "failed-and-abort",
]);

export function isFailure(status: ActionStatus): boolean {
  return failedStatuses.has(status);
}

export function taskInfoOf(action: Action): TaskInfo | undefined {
  if (action.node.action !== "run-task" || !("params" in action.node)) {
    return undefined;
  }
  const [project = "unknown", task = "unknown"] = action.node.params.target.split(":");
  const execution = action.operations.find((operation) => operation.meta.type === "task-execution");
  return {
    project,
    task,
    command: execution && "command" in execution.meta ? execution.meta.command : undefined,
    status: action.status,
    duration: action.duration,
  };
}

const statusOrder: readonly ActionStatus[] = [
  "passed",
  "cached",
  "cached-from-remote",
  "skipped",
  "running",
  "invalid",
  "aborted",
  "timed-out",
  "failed-and-abort",
  "failed",
];

export function orderTasks(tasks: readonly TaskInfo[]): TaskInfo[] {
  return tasks.toSorted(
    (a, b) =>
      statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) ||
      `${a.project}:${a.task}`.localeCompare(`${b.project}:${b.task}`),
  );
}

export function encodeComponent(component: string): string {
  return component
    .replaceAll("/", "-")
    .replace(/[.-]+$/u, "")
    .replace(/^[.-]+/u, "");
}

const unitWidth = "minutes".length;

const formatUnit = (count: number, singular: string) =>
  `${String(count).padStart(2, "0")} ${(count === 1 ? singular : `${singular}s`).padEnd(unitWidth)}`;

export function formatDuration({ secs }: Duration): string {
  return `${formatUnit(Math.floor(secs / 60), "minute")} ${formatUnit(secs % 60, "second")}`;
}

export function isMoonReport(value: unknown): value is MoonReport {
  return (
    typeof value === "object" &&
    value !== null &&
    "actions" in value &&
    Array.isArray(value.actions)
  );
}
