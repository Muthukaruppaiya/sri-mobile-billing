import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { api } from '../lib/api'
import type { PhoneUnit, Product } from '../lib/types'
import { formatINR } from '../lib/types'
import { matchesQuery, phoneSearchBlob, productSearchBlob } from '../lib/search'
import { MiniStat, Modal, PageHeader, Panel } from '../components/ui'
import { TablePagination } from '../components/TablePagination'
import { SearchField } from '../components/SearchableSelect'
import { usePagination } from '../lib/pagination'
import { ProductSpecFields } from '../components/ProductSpecFields'
import { BrandModelFields } from '../components/BrandModelFields'
import {
  emptySpecs,
  enterMovesNext,
  isPhoneCategory,
  specPayload,
  specSummary,
  specsFromProduct,
} from '../lib/productSpecs'

type ProductCategory = Product['category']
type StockFilter = 'ALL' | 'NEW_PHONE' | 'USED_PHONE' | 'SPARE' | 'ACCESSORY'

const FILTERS: { id: StockFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'NEW_PHONE', label: 'New mobiles' },
  { id: 'USED_PHONE', label: 'Used mobiles' },
  { id: 'SPARE', label: 'Spares' },
  { id: 'ACCESSORY', label: 'Accessories' },
]

const categoryLabel: Record<ProductCategory, string> = {
  NEW_PHONE: 'New mobile',
  USED_PHONE: 'Used mobile',
  SPARE: 'Spare',
  ACCESSORY: 'Accessory',
}

const emptyProduct = {
  sku: '',
  brand: '',
  name: '',
  model: '',
  category: 'NEW_PHONE' as ProductCategory,
  purchasePrice: 0,
  sellPrice: 0,
  taxPercent: 18,
  reorderLevel: 2,
  stockQty: 1,
  addQty: 0,
  imei: '',
  ...emptySpecs(),
}

function suggestSku(brand: string, model: string, category: ProductCategory) {
  const prefix =
    category === 'NEW_PHONE'
      ? 'NP'
      : category === 'USED_PHONE'
        ? 'UP'
        : category === 'SPARE'
          ? 'SP'
          : 'AC'
  const b = (brand || 'X').replace(/\W/g, '').slice(0, 4).toUpperCase()
  const m = (model || 'ITEM').replace(/\W/g, '').slice(0, 6).toUpperCase()
  const tip = Date.now().toString(36).slice(-4).toUpperCase()
  return `${prefix}-${b}-${m}-${tip}`
}

type StockRow =
  | {
      kind: 'phone'
      key: string
      phone: PhoneUnit
      product: Product
      category: ProductCategory
    }
  | {
      kind: 'product'
      key: string
      product: Product
      category: ProductCategory
    }

