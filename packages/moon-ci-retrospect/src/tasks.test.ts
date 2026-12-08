import { describe, expect, it } from "vitest";
import { type ActionStatus, encodeComponent, formatDuration, orderTasks } from "./tasks.ts";

const task = (target: string, status: ActionStatus) => {
  const [project = "", name = ""] = target.split(":");
  return { project, task: name, command: undefined, status, duration: null };
};

describe("orderTasks", () => {
  it("groups by status with failures last, alphabetically within each status", () => {
    const ordered = orderTasks([
      task("frontend:lint", "timed-out"),
      task("backend:tests", "passed"),
      task("backend:lint", "failed"),
      task("zz:build", "cached"),
      task("cli:check", "skipped"),
      task("api:build", "cached"),
      task("web:lint", "failed"),
    ]);

    expect(ordered.map(({ project, task: name }) => `${project}:${name}`)).toEqual([
      "backend:tests",
      "api:build",
      "zz:build",
      "cli:check",
      "frontend:lint",
      "backend:lint",
      "web:lint",
    ]);
  });
});

describe("encodeComponent", () => {
  it("matches moon's state directory names", () => {
    expect(encodeComponent("apps/frontend")).toBe("apps-frontend");
    expect(encodeComponent(".hidden/task-")).toBe("hidden-task");
  });
});

describe("formatDuration", () => {
  it("shows minutes and seconds, zero-padded and aligned", () => {
    expect([0, 61, 842, 3900].map((secs) => formatDuration({ secs, nanos: 0 }))).toEqual([
      "00 minutes 00 seconds",
      "01 minute  01 second ",
      "14 minutes 02 seconds",
      "65 minutes 00 seconds",
    ]);
  });
});
