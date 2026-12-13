import { Input } from "@web-monorepo/ui-lib";
import type { InputProps } from "@web-monorepo/ui-lib";
import { useState } from "react";

export function CommitField({
  value,
  onCommit,
  ...props
}: Omit<InputProps, "value" | "defaultValue" | "onChange" | "onBlur" | "onKeyDown"> & {
  value: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== value) {
      onCommit(draft);
    }
    setDraft(null);
  };
  return (
    <Input
      nativeInput
      autoComplete="off"
      size="sm"
      value={draft ?? value}
      onChange={(event) => {
        setDraft(event.target.value);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          commit();
        }
        if (event.key === "Escape") {
          event.stopPropagation();
          setDraft(null);
          event.currentTarget.blur();
        }
      }}
      {...props}
    />
  );
}
