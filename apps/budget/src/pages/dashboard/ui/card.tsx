import type { ReactNode } from "react";

export function Card({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="rounded-xl border bg-card p-3.5">
      <h2 className="mb-2 text-sm font-semibold">
        {title} <span className="font-normal text-muted-foreground">· {subtitle}</span>
      </h2>
      {children}
    </section>
  );
}
