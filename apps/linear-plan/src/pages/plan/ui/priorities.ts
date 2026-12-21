import type { Priority } from "../../../shared/api/index.ts";

export const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 1, label: "Urgent" },
  { value: 2, label: "High" },
  { value: 3, label: "Medium" },
  { value: 4, label: "Low" },
  { value: 0, label: "No priority" },
];

export function priorityLabel(priority: Priority) {
  return PRIORITIES.find((candidate) => candidate.value === priority)?.label ?? "";
}
