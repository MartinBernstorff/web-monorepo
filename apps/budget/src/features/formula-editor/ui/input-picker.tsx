import { Kbd, useIsMobile } from "@web-monorepo/ui-lib";

import { evaluateInput, quantityAmount } from "../../../entities/budget/index.ts";
import type { Evaluation, Input, InputsById } from "../../../entities/budget/index.ts";
import { formatMagnitude, formatQuantity } from "./format.ts";

const WORD_START_MATCH = 1;
const INSIDE_MATCH = 2;
const SCATTERED_MATCH = 3;

function matchRank(name: string, query: string) {
  const lowerName = name.toLowerCase();
  const wanted = query.trim().toLowerCase();
  if (lowerName.startsWith(wanted)) {
    return 0;
  }
  if (lowerName.includes(` ${wanted}`)) {
    return WORD_START_MATCH;
  }
  if (lowerName.includes(wanted)) {
    return INSIDE_MATCH;
  }
  let matched = 0;
  for (const char of lowerName) {
    if (char === wanted[matched]) {
      matched += 1;
    }
  }
  return matched === wanted.length ? SCATTERED_MATCH : undefined;
}

export type PickerOption = { input: Input; value: string; preview: Evaluation | undefined };

export function pickerOptions({
  pickable,
  byId,
  query,
  preview,
}: {
  pickable: readonly Input[];
  byId: InputsById;
  query: string;
  preview: (input: Input) => Evaluation | undefined;
}): PickerOption[] {
  return pickable
    .flatMap((input) => {
      const rank = matchRank(input.name, query);
      return rank === undefined ? [] : [{ input, rank }];
    })
    .toSorted((a, b) => a.rank - b.rank || a.input.name.localeCompare(b.input.name, "da"))
    .map(({ input }) => {
      const evaluation = evaluateInput(input, byId);
      return {
        input,
        value: evaluation.kind === "ok" ? formatQuantity(evaluation.quantity) : "",
        preview: preview(input),
      };
    });
}

function Preview({ evaluation }: { evaluation: Evaluation | undefined }) {
  if (evaluation?.kind !== "ok") {
    return;
  }
  const amount = quantityAmount(evaluation.quantity);
  return (
    <span className={amount.kind === "valid" ? "text-success-foreground" : "text-muted-foreground"}>
      → {formatQuantity(evaluation.quantity)}
      {amount.kind === "valid" ? ` ≈ ${formatMagnitude(amount.monthly)} kr/mth` : ""}
    </span>
  );
}

export function InputPicker({
  id,
  label,
  options,
  active,
  left,
  onChoose,
}: {
  id: string;
  label: string;
  options: readonly PickerOption[];
  active: number;
  left: string;
  onChoose: (input: Input) => void;
}) {
  const isMobile = useIsMobile();
  return (
    <div
      className="absolute top-full z-50 mt-1 w-[26rem] max-w-full rounded-lg border bg-popover p-1 font-sans text-popover-foreground shadow-lg"
      style={{ left }}
    >
      {isMobile ? undefined : (
        <p className="border-b px-2 pt-0.5 pb-1.5 text-xs text-muted-foreground">
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> to choose · <Kbd>Enter</Kbd> to insert · <Kbd>Esc</Kbd> to close
        </p>
      )}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the list belongs to a custom combobox; a datalist can't show values and previews */}
      <div id={id} role="listbox" aria-label={`Inputs for ${label}`}>
        {options.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            No input matches. Add it under Inputs.
          </p>
        ) : (
          options.map((option, index) => (
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- keyboard choice goes through the combobox field, as the ARIA combobox pattern asks
            <div
              key={option.input.id}
              id={`${id}-${index}`}
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an option of the custom combobox list above
              role="option"
              aria-selected={index === active}
              tabIndex={-1}
              className="grid cursor-pointer grid-cols-[1fr_auto] gap-x-3 rounded-md px-2 py-1.5 text-sm hover:bg-accent aria-selected:bg-accent"
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                onChoose(option.input);
              }}
            >
              <span className="font-medium">{option.input.name}</span>
              <span className="text-right font-mono text-xs text-muted-foreground">
                {option.value}
              </span>
              <span className="col-span-2 text-right font-mono text-xs">
                <Preview evaluation={option.preview} />
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
