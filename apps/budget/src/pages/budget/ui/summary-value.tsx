import type { ReactNode } from "react";

export function SummaryValue({
  label,
  comparison,
  children,
}: {
  label: string;
  comparison?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-32 flex-1 px-3.5 py-2.5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-base font-semibold whitespace-nowrap tabular-nums">
        {children}
      </div>
      {comparison === undefined ? undefined : (
        <div className="mt-0.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {comparison}
        </div>
      )}
    </div>
  );
}

export function SummaryOperator({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" className="px-0.5 text-muted-foreground">
      {children}
    </div>
  );
}
