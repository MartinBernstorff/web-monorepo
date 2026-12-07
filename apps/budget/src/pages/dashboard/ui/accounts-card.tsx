import { NativeSelect, cn, formatDkk } from "@web-monorepo/ui-lib";

import {
  OWNER_LABELS,
  OwnerSchema,
  SCOPE_LABELS,
  isAccountInScope,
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
            const inScope = isAccountInScope(account, scope);
            return (
              <tr key={account.id} className="border-b border-border/50">
                <td className="px-1 py-1">{account.name}</td>
                <td className="px-1 py-1">
                  <NativeSelect
                    size="sm"
                    variant="ghost"
                    aria-label={`Owner of ${account.name}`}
                    value={account.owner}
                    onChange={(event) => {
                      setAccountOwner({
                        collections,
                        account,
                        owner: OwnerSchema.parse(event.currentTarget.value),
                      });
                    }}
                  >
                    {OwnerSchema.options.map((owner) => (
                      <option key={owner} value={owner}>
                        {OWNER_LABELS[owner]}
                      </option>
                    ))}
                  </NativeSelect>
                </td>
                <td className={cn("px-1 py-1 text-right", !inScope && "text-muted-foreground")}>
                  {formatDkk(account.balance)}
                </td>
                <td className="px-1 py-1 text-right">
                  {inScope ? "✓" : <span className="text-muted-foreground">—</span>}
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
