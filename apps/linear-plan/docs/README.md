# linear-plan

Plans a Linear project as a dependency graph: which issues block which, and how long each chain of blockers is. Start it with `moon run linear-plan:dev`.

## Deploy

Served as static assets by a Cloudflare Worker (`wrangler.jsonc`); there is no backend, and the Linear API key never leaves the browser (it lives in `localStorage`). `moon ci` runs `linear-plan:deploy` when the app is affected: pull requests run `wrangler deploy --dry-run`, pushes to `main` deploy for real using the repository secret `CLOUDFLARE_API_TOKEN`. To deploy by hand, run `pnpm exec wrangler login` in `apps/linear-plan`, then `moon run linear-plan:deploy`.

## Setup

On first load, paste a Linear personal API key (Linear → Settings → Security & access). It is checked against Linear, then kept in `localStorage` (`linear-plan:api-key`); Change API key (Mod+Shift+K) forgets it. The app talks to `https://api.linear.app/graphql` directly from the browser; there is no backend.

Pick a project with the project picker in the header. The project is remembered, as are the filters you set in each project.

## The graph

- Each open issue is a box, and each Linear "blocks" relation an arrow from the blocker to the blocked issue. Completed, canceled and duplicate issues are left out, so a closed blocker no longer counts.
- Chains count issues, not estimates. Every issue shows the length of the longest chain it is part of (the number top right), and is coloured by it: the longer the chain, the redder. An issue on several chains takes the colour of the longest one, so the critical path and everything on it stand out, and all equally long chains are highlighted alike. Arrows are coloured the same way. Issues in progress (Linear's "started" states) get a thicker border, sit on a blue band (adjacent in-progress issues share one band), and are pinned to the leftmost column (ELK's `FIRST` layer constraint), so what is being worked on reads as one column. An arrow into an in-progress issue from an open blocker therefore points backwards. In the "No relations" lane, in-progress issues come first, on rows of their own.
- Card fields (Shift+C) picks what each issue card shows, saved per project: status (Linear's status icon), priority (Linear's icon: bars, an orange ! for Urgent, dashes for no priority), assignee, labels, project (only on issues from other projects), milestone, estimate, due date, cycle, parent issue and description. The identifier, title and chain length are always shown. Cards grow taller as fields are added, so every card in a project has the same height.
- Every field a card can show is editable in the issue dialog. A field only goes on the card list once the dialog can edit it; read-only Linear data (creator, created and updated dates) is not offered.
- Issues with no relations sit in a separate lane below the graph.
- A shown issue whose blockers (direct and transitive) are all filtered out, and which blocks no shown issue, sits in its own lane, "Blocked only by filtered-out issues", together with those blockers (dashed). A blocker that also blocks an issue in the main graph stays there, and its arrow runs down into the lane.
- Milestone (Shift+M), Assignee (Shift+U), Labels (Shift+L), Priority (Shift+R) and Status (Shift+S) open a picker. Milestone includes "No milestone" and Assignee includes "No assignee". Picking a value includes it, picking it again excludes it, and a third pick clears it. Within one filter, an issue matches if it has any included value and no excluded one. All filters must match. Status filters by workflow state name, so same-named states across teams filter together.
- Clear filters (0) resets all of them.
- A filtered-out issue that still blocks a shown one, directly or through others, stays in the graph dashed, along with its arrows, so the chain through it isn't lost. Its "Filtered: …" pill names the filters that hide it; hover it for the details (which values are excluded, or which included values it lacks).
- Setting an issue to a completed or canceled status removes it from the graph; Undo (Z) brings it back.
- Issues from other projects show greyed, with a pill naming their project, when they block a shown issue (directly or transitively) or are directly blocked by one. Only relations of the project's own issues are fetched, so relations between two outside issues are not shown.
- A cycle of blocks relations is drawn but ignored when measuring chains.

## Editing

The hotkeys follow Linear and act on whatever is under the mouse:

