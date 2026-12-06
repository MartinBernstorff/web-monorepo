import type { RuleTester } from "oxlint/plugins-dev";

type Rule = Parameters<RuleTester["run"]>[1];

const DIRECTIVE =
  /^\s*(?:(?:oxlint|eslint)-(?:disable|enable)(?:-next-line|-line)?\b|@ts-expect-error\b|\/\s*<reference\b)/u;

const APPROVAL = /\bApproved by: @[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\b/u;

export const isAllowed = (commentText: string) =>
  DIRECTIVE.test(commentText) || APPROVAL.test(commentText);

const JSX_EXPRESSION_COMMENT = /\{\s*$/u;

export const removalRange = (text: string, start: number, end: number): [number, number] => {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const jsxOpen = JSX_EXPRESSION_COMMENT.exec(before);
  const jsxClose = /^\s*\}/u.exec(after);
  const [from, to] =
    jsxOpen !== null && jsxClose !== null
      ? [start - jsxOpen[0].length, end + jsxClose[0].length]
      : [start, end];

  const lineStart = text.lastIndexOf("\n", from - 1) + 1;
  const newline = text.indexOf("\n", to);
  const lineEnd = newline === -1 ? text.length : newline + 1;
  const isOwnLine =
    text.slice(lineStart, from).trim() === "" && text.slice(to, lineEnd).trim() === "";
  if (isOwnLine) {
    return [lineStart, lineEnd];
  }
  const trailingSpace = /[ \t]*$/u.exec(text.slice(0, from))?.[0].length ?? 0;
  return [from - trailingSpace, to];
};

const adjacentGroups = <T extends { readonly range: readonly [number, number] }>(
  items: readonly T[],
) =>
  items.reduce<T[][]>((groups, item) => {
    const last = groups.at(-1);
    const previous = last?.at(-1);
    if (last !== undefined && previous !== undefined && item.range[0] <= previous.range[1]) {
      last.push(item);
      return groups;
    }
    groups.push([item]);
    return groups;
  }, []);

export const noComments: Rule = {
  meta: {
    type: "suggestion",
    fixable: "code",
    docs: {
      description:
        "Disallow comments, except tool directives (oxlint-disable, eslint-disable, @ts-expect-error, triple-slash references) and comments containing `Approved by: @<username>`.",
    },
    messages: {
      noComments:
        "Comments are not allowed. Make the code say it with names, types and tests, or move the explanation to the project's docs/. A human can approve a comment by adding `Approved by: @<username>` to it.",
    },
    schema: [],
  },
  create: (context) => ({
    Program: () => {
      const { text } = context.sourceCode;
      const comments = context.sourceCode
        .getAllComments()
        .filter((comment) => !isAllowed(comment.value))
        .map((comment) => ({
          loc: comment.loc,
          range: removalRange(text, comment.range[0], comment.range[1]),
        }));
      for (const group of adjacentGroups(comments)) {
        const [first, ...rest] = group;
        if (first === undefined) {
          continue;
        }
        const end = (rest.at(-1) ?? first).range[1];
        context.report({
          loc: first.loc,
          messageId: "noComments",
          fix: (fixer) => fixer.removeRange([first.range[0], end]),
        });
        for (const comment of rest) {
          context.report({ loc: comment.loc, messageId: "noComments" });
        }
      }
    },
  }),
};

export default {
  meta: { name: "repo" },
  rules: { "no-comments": noComments },
};
