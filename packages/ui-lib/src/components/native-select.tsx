import type { ComponentProps, ReactElement } from "react";

import { cn } from "#ui/lib/utils.ts";

export type NativeSelectProps = Omit<ComponentProps<"select">, "size"> & {
  size?: "sm" | "default";
  variant?: "default" | "ghost";
};

export function NativeSelect({
  className,
  size = "default",
  variant = "default",
  ...props
}: NativeSelectProps): ReactElement {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "max-w-full cursor-pointer rounded-md border text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 disabled:cursor-default disabled:opacity-64",
        size === "sm" ? "h-7 px-1.5 text-xs sm:h-6" : "h-8.5 px-2 text-base sm:h-7.5 sm:text-sm",
        variant === "default"
          ? "border-input bg-background shadow-xs/5 hover:border-ring/40 dark:bg-input/32"
          : "border-transparent bg-transparent hover:border-input hover:bg-background",
        className,
      )}
      {...props}
    />
  );
}
