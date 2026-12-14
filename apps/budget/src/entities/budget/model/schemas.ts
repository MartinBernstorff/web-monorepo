import { IsoDateSchema } from "@web-monorepo/ui-lib";
import type { IsoDate } from "@web-monorepo/ui-lib";
import { z } from "zod";

import { SheetTitleSchema } from "../../../shared/api/index.ts";

export { IsoDateSchema };
export type { IsoDate };

export const DkkSchema = z.number().int().brand<"Dkk">();
export type Dkk = z.infer<typeof DkkSchema>;

export const OwnerSchema = z.enum(["martin", "vibeke", "joint"]);
export type Owner = z.infer<typeof OwnerSchema>;

export const ScopeSchema = z.enum(["martin", "vibeke", "all"]);
export type Scope = z.infer<typeof ScopeSchema>;

export const CategoryIdSchema = z.string().min(1).brand<"CategoryId">();
export type CategoryId = z.infer<typeof CategoryIdSchema>;

export const CategoryNameSchema = z.string().min(1).brand<"CategoryName">();
export type CategoryName = z.infer<typeof CategoryNameSchema>;

export const ParentGroupSchema = z.string().min(1).brand<"ParentGroup">();
export type ParentGroup = z.infer<typeof ParentGroupSchema>;

export const CategoryTypeSchema = z.enum([
  "income",
  "fixed",
  "variable",
  "saving",
  "debt",
  "transfer",
]);
export type CategoryType = z.infer<typeof CategoryTypeSchema>;

export const HorizonSchema = z.enum(["1w", "1m", "3m", "6m", "1y", "2y", "5y"]);
export type Horizon = z.infer<typeof HorizonSchema>;

export const PersonSchema = OwnerSchema.exclude(["joint"]);
export type Person = z.infer<typeof PersonSchema>;

export const BudgetsByPersonSchema = z.object({
  martin: DkkSchema,
  vibeke: DkkSchema,
});

export const SheetOrderSchema = z.number().int().nonnegative().brand<"SheetOrder">();
export type SheetOrder = z.infer<typeof SheetOrderSchema>;

export const MartinShareSchema = z.number().min(0).max(1).brand<"MartinShare">();
export type MartinShare = z.infer<typeof MartinShareSchema>;

export const CategorySchema = z.object({
  id: CategoryIdSchema,
  name: CategoryNameSchema,
  parent: ParentGroupSchema,
  type: CategoryTypeSchema,
  horizon: HorizonSchema,
  budgets: BudgetsByPersonSchema,
  sheetOrder: SheetOrderSchema,
  archived: z.boolean().default(false),
  lastReviewed: IsoDateSchema.optional(),
  derivedSplit: MartinShareSchema.nullable().default(null),
});
export type Category = z.infer<typeof CategorySchema>;

export const AccountIdSchema = z.string().min(1).brand<"AccountId">();
export type AccountId = z.infer<typeof AccountIdSchema>;

export const AccountNameSchema = z.string().min(1).brand<"AccountName">();
export type AccountName = z.infer<typeof AccountNameSchema>;

export const AccountKindSchema = z.enum(["liquid", "asset", "debt"]);
export type AccountKind = z.infer<typeof AccountKindSchema>;

export const AccountSchema = z.object({
  id: AccountIdSchema,
  name: AccountNameSchema,
  owner: OwnerSchema,
  kind: AccountKindSchema,
  balance: DkkSchema,
  savingsFromAccountId: AccountIdSchema.nullable().default(null),
  paydownCategoryId: CategoryIdSchema.nullable().default(null),
});
export type Account = z.infer<typeof AccountSchema>;

export const TransactionIdSchema = z.string().min(1).brand<"TransactionId">();
export type TransactionId = z.infer<typeof TransactionIdSchema>;

export const TransactionDescriptionSchema = z.string().brand<"TransactionDescription">();
export type TransactionDescription = z.infer<typeof TransactionDescriptionSchema>;

