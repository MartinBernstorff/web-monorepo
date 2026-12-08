import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  type ActionStatus,
  encodeComponent,
  formatDuration,
  isFailure,
  isMoonReport,
  type MoonReport,
  orderTasks,
  type TaskInfo,
  taskInfoOf,
} from "./tasks.ts";

const bgGreen = (text: string) => `\u001B[42m${text}\u001B[49m`;
const bgRed = (text: string) => `\u001B[41m${text}\u001B[49m`;
const bgBlue = (text: string) => `\u001B[44m${text}\u001B[49m`;
const bgDarkGray = (text: string) => `\u001B[48;5;236m${text}\u001B[49m`;
const bold = (text: string) => `\u001B[1m${text}\u001B[22m`;
const green = (text: string) => `\u001B[32m${text}\u001B[39m`;
const red = (text: string) => `\u001B[31m${text}\u001B[39m`;
const blue = (text: string) => `\u001B[34m${text}\u001B[39m`;
const gray = (text: string) => `\u001B[38;5;240m${text}\u001B[39m`;

const statusLabels: Record<ActionStatus, [(text: string) => string, string]> = {
  running: [bgGreen, "RUNNING"],
  passed: [bgGreen, "PASS"],
  failed: [bgRed, "FAIL"],
  "timed-out": [bgRed, "TIMED OUT"],
  aborted: [bgRed, "ABORTED"],
  invalid: [bgRed, "INVALID"],
  "failed-and-abort": [bgRed, "FAILED AND ABORT"],
  skipped: [bgBlue, "SKIP"],
  cached: [bgBlue, "CACHED"],
  "cached-from-remote": [bgBlue, "REMOTE CACHED"],
};

const badgeWidth = Math.max(...Object.values(statusLabels).map(([, label]) => label.length));

const statusBadge = (status: ActionStatus) => {
  const [background, label] = statusLabels[status];
  return `${background(` ${label} `)}${" ".repeat(badgeWidth - label.length)}`;
};

const stdoutBadge = bgDarkGray(`　${green("⏺")} STDOUT　`);
const stderrBadge = bgDarkGray(`　${red("⏺")} STDERR　`);

async function readIfExists(filePath: string): Promise<string> {
  try {
    return await readFile(filePath, { encoding: "utf8" });
  } catch {
    return "";
  }
}

async function readReport(workspaceRoot: string): Promise<MoonReport | undefined> {
  const contents = await Promise.all(
    ["ciReport.json", "runReport.json"].map((fileName) =>
      readIfExists(path.join(workspaceRoot, ".moon/cache", fileName)),
    ),
  );
  const content = contents.find((candidate) => candidate !== "");
  if (content === undefined) {
    return undefined;
  }
  const report: unknown = JSON.parse(content);
  return isMoonReport(report) ? report : undefined;
}

async function readTaskOutput(workspaceRoot: string, { project, task }: TaskInfo) {
  const stateDir = path.join(
    workspaceRoot,
    ".moon/cache/states",
    encodeComponent(project),
    encodeComponent(task),
  );
  const [stdout, stderr] = await Promise.all([
    readIfExists(path.join(stateDir, "stdout.log")),
    readIfExists(path.join(stateDir, "stderr.log")),
  ]);
  return { stdout, stderr };
}

function printTask(
  { project, task, command, status, duration }: TaskInfo,
  { stdout, stderr }: { stdout: string; stderr: string },
  targetWidth: number,
) {
  const target = `${project}:${task}`;
  const durationText = duration
    ? `  ${" ".repeat(targetWidth - target.length)}${gray(formatDuration(duration))}`
    : "";

  console.log(`::group::${statusBadge(status)} ${bold(target)}${durationText}`);
  if (command) {
    console.log(blue(`$ ${command}`));
  }
  if (stdout.trim() !== "") {
    console.log(stdoutBadge);
    console.log(stdout);
  }
  if (stderr.trim() !== "") {
    console.log(stderrBadge);
    console.log(stderr);
  }
  console.log("::endgroup::");
}

async function main(): Promise<boolean> {
  const workspaceRoot = process.cwd();
  const report = await readReport(workspaceRoot);
  if (!report) {
    console.log("Moon report file does not exist. No tasks may have been executed.");
    return false;
  }
  const tasks = orderTasks(report.actions.flatMap((action) => taskInfoOf(action) ?? []));
  const outputs = await Promise.all(tasks.map((task) => readTaskOutput(workspaceRoot, task)));
  const targetWidth = Math.max(...tasks.map(({ project, task }) => `${project}:${task}`.length));
  tasks.forEach((task, index) => {
    const output = outputs[index];
    if (output) {
      printTask(task, output, targetWidth);
    }
  });
  return tasks.some((task) => isFailure(task.status));
}

try {
  const anyTaskFailed = await main();
  if (anyTaskFailed || process.env["INPUT_MOON-CI-OUTCOME"] === "failure") {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error);
  process.exitCode = process.env["INPUT_MOON-CI-OUTCOME"] === "failure" ? 1 : 0;
}
