import type { Account, Owner, Scope } from "./schemas.ts";

export const OWNER_LABELS = {
  martin: "Martin",
  vibeke: "Vibeke",
  joint: "Joint",
} as const satisfies Record<Owner, string>;

export const SCOPES = ["martin", "vibeke", "all"] as const satisfies readonly Scope[];

export const SCOPE_LABELS = {
  martin: "Martin",
  vibeke: "Vibeke",
  all: "Joint (all)",
} as const satisfies Record<Scope, string>;

export const SCOPE_NOTES = {
  martin: "Martin’s accounts + joint accounts.",
  vibeke: "Vibeke’s accounts + joint accounts.",
  all: "All accounts: Martin’s, Vibeke’s and joint.",
} as const satisfies Record<Scope, string>;

const SCOPE_OWNERS = {
  martin: ["martin", "joint"],
  vibeke: ["vibeke", "joint"],
  all: ["martin", "vibeke", "joint"],
} as const satisfies Record<Scope, readonly Owner[]>;

export function ownersInScope(scope: Scope): readonly Owner[] {
  return SCOPE_OWNERS[scope];
}

export function isOwnerInScope(owner: Owner, scope: Scope) {
  return ownersInScope(scope).includes(owner);
}

export function isAccountInScope(account: Pick<Account, "owner">, scope: Scope) {
  return isOwnerInScope(account.owner, scope);
}

export function nextScope(scope: Scope): Scope {
  return SCOPES[(SCOPES.indexOf(scope) + 1) % SCOPES.length] ?? scope;
}