export const TransactionNoteSchema = z.string().trim().brand<"TransactionNote">();
export type TransactionNote = z.infer<typeof TransactionNoteSchema>;
export const NO_NOTE = TransactionNoteSchema.parse("");

export const OwnerSharesSchema = z.partialRecord(OwnerSchema, DkkSchema);
export type OwnerShares = z.infer<typeof OwnerSharesSchema>;

export const SheetRowNumberSchema = z.number().int().min(2).brand<"SheetRowNumber">();
export type SheetRowNumber = z.infer<typeof SheetRowNumberSchema>;

export const LedgerRowRefSchema = z.object({ tab: SheetTitleSchema, row: SheetRowNumberSchema });
export type LedgerRowRef = z.infer<typeof LedgerRowRefSchema>;

export const TransactionSchema = z.object({
  id: TransactionIdSchema,
  date: IsoDateSchema,
  description: TransactionDescriptionSchema,
  amount: DkkSchema,
  categoryId: CategoryIdSchema.nullable(),
  accountId: AccountIdSchema,
  counterpartAccountId: AccountIdSchema.nullable(),
  shares: OwnerSharesSchema,
  ledgerRows: z.array(LedgerRowRefSchema).default([]),
  note: TransactionNoteSchema.default(NO_NOTE),
});
export type Transaction = z.infer<typeof TransactionSchema>;

export const SearchQuerySchema = z.string().brand<"SearchQuery">();
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

export const JointTransferSchema = z.object({
  owner: PersonSchema,
  monthlyAmount: DkkSchema,
});
export type JointTransfer = z.infer<typeof JointTransferSchema>;

export const InputIdSchema = z.string().min(1).brand<"InputId">();
export type InputId = z.infer<typeof InputIdSchema>;

export const InputNameSchema = z.string().trim().min(1).brand<"InputName">();
export type InputName = z.infer<typeof InputNameSchema>;

export const MagnitudeSchema = z.number().finite().brand<"Magnitude">();
export type Magnitude = z.infer<typeof MagnitudeSchema>;

export const UnitTextSchema = z.string().trim().brand<"UnitText">();
export type UnitText = z.infer<typeof UnitTextSchema>;

export const FormulaOperatorSchema = z.enum(["add", "subtract", "multiply", "divide"]);
export type FormulaOperator = z.infer<typeof FormulaOperatorSchema>;

export const ExpressionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("input"), inputId: InputIdSchema }),
  z.object({ kind: z.literal("constant"), value: MagnitudeSchema, unit: UnitTextSchema }),
  z.object({
    kind: z.literal("negate"),
    get operand() {
      return ExpressionSchema;
    },
  }),
  z.object({
    kind: z.literal("binary"),
    operator: FormulaOperatorSchema,
    get left() {
      return ExpressionSchema;
    },
    get right() {
      return ExpressionSchema;
    },
  }),
]);
export type Expression = z.infer<typeof ExpressionSchema>;

export const FormulaSchema = ExpressionSchema.nullable();
export type Formula = z.infer<typeof FormulaSchema>;

export const InputDefinitionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("entered"), value: MagnitudeSchema, unit: UnitTextSchema }),
  z.object({ kind: z.literal("computed"), formula: FormulaSchema }),
]);
export type InputDefinition = z.infer<typeof InputDefinitionSchema>;

export const InputSchema = z.object({
  id: InputIdSchema,
  name: InputNameSchema,
  definition: InputDefinitionSchema,
});
export type Input = z.infer<typeof InputSchema>;

export const BudgetLineIdSchema = z.string().min(1).brand<"BudgetLineId">();
export type BudgetLineId = z.infer<typeof BudgetLineIdSchema>;

export const BudgetLineNameSchema = z.string().trim().min(1).brand<"BudgetLineName">();
export type BudgetLineName = z.infer<typeof BudgetLineNameSchema>;

export const BudgetLineSchema = z.object({
  id: BudgetLineIdSchema,
  categoryId: CategoryIdSchema,
  name: BudgetLineNameSchema,
  order: SheetOrderSchema,
  formula: FormulaSchema,
});
export type BudgetLine = z.infer<typeof BudgetLineSchema>;
