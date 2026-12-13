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
import { cn } from "#ui/lib/utils.ts";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useState } from "react";
import type { ReactNode, RefObject } from "react";

import { ColumnFilterButton } from "#ui/components/data-table/column-filters.tsx";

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

export type ColumnLayout = {
  className?: string;
  alignEnd?: boolean;
  width?: number;
  grow?: boolean;
};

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
  scrollElement,
}: {
  rows: readonly DataTableRow<TRow>[];
  columnCount: number;
  columnLayout: Partial<Record<string, ColumnLayout>>;
  isDimmed: (row: TRow) => boolean;
  scrollElement: HTMLDivElement | null;
}) {
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: OVERSCAN_ROWS,
    getItemKey: (index) => rows[index]?.id ?? index,
  });
  const items = virtualizer.getVirtualItems();
  const paddingTop = items[0]?.start ?? 0;
  const paddingBottom = virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0);
  return (
    <tbody>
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
  const minTableWidth = columns.reduce(
    (sum, column) => sum + (columnLayout[column.id]?.width ?? 0),
    0,
  );
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);

  return (
    <div
      ref={setScrollElement}
      className="min-h-72 flex-1 overflow-auto overscroll-contain rounded-xl border bg-card px-2 pb-2"
    >
      {isEmpty ? (
        <p className="p-4 text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <table
          className={cn(
            "w-full border-collapse text-sm tabular-nums",
            fixedLayout ? "table-fixed" : "whitespace-nowrap",
          )}
          style={{ minWidth: minTableWidth }}
        >
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="text-left text-xs text-muted-foreground">
                {headerGroup.headers.map((header) => {
                  const layout = columnLayout[header.column.id];
                  const alignEnd = layout?.alignEnd === true;
                  const filter = filters[header.column.id];
                  return (
                    <th
                      key={header.id}
                      aria-sort={ariaSort(header.column.getIsSorted())}
                      style={{ width: layout?.grow === true ? undefined : layout?.width }}
                      className={cn(
                        "sticky top-0 z-10 bg-card py-1.5 font-medium shadow-[inset_0_-1px_0_var(--color-border)]",
                        cellClass(layout),
                      )}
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
              scrollElement={scrollElement}
            />
          )}
        </table>
      )}
    </div>
  );
}
