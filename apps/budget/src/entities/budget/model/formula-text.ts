import { evaluateFormula, formatDecimalText, parseDecimalText } from "./derivation.ts";
import type { Evaluation, InputsById } from "./derivation.ts";
import { MagnitudeSchema, UnitTextSchema } from "./schemas.ts";
import type { Expression, Formula, FormulaOperator, Input, InputId } from "./schemas.ts";

type Span = { start: number; end: number };

export type FormulaToken = Span &
  (
    | { kind: "space" }
    | { kind: "reference"; name: string; closed: boolean }
    | { kind: "number"; numberEnd: number; unitStart: number; text: string; unit: string }
    | { kind: "operator"; operator: FormulaOperator }
    | { kind: "open-paren" }
    | { kind: "close-paren" }
    | { kind: "word"; text: string }
  );

const OPERATORS: Readonly<Record<string, FormulaOperator>> = {
  "+": "add",
  "-": "subtract",
  "−": "subtract",
  "*": "multiply",
  "×": "multiply",
  "/": "divide",
  "÷": "divide",
};
const OPERATOR_TEXT: Readonly<Record<FormulaOperator, string>> = {
  add: "+",
  subtract: "-",
  multiply: "*",
  divide: "/",
};
const UNIT_WORD = String.raw`\p{L}[\p{L}\d]*(?:\^-?\d+)?`;
const UNIT = new RegExp(String.raw`^\s*${UNIT_WORD}(?:\s*[/·]\s*${UNIT_WORD})*`, "u");
const UNCLOSED_REFERENCE = /^\{[^{}()+\-−*×/÷]*/u;
const NUMBER = /^\d[\d.,]*/u;
const WORD = /^[^{}()+\-−*×/÷\s\d][^{}()+\-−*×/÷]*/u;
const SPACE = /^\s+/u;

function referenceToken(text: string, start: number): FormulaToken {
  const closeAt = text.indexOf("}", start + 1);
  const nextOpen = text.indexOf("{", start + 1);
  if (closeAt !== -1 && (nextOpen === -1 || closeAt < nextOpen)) {
    return {
      kind: "reference",
      start,
      end: closeAt + 1,
      name: text.slice(start + 1, closeAt),
      closed: true,
    };
  }
  const opened = (UNCLOSED_REFERENCE.exec(text.slice(start))?.[0] ?? "{").trimEnd();
  return {
    kind: "reference",
    start,
    end: start + opened.length,
    name: opened.slice(1),
    closed: false,
  };
}

function numberToken(text: string, start: number, digits: string): FormulaToken {
  const numberText = digits.replace(/[.,]+$/u, "");
  const numberEnd = start + numberText.length;
  const unit = UNIT.exec(text.slice(numberEnd))?.[0] ?? "";
  const unitStart = numberEnd + unit.length - unit.trimStart().length;
  return {
    kind: "number",
    start,
    end: numberEnd + unit.length,
    numberEnd,
    unitStart,
    text: numberText,
    unit: unit.trim(),
  };
}

function nextToken(text: string, start: number): FormulaToken {
  const rest = text.slice(start);
  const char = text.charAt(start);
  const space = SPACE.exec(rest)?.[0];
  if (space !== undefined) {
    return { kind: "space", start, end: start + space.length };
  }
  if (char === "{") {
    return referenceToken(text, start);
  }
  const operator = OPERATORS[char];
  if (operator !== undefined) {
    return { kind: "operator", start, end: start + 1, operator };
  }
  if (char === "(" || char === ")") {
    return { kind: char === "(" ? "open-paren" : "close-paren", start, end: start + 1 };
  }
  const digits = NUMBER.exec(rest)?.[0];
  if (digits !== undefined) {
    return numberToken(text, start, digits);
  }
  const word = (WORD.exec(rest)?.[0] ?? char).trimEnd();
  return { kind: "word", start, end: start + word.length, text: word };
}

export function tokenizeFormula(text: string) {
  const tokens: FormulaToken[] = [];
  let index = 0;
  while (index < text.length) {
    const token = nextToken(text, index);
    tokens.push(token);
    index = token.end;
  }
  return tokens;
}

export type FormulaParse =
  | { kind: "formula"; formula: Formula }
  | { kind: "problem"; problem: string; start: number; end: number; incomplete: boolean };

type Problem = Extract<FormulaParse, { kind: "problem" }>;
type Parsed = { kind: "ok"; expression: Expression } | Problem;
type Significant = Exclude<FormulaToken, { kind: "space" }>;

function at(token: Significant, problem: string): Problem {
  return { kind: "problem", problem, start: token.start, end: token.end, incomplete: false };
}

function findInputByName(name: string, inputs: readonly Input[]) {
  const wanted = name.trim().toLowerCase();
  return inputs.find((input) => input.name.toLowerCase() === wanted);
}

function wordProblem(word: string, inputs: readonly Input[]) {
  const lower = word.toLowerCase();
  const meant = inputs.find((input) => input.name.toLowerCase().startsWith(lower));
  return meant === undefined
    ? `${word} isn't an input or a number. Type { to pick an input.`
    : `Put input names in braces, like {${meant.name}}.`;
}

export function parseFormulaText(text: string, inputs: readonly Input[]): FormulaParse {
  const tokens = tokenizeFormula(text).filter(
    (token): token is Significant => token.kind !== "space",
  );
  let position = 0;
  const atEnd = (problem: string): Problem => ({
    kind: "problem",
    problem,
    start: text.length,
    end: text.length,
    incomplete: true,
  });

  function parseReference(token: Extract<Significant, { kind: "reference" }>): Parsed {
    if (!token.closed) {
      return position === tokens.length
        ? atEnd("Close the input's name with }.")
        : at(token, "Close the input's name with }.");
    }
    const input = findInputByName(token.name, inputs);
    if (input === undefined) {
      return at(
        token,
        token.name.trim() === ""
          ? "Type an input's name between { and }."
          : `No input named ${token.name.trim()}.`,
      );
    }
    return { kind: "ok", expression: { kind: "input", inputId: input.id } };
  }

  function parsePrimary(): Parsed {
    const token = tokens[position];
    if (token === undefined) {
      return atEnd("Finish with an input or a number.");
    }
    position += 1;
    switch (token.kind) {
      case "reference":
        return parseReference(token);
      case "number": {
        const value = parseDecimalText(token.text);
        return value === undefined
          ? at(token, `${token.text} isn't a number.`)
          : {
              kind: "ok",
              expression: { kind: "constant", value, unit: UnitTextSchema.parse(token.unit) },
            };
      }
      case "open-paren": {
        const inner = parseSum();
        if (inner.kind === "problem") {
          return inner;
        }
        const close = tokens[position];
        if (close === undefined) {
          return atEnd("Close the ( with ).");
        }
        if (close.kind !== "close-paren") {
          return at(close, "Put an operator like * or + before this.");
        }
        position += 1;
        return inner;
      }
      case "close-paren":
      case "operator":
        return at(token, "Put an input or a number before this.");
      case "word":
        return at(token, wordProblem(token.text, inputs));
    }
  }

  function parseUnary(): Parsed {
    const token = tokens[position];
    if (token?.kind !== "operator" || token.operator !== "subtract") {
      return parsePrimary();
    }
    position += 1;
    const operand = parseUnary();
    if (operand.kind === "problem") {
      return operand;
    }
    const { expression } = operand;
    return {
      kind: "ok",
      expression:
        expression.kind === "constant"
          ? { ...expression, value: MagnitudeSchema.parse(-expression.value) }
          : { kind: "negate", operand: expression },
    };
  }

  function parseChain(operators: readonly FormulaOperator[], parseOperand: () => Parsed): Parsed {
    let left = parseOperand();
    let token = tokens[position];
    while (left.kind === "ok" && token?.kind === "operator" && operators.includes(token.operator)) {
      position += 1;
      const right = parseOperand();
      left =
        right.kind === "problem"
          ? right
          : {
              kind: "ok",
              expression: {
                kind: "binary",
                operator: token.operator,
                left: left.expression,
                right: right.expression,
              },
            };
      token = tokens[position];
    }
    return left;
  }

  function parseProduct() {
    return parseChain(["multiply", "divide"], parseUnary);
  }

  function parseSum(): Parsed {
    return parseChain(["add", "subtract"], parseProduct);
  }

  if (tokens.length === 0) {
    return { kind: "formula", formula: null };
  }
  const parsed = parseSum();
  if (parsed.kind === "problem") {
    return parsed;
  }
  const extra = tokens[position];
  if (extra !== undefined) {
    return at(
      extra,
      extra.kind === "close-paren"
        ? "This ) has no matching (."
        : "Put an operator like * or + before this.",
    );
  }
  return { kind: "formula", formula: parsed.expression };
}

const OPERAND_PRECEDENCE = 4;
const UNARY_PRECEDENCE = 3;

function precedence(expression: Expression) {
  switch (expression.kind) {
    case "binary":
      return expression.operator === "add" || expression.operator === "subtract" ? 1 : 2;
    case "negate":
      return UNARY_PRECEDENCE;
    case "constant":
      return expression.value < 0 ? UNARY_PRECEDENCE : OPERAND_PRECEDENCE;
    case "input":
      return OPERAND_PRECEDENCE;
  }
}

function formatExpression(expression: Expression, inputs: InputsById): string {
  const wrapped = (child: Expression, needsParens: boolean) => {
    const text = formatExpression(child, inputs);
    return needsParens ? `(${text})` : text;
  };
  switch (expression.kind) {
    case "input":
      return `{${inputs.get(expression.inputId)?.name ?? "missing input"}}`;
    case "constant":
      return expression.unit === ""
        ? formatDecimalText(expression.value)
        : `${formatDecimalText(expression.value)} ${expression.unit}`;
    case "negate":
      return `-${wrapped(expression.operand, precedence(expression.operand) < UNARY_PRECEDENCE)}`;
    case "binary": {
      const own = precedence(expression);
      const rightPrecedence = precedence(expression.right);
      const rightNeedsParens =
        rightPrecedence < own ||
        (rightPrecedence === own &&
          (expression.operator === "subtract" || expression.operator === "divide"));
      return `${wrapped(expression.left, precedence(expression.left) < own)} ${OPERATOR_TEXT[expression.operator]} ${wrapped(expression.right, rightNeedsParens)}`;
    }
  }
}

export function formatFormula(formula: Formula, inputs: InputsById) {
  return formula === null ? "" : formatExpression(formula, inputs);
}

export function evaluateFormulaText(
  text: string,
  inputs: readonly Input[],
  byId: InputsById,
): Evaluation | undefined {
  const parsed = parseFormulaText(text, inputs);
  return parsed.kind === "formula" && parsed.formula !== null
    ? evaluateFormula(parsed.formula, byId)
    : undefined;
}

export function evaluatePrefix(
  text: string,
  inputs: readonly Input[],
  byId: InputsById,
): Evaluation | undefined {
  const unclosed = tokenizeFormula(text).reduce(
    (depth, token) =>
      token.kind === "open-paren" ? depth + 1 : token.kind === "close-paren" ? depth - 1 : depth,
    0,
  );
  return evaluateFormulaText(`${text}${")".repeat(Math.max(0, unclosed))}`, inputs, byId);
}

const DISPLAY_OPERATORS: Readonly<Record<string, string>> = { "*": "×", "/": "÷", "-": "−" };

export type FormulaStep = Span & {
  operators: string;
  value: Evaluation | undefined;
  running: Evaluation | undefined;
  isInsideGroup: boolean;
  inputId: InputId | undefined;
};

function innermostOpenGroup(tokens: readonly FormulaToken[], end: number) {
  const opened: number[] = [];
  for (const token of tokens) {
    if (token.start >= end) {
      break;
    }
    if (token.kind === "open-paren") {
      opened.push(token.end);
    }
    if (token.kind === "close-paren") {
      opened.pop();
    }
  }
  return opened.at(-1);
}

export function formulaSteps(
  text: string,
  inputs: readonly Input[],
  byId: InputsById,
): FormulaStep[] {
  const tokens = tokenizeFormula(text);
  const operands = tokens.filter(
    (token) => token.kind === "number" || (token.kind === "reference" && token.closed),
  );
  return operands.map((token, index) => {
    const running = evaluatePrefix(text.slice(0, token.end), inputs, byId);
    const groupStart = innermostOpenGroup(tokens, token.end);
    const isInsideGroup = running?.kind !== "ok" && groupStart !== undefined;
    return {
      start: token.start,
      end: token.end,
      operators: text
        .slice(operands[index - 1]?.end ?? 0, token.start)
        .replaceAll(/\s+/gu, " ")
        .trim()
        .replaceAll(/[*/-]/gu, (operator) => DISPLAY_OPERATORS[operator] ?? operator),
      value: evaluateFormulaText(text.slice(token.start, token.end), inputs, byId),
      running: isInsideGroup
        ? evaluatePrefix(text.slice(groupStart, token.end), inputs, byId)
        : running,
      isInsideGroup,
      inputId: token.kind === "reference" ? findInputByName(token.name, inputs)?.id : undefined,
    };
  });
}
