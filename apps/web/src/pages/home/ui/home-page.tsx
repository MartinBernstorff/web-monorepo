import { Greeting, HotkeyButton, PersonNameSchema } from "@web-monorepo/ui-lib";
import { useState } from "react";

const visitorName = PersonNameSchema.parse("web");

export function HomePage() {
  const [count, setCount] = useState(0);

  return (
    <main className="flex min-h-svh flex-col items-start gap-4 p-8">
      <Greeting name={visitorName} />
      <HotkeyButton
        hotkey="Mod+K"
        onClick={() => {
          setCount(count + 1);
        }}
      >
        Clicked {count} times
      </HotkeyButton>
    </main>
  );
}
