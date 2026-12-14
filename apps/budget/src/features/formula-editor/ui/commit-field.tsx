import { Input } from "@web-monorepo/ui-lib";
import type { InputProps } from "@web-monorepo/ui-lib";
import { useRef, useState } from "react";

export function CommitField({
  value,
  onCommit,
  ...props
}: Omit<InputProps, "value" | "defaultValue" | "onChange" | "onBlur" | "onKeyDown"> & {
  value: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const discardOnBlur = useRef(false);
  const commit = () => {
    if (!discardOnBlur.current && draft !== null && draft !== value) {
      onCommit(draft);
    }
    discardOnBlur.current = false;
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
          discardOnBlur.current = true;
          event.currentTarget.blur();
        }
      }}
      {...props}
    />
  );
}
