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

export type DataTableGrouping<TRow extends RowData> = {
  columnId: string;
  label?: (value: unknown) => string;
  summary?: (rows: readonly TRow[]) => Partial<Record<string, ReactNode>>;
};

type BodyItem<TRow extends RowData> =
  | { kind: "group"; id: string; label: string; rows: readonly TRow[] }
  | { kind: "row"; id: string; row: DataTableRow<TRow> };

function bodyItems<TRow extends RowData>(
  rows: readonly DataTableRow<TRow>[],
  grouping: DataTableGrouping<TRow> | undefined,
): BodyItem<TRow>[] {
  if (grouping === undefined) {
    return rows.map((row) => ({ kind: "row", id: row.id, row }));
  }
  const labelOf = grouping.label ?? String;
  const groups = Map.groupBy(rows, (row) => labelOf(row.getValue(grouping.columnId)));
  const items: BodyItem<TRow>[] = [];
  for (const [label, groupRows] of groups) {
    items.push({
      kind: "group",
      id: `group:${label}`,
      label,
      rows: groupRows.map((row) => row.original),
    });
    for (const row of groupRows) {
      items.push({ kind: "row", id: row.id, row });
    }
  }
  return items;
}

function GroupRowCells<TRow extends RowData>({
  label,
  rows,
  columnIds,
  columnLayout,
  summary,
}: {
  label: string;
  rows: readonly TRow[];
  columnIds: readonly string[];
  columnLayout: Partial<Record<string, ColumnLayout>>;
  summary: Partial<Record<string, ReactNode>>;
}) {
  return columnIds.map((columnId, index) =>
    index === 0 ? (
      <th key={columnId} scope="rowgroup" className="px-2 pt-3 pb-1 text-left font-semibold">
        {label}
        <span className="ml-1.5 text-xs font-normal text-muted-foreground">{rows.length}</span>
      </th>
    ) : (
      <td
        key={columnId}
        className={cn("pt-3 pb-1 font-semibold", cellClass(columnLayout[columnId]))}
      >
        {summary[columnId]}
      </td>
    ),
  );
}

function VirtualRows<TRow extends RowData>({
  items,
  columnIds,
  columnLayout,
  grouping,
  isDimmed,
  scrollElement,
}: {
  items: readonly BodyItem<TRow>[];
  columnIds: readonly string[];
  columnLayout: Partial<Record<string, ColumnLayout>>;
  grouping: DataTableGrouping<TRow> | undefined;
  isDimmed: (row: TRow) => boolean;
  scrollElement: HTMLDivElement | null;
}) {
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: OVERSCAN_ROWS,
    getItemKey: (index) => items[index]?.id ?? index,
  });
  const virtualItems = virtualizer.getVirtualItems();
  const paddingTop = virtualItems[0]?.start ?? 0;
  const paddingBottom = virtualizer.getTotalSize() - (virtualItems.at(-1)?.end ?? 0);
  return (
    <tbody>
      {paddingTop > 0 ? (
        <tr aria-hidden="true" style={{ height: paddingTop }}>
          <td colSpan={columnIds.length} aria-hidden="true" />
        </tr>
      ) : undefined}
      {virtualItems.flatMap((virtualItem) => {
        const item = items[virtualItem.index];
        if (item === undefined) {
          return [];
        }
        if (item.kind === "group") {
          return [
            <tr
              key={item.id}
              ref={virtualizer.measureElement}
              data-index={virtualItem.index}
              className="border-b border-border"
            >
              <GroupRowCells
                label={item.label}
                rows={item.rows}
                columnIds={columnIds}
                columnLayout={columnLayout}
                summary={grouping?.summary?.(item.rows) ?? {}}
              />
            </tr>,
          ];
        }
        const { row } = item;
        return [
          <tr
            key={item.id}
            ref={virtualizer.measureElement}
            data-index={virtualItem.index}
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
          <td colSpan={columnIds.length} aria-hidden="true" />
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
  grouping,
}: {
  table: DataTableInstance<TRow>;
  columnLayout: Partial<Record<string, ColumnLayout>>;
  filters: Partial<Record<string, ColumnFilter>>;
  emptyText: string;
  noMatchText: string;
  isDimmed?: ((row: TRow) => boolean) | undefined;
  fixedLayout?: boolean;
  grouping?: DataTableGrouping<TRow> | undefined;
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
              items={bodyItems(visibleRows, grouping)}
              columnIds={columns.map((column) => column.id)}
              grouping={grouping}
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
