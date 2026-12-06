// Entry point, run from the repo root by moon: `node packages/repo-checks/src/bin.ts`.
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect, Layer } from "effect";
import { Command } from "effect/cli";
import { command } from "./check-boundaries.ts";
import { Workspace } from "./workspace.ts";

Command.run(command, { version: "0.0.0" }).pipe(
  Effect.provide(Workspace.layer.pipe(Layer.provideMerge(NodeServices.layer))),
  NodeRuntime.runMain,
);
