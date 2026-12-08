import type { Account, Category, SearchQuery, Transaction } from "./schemas.ts";

export function transactionMatchesSearch(
  transaction: Pick<Transaction, "description">,
  context: {
    category: Pick<Category, "name"> | undefined;
    account: Pick<Account, "name"> | undefined;
  },
  query: SearchQuery,
) {
  const needle = query.trim().toLocaleLowerCase("da-DK");
  if (needle === "") {
    return true;
  }
  return [transaction.description, context.category?.name, context.account?.name].some(
    (haystack) => haystack?.toLocaleLowerCase("da-DK").includes(needle) === true,
  );
}
