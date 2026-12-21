import { expect, test } from "vitest";

import { filterReasons } from "./filter-reasons.ts";
import type { FacetNamer } from "./filter-reasons.ts";

const namer: FacetNamer = {
  milestone: (key) => `M:${key}`,
  assignee: (key) => `U:${key}`,
  labels: (id) => `L:${id}`,
  priority: (value) => `P:${value}`,
  status: (name) => name,
};

test("each failed filter becomes a facet name and a sentence", () => {
  const reasons = filterReasons(
    {
      milestone: { kind: "notIncluded", included: ["none"] },
      assignee: null,
      labels: { kind: "excluded", values: [] },
      priority: { kind: "excluded", values: [4] },
      status: null,
    },
    namer,
  );

  expect(reasons.map((reason) => reason.facet)).toEqual(["milestone", "label", "priority"]);
  expect(reasons[0]?.text).toBe("Not in the included milestones: “M:none”.");
  expect(reasons[2]?.text).toBe("Priority “P:4” is excluded.");
});
