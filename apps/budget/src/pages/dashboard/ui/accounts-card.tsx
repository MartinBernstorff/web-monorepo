import { SelectCombobox, cn, formatDkk } from "@web-monorepo/ui-lib";

import {
  OWNER_LABELS,
  OwnerSchema,
  SCOPE_LABELS,
  accountWeight,
  setAccountOwner,
  useBudgetCollections,
} from "../../../entities/budget/index.ts";
import type { Account, Scope } from "../../../entities/budget/index.ts";
import { Card } from "./card.tsx";

export function AccountsCard({
  accounts,
  scope,
  netWorth,
}: {
  accounts: readonly Account[];
  scope: Scope;
  netWorth: number;
}) {
  const collections = useBudgetCollections();
  return (
    <Card title="Accounts" subtitle="the owner decides which views a transaction counts in">
      <table className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="px-1 py-1.5 font-medium">Account</th>
            <th className="px-1 py-1.5 font-medium">Owner</th>
            <th className="px-1 py-1.5 text-right font-medium">Balance</th>
            <th className="px-1 py-1.5 text-right font-medium">In {SCOPE_LABELS[scope]}</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((account) => {
            const weight = accountWeight(account, scope);
            return (
              <tr key={account.id} className="border-b border-border/50">
                <td className="px-1 py-1">{account.name}</td>
                <td className="px-1 py-1">
                  <SelectCombobox
                    size="sm"
                    variant="ghost"
                    className="min-w-28"
                    aria-label={`Owner of ${account.name}`}
                    options={OwnerSchema.options.map((owner) => ({
                      value: owner,
                      label: OWNER_LABELS[owner],
                    }))}
                    value={account.owner}
                    onValueChange={(owner) => {
                      setAccountOwner({ collections, account, owner });
                    }}
                  />
                </td>
                <td className={cn("px-1 py-1 text-right", weight === 0 && "text-muted-foreground")}>
                  {formatDkk(account.balance)}
                </td>
                <td className="px-1 py-1 text-right">
                  {weight === 0 ? (
                    <span className="text-muted-foreground">—</span>
                  ) : weight === 1 ? (
                    "✓"
                  ) : (
                    formatDkk(account.balance * weight)
                  )}
                </td>
              </tr>
            );
          })}
          <tr className="font-semibold">
            <td colSpan={2} className="px-1 py-1.5">
              Net worth
            </td>
            <td className="px-1 py-1.5 text-right">{formatDkk(netWorth)}</td>
          </tr>
        </tbody>
      </table>
    </Card>
  );
}
