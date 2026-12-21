import type { TeamId, WorkflowState } from "../../../shared/api/index.ts";
import { STATE_TYPE_ORDER } from "./plan-graph.ts";

export function teamStates(states: readonly WorkflowState[], teamId: TeamId) {
  return states
    .filter((state) => state.teamId === teamId)
    .toSorted(
      (a, b) =>
        STATE_TYPE_ORDER.indexOf(a.type) - STATE_TYPE_ORDER.indexOf(b.type) ||
        a.position - b.position,
    );
}

export function stateFields(state: WorkflowState) {
  return {
    stateId: state.id,
    stateType: state.type,
    stateName: state.name,
    stateColor: state.color,
  };
}
