import { SegmentedControl } from "@web-monorepo/ui-lib";

import { SCOPE_LABELS, SCOPES } from "../model/scope.ts";
import type { Scope } from "../model/schemas.ts";

const SCOPE_OPTIONS = SCOPES.map((scope) => ({ value: scope, label: SCOPE_LABELS[scope] }));

export function ScopeSwitch({
  scope,
  onScopeChange,
}: {
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
}) {
  return (
    <SegmentedControl
      aria-label="Whose budget"
      options={SCOPE_OPTIONS}
      value={scope}
      onValueChange={onScopeChange}
    />
  );
}
