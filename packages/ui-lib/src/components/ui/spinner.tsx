import { Loader2Icon } from "lucide-react";
import type { ComponentProps, ReactElement } from "react";
import { cn } from "#ui/lib/utils.ts";

export function Spinner({ className, ...props }: ComponentProps<"output">): ReactElement {
  return (
    <output aria-label="Loading" className={cn("inline-flex", className)} {...props}>
      <Loader2Icon aria-hidden="true" className="animate-spin" />
    </output>
  );
}
