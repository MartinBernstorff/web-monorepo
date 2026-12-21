import { ActionToastProvider } from "@web-monorepo/ui-lib";
import { useState } from "react";

import { PlanPage, createPlanCollections } from "../pages/plan/index.ts";
import { createLinearClient } from "../shared/api/index.ts";
import type { LinearApiKey } from "../shared/api/index.ts";
import { forgetApiKey, readApiKey } from "../shared/config/index.ts";
import { ApiKeyForm } from "./api-key-form.tsx";

function Connected({ apiKey, onForget }: { apiKey: LinearApiKey; onForget: () => void }) {
  const [collections] = useState(() => createPlanCollections(createLinearClient(apiKey)));
  return <PlanPage collections={collections} onForgetApiKey={onForget} />;
}

export function App() {
  const [apiKey, setApiKey] = useState(() => readApiKey() ?? null);
  return (
    <ActionToastProvider>
      {apiKey === null ? (
        <ApiKeyForm
          onSaved={() => {
            setApiKey(readApiKey() ?? null);
          }}
        />
      ) : (
        <Connected
          key={apiKey}
          apiKey={apiKey}
          onForget={() => {
            forgetApiKey();
            setApiKey(null);
          }}
        />
      )}
    </ActionToastProvider>
  );
}
