import { Greeting } from "@web-monorepo/ui-lib";

import { VisitorNameSchema } from "../model/visitor-name.ts";

const visitorName = VisitorNameSchema.parse("web");

export function HomePage() {
  return (
    <main>
      <Greeting name={visitorName} />
    </main>
  );
}
