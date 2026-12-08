import { OwnerSchema, PersonSchema } from "./schemas.ts";
import type { Account, Owner, Person, Scope, Transaction } from "./schemas.ts";

export const OWNER_LABELS = {
  martin: "Martin",
  vibeke: "Vibeke",
  joint: "Joint",
} as const satisfies Record<Owner, string>;

export const SCOPES = ["all", "martin", "vibeke"] as const satisfies readonly Scope[];

export const SCOPE_LABELS = {
  martin: "Martin",
  vibeke: "Vibeke",
  all: "Joint (all)",
} as const satisfies Record<Scope, string>;

export const SCOPE_NOTES = {
  martin:
    "Martin’s own share of each transaction plus half of every joint one, his accounts and his budgets.",
  vibeke:
    "Vibeke’s own share of each transaction plus half of every joint one, her accounts and her budgets.",
  all: "Everything: Martin’s, Vibeke’s and joint, each joint row counted once.",
} as const satisfies Record<Scope, string>;

export type OwnerWeights = Readonly<Partial<Record<Owner, number>>>;

const JOINT_SPLIT = 0.5;

const SCOPE_WEIGHTS = {
  martin: { martin: 1, joint: JOINT_SPLIT },
  vibeke: { vibeke: 1, joint: JOINT_SPLIT },
  all: { martin: 1, vibeke: 1, joint: 1 },
} as const satisfies Record<Scope, OwnerWeights>;

export function scopeWeights(scope: Scope): OwnerWeights {
  return SCOPE_WEIGHTS[scope];
}

export function ownerWeight(owner: Owner, scope: Scope) {
  return scopeWeights(scope)[owner] ?? 0;
}

export function peopleInScope(scope: Scope): readonly Person[] {
  return PersonSchema.options.filter((person) => ownerWeight(person, scope) === 1);
}

export function accountWeight(account: Pick<Account, "owner">, scope: Scope) {
  return ownerWeight(account.owner, scope);
}

export function nextScope(scope: Scope): Scope {
  return SCOPES[(SCOPES.indexOf(scope) + 1) % SCOPES.length] ?? scope;
}

export function amountForWeights(
  transaction: Pick<Transaction, "shares">,
  weights: OwnerWeights,
): number | undefined {
  let total: number | undefined;
  for (const owner of OwnerSchema.options) {
    const share = transaction.shares[owner];
    const weight = weights[owner];
    if (share !== undefined && weight !== undefined) {
      total = (total ?? 0) + share * weight;
    }
  }
  return total;
}

export function amountInScope(transaction: Pick<Transaction, "shares">, scope: Scope) {
  return amountForWeights(transaction, scopeWeights(scope));
}
