import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import { noComments } from "./index.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const error = { messageId: "noComments" };

new RuleTester().run("no-comments", noComments, {
  valid: [
    "const answer = 42;",
    'const url = "https://example.com"; const slashes = "// not a comment";',
    {
      code: "// oxlint-disable-next-line typescript/ban-types\ntype Empty = {};",
      filename: "x.ts",
    },
    "/* oxlint-disable no-console */\nconsole.log(1);",
    "// eslint-disable-line no-console",
    {
      code: "// @ts-expect-error untyped global\nwindow.foo = 1;",
      filename: "x.ts",
    },
    '/// <reference types="vite/client" />',
    "// Workaround for a Safari focus bug. Approved by: @octocat\nf();",
    "/*\n * Explains a non-obvious invariant over several lines.\n * Approved by: @some-user\n */\nf();",
    "const el = 1; // keep in sync with the server. Approved by: @a1",
  ],
  invalid: [
    {
      code: "// Approved by: someone\nf();",
      output: "f();",
      errors: [error],
    },
    {
      code: "// Approved by @octocat\nf();",
      output: "f();",
      errors: [error],
    },
    {
      code: "// Approved by: @-leading-hyphen\nf();",
      output: "f();",
      errors: [error],
    },
    {
      code: "// explains the answer\nconst answer = 42;",
      output: "const answer = 42;",
      errors: [error],
    },
    {
      code: "const answer = 42; // trailing\nconst next = 1;",
      output: "const answer = 42;\nconst next = 1;",
      errors: [error],
    },
    { code: "/* block */ const answer = 42;", output: " const answer = 42;", errors: [error] },
    {
      code: "/**\n * JSDoc\n */\nexport const answer = 42;",
      output: "export const answer = 42;",
      errors: [error],
    },
    { code: "// TODO: later\n// and more\nf();", output: "f();", errors: [error, error] },
    {
      code: "const el = (\n  <div>\n    {/* in JSX */}\n    <span />\n  </div>\n);",
      output: "const el = (\n  <div>\n    <span />\n  </div>\n);",
      filename: "x.tsx",
      errors: [error],
    },
  ],
});