| Hover | Key      | Action                                                       |
| ----- | -------- | ------------------------------------------------------------ |
| issue | I        | Assign to me (again to unassign)                             |
| issue | W        | Assign to me and add the "workspace" label                   |
| issue | Shift+A  | Pick the assignee                                            |
| issue | S        | Pick the status (1–9 picks the nth of the team's states)     |
| issue | P        | Pick the priority (1 Urgent … 4 Low, 5 No priority)          |
| issue | L        | Toggle labels (the issue's team labels and workspace labels) |
| issue | Shift+P  | Move to another project (clears the milestone)               |
| issue | Shift+M  | Pick the milestone (from the issue's own project)            |
| issue | M then B | Pick an issue that blocks it                                 |
| issue | M then X | Pick an issue it blocks                                      |
| issue | B        | New issue before it (the new issue blocks it)                |
| issue | A        | New issue after it (it blocks the new issue)                 |
| issue | E, Enter | Edit (or click the issue)                                    |
| arrow | D        | Remove the relation                                          |

B and A open the issue dialog. The new issue goes in the hovered issue's team, and starts with its labels, project and milestone, which you can change. Clicking an issue, or E or Enter while hovering it, opens the same dialog to edit its title, description, status, priority, assignee, estimate, due date, cycle, project, milestone, parent issue and labels. Status and labels come from the issue's team, estimates follow the team's estimate scale, and cycles are the team's current and upcoming ones. A new issue starts in its team's default status. The identifier link still opens the issue in Linear. Mod+Shift+L opens the labels and Mod+Enter creates or saves.

Every change applies at once and shows a toast with Undo (Z). Undoing a removed relation creates a new one. Undoing a created issue deletes it (Linear keeps it in the trash). The pick list for M B offers the issues in the graph's data, minus the issue itself, issues it already blocks (directly or transitively, which would make a cycle) and its existing blockers. The pick list for M X mirrors it: minus the issue itself, issues that already block it (directly or transitively) and issues it already blocks.

The hover hotkeys find their target with the CSS `:hover` state at keypress time (`src/pages/plan/ui/hovered.ts`), so hover stays CSS-only.

## Data

TanStack DB query collections (`src/pages/plan/api/collections.ts`) hold projects, labels, users, teams, workflow states, cycles, the viewer, and per project its issues and milestones. Linear rate-limits API keys by request count and query complexity, so the app keeps its traffic low. Issues refetch every 2 minutes, and only while the tab is visible. Other queries count as fresh for 5 minutes, so focusing the tab doesn't refetch them sooner. Unauthorized requests aren't retried. When Linear rate-limits a request and sends `Retry-After`, the client sends nothing until that time has passed and fails requests immediately in the meantime. A query retries once after the wait if it is at most 5 minutes. Without `Retry-After`, a rate-limited query isn't retried. The error toast says when the rate limit lifts, as a clock time and in minutes. Edits are optimistic `issues.update` calls; the collection's `onUpdate` turns the difference into Linear writes (`persistIssueChange`: `issueUpdate` for the issue's own fields, `issueRelationCreate`/`issueRelationDelete` for blocks) and then writes the confirmed issue straight into the collection, without refetching. Creating an issue does refetch, because Linear assigns its identifier. If Linear rejects a write, TanStack DB rolls the change back and a toast says so.

Each issue carries the relations it blocks (`blocks`), built from both its own `relations` and the `inverseRelations` of the project's issues (`issuesFromProjectPages` in `src/shared/api/linear/client.ts`). The project query asks only for the related issues' ids, which keeps its complexity low. Related issues outside the project are then fetched in one `issues(filter: { id: { in } })` query. New relations get a client-generated id, so the optimistic one and Linear's match.

The graph model (what is shown, chain lengths) is `src/pages/plan/model/plan-graph.ts`; the layout uses elkjs (`layout.ts`) with React Flow (`@xyflow/react`) for rendering.
