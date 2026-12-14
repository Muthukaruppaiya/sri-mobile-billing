type Props = {
  page: number
  totalPages: number
  total: number
  from: number
  to: number
  onPageChange: (page: number) => void
}

export function TablePagination({ page, totalPages, total, from, to, onPageChange }: Props) {
  if (total === 0) return null

  return (
    <div className="table-pagination" role="navigation" aria-label="Table pages">
      <span className="table-pagination__meta">
        Showing {from}–{to} of {total}
      </span>
      <div className="table-pagination__controls">
        <button
          type="button"
          className="btn btn--sm btn--ghost"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Prev
        </button>
        <span className="table-pagination__page">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          className="btn btn--sm btn--ghost"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  )
}
