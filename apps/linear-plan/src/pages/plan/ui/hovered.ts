import { IssueIdSchema, RelationIdSchema } from "../../../shared/api/index.ts";

function hovered(selector: string) {
  const matches = document.querySelectorAll(`${selector}:hover`);
  const element = matches.item(matches.length - 1);
  return element instanceof HTMLElement || element instanceof SVGElement
    ? { element, id: element.dataset.id }
    : undefined;
}

export function hoveredIssue() {
  const match = hovered(".react-flow__node-issue");
  const id = IssueIdSchema.safeParse(match?.id);
  return match === undefined || !id.success ? undefined : { element: match.element, id: id.data };
}

export function hoveredRelationId() {
  const id = RelationIdSchema.safeParse(hovered(".react-flow__edge-blocks")?.id);
  return id.success ? id.data : undefined;
}
