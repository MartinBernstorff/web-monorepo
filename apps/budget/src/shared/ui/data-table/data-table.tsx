import { useHotkey } from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import {
  columnFacetingFeature,
  columnFilteringFeature,
  createColumnHelper,
  createFacetedRowModel,
  createFacetedUniqueValues,
  createFilteredRowModel,
  createSortedRowModel,
  flexRender,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
} from "@tanstack/react-table";
import type { ColumnDef, Header, ReactTable, Row, RowData } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Virtualizer } from "@tanstack/react-virtual";
import { cn } from "@web-monorepo/ui-lib";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useRef } from "react";
import type { ReactNode, RefObject } from "react";

import { ColumnFilterButton } from "./column-filters.tsx";

const ESTIMATED_ROW_HEIGHT = 37;
const OVERSCAN_ROWS = 10;
const NEXT_SORT_HOTKEY = "S";
const REVERSE_SORT_HOTKEY = "Shift+S";

export const dataTableFeatures = tableFeatures({
  rowSelectionFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  columnFacetingFeature,
  facetedRowModel: createFacetedRowModel(),
  facetedUniqueValues: createFacetedUniqueValues(),
});
type Features = typeof dataTableFeatures;
export type DataTableRow<TRow extends RowData> = Row<Features, TRow>;
export type DataTableColumn<TRow extends RowData> = ColumnDef<Features, TRow, unknown>;
export type DataTableInstance<TRow extends RowData> = ReactTable<Features, TRow>;

export function dataTableColumnHelper<TRow extends RowData>() {
  return createColumnHelper<Features, TRow>();
}

export type ColumnFilter = {
  label: string;
  hotkey: HotkeyChord;
  isActive: boolean;
  editor: ReactNode;
  initialFocus?: RefObject<HTMLElement | null>;
  popupClassName?: string;
};

export type ColumnLayout = { className?: string; alignEnd?: boolean };

type BodyVirtualizer = Virtualizer<HTMLTableSectionElement, HTMLTableRowElement>;

function observeViewportRect(
  _: BodyVirtualizer,
  onRect: (rect: { width: number; height: number }) => void,
) {
  const update = () => {
    onRect({ width: window.innerWidth, height: window.innerHeight });
  };
  update();
  window.addEventListener("resize", update, { passive: true });
  return () => {
    window.removeEventListener("resize", update);
  };
}

function observeViewportOffset(
  instance: BodyVirtualizer,
  onOffset: (offset: number, isScrolling: boolean) => void,
) {
  const update = () => {
    const top = instance.scrollElement?.getBoundingClientRect().top ?? 0;
    onOffset(Math.max(0, -top), false);
  };
  update();
  document.addEventListener("scroll", update, { capture: true, passive: true });
  window.addEventListener("resize", update, { passive: true });
  return () => {
    document.removeEventListener("scroll", update, { capture: true });
    window.removeEventListener("resize", update);
  };
}

function noScroll() {}

function neverDimmed() {
  return false;
}

function cycle<T>(values: readonly T[], current: T) {
  return values[(values.indexOf(current) + 1) % values.length] ?? current;
}

function ariaSort(sorted: false | "asc" | "desc") {
  if (sorted === false) {
    return;
  }
  return sorted === "asc" ? "ascending" : "descending";
}

function cellClass(layout: ColumnLayout | undefined) {
  return cn("px-2", layout?.className, layout?.alignEnd === true && "text-right");
}

function VirtualRows<TRow extends RowData>({
  rows,
  columnCount,
  columnLayout,
  isDimmed,
}: {
  rows: readonly DataTableRow<TRow>[];
  columnCount: number;
  columnLayout: Partial<Record<string, ColumnLayout>>;
  isDimmed: (row: TRow) => boolean;
}) {
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => bodyRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: OVERSCAN_ROWS,
    getItemKey: (index) => rows[index]?.id ?? index,
    observeElementRect: observeViewportRect,
    observeElementOffset: observeViewportOffset,
    scrollToFn: noScroll,
  });
  const items = virtualizer.getVirtualItems();
  const paddingTop = items[0]?.start ?? 0;
  const paddingBottom = virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0);
  return (
    <tbody ref={bodyRef}>
      {paddingTop > 0 ? (
        <tr aria-hidden="true" style={{ height: paddingTop }}>
          <td colSpan={columnCount} aria-hidden="true" />
        </tr>
      ) : undefined}
      {items.flatMap((item) => {
        const row = rows[item.index];
        return row === undefined
          ? []
          : [
              <tr
                key={row.id}
                ref={virtualizer.measureElement}
                data-index={item.index}
                className={cn(
                  "border-b border-border/50 last:border-0",
                  isDimmed(row.original) && "text-muted-foreground",
                )}
              >
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className={cn("py-1", cellClass(columnLayout[cell.column.id]))}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>,
            ];
      })}
      {paddingBottom > 0 ? (
        <tr aria-hidden="true" style={{ height: paddingBottom }}>
          <td colSpan={columnCount} aria-hidden="true" />
        </tr>
      ) : undefined}
    </tbody>
  );
}

