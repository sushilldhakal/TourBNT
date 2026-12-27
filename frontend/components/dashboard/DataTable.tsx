"use client"

import { useState } from "react"
import { ColumnFiltersState, PaginationState, SortingState, VisibilityState, flexRender, getCoreRowModel, getFilteredRowModel, getPaginationRowModel, getSortedRowModel, useReactTable } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronsUpDown, Columns3, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PaginationControls } from "@/components/dashboard/shared/PaginationControls"
import type { DataTableProps } from "@/types/dashboard"

/**
 * Searchable, sortable, paged table. Give columns plain-text headers: the table draws the sort button itself.
 * With `serverSidePagination` the server does the paging and searching.
 */
export function DataTable<TData = unknown>({
    data,
    columns,
    place = "Filter...",
    column = "title",
    initialColumnVisibility = {},
    hideSearch,
    serverSidePagination: server,
}: DataTableProps<TData>) {
    const [sorting, setSorting] = useState<SortingState>(() =>
        columns.some((c) => (c as { accessorKey?: string }).accessorKey === "createdAt") ? [{ id: "createdAt", desc: true }] : []
    )
    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(initialColumnVisibility)
    const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })

    // TanStack Table returns functions the React compiler cannot memoize.
    // eslint-disable-next-line react-hooks/incompatible-library
    const table = useReactTable({
        data,
        columns,
        onSortingChange: setSorting,
        onColumnFiltersChange: setColumnFilters,
        onColumnVisibilityChange: setColumnVisibility,
        onPaginationChange: setPagination,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        ...(server ? { manualPagination: true } : { getPaginationRowModel: getPaginationRowModel() }),
        state: { sorting, columnFilters, columnVisibility, ...(server ? {} : { pagination }) },
    })

    const paging = server ?? {
        ...pagination,
        totalCount: table.getFilteredRowModel().rows.length,
        onPageChange: table.setPageIndex,
        onPageSizeChange: table.setPageSize,
    }
    const label = (id: string) => {
        const header = table.getColumn(id)?.columnDef.header
        return typeof header === "string" ? header : id
    }

    return (
        <div className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-3">
                {hideSearch ? <span /> : (
                    <div className="relative w-full max-w-sm">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <Input
                            type="search"
                            aria-label={place}
                            placeholder={place}
                            value={server?.onSearchChange ? server.search ?? "" : (table.getColumn(column)?.getFilterValue() as string) ?? ""}
                            onChange={(e) => server?.onSearchChange ? server.onSearchChange(e.target.value) : table.getColumn(column)?.setFilterValue(e.target.value)}
                            className="pl-9"
                        />
                    </div>
                )}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="outline" className="shrink-0">
                            <Columns3 className="h-4 w-4" aria-hidden="true" />
                            <span className="hidden sm:inline">Columns</span>
                            <span className="sr-only sm:hidden">Columns</span>
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                        {/* The actions column stays: without it a row cannot be edited or deleted. */}
                        {table.getAllColumns().filter((c) => c.getCanHide() && c.id !== "actions").map((c) => (
                            <DropdownMenuCheckboxItem key={c.id} checked={c.getIsVisible()} onCheckedChange={(value) => c.toggleVisibility(!!value)}>
                                {label(c.id)}
                            </DropdownMenuCheckboxItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            <div className="overflow-x-auto rounded-lg border bg-card">
                <Table>
                    <TableHeader>
                        {table.getHeaderGroups().map((headerGroup) => (
                            <TableRow key={headerGroup.id} className="bg-muted/50 hover:bg-muted/50">
                                {headerGroup.headers.map((header) => {
                                    const sorted = header.column.getIsSorted()
                                    const content = flexRender(header.column.columnDef.header, header.getContext())
                                    const SortIcon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ChevronsUpDown
                                    return (
                                        <TableHead key={header.id} className={header.id === "actions" ? "w-px" : undefined} aria-sort={sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined}>
                                            {header.id === "actions" ? (
                                                <span className="sr-only">Actions</span>
                                            ) : header.column.getCanSort() ? (
                                                <button type="button" onClick={header.column.getToggleSortingHandler()} className="inline-flex items-center gap-1.5 rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                                                    {content}
                                                    <SortIcon className={`h-3.5 w-3.5 ${sorted ? "" : "opacity-40"}`} aria-hidden="true" />
                                                </button>
                                            ) : content}
                                        </TableHead>
                                    )
                                })}
                            </TableRow>
                        ))}
                    </TableHeader>
                    <TableBody>
                        {table.getRowModel().rows.length ? table.getRowModel().rows.map((row) => (
                            <TableRow key={row.id}>
                                {row.getVisibleCells().map((cell) => (
                                    <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                                ))}
                            </TableRow>
                        )) : (
                            <TableRow>
                                <TableCell colSpan={columns.length} className="h-28 text-center text-muted-foreground">Nothing matches your search.</TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>

            <PaginationControls
                page={paging.pageIndex + 1}
                totalPages={Math.max(1, Math.ceil(paging.totalCount / paging.pageSize))}
                totalItems={paging.totalCount}
                limit={paging.pageSize}
                onPageChange={(page) => paging.onPageChange(page - 1)}
                onLimitChange={paging.onPageSizeChange}
                limitOptions={[10, 20, 50, 100]}
            />
        </div>
    )
}