export function StockPage() {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<StockFilter>('ALL')
  const [addOpen, setAddOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [draft, setDraft] = useState(emptyProduct)
  const [formError, setFormError] = useState('')
  const qc = useQueryClient()

  const stockQ = useQuery({
    queryKey: ['stock'],
    queryFn: () => api<{ products: Product[]; phones: PhoneUnit[] }>('/stock'),
  })
  const valueQ = useQuery({
    queryKey: ['reports', 'stock-value'],
    queryFn: () =>
      api<{
        skuCount: number
        unitsInStock: number
        phoneUnits: number
        stockSellValue: number
        stockBuyValue: number
        phoneCostValue: number
      }>('/reports/stock-value'),
  })

  const products = stockQ.data?.products || []
  const phones = stockQ.data?.phones || []
  const low = products.filter((p) => p.stockQty <= p.reorderLevel)

  const rows = useMemo(() => {
    const list: StockRow[] = []
    const phoneProductIds = new Set<string>()
    for (const phone of phones) {
      phoneProductIds.add(phone.productId || phone.product?.id)
      list.push({
        kind: 'phone',
        key: `phone-${phone.id}`,
        phone,
        product: phone.product,
        category: phone.product.category,
      })
    }
    for (const product of products) {
      // Spares / accessories — always listed (qty can be topped up)
      if (product.category === 'SPARE' || product.category === 'ACCESSORY') {
        list.push({
          kind: 'product',
          key: `product-${product.id}`,
          product,
          category: product.category,
        })
        continue
      }
      // Phone models with no in-stock IMEI row — show so staff can Edit → add IMEI (qty +1)
      if (
        (product.category === 'NEW_PHONE' || product.category === 'USED_PHONE') &&
        !phoneProductIds.has(product.id)
      ) {
        list.push({
          kind: 'product',
          key: `product-${product.id}`,
          product,
          category: product.category,
        })
      }
    }
    return list
  }, [phones, products])

  const counts = useMemo(() => {
    const c: Record<StockFilter, number> = {
      ALL: rows.length,
      NEW_PHONE: 0,
      USED_PHONE: 0,
      SPARE: 0,
      ACCESSORY: 0,
    }
    for (const row of rows) c[row.category] = (c[row.category] || 0) + 1
    return c
  }, [rows])

  const filtered = useMemo(() => {
    return rows.filter((row) => {
      if (filter !== 'ALL' && row.category !== filter) return false
      if (row.kind === 'phone') {
        return matchesQuery(q, ...phoneSearchBlob(row.phone), row.phone.imei)
      }
      return matchesQuery(q, ...productSearchBlob(row.product))
    })
  }, [rows, q, filter])

  const pager = usePagination(filtered, { resetKey: `${filter}|${q}` })

  const saveProductMut = useMutation({
    mutationFn: () => {
      const brand = draft.brand.trim()
      const model = draft.model.trim()
      const name = draft.name.trim() || model || brand
      const sku = draft.sku.trim() || suggestSku(brand, model || name, draft.category)
      const specs = specPayload(draft)
      const purchasePrice = Number(draft.purchasePrice) || 0
      const sellPrice = Number(draft.sellPrice) || 0
      const stockQty = Math.max(0, Math.round(Number(draft.stockQty) || 0))
      const addQty = Math.max(0, Math.round(Number(draft.addQty) || 0))
      const body = {
        sku,
        brand,
        name,
        model: model || undefined,
        category: draft.category,
        purchasePrice,
        sellPrice,
        taxPercent: Number(draft.taxPercent) || 0,
        reorderLevel: Math.max(0, Math.round(Number(draft.reorderLevel) || 0)),
        stockQty: isPhoneCategory(draft.category) ? undefined : stockQty,
        imei: isPhoneCategory(draft.category) ? draft.imei.trim() || undefined : undefined,
        ...specs,
      }
      if (editId) {
        return api<Product>(`/products/${editId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: body.name,
            brand: body.brand,
            model: body.model,
            purchasePrice: body.purchasePrice,
            sellPrice: body.sellPrice,
            taxPercent: body.taxPercent,
            reorderLevel: body.reorderLevel,
            // Spares/accessories: addQty increments on-hand (does not replace)
            ...(isPhoneCategory(draft.category)
              ? { imei: draft.imei.trim() || undefined }
              : addQty > 0
                ? { addQty }
                : { stockQty }),
            ram: specs.ram || null,
            rom: specs.rom || null,
            color: specs.color || null,
            spareType: specs.spareType || null,
            spareGrade: specs.spareGrade || null,
            specNote: specs.specNote || null,
          }),
        })
      }
      return api<Product>('/products', {
        method: 'POST',
        body: JSON.stringify(body),
      })
    },
    onSuccess: () => {
      setAddOpen(false)
      setEditId(null)
      setDraft(emptyProduct)
      setFormError('')
      qc.invalidateQueries({ queryKey: ['stock'] })
      qc.invalidateQueries({ queryKey: ['products'] })
      qc.invalidateQueries({ queryKey: ['reports'] })
    },
    onError: (e: Error) => setFormError(e.message),
  })

  function openAdd(category?: ProductCategory) {
    const cat = category || (filter !== 'ALL' ? (filter as ProductCategory) : 'NEW_PHONE')
    setEditId(null)
    setDraft({
      ...emptyProduct,
      ...emptySpecs(),
      category: cat,
      taxPercent: cat === 'USED_PHONE' ? 0 : 18,
      imei: '',
      stockQty: 1,
      addQty: 0,
      purchasePrice: 0,
    })
    setFormError('')
    setAddOpen(true)
  }

  function openEdit(p: Product) {
    setEditId(p.id)
    setDraft({
      sku: p.sku,
      brand: p.brand,
      name: p.name,
      model: p.model || '',
      category: p.category,
      purchasePrice: Number(p.purchasePrice || p.mrp || 0),
      sellPrice: Number(p.sellPrice || 0),
      taxPercent: Number(p.taxPercent ?? 18),
      reorderLevel: p.reorderLevel,
      stockQty: p.stockQty,
      addQty: 0,
      imei: '',
      ...specsFromProduct(p),
    })
    setFormError('')
    setAddOpen(true)
  }

  function saveProduct() {
    setFormError('')
    if (!draft.brand.trim()) {
      setFormError('Enter brand')
      return
    }
    if (!draft.name.trim() && !draft.model.trim()) {
      setFormError('Enter product name or model')
      return
    }
    if (isPhoneCategory(draft.category) && !editId && !draft.imei.trim()) {
      setFormError('Enter IMEI — each phone unit adds +1 stock quantity')
      return
    }
    if (isPhoneCategory(draft.category) && editId && draft.stockQty <= 0 && !draft.imei.trim()) {
      setFormError('Qty is 0 — enter an IMEI to add 1 unit into stock')
      return
    }
    if (!isPhoneCategory(draft.category) && !editId && Math.round(Number(draft.stockQty) || 0) <= 0) {
      setFormError('Enter opening quantity (at least 1)')
      return
    }
    if (!isPhoneCategory(draft.category) && Math.round(Number(draft.stockQty) || 0) < 0) {
      setFormError('Stock quantity cannot be negative')
      return
    }
    saveProductMut.mutate()
  }

  const skuPreview =
    editId && draft.sku
      ? draft.sku
      : suggestSku(
          draft.brand.trim() || 'X',
          draft.model.trim() || draft.name.trim() || 'ITEM',
          draft.category,
        )

  return (
    <div className="section-gap">
      <PageHeader
        title="Stock"
        subtitle="Mobiles (with IMEI) · spares · accessories — one list"
        action={
          <button type="button" className="btn btn--primary" onClick={() => openAdd()}>
            <Plus size={14} /> Add stock
          </button>
        }
      />

      <div className="mini-stat-grid">
        <MiniStat label="Items" value={String(rows.length)} tone="ok" />
        <MiniStat label="Phone units" value={String(valueQ.data?.phoneUnits ?? phones.length)} tone="info" />
        <MiniStat
          label="Stock value"
          value={formatINR(valueQ.data?.stockBuyValue ?? 0)}
          hint="At buy / cost"
          tone="info"
        />
        <MiniStat label="Sell value" value={formatINR(valueQ.data?.stockSellValue ?? 0)} />
        <MiniStat label="Low stock" value={String(low.length)} tone="warn" />
      </div>

      <Panel style={{ padding: 12 }}>
        <div className="filter-bar">
          <div className="filter-tabs" role="tablist" aria-label="Stock type">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                className={`filter-tab${filter === f.id ? ' is-active' : ''}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
                <span className="filter-count">({counts[f.id]})</span>
              </button>
            ))}
          </div>
          <div style={{ flex: 1, minWidth: 180 }}>
            <SearchField
              value={q}
              onChange={setQ}
              placeholder="Search IMEI, brand, model, SKU, RAM…"
            />
          </div>
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>IMEI</th>
                <th>Type</th>
                <th>Brand</th>
                <th>Product / model</th>
                <th>Specs</th>
                <th>Qty</th>
                <th>Buy ₹</th>
                <th>Sell ₹</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pager.slice.map((row) => {
                if (row.kind === 'phone') {
                  const p = row.phone
                  const product = row.product
                  return (
                    <tr key={row.key}>
                      <td style={{ fontWeight: 600, fontFamily: 'var(--font-mono)' }}>{p.imei}</td>
                      <td>
                        <span className="chip">{categoryLabel[row.category]}</span>
                      </td>
                      <td>{product.brand}</td>
                      <td style={{ fontWeight: 600 }}>
                        {product.name}
                        {product.model && product.model !== product.name ? (
                          <div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>
                            {product.model}
                          </div>
                        ) : null}
                      </td>
                      <td className="muted" style={{ fontSize: 'var(--fs-xs)' }}>
                        {specSummary(product) || '—'}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>1</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{formatINR(p.cost)}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>
                        {formatINR(p.suggestedSellPrice || product.sellPrice || 0)}
                      </td>
                      <td>
                        <span className="chip chip--live">{p.status}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn--ghost"
                          style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                          onClick={() => openEdit(product)}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  )
                }

                const product = row.product
                const isLow = product.stockQty <= product.reorderLevel
                return (
                  <tr key={row.key}>
                    <td className="muted">—</td>
                    <td>
                      <span className="chip">{categoryLabel[row.category]}</span>
                    </td>
                    <td>{product.brand}</td>
                    <td style={{ fontWeight: 600 }}>
                      {product.name}
                      {product.model && product.model !== product.name ? (
                        <div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>
                          {product.model}
                        </div>
                      ) : null}
                    </td>
                    <td className="muted" style={{ fontSize: 'var(--fs-xs)' }}>
                      {specSummary(product) || '—'}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{product.stockQty}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatINR(product.purchasePrice || product.mrp || 0)}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatINR(product.sellPrice || 0)}
                    </td>
                    <td>
                      <span className={`chip ${isLow ? 'chip--warn' : 'chip--live'}`}>
                        {isLow ? 'Low' : 'OK'}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn--ghost"
                        style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                        onClick={() => openEdit(product)}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <TablePagination
            page={pager.page}
            totalPages={pager.totalPages}
            total={pager.total}
            from={pager.from}
            to={pager.to}
            onPageChange={pager.setPage}
          />
          {!filtered.length ? (
            <div className="empty-state">
              {q || filter !== 'ALL' ? (
                'No stock matches this filter.'
              ) : (
                <>
                  No stock yet.{' '}
                  <button type="button" className="btn btn--ghost" onClick={() => openAdd()}>
                    Add stock
                  </button>
                </>
              )}
            </div>
          ) : null}
        </div>
      </Panel>

      <Modal
        open={addOpen}
        title={editId ? 'Edit stock' : 'Add stock'}
        subtitle={
          isPhoneCategory(draft.category)
            ? 'Phone stock needs an IMEI — each IMEI adds +1 to quantity.'
            : 'Spares / accessories (battery, display, glass…) — enter stock quantity (e.g. 5 or 6).'
        }
        onClose={() => setAddOpen(false)}
        wide
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={saveProductMut.isPending}
              onClick={saveProduct}
            >
              {saveProductMut.isPending
                ? 'Saving…'
                : editId && isPhoneCategory(draft.category) && draft.imei.trim()
                  ? 'Add unit (+1 qty)'
                  : 'Save'}
            </button>
          </>
        }
      >
        {formError ? (
          <p className="purchase-desk__error" style={{ marginTop: 0 }}>
            {formError}
          </p>
        ) : null}
        <div className="purchase-fields" onKeyDown={enterMovesNext}>
          <label className="span-2">
            Type *
            <div className="filter-tabs" style={{ width: '100%' }}>
              {(
                [
                  ['NEW_PHONE', 'New mobile'],
                  ['USED_PHONE', 'Used mobile'],
                  ['SPARE', 'Spare'],
                  ['ACCESSORY', 'Accessory'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`filter-tab${draft.category === id ? ' is-active' : ''}`}
                  disabled={Boolean(editId)}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      category: id,
                      taxPercent: id === 'USED_PHONE' ? 0 : draft.taxPercent || 18,
                      imei: isPhoneCategory(id) ? draft.imei : '',
                      spareType: id === 'SPARE' || id === 'ACCESSORY' ? draft.spareType : '',
                      spareGrade: id === 'SPARE' || id === 'ACCESSORY' ? draft.spareGrade : '',
                    })
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </label>
          <label>
            SKU
            <input value={skuPreview} readOnly tabIndex={-1} placeholder="Auto" title="Auto-generated" />
          </label>
          <BrandModelFields
            required
            brand={draft.brand}
            model={draft.model}
            onChange={({ brand, model }) =>
              setDraft({ ...draft, brand, model, name: draft.name || model })
            }
          />
          <label>
            Display name
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Defaults to model"
            />
          </label>
          {isPhoneCategory(draft.category) ? (
            <label>
              {editId ? 'Add IMEI (optional)' : 'IMEI *'}
              <input
                value={draft.imei}
                onChange={(e) => setDraft({ ...draft, imei: e.target.value })}
                placeholder={editId ? 'Scan / type IMEI to add 1 unit' : 'IMEI / serial'}
                inputMode="numeric"
              />
            </label>
          ) : (
            <>
              <label>
                Stock quantity *
                <input
                  type="number"
                  min={0}
                  value={draft.stockQty || ''}
                  onChange={(e) => setDraft({ ...draft, stockQty: Number(e.target.value) || 0 })}
                  placeholder="e.g. 5 or 6 for batteries"
                />
              </label>
              {editId ? (
                <label>
                  Or add more
                  <input
                    type="number"
                    min={0}
                    value={draft.addQty || ''}
                    onChange={(e) => setDraft({ ...draft, addQty: Number(e.target.value) || 0 })}
                    placeholder="Extra qty to add on top"
                  />
                </label>
              ) : null}
            </>
          )}
          <label>
            Purchase price ₹
            <input
              type="number"
              min={0}
              value={draft.purchasePrice || ''}
              onChange={(e) => setDraft({ ...draft, purchasePrice: Number(e.target.value) || 0 })}
              placeholder="Buy / cost"
            />
          </label>
          <label>
            Selling price ₹
            <input
              type="number"
              min={0}
              value={draft.sellPrice || ''}
              onChange={(e) => setDraft({ ...draft, sellPrice: Number(e.target.value) || 0 })}
              placeholder="Sell (incl. tax)"
            />
          </label>
          <label>
            GST % (included)
            <input
              type="number"
              min={0}
              value={draft.taxPercent || ''}
              onChange={(e) => setDraft({ ...draft, taxPercent: Number(e.target.value) || 0 })}
            />
          </label>
          <label>
            Reorder level
            <input
              type="number"
              min={0}
              value={draft.reorderLevel || ''}
              onChange={(e) => setDraft({ ...draft, reorderLevel: Number(e.target.value) || 0 })}
            />
          </label>
          <ProductSpecFields
            category={draft.category}
            value={draft}
            onChange={(specs) => setDraft({ ...draft, ...specs })}
          />
        </div>
      </Modal>
    </div>
  )
}