function SortButton<TRow extends RowData>({
  header,
  sorted,
  alignEnd,
}: {
  header: Header<Features, TRow, unknown>;
  sorted: false | "asc" | "desc";
  alignEnd: boolean;
}) {
  const label = flexRender(header.column.columnDef.header, header.getContext());
  if (!header.column.getCanSort()) {
    return label;
  }
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <button
      type="button"
      className={cn(
        "inline-flex cursor-pointer items-center gap-1 hover:text-foreground",
        alignEnd && "flex-row-reverse",
        sorted !== false && "text-foreground",
      )}
      onClick={header.column.getToggleSortingHandler()}
    >
      {label}
      <Icon aria-hidden="true" className={cn("size-3", sorted === false && "opacity-40")} />
    </button>
  );
}

export function DataTable<TRow extends RowData>({
  table,
  columnLayout,
  filters,
  emptyText,
  noMatchText,
  isDimmed = neverDimmed,
  fixedLayout = true,
}: {
  table: DataTableInstance<TRow>;
  columnLayout: Partial<Record<string, ColumnLayout>>;
  filters: Partial<Record<string, ColumnFilter>>;
  emptyText: string;
  noMatchText: string;
  isDimmed?: ((row: TRow) => boolean) | undefined;
  fixedLayout?: boolean;
}) {
  const columns = table.getAllLeafColumns();
  const sortableColumns = columns.filter((column) => column.getCanSort());
  const sortedColumn = sortableColumns.find((column) => column.getIsSorted() !== false);
  useHotkey(NEXT_SORT_HOTKEY, () => {
    const next = cycle(sortableColumns, sortedColumn ?? sortableColumns[0]);
    next?.toggleSorting(next.getFirstSortDir() === "desc");
  });
  useHotkey(REVERSE_SORT_HOTKEY, () => {
    sortedColumn?.toggleSorting(sortedColumn.getIsSorted() === "asc");
  });

  const isEmpty =
    table.getCoreRowModel().rows.length === 0 && !columns.some((column) => column.getIsFiltered());
  const visibleRows = table.getRowModel().rows;

  return (
    <div className="overflow-x-auto rounded-xl border bg-card p-2">
      {isEmpty ? (
        <p className="p-4 text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <table
          className={cn(
            "w-full border-collapse text-sm tabular-nums",
            fixedLayout ? "table-fixed" : "whitespace-nowrap",
          )}
        >
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-b text-left text-xs text-muted-foreground">
                {headerGroup.headers.map((header) => {
                  const layout = columnLayout[header.column.id];
                  const alignEnd = layout?.alignEnd === true;
                  const filter = filters[header.column.id];
                  return (
                    <th
                      key={header.id}
                      aria-sort={ariaSort(header.column.getIsSorted())}
                      className={cn("py-1.5 font-medium", cellClass(layout))}
                    >
                      <span
                        className={cn(
                          "inline-flex items-center gap-1",
                          alignEnd && "flex-row-reverse",
                        )}
                      >
                        <SortButton
                          header={header}
                          sorted={header.column.getIsSorted()}
                          alignEnd={alignEnd}
                        />
                        {filter === undefined ? undefined : (
                          <ColumnFilterButton
                            label={filter.label}
                            hotkey={filter.hotkey}
                            isActive={filter.isActive}
                            initialFocus={filter.initialFocus}
                            popupClassName={filter.popupClassName}
                          >
                            {filter.editor}
                          </ColumnFilterButton>
                        )}
                      </span>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          {visibleRows.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={columns.length} className="p-4 text-muted-foreground">
                  {noMatchText}
                </td>
              </tr>
            </tbody>
          ) : (
            <VirtualRows
              rows={visibleRows}
              columnCount={columns.length}
              columnLayout={columnLayout}
              isDimmed={isDimmed}
            />
          )}
        </table>
      )}
    </div>
  );
}
