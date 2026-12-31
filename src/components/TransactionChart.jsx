import { useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'

function isFlagged(tx) {
  const tier = String(tx?.risk_label ?? tx?.risk_tier ?? '').toUpperCase().trim()
  return tier === 'HIGH' || tier === 'CRITICAL' || tier === 'MEDIUM'
}

export default function TransactionChart({ transactions = [] }) {
  const [mode, setMode] = useState('hour')

  const chartData = useMemo(() => {
    if (!transactions.length) return []

    const buckets = new Map()

    for (const tx of transactions) {
      let key
      let sortVal = 0

      if (mode === 'type') {
        key = String(tx.type || tx.transaction_type || 'UNKNOWN')
        sortVal = key
      } else if (mode === 'step') {
        if (tx.step !== null && tx.step !== undefined && tx.step !== '') {
          const stepNum = Number(tx.step)
          key = `S${stepNum}`
          sortVal = stepNum
        } else if (tx.timestamp) {
          key = String(tx.timestamp).slice(0, 10)
          sortVal = key
        } else {
          key = 'N/A'
          sortVal = 999999
        }
      } else {
        if (tx.step !== null && tx.step !== undefined && tx.step !== '') {
          const hr = ((Number(tx.step) % 24) + 24) % 24
          key = `${String(hr).padStart(2, '0')}:00`
          sortVal = hr
        } else if (tx.timestamp && String(tx.timestamp).includes(':')) {
          const match = String(tx.timestamp).match(/(\d{1,2}):\d{2}/)
          const hr = match ? Number(match[1]) : 0
          key = `${String(hr).padStart(2, '0')}:00`
          sortVal = hr
        } else {
          key = 'N/A'
          sortVal = 99
        }
      }

      if (!buckets.has(key)) {
        buckets.set(key, { label: key, sortVal, transactions: 0, flagged: 0 })
      }
      const entry = buckets.get(key)
      entry.transactions += 1
      if (isFlagged(tx)) entry.flagged += 1
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => {
      if (typeof a.sortVal === 'number' && typeof b.sortVal === 'number') {
        return a.sortVal - b.sortVal
      }
      return String(a.sortVal).localeCompare(String(b.sortVal))
    })

    return mode === 'step' && sorted.length > 40 ? sorted.slice(-40) : sorted
  }, [transactions, mode])

  const useBar = mode === 'type' || chartData.length <= 2

  const tooltipStyle = {
    backgroundColor: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: '10px',
    color: 'var(--text)',
    fontSize: '12px',
  }

  return (
    <div className="transaction-chart">
      <div className="chart-filters">
        {[
          { id: 'hour', label: 'By Hour' },
          { id: 'step', label: 'By Step' },
          { id: 'type', label: 'By Type' },
        ].map((option) => (
          <button
            type="button"
            key={option.id}
            className={mode === option.id ? 'chart-filter active' : 'chart-filter'}
            onClick={() => setMode(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {!chartData.length ? (
        <div className="chart-canvas" style={{ display: 'grid', placeItems: 'center' }}>
          <div className="empty-state">
            <strong>No transactions yet</strong>
            Upload a CSV to plot live transaction activity.
          </div>
        </div>
      ) : (
        <>
          <div className="chart-canvas">
            <ResponsiveContainer width="100%" height="100%">
              {useBar ? (
                <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(137,132,158,0.2)" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#89849E', fontSize: 11 }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#89849E', fontSize: 11 }} width={40} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="transactions" name="Transactions" fill="#7955E8" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="flagged" name="Flagged (Med+High)" fill="#38BDF8" radius={[6, 6, 0, 0]} />
                </BarChart>
              ) : (
                <AreaChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                  <defs>
                    <linearGradient id="transactionGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7955E8" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#7955E8" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(137,132,158,0.2)" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#89849E', fontSize: 11 }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#89849E', fontSize: 11 }} width={40} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="transactions"
                    name="Transactions"
                    stroke="#7955E8"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    fill="url(#transactionGradient)"
                  />
                  <Area
                    type="monotone"
                    dataKey="flagged"
                    name="Flagged (Med+High)"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                    fill="none"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="chart-legend-inline">
            <span>
              <i className="legend-dot" style={{ background: '#7955E8' }} />
              Transactions
            </span>
            <span>
              <i className="legend-dot" style={{ background: '#38BDF8' }} />
              Flagged (Med + High)
            </span>
          </div>
        </>
      )}
    </div>
  )
}