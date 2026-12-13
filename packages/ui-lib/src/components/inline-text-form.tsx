import { HotkeyButton } from "#ui/components/hotkey-button.tsx";
import { Input } from "#ui/components/ui/input.tsx";
import { useId, useState } from "react";

const SUBMIT_HOTKEY = "Mod+Enter";
const NO_SUGGESTIONS: readonly string[] = [];

export function InlineTextForm({
  label,
  initialValue,
  problem,
  submitLabel,
  suggestions = NO_SUGGESTIONS,
  onSubmit,
  onCancel,
}: {
  label: string;
  initialValue: string;
  problem: (value: string) => string | undefined;
  submitLabel: (value: string) => string;
  suggestions?: readonly string[];
  onSubmit: (value: string) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const listId = useId();
  const currentProblem = problem(value);
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (currentProblem === undefined) {
          onSubmit(value);
        }
      }}
    >
      <div className="flex items-center gap-2">
        <Input
          aria-label={label}
          autoComplete="off"
          list={suggestions.length === 0 ? undefined : listId}
          ref={(input) => {
            input?.focus();
          }}
          className="w-72"
          value={value}
          aria-invalid={currentProblem === undefined ? undefined : true}
          onChange={(event) => {
            setValue(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && onCancel !== undefined) {
              event.stopPropagation();
              onCancel();
            }
          }}
        />
        {suggestions.length === 0 ? undefined : (
          <datalist id={listId}>
            {suggestions.map((suggestion) => (
              <option key={suggestion} value={suggestion} aria-label={suggestion} />
            ))}
          </datalist>
        )}
        <HotkeyButton type="submit" size="sm" hotkey={SUBMIT_HOTKEY}>
          {submitLabel(value)}
        </HotkeyButton>
      </div>
      <p role="alert" className="min-h-4 text-xs text-destructive-foreground">
        {currentProblem}
      </p>
    </form>
  );
}
