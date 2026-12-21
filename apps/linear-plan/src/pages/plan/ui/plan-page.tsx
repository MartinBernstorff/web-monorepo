import { useLiveQuery } from "@tanstack/react-db";
import { HotkeyButton, PickerPopover } from "@web-monorepo/ui-lib";
import { ChevronsUpDownIcon } from "lucide-react";
import { useState } from "react";

import type { ProjectId } from "../../../shared/api/index.ts";
import { readProjectId, writeProjectId } from "../../../shared/config/index.ts";
import type { PlanCollections } from "../api/collections.ts";
import { ProjectPlan } from "./project-plan.tsx";

export function PlanPage({
  collections,
  onForgetApiKey,
}: {
  collections: PlanCollections;
  onForgetApiKey: () => void;
}) {
  const projects = useLiveQuery({
    query: (q) =>
      q.from({ project: collections.projects }).orderBy(({ project }) => project.updatedAt, "desc"),
  }).data;
  const [projectId, setProjectId] = useState<ProjectId | undefined>(readProjectId);
  const [pickerAnchor, setPickerAnchor] = useState<Element | null>(null);
  const project = projects.find((candidate) => candidate.id === projectId);

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <HotkeyButton
          hotkey="P"
          variant="outline"
          size="sm"
          className="min-w-64 justify-between"
          onClick={(event) => {
            setPickerAnchor(event.currentTarget);
          }}
        >
          <span className="truncate">
            {project?.name ?? (projectId === undefined ? "Pick a project" : "Loading project…")}
          </span>
          <ChevronsUpDownIcon className="opacity-60" />
        </HotkeyButton>
        <HotkeyButton
          hotkey="Mod+Shift+K"
          variant="ghost"
          size="sm"
          className="ms-auto"
          onClick={onForgetApiKey}
        >
          Change API key
        </HotkeyButton>
      </header>
      {projectId === undefined ? (
        <div className="grid flex-1 place-items-center text-muted-foreground text-sm">
          Pick a Linear project to plan.
        </div>
      ) : (
        <ProjectPlan key={projectId} collections={collections} projectId={projectId} />
      )}
      <PickerPopover
        open={pickerAnchor !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPickerAnchor(null);
          }
        }}
        anchor={pickerAnchor}
        placeholder="Project…"
        options={projects.map((candidate) => ({ value: candidate.id, label: candidate.name }))}
        selected={projectId === undefined ? [] : [projectId]}
        onPick={(picked) => {
          setProjectId(picked);
          writeProjectId(picked);
        }}
      />
    </div>
  );
}
