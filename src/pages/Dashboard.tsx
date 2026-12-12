import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, ClipboardList, PackagePlus, ShoppingBag, Wrench } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatINR } from '../lib/types'
import { dayRangeIso, formatDate, localDateInput, monthStartInput } from '../lib/format'
import { MiniStat, PageHeader, Panel } from '../components/ui'

type TodayOverview = {
  purchases: { count: number; grandTotal: number }
  sales: { count: number; grandTotal: number; financeAmount: number }
  service: { booked: number; delivered: number; revenue: number; open: number; ready: number }
  cashbook: { totalIn: number; totalOut: number; net: number }
  stock: { phoneUnits: number; stockSellValue: number; lowStock: number }
  credit: { pendingAmount: number; receivableAmount: number }
}

function weekStartInput(d = new Date()) {
  const x = new Date(d)
  const day = x.getDay()
  const diff = day === 0 ? 6 : day - 1
  x.setDate(x.getDate() - diff)
  return localDateInput(x)
}

export function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const today = localDateInput()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)

  const range = useMemo(() => dayRangeIso(from, to), [from, to])
  const isToday = from === today && to === today
  const rangeLabel =
    from === to
      ? formatDate(from)
      : `${formatDate(from)} – ${formatDate(to)}`

  const overviewQ = useQuery({
    queryKey: ['reports', 'overview', range.from, range.to],
    queryFn: () =>
      api<TodayOverview>(
        `/reports/overview?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`,
      ),
  })
  const d = overviewQ.data

  const modules = [
    { to: '/app/billing/new', icon: ShoppingBag, color: 'var(--info)', title: 'Sale', hint: 'New / used · exchange · finance' },
    { to: '/app/service/booking', icon: Wrench, color: 'var(--accent)', title: 'Service booking', hint: 'Job card + advance' },
    { to: '/app/service/tickets', icon: ClipboardList, color: 'var(--brand)', title: 'Service tickets', hint: 'Work · deliver · balance' },
    { to: '/app/purchase/new', icon: PackagePlus, color: 'var(--brand)', title: 'Purchase', hint: 'New / spare / used' },
  ]

  function setPreset(kind: 'today' | 'week' | 'month') {
    if (kind === 'today') {
      setFrom(today)
      setTo(today)
      return
    }
    if (kind === 'week') {
      setFrom(weekStartInput())
      setTo(today)
      return
    }
    setFrom(monthStartInput())
    setTo(today)
  }

  return (
    <div className="section-gap">
      <PageHeader
        title={`Hi, ${user?.name?.split(' ')[0] || 'team'}`}
        subtitle={isToday ? `Home · ${rangeLabel}` : `Home · selected dates · ${rangeLabel}`}
        action={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
            <div className="field" style={{ margin: 0 }}>
              <label>From</label>
              <input
                type="date"
                value={from}
                max={to}
                onChange={(e) => setFrom(e.target.value || today)}
              />
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label>To</label>
              <input
                type="date"
                value={to}
                min={from}
                max={today}
                onChange={(e) => setTo(e.target.value || today)}
              />
            </div>
            <button className="btn btn--primary" onClick={() => navigate('/app/billing/new')}>
              <ShoppingBag size={18} /> New sale
            </button>
          </div>
        }
      />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {(
          [
            ['today', 'Today'],
            ['week', 'This week'],
            ['month', 'This month'],
          ] as const
        ).map(([id, label]) => {
          const active =
            id === 'today'
              ? isToday
              : id === 'week'
                ? from === weekStartInput() && to === today
                : from === monthStartInput() && to === today
          return (
            <button
              key={id}
              type="button"
              className={`chip ${active ? 'chip--live' : ''}`}
              style={{ cursor: 'pointer' }}
              onClick={() => setPreset(id)}
            >
              {label}
            </button>
          )
        })}
      </div>

      <div className="mini-stat-grid">
        <MiniStat
          label={isToday ? 'Today sales' : 'Sales'}
          value={formatINR(d?.sales.grandTotal ?? 0)}
          hint={`${d?.sales.count ?? 0} bills · ${rangeLabel}`}
          tone="ok"
          onClick={() => navigate('/app/billing/history')}
        />
        <MiniStat
          label={isToday ? 'Today cash in' : 'Cash in'}
          value={formatINR(d?.cashbook.totalIn ?? 0)}
          hint={`Paid out ${formatINR(d?.cashbook.totalOut ?? 0)}`}
          tone="info"
          onClick={() => navigate('/app/reports')}
        />
        <MiniStat
          label="Service booked"
          value={String(d?.service.booked ?? '—')}
          hint={`${d?.service.open ?? 0} still open in shop`}
          tone="info"
          onClick={() => navigate('/app/service/tickets')}
        />
        <MiniStat
          label="Ready to deliver"
          value={String(d?.service.ready ?? '—')}
          tone="ok"
          onClick={() => navigate('/app/service/delivery')}
        />
        <MiniStat
          label="Customers owe"
          value={formatINR(d?.credit.receivableAmount ?? 0)}
          tone="warn"
          onClick={() => navigate('/app/customers')}
        />
        <MiniStat
          label="Phones in stock"
          value={String(d?.stock.phoneUnits ?? '—')}
          hint={d?.stock.lowStock ? `${d.stock.lowStock} SKUs low` : undefined}
          onClick={() => navigate('/app/stock')}
        />
      </div>

      <Panel style={{ padding: 16 }}>
        <h2 className="section-title">Quick start</h2>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          {modules.map((m) => {
            const Icon = m.icon
            return (
              <button
                key={m.to}
                type="button"
                className="detail-card"
                style={{ textAlign: 'left' }}
                onClick={() => navigate(m.to)}
              >
                <Icon size={20} color={m.color} />
                <div style={{ marginTop: 10, fontWeight: 600 }}>{m.title}</div>
                <div className="muted" style={{ fontSize: 'var(--fs-xs)', marginTop: 4 }}>
                  {m.hint} <ArrowUpRight size={12} />
                </div>
              </button>
            )
          })}
        </div>
      </Panel>
    </div>
  )
}
