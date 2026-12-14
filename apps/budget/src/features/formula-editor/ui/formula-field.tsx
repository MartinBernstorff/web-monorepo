import { Input as TextInput } from "@web-monorepo/ui-lib";
import { use, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  evaluateFormula,
  evaluatePrefix,
  evaluationProblem,
  formatFormula,
  formulaSteps,
  inputsById,
  parseFormulaText,
  quantityAmount,
  tokenizeFormula,
} from "../../../entities/budget/index.ts";
import type {
  Formula,
  FormulaParse,
  FormulaToken,
  Input,
  InputsById,
} from "../../../entities/budget/index.ts";
import { formatMagnitude, formatQuantity } from "./format.ts";
import { FormulaSteps, InlineSteps } from "./formula-steps.tsx";
import { InputPicker, pickerOptions } from "./input-picker.tsx";
import { OpenInputContext } from "./open-input.ts";

const TEXT_INSET = "calc(var(--spacing) * 3 - 1px)";

function tokenClass(token: FormulaToken) {
  switch (token.kind) {
    case "reference":
      return token.closed
        ? "rounded-sm bg-info/12 text-info-foreground"
        : "rounded-sm text-info-foreground underline decoration-dotted";
    case "operator":
    case "open-paren":
    case "close-paren":
      return "text-muted-foreground";
    default:
      return "";
  }
}

function Highlight({
  text,
  parse,
  showProblem,
}: {
  text: string;
  parse: FormulaParse;
  showProblem: boolean;
}) {
  const problem = parse.kind === "problem" && showProblem ? parse : undefined;
  return tokenizeFormula(text).map((token) => {
    const isWrong = problem !== undefined && token.start < problem.end && token.end > problem.start;
    const wrong = isWrong ? "underline decoration-destructive decoration-wavy" : "";
    if (token.kind === "number" && token.unit !== "") {
      return (
        <span key={token.start} className={wrong}>
          {text.slice(token.start, token.unitStart)}
          <span className="text-muted-foreground">{text.slice(token.unitStart, token.end)}</span>
        </span>
      );
    }
    return (
      <span key={token.start} className={`${tokenClass(token)} ${wrong}`}>
        {text.slice(token.start, token.end)}
      </span>
    );
  });
}

function openReference(text: string, caret: number | null) {
  if (caret === null) {
    return;
  }
  return tokenizeFormula(text).find(
    (token): token is Extract<FormulaToken, { kind: "reference" }> =>
      token.kind === "reference" &&
      caret > token.start &&
      caret <= token.end &&
      (!token.closed || caret < token.end),
  );
}

function Outcome({
  parse,
  byId,
  mustBeKrPerTime,
  isEditing,
  isUnsaved,
  commitProblem,
}: {
  parse: FormulaParse;
  byId: InputsById;
  mustBeKrPerTime: boolean;
  isEditing: boolean;
  isUnsaved: boolean;
  commitProblem: string | undefined;
}) {
  if (commitProblem !== undefined) {
    return <p className="text-xs text-destructive-foreground">{commitProblem}</p>;
  }
  if (parse.kind === "problem") {
    if (parse.incomplete && isEditing) {
      return <p className="text-xs text-muted-foreground">Not finished: {parse.problem}</p>;
    }
    return (
      <p className="text-xs text-destructive-foreground">
        {parse.problem}
        {isUnsaved ? " Not saved until it's fixed; Esc in the field undoes your edit." : ""}
      </p>
    );
  }
  const evaluation = evaluateFormula(parse.formula, byId);
  if (evaluation.kind === "empty") {
    return (
      <p className="text-xs text-muted-foreground">
        Type {"{"} to pick an input, or a number with a unit like 3.000 kr/year.
      </p>
    );
  }
  if (evaluation.kind !== "ok") {
    return (
      <p className="text-xs text-warning-foreground">
        {evaluationProblem(evaluation)}
        {mustBeKrPerTime ? " Counts as 0." : ""}
      </p>
    );
  }
  const amount = quantityAmount(evaluation.quantity);
  if (mustBeKrPerTime && amount.kind === "invalid") {
    return <p className="text-xs text-warning-foreground">{amount.problem} Counts as 0.</p>;
  }
  return (
    <p className="text-xs text-muted-foreground tabular-nums">
      = <span className="font-medium text-foreground">{formatQuantity(evaluation.quantity)}</span>
      {amount.kind === "valid" ? ` ≈ ${formatMagnitude(amount.monthly)} kr/month` : ""}
    </p>
  );
}

