import type {
  TransactionView,
  TransactionViewChange,
} from "../../../features/transaction-table/index.ts";
import { InboxTable } from "../../../widgets/inbox/index.ts";

export function InboxPage({
  view,
  onViewChange,
}: {
  view: TransactionView;
  onViewChange: TransactionViewChange;
}) {
  return <InboxTable view={view} onViewChange={onViewChange} />;
}
