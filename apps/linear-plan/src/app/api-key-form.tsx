import { HotkeyButton, Input } from "@web-monorepo/ui-lib";
import { useState } from "react";

import { LinearApiKeySchema, createLinearClient } from "../shared/api/index.ts";
import { writeApiKey } from "../shared/config/index.ts";

export function ApiKeyForm({ onSaved }: { onSaved: () => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const save = async () => {
    const parsed = LinearApiKeySchema.safeParse(value);
    if (!parsed.success) {
      setError("A Linear personal API key starts with lin_api_.");
      return;
    }
    setChecking(true);
    try {
      await createLinearClient(parsed.data).viewerId();
      writeApiKey(parsed.data);
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Linear rejected the key.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <main className="grid h-dvh place-items-center bg-background p-4 text-foreground">
      <form
        className="flex w-full max-w-md flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <h1 className="font-semibold text-lg">Connect to Linear</h1>
        <p className="text-muted-foreground text-sm">
          Paste a personal API key from Linear’s Settings → Security &amp; access. It is kept in
          this browser only.
        </p>
        <Input
          aria-label="Linear API key"
          type="password"
          placeholder="lin_api_…"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
        />
        <p className="min-h-5 text-destructive text-sm" role="alert">
          {error}
        </p>
        <HotkeyButton hotkey="Mod+Enter" type="submit" disabled={checking}>
          {checking ? "Checking…" : "Connect"}
        </HotkeyButton>
      </form>
    </main>
  );
}