export function FormulaField({
  label,
  formula,
  inputs,
  pickable = inputs,
  mustBeKrPerTime,
  compact = false,
  problemFor,
  onCommit,
}: {
  label: string;
  formula: Formula;
  inputs: readonly Input[];
  pickable?: readonly Input[];
  mustBeKrPerTime: boolean;
  compact?: boolean;
  problemFor?: (formula: Formula) => string | undefined;
  onCommit: (formula: Formula) => void;
}) {
  const byId = inputsById(inputs);
  const stored = formatFormula(formula, byId);
  const [draft, setDraft] = useState<string | null>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [activeOption, setActiveOption] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [commitProblem, setCommitProblem] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const openInput = use(OpenInputContext);
  const listId = useId();

  const text = draft ?? stored;
  const parse = parseFormulaText(text, inputs);
  const reference = openReference(text, caret);
  const options =
    reference === undefined || dismissedAt === reference.start
      ? undefined
      : pickerOptions({
          pickable,
          byId,
          query: text.slice(reference.start + 1, caret ?? reference.end),
          preview: (input) =>
            evaluatePrefix(`${text.slice(0, reference.start)}{${input.name}}`, inputs, byId),
        });
  const isOpen = options !== undefined;
  const active = Math.min(activeOption, Math.max(0, (options?.length ?? 0) - 1));

  const track = (element: HTMLInputElement) => {
    setCaret(element.selectionStart);
    setScrollLeft(element.scrollLeft);
  };
  const commit = () => {
    if (draft === null) {
      return;
    }
    if (draft === stored) {
      setDraft(null);
      return;
    }
    if (parse.kind === "problem") {
      return;
    }
    const problem = problemFor?.(parse.formula);
    setCommitProblem(problem);
    if (problem === undefined) {
      onCommit(parse.formula);
      setDraft(null);
    }
  };
  const choose = (input: Input) => {
    if (reference === undefined) {
      return;
    }
    const after = text.slice(reference.end);
    const inserted = `${text.slice(0, reference.start)}{${input.name}}${/^\s/u.test(after) ? "" : " "}`;
    flushSync(() => {
      setDraft(`${inserted}${after}`);
      setCaret(inserted.length);
      setActiveOption(0);
    });
    field.current?.setSelectionRange(inserted.length, inserted.length);
  };

  const outcome = (
    <Outcome
      parse={parse}
      byId={byId}
      mustBeKrPerTime={mustBeKrPerTime}
      isEditing={caret !== null}
      isUnsaved={draft !== null}
      commitProblem={commitProblem}
    />
  );

  return (
    <div className={`flex min-w-0 flex-col ${compact ? "gap-1" : "gap-1.5"}`}>
      <div className="relative font-mono">
        <TextInput
          nativeInput
          ref={field}
          className="text-sm [&_input]:text-transparent [&_input]:caret-foreground"
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a text field whose { opens a custom suggestion list is an ARIA combobox; a native select can't hold free text
          role="combobox"
          aria-label={`Formula for ${label}`}
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={isOpen ? `${listId}-${active}` : undefined}
          aria-invalid={parse.kind === "problem" && !(parse.incomplete && caret !== null)}
          autoComplete="off"
          spellCheck={false}
          placeholder="Type { to pick an input, e.g. {Car kWh} * {Electricity price}"
          value={text}
          onChange={(event) => {
            setDraft(event.target.value);
            setDismissedAt(null);
            setCommitProblem(undefined);
            track(event.target);
          }}
          onSelect={(event) => {
            track(event.currentTarget);
          }}
          onScroll={(event) => {
            setScrollLeft(event.currentTarget.scrollLeft);
          }}
          onClick={(event) => {
            if (openInput === undefined || !(event.metaKey || event.ctrlKey)) {
              return;
            }
            const at = event.currentTarget.selectionStart ?? 0;
            const clicked = tokenizeFormula(text).find(
              (token) =>
                token.kind === "reference" && token.closed && at > token.start && at < token.end,
            );
            const target =
              clicked === undefined
                ? undefined
                : parseFormulaText(text.slice(clicked.start, clicked.end), inputs);
            if (target?.kind === "formula" && target.formula?.kind === "input") {
              commit();
              openInput(target.formula.inputId);
            }
          }}
          onFocus={(event) => {
            track(event.currentTarget);
          }}
          onBlur={() => {
            setCaret(null);
            commit();
          }}
          onKeyDown={(event) => {
            if (isOpen) {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;
                setActiveOption((active + step + options.length) % Math.max(1, options.length));
                return;
              }
              const option = options[active];
              if ((event.key === "Enter" || event.key === "Tab") && option !== undefined) {
                event.preventDefault();
                choose(option.input);
                return;
              }
              if (event.key === "Escape" && reference !== undefined) {
                event.stopPropagation();
                setDismissedAt(reference.start);
                return;
              }
            }
            if (event.key === "Enter") {
              commit();
            }
            if (event.key === "Escape" && draft !== null) {
              event.stopPropagation();
              setDraft(null);
              setCommitProblem(undefined);
            }
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-px flex items-center overflow-hidden rounded-[inherit] text-sm whitespace-pre"
          style={{ paddingInline: TEXT_INSET }}
        >
          <span style={{ transform: `translateX(-${scrollLeft}px)` }}>
            <Highlight
              text={text}
              parse={parse}
              showProblem={!(caret !== null && parse.kind === "problem" && parse.incomplete)}
            />
          </span>
        </div>
        {isOpen && reference !== undefined ? (
          <InputPicker
            id={listId}
            label={label}
            options={options}
            active={active}
            left={`clamp(0px, calc(${reference.start}ch + ${TEXT_INSET} - ${scrollLeft}px), max(0px, calc(100% - 26rem)))`}
            onChoose={choose}
          />
        ) : undefined}
      </div>
      {compact ? (
        <div className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground">
          <InlineSteps text={text} steps={formulaSteps(text, inputs, byId)} />
          {outcome}
        </div>
      ) : (
        <>
          <FormulaSteps text={text} steps={formulaSteps(text, inputs, byId)} caret={caret} />
          {outcome}
        </>
      )}
    </div>
  );
}
