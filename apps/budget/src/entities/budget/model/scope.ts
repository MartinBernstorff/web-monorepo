import type { Account, Owner, Scope, Transaction } from "./schemas.ts";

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
  martin: "Martin’s own share of each transaction, his accounts and his budgets.",
  vibeke: "Vibeke’s own share of each transaction, her accounts and her budgets.",
  all: "Everything: Martin’s, Vibeke’s and joint, each joint row counted once.",
} as const satisfies Record<Scope, string>;

const SCOPE_OWNERS = {
  martin: ["martin"],
  vibeke: ["vibeke"],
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

export function amountForOwners(
  transaction: Pick<Transaction, "shares">,
  owners: readonly Owner[],
): number | undefined {
  let total: number | undefined;
  for (const owner of owners) {
    const share = transaction.shares[owner];
    if (share !== undefined) {
      total = (total ?? 0) + share;
    }
  }
  return total;
}

export function amountInScope(transaction: Pick<Transaction, "shares">, scope: Scope) {
  return amountForOwners(transaction, ownersInScope(scope));
}
