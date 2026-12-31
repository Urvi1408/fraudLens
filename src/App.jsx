import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import './index.css'
import './App.css'
import TransactionChart from './components/TransactionChart'

const DEFAULT_API_BASE =
  (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')
const STORAGE_API_KEY = 'fraudlens_api_base'
const STORAGE_NOTES_KEY = 'fraudlens_investigations_v1'
const STORAGE_ML_CACHE_KEY = 'fraudlens_ml_cache_v1'
const PAGE_SIZE = 25

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function getFingerprint(row) {
  const num = Number(row?.amount)
  const amtStr = Number.isFinite(num) ? num.toFixed(2) : String(row?.amount ?? '')
  return [
    row?.step ?? '',
    String(row?.type ?? row?.transaction_type ?? ''),
    amtStr,
    String(row?.nameOrig ?? ''),
    String(row?.nameDest ?? ''),
  ].join('|')
}

function getRiskTier(tx) {
  const label = String(tx?.risk_label ?? tx?.risk_tier ?? '').toUpperCase().trim()
  if (label === 'HIGH' || label === 'CRITICAL' || label === 'MEDIUM' || label === 'LOW') {
    return label === 'CRITICAL' ? 'HIGH' : label
  }
  const score = Number(tx?.risk_score)
  if (!Number.isFinite(score)) return 'UNSCORED'
  if (score >= 70) return 'HIGH'
  if (score >= 40) return 'MEDIUM'
  return 'LOW'
}

function formatAmount(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return '—'
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num)
}

function formatScore(value) {
  const num = Number(value)
  return Number.isFinite(num) ? num.toFixed(1) : '—'
}

function formatFeatureName(name) {
  return String(name ?? 'signal').replace(/_/g, ' ')
}

function Icon({ name, size = 17 }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  }

  switch (name) {
    case 'overview':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      )
    case 'transactions':
      return (
        <svg {...common}>
          <line x1="8" y1="6" x2="21" y2="6" />
          <line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" />
          <circle cx="4" cy="6" r="1" />
          <circle cx="4" cy="12" r="1" />
          <circle cx="4" cy="18" r="1" />
        </svg>
      )
    case 'alerts':
      return (
        <svg {...common}>
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      )
    case 'analytics':
      return (
        <svg {...common}>
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      )
    case 'investigations':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      )
    case 'sun':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <line x1="12" y1="2" x2="12" y2="5" />
          <line x1="12" y1="19" x2="12" y2="22" />
          <line x1="4.22" y1="4.22" x2="6.34" y2="6.34" />
          <line x1="17.66" y1="17.66" x2="19.78" y2="19.78" />
          <line x1="2" y1="12" x2="5" y2="12" />
          <line x1="19" y1="12" x2="22" y2="12" />
          <line x1="4.22" y1="19.78" x2="6.34" y2="17.66" />
          <line x1="17.66" y1="6.34" x2="19.78" y2="4.22" />
        </svg>
      )
    case 'moon':
      return (
        <svg {...common}>
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      )
    case 'upload':
      return (
        <svg {...common}>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
      )
    case 'refresh':
      return (
        <svg {...common}>
          <polyline points="23 4 23 10 17 10" />
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
        </svg>
      )
    default:
      return null
  }
}

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', title: 'Dashboard', crumb: 'Workspace / Overview' },
  { id: 'transactions', label: 'Transactions', title: 'Transactions', crumb: 'Workspace / Transactions' },
  { id: 'alerts', label: 'Fraud Alerts', title: 'Fraud Alerts', crumb: 'Workspace / Fraud Alerts' },
  { id: 'analytics', label: 'Analytics', title: 'Analytics', crumb: 'Workspace / Analytics' },
  { id: 'investigations', label: 'Investigations', title: 'Investigations', crumb: 'Workspace / Investigations' },
]

const TIER_COLORS = {
  HIGH: '#DC5368',
  MEDIUM: '#D97706',
  LOW: '#16A34A',
  UNSCORED: '#89849E',
}

function App() {
  const fileInputRef = useRef(null)

  const [theme, setTheme] = useState('light')
  const [activeTab, setActiveTab] = useState('overview')

  const [apiBase, setApiBase] = useState(() => {
    const saved = localStorage.getItem(STORAGE_API_KEY)
    return saved ? saved.replace(/\/+$/, '') : DEFAULT_API_BASE
  })
  const [apiDraft, setApiDraft] = useState(apiBase)
  const [connectionCheck, setConnectionCheck] = useState(null)

  const [transactions, setTransactions] = useState([])
  const [backendStatus, setBackendStatus] = useState('loading')
  const [apiError, setApiError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [uploadBanner, setUploadBanner] = useState(null)

  const [mlCache, setMlCache] = useState(() => loadJson(STORAGE_ML_CACHE_KEY, {}))
  const [caseMap, setCaseMap] = useState(() => loadJson(STORAGE_NOTES_KEY, {}))
  const [noteDrafts, setNoteDrafts] = useState({})

  const [txSearch, setTxSearch] = useState('')
  const [txRiskFilter, setTxRiskFilter] = useState('ALL')
  const [txTypeFilter, setTxTypeFilter] = useState('ALL')
  const [txSort, setTxSort] = useState('risk_desc')
  const [txPage, setTxPage] = useState(1)
  const [alertFilter, setAlertFilter] = useState('ALL_FLAGGED')

  const [selectedTxId, setSelectedTxId] = useState(null)
  const [fetchedDetail, setFetchedDetail] = useState(null)
  const [detailStatus, setDetailStatus] = useState('idle')
  const [caseSearch, setCaseSearch] = useState('')

  useEffect(() => {
    localStorage.setItem(STORAGE_NOTES_KEY, JSON.stringify(caseMap))
  }, [caseMap])

  useEffect(() => {
    localStorage.setItem(STORAGE_ML_CACHE_KEY, JSON.stringify(mlCache))
  }, [mlCache])

  const fetchTransactions = useCallback(async () => {
    setBackendStatus('loading')
    setApiError('')
    try {
      const res = await fetch(`${apiBase}/transactions`)
      if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to load transactions`)
      const data = await res.json()
      setTransactions(Array.isArray(data) ? data : [])
      setBackendStatus('online')
    } catch (err) {
      setBackendStatus('offline')
      setApiError(err?.message || 'Unable to reach FastAPI backend.')
    }
  }, [apiBase])

  useEffect(() => {
    let cancelled = false
    async function loadInitial() {
      try {
        const res = await fetch(`${apiBase}/transactions`)
        if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to load transactions`)
        const data = await res.json()
        if (!cancelled) {
          setTransactions(Array.isArray(data) ? data : [])
          setBackendStatus('online')
          setApiError('')
        }
      } catch (err) {
        if (!cancelled) {
          setBackendStatus('offline')
          setApiError(err?.message || 'Unable to reach FastAPI backend.')
        }
      }
    }
    loadInitial()
    return () => {
      cancelled = true
    }
  }, [apiBase])

  const getCaseMeta = useCallback(
    (txId) => caseMap[txId] || { status: 'Pending', notes: '', updatedAt: null },
    [caseMap]
  )

  const updateCase = useCallback((txId, patch) => {
    setCaseMap((current) => ({
      ...current,
      [txId]: {
        status: current[txId]?.status || 'Pending',
        notes: current[txId]?.notes || '',
        ...patch,
        updatedAt: new Date().toISOString(),
      },
    }))
  }, [])

  const triggerUploadPicker = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
      fileInputRef.current.click()
    }
  }

  const handleReset = async () => {
    const confirmed = window.confirm(
      'Reset FraudLens? This will permanently delete all saved transactions, investigation notes, and cached ML explanations from this browser.'
    )

    if (!confirmed) return

    setResetting(true)
    setUploadBanner(null)
    setApiError('')

    try {
      const res = await fetch(`${apiBase}/transactions`, {
        method: 'DELETE',
      })

      const body = await res.json().catch(() => ({}))

      if (!res.ok) {
        throw new Error(body?.detail || `Reset failed (HTTP ${res.status})`)
      }

      setTransactions([])
      setCaseMap({})
      setMlCache({})
      setNoteDrafts({})
      setSelectedTxId(null)
      setFetchedDetail(null)
      setDetailStatus('idle')

      setTxSearch('')
      setTxRiskFilter('ALL')
      setTxTypeFilter('ALL')
      setTxSort('risk_desc')
      setTxPage(1)
      setAlertFilter('ALL_FLAGGED')
      setCaseSearch('')

      setUploadBanner({
        type: 'success',
        text: `Dashboard reset successfully. ${body.deleted_count ?? 0} transactions cleared.`,
      })
      setBackendStatus('online')
    } catch (err) {
      setUploadBanner({
        type: 'error',
        text: err?.message || 'Unable to reset the dashboard.',
      })
    } finally {
      setResetting(false)
    }
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setUploadBanner({ type: 'error', text: 'Only .csv files are allowed.' })
      return
    }

    setUploading(true)
    setUploadBanner(null)

    try {
      const formData = new FormData()
      formData.append('file', file)

      const res = await fetch(`${apiBase}/upload-csv`, {
        method: 'POST',
        body: formData,
      })

      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(body?.detail || `Upload failed (HTTP ${res.status})`)
      }

      if (Array.isArray(body.predictions) && body.predictions.length > 0) {
        setMlCache((prev) => {
          const next = { ...prev }
          for (const pred of body.predictions) {
            next[getFingerprint(pred)] = {
              xgb_prob: pred.xgb_prob,
              iso_score: pred.iso_score,
              hour: pred.hour,
              top_reasons: Array.isArray(pred.top_reasons) ? pred.top_reasons : [],
            }
          }
          return next
        })
      }

      setUploadBanner({
        type: 'success',
        text: `Uploaded ${body.filename}: saved ${body.total_transactions_saved} rows to SQLite${
          body.ml_predictions_generated ? ' with ML scores & SHAP reasons.' : ' (non-ML CSV format).'
        }`,
      })
      setTxPage(1)
      await fetchTransactions()
    } catch (err) {
      setUploadBanner({
        type: 'error',
        text: err?.message || 'CSV upload failed. Check that FastAPI is running.',
      })
    } finally {
      setUploading(false)
    }
  }

  const inspectTransaction = useCallback(
    async (tx) => {
      if (!tx?.transaction_id) return
      setSelectedTxId(tx.transaction_id)
      setActiveTab('investigations')
      setDetailStatus('loading')
      setFetchedDetail(null)

      try {
        const res = await fetch(
          `${apiBase}/transactions/${encodeURIComponent(tx.transaction_id)}`
        )
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const record = await res.json()
        setFetchedDetail(record)
        setDetailStatus('synced')
      } catch {
        setDetailStatus('error')
      }
    },
    [apiBase]
  )

  const stats = useMemo(() => {
    const total = transactions.length
    let highCount = 0
    let mediumCount = 0
    let lowCount = 0
    let unscoredCount = 0
    let scoreSum = 0
    let scoreCount = 0
    let totalVolume = 0
    let flaggedVolume = 0
    let maxFlaggedAmount = 0
    const scores = []

    for (const tx of transactions) {
      const tier = getRiskTier(tx)
      const amt = Number(tx.amount) || 0
      totalVolume += amt

      if (tier === 'HIGH') {
        highCount += 1
        flaggedVolume += amt
        if (amt > maxFlaggedAmount) maxFlaggedAmount = amt
      } else if (tier === 'MEDIUM') {
        mediumCount += 1
        flaggedVolume += amt
        if (amt > maxFlaggedAmount) maxFlaggedAmount = amt
      } else if (tier === 'LOW') {
        lowCount += 1
      } else {
        unscoredCount += 1
      }

      const s = Number(tx.risk_score)
      if (tx.risk_score !== null && tx.risk_score !== undefined && Number.isFinite(s)) {
        scoreSum += s
        scoreCount += 1
        scores.push(s)
      }
    }

    scores.sort((a, b) => a - b)
    let medianScore = 0
    if (scores.length > 0) {
      const mid = Math.floor(scores.length / 2)
      medianScore = scores.length % 2 === 0 ? (scores[mid - 1] + scores[mid]) / 2 : scores[mid]
    }

    const flaggedCount = highCount + mediumCount
    const flaggedPct = total > 0 ? ((flaggedCount / total) * 100).toFixed(1) : '0.0'
    const avgScore = scoreCount > 0 ? (scoreSum / scoreCount).toFixed(1) : '—'

    return {
      total,
      highCount,
      mediumCount,
      lowCount,
      unscoredCount,
      flaggedCount,
      flaggedPct,
      avgScore,
      medianScore: scores.length ? medianScore.toFixed(1) : '—',
      totalVolume,
      flaggedVolume,
      maxFlaggedAmount,
    }
  }, [transactions])

  const uniqueTypes = useMemo(() => {
    const set = new Set()
    for (const tx of transactions) {
      const typeVal = tx.type || tx.transaction_type
      if (typeVal) set.add(String(typeVal))
    }
    return Array.from(set).sort()
  }, [transactions])

  const sortedByRisk = useMemo(() => {
    return [...transactions].sort((a, b) => {
      const sa = Number.isFinite(Number(a.risk_score)) ? Number(a.risk_score) : -1
      const sb = Number.isFinite(Number(b.risk_score)) ? Number(b.risk_score) : -1
      return sb - sa
    })
  }, [transactions])

  const flaggedRows = useMemo(() => {
    return sortedByRisk.filter((tx) => {
      const tier = getRiskTier(tx)
      return tier === 'HIGH' || tier === 'MEDIUM'
    })
  }, [sortedByRisk])

  const overviewAlerts = useMemo(() => {
    return flaggedRows.length > 0 ? flaggedRows.slice(0, 5) : sortedByRisk.slice(0, 5)
  }, [flaggedRows, sortedByRisk])

  const filteredAlerts = useMemo(() => {
    return flaggedRows.filter((tx) => {
      const tier = getRiskTier(tx)
      const status = getCaseMeta(tx.transaction_id).status
      if (alertFilter === 'HIGH') return tier === 'HIGH'
      if (alertFilter === 'MEDIUM') return tier === 'MEDIUM'
      if (alertFilter === 'UNRESOLVED') return status !== 'Resolved'
      return true
    })
  }, [flaggedRows, alertFilter, getCaseMeta])

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase()
    const list = transactions.filter((tx) => {
      const tier = getRiskTier(tx)
      const typeVal = String(tx.type || tx.transaction_type || '')

      if (txRiskFilter !== 'ALL' && tier !== txRiskFilter) return false
      if (txTypeFilter !== 'ALL' && typeVal !== txTypeFilter) return false

      if (!q) return true
      return (
        String(tx.transaction_id || '').toLowerCase().includes(q) ||
        String(tx.nameOrig || '').toLowerCase().includes(q) ||
        String(tx.nameDest || '').toLowerCase().includes(q) ||
        typeVal.toLowerCase().includes(q)
      )
    })

    return list.sort((a, b) => {
      if (txSort === 'risk_asc') {
        return (Number(a.risk_score) || 0) - (Number(b.risk_score) || 0)
      }
      if (txSort === 'amount_desc') {
        return (Number(b.amount) || 0) - (Number(a.amount) || 0)
      }
      if (txSort === 'step_desc') {
        return (Number(b.step) || 0) - (Number(a.step) || 0)
      }
      return (Number(b.risk_score) || -1) - (Number(a.risk_score) || -1)
    })
  }, [transactions, txSearch, txRiskFilter, txTypeFilter, txSort])

  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / PAGE_SIZE))
  const safePage = Math.min(txPage, totalPages)
  const pagedTransactions = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return filteredTransactions.slice(start, start + PAGE_SIZE)
  }, [filteredTransactions, safePage])

  const analyticsData = useMemo(() => {
    const tierDist = [
      { name: 'HIGH', value: stats.highCount },
      { name: 'MEDIUM', value: stats.mediumCount },
      { name: 'LOW', value: stats.lowCount },
      { name: 'UNSCORED', value: stats.unscoredCount },
    ].filter((d) => d.value > 0)

    const typeMap = new Map()
    const scoreBins = [
      { range: '0–20', count: 0 },
      { range: '20–40', count: 0 },
      { range: '40–60', count: 0 },
      { range: '60–80', count: 0 },
      { range: '80–100', count: 0 },
    ]

    for (const tx of transactions) {
      const tName = String(tx.type || tx.transaction_type || 'UNKNOWN')
      if (!typeMap.has(tName)) {
        typeMap.set(tName, { type: tName, total: 0, flagged: 0 })
      }
      const entry = typeMap.get(tName)
      entry.total += 1
      const tier = getRiskTier(tx)
      if (tier === 'HIGH' || tier === 'MEDIUM') entry.flagged += 1

      const s = Number(tx.risk_score)
      if (tx.risk_score !== null && tx.risk_score !== undefined && Number.isFinite(s)) {
        const idx = Math.min(4, Math.max(0, Math.floor(s / 20)))
        scoreBins[idx].count += 1
      }
    }

    return {
      tierDist,
      byType: Array.from(typeMap.values()).sort((a, b) => b.total - a.total),
      scoreBins,
    }
  }, [transactions, stats])

  const investigationQueue = useMemo(() => {
    const source = flaggedRows.length > 0 ? flaggedRows : sortedByRisk
    const q = caseSearch.trim().toLowerCase()
    const filtered = !q
      ? source
      : transactions.filter(
          (tx) =>
            String(tx.transaction_id || '').toLowerCase().includes(q) ||
            String(tx.nameOrig || '').toLowerCase().includes(q) ||
            String(tx.nameDest || '').toLowerCase().includes(q)
        )
    return filtered.slice(0, 60)
  }, [flaggedRows, sortedByRisk, transactions, caseSearch])

  const activeTx = useMemo(() => {
    if (selectedTxId) {
      if (fetchedDetail?.transaction_id === selectedTxId) return fetchedDetail
      const found = transactions.find((t) => t.transaction_id === selectedTxId)
      if (found) return found
    }
    return investigationQueue[0] || transactions[0] || null
  }, [selectedTxId, fetchedDetail, transactions, investigationQueue])

  const activeMl = activeTx ? mlCache[getFingerprint(activeTx)] : null
  const activeCase = activeTx ? getCaseMeta(activeTx.transaction_id) : null
  const activeTier = activeTx ? getRiskTier(activeTx) : 'UNSCORED'

  const cachedShapCount = useMemo(() => {
    let count = 0
    for (const tx of transactions) {
      if (mlCache[getFingerprint(tx)]) count += 1
    }
    return count
  }, [transactions, mlCache])

  const currentNav =
    activeTab === 'settings'
      ? { title: 'Settings', crumb: 'Preferences / Settings' }
      : NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0]

  const tooltipStyle = {
    backgroundColor: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: '10px',
    color: 'var(--text)',
    fontSize: '12px',
  }

  const handleSaveApiBase = () => {
    const clean = apiDraft.trim().replace(/\/+$/, '') || DEFAULT_API_BASE
    setApiBase(clean)
    setApiDraft(clean)
    localStorage.setItem(STORAGE_API_KEY, clean)
    setConnectionCheck(null)
  }

  const handleTestConnection = async () => {
    const target = apiDraft.trim().replace(/\/+$/, '') || DEFAULT_API_BASE
    setConnectionCheck({ type: 'loading', text: `Testing ${target}/ ...` })
    try {
      const res = await fetch(`${target}/`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setConnectionCheck({
        type: 'success',
        text: `Connected: ${data?.message || 'Backend is reachable.'}`,
      })
    } catch (err) {
      setConnectionCheck({
        type: 'error',
        text: `Failed: ${err?.message || 'Backend unreachable.'}`,
      })
    }
  }

  const badgeLabel =
    backendStatus === 'online'
      ? 'LIVE DATA'
      : backendStatus === 'loading'
        ? 'SYNCING...'
        : 'BACKEND OFFLINE'

  return (
    <div className="app" data-theme={theme}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <aside className="sidebar">
        <div className="brand" onClick={() => setActiveTab('overview')}>
          <div className="brand-icon">F</div>
          <span>
            Fraud<span className="brand-light">Lens</span>
          </span>
        </div>

        <p className="nav-label">WORKSPACE</p>

        <nav>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={activeTab === item.id ? 'nav-item active' : 'nav-item'}
              onClick={() => setActiveTab(item.id)}
            >
              <Icon name={item.id} />
              <span>{item.label}</span>
              {item.id === 'alerts' && stats.highCount > 0 && (
                <em className="nav-badge" style={{ fontStyle: 'normal' }}>
                  {stats.highCount}
                </em>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <p className="nav-label">PREFERENCES</p>
          <button
            type="button"
            className={activeTab === 'settings' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('settings')}
          >
            <Icon name="settings" />
            <span>Settings</span>
          </button>

          <div className="profile">
            <div className="avatar">FL</div>
            <div>
              <strong>FraudLens Team</strong>
              <small>Administrator</small>
            </div>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <span className="breadcrumb">{currentNav.crumb}</span>
            <h2>{currentNav.title}</h2>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={fetchTransactions}
              disabled={backendStatus === 'loading' || resetting}
            >
              <Icon name="refresh" size={14} />
              Refresh
            </button>

            <button
              type="button"
              className="btn-danger-outline"
              onClick={handleReset}
              disabled={resetting || uploading || backendStatus !== 'online'}
            >
              <Icon name="refresh" size={14} />
              {resetting ? 'Resetting...' : 'Reset Data'}
            </button>

            <button
              type="button"
              className="btn-primary"
              onClick={triggerUploadPicker}
              disabled={uploading || resetting}
            >
              <Icon name="upload" size={14} />
              {uploading ? 'Scoring CSV...' : 'Upload CSV'}
            </button>

            <div className="theme-picker">
              <button
                type="button"
                className={theme === 'light' ? 'theme-btn selected' : 'theme-btn'}
                onClick={() => setTheme('light')}
              >
                <Icon name="sun" size={14} />
                Light
              </button>
              <button
                type="button"
                className={theme === 'dark' ? 'theme-btn selected' : 'theme-btn'}
                onClick={() => setTheme('dark')}
              >
                <Icon name="moon" size={14} />
                Dark
              </button>
            </div>
          </div>
        </header>

        {backendStatus === 'offline' && (
          <div className="banner error">
            <span>
              <strong>Cannot connect to FastAPI at {apiBase}.</strong> Start{' '}
              <span className="mono">python -m uvicorn main:app --reload</span> inside{' '}
              <span className="mono">backend/</span>, then click Refresh. ({apiError})
            </span>
            <button type="button" className="btn-secondary btn-sm" onClick={fetchTransactions}>
              Retry
            </button>
          </div>
        )}

        {uploadBanner && (
          <div className={`banner ${uploadBanner.type}`}>
            <span>{uploadBanner.text}</span>
            <button
              type="button"
              className="btn-link"
              onClick={() => setUploadBanner(null)}
              style={{ color: 'inherit' }}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ==================== OVERVIEW ==================== */}
        {activeTab === 'overview' && (
          <>
            <section className="welcome">
              <div>
                <span className="eyebrow">FINANCIAL INTELLIGENCE PLATFORM</span>
                <h1>
                  See the signals.
                  <br />
                  <span>Stop the fraud.</span>
                </h1>
                <p>Live XGBoost + Isolation Forest scoring backed by FastAPI and SQLite.</p>
                <div className="welcome-actions">
                  <button type="button" className="welcome-btn-light" onClick={triggerUploadPicker}>
                    <Icon name="upload" size={15} />
                    {uploading ? 'Scoring...' : 'Upload demo_upload.csv'}
                  </button>
                  <button
                    type="button"
                    className="welcome-btn-ghost"
                    onClick={() => setActiveTab('transactions')}
                  >
                    Browse Transactions ({stats.total})
                  </button>
                </div>
              </div>
              <div className="welcome-mark">F</div>
            </section>

            <section className="section-heading">
              <div>
                <h3>Overview</h3>
                <p>Real-time metrics calculated from your SQLite database.</p>
              </div>
              <span
                className={`live-tag ${
                  backendStatus === 'offline'
                    ? 'offline'
                    : backendStatus === 'loading'
                      ? 'loading'
                      : ''
                }`}
              >
                <i className="dot" />
                {badgeLabel}
              </span>
            </section>

            <section className="stats-grid">
              <article className="stat-card">
                <span>Total transactions</span>
                <h2>{stats.total.toLocaleString('en-IN')}</h2>
                <small>
                  <span>Volume: </span>
                  {formatAmount(stats.totalVolume)}
                </small>
              </article>

              <article className="stat-card">
                <span>Flagged (Med + High)</span>
                <h2>{stats.flaggedCount.toLocaleString('en-IN')}</h2>
                <small className="purple-text">
                  {stats.flaggedPct}% <span>of all transactions</span>
                </small>
              </article>

              <article className="stat-card">
                <span>High-risk alerts</span>
                <h2>{stats.highCount.toLocaleString('en-IN')}</h2>
                <small className={stats.highCount > 0 ? 'red-text' : ''}>
                  {stats.highCount > 0 ? 'Needs attention' : 'No high-risk rows'}
                </small>
              </article>

              <article className="stat-card gradient-card">
                <span>Avg risk score</span>
                <h2>{stats.avgScore === '—' ? '—' : `${stats.avgScore}`}</h2>
                <small>Out of 100 · Median: {stats.medianScore}</small>
              </article>
            </section>

            <section className="bottom-grid">
              <article className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Transaction & risk activity</h3>
                    <p>Grouped directly from loaded SQLite rows</p>
                  </div>
                </div>
                <div className="chart-placeholder">
                  <TransactionChart transactions={transactions} />
                </div>
              </article>

              <article className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>{flaggedRows.length > 0 ? 'Top flagged alerts' : 'Highest-risk rows'}</h3>
                    <p>
                      {flaggedRows.length > 0
                        ? 'Ordered by risk score (highest first)'
                        : 'No Medium/High alerts yet — showing top scored rows'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-link"
                    onClick={() => setActiveTab(flaggedRows.length > 0 ? 'alerts' : 'transactions')}
                  >
                    View all →
                  </button>
                </div>

                {!overviewAlerts.length ? (
                  <div className="empty-state">
                    <strong>No records found</strong>
                    Click Upload CSV above to score and save your first batch.
                  </div>
                ) : (
                  <div className="alert-list">
                    {overviewAlerts.map((tx) => {
                      const tier = getRiskTier(tx)
                      const cMeta = getCaseMeta(tx.transaction_id)
                      return (
                        <div key={`${tx.id}-${tx.transaction_id}`} className="alert-row">
                          <div className={`alert-icon ${tier === 'MEDIUM' ? 'medium-icon' : ''}`}>
                            !
                          </div>
                          <div className="alert-meta">
                            <strong>
                              {tx.type || tx.transaction_type || 'Transaction'} ·{' '}
                              {formatAmount(tx.amount)}
                            </strong>
                            <small title={tx.transaction_id}>
                              {tx.nameOrig || 'N/A'} → {tx.nameDest || 'N/A'} · Step {tx.step ?? '—'}
                            </small>
                          </div>
                          <div className="score-col">
                            <strong>{formatScore(tx.risk_score)}</strong>
                            <small>Score</small>
                          </div>
                          <span className={`risk ${tier.toLowerCase()}`}>{tier}</span>
                          <span className={`status-pill ${cMeta.status.toLowerCase()}`}>
                            • {cMeta.status}
                          </span>
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => inspectTransaction(tx)}
                          >
                            Investigate
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </article>
            </section>
          </>
        )}

        {/* ==================== TRANSACTIONS ==================== */}
        {activeTab === 'transactions' && (
          <section className="panel" style={{ marginTop: '24px' }}>
            <div className="panel-heading" style={{ marginBottom: '16px' }}>
              <div>
                <h3>All saved transactions</h3>
                <p>
                  Showing {filteredTransactions.length.toLocaleString('en-IN')} of{' '}
                  {stats.total.toLocaleString('en-IN')} rows from SQLite
                </p>
              </div>
            </div>

            <div className="filter-bar">
              <input
                type="text"
                className="input search-input"
                placeholder="Search ID, sender, receiver, or type..."
                value={txSearch}
                onChange={(e) => {
                  setTxSearch(e.target.value)
                  setTxPage(1)
                }}
              />

              <select
                className="select"
                value={txTypeFilter}
                onChange={(e) => {
                  setTxTypeFilter(e.target.value)
                  setTxPage(1)
                }}
              >
                <option value="ALL">All types</option>
                {uniqueTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                className="select"
                value={txSort}
                onChange={(e) => {
                  setTxSort(e.target.value)
                  setTxPage(1)
                }}
              >
                <option value="risk_desc">Sort: Highest risk</option>
                <option value="risk_asc">Sort: Lowest risk</option>
                <option value="amount_desc">Sort: Highest amount</option>
                <option value="step_desc">Sort: Latest step</option>
              </select>
            </div>

            <div className="pill-group" style={{ marginBottom: '16px' }}>
              {['ALL', 'HIGH', 'MEDIUM', 'LOW', 'UNSCORED'].map((tier) => (
                <button
                  key={tier}
                  type="button"
                  className={txRiskFilter === tier ? 'filter-pill active' : 'filter-pill'}
                  onClick={() => {
                    setTxRiskFilter(tier)
                    setTxPage(1)
                  }}
                >
                  {tier === 'ALL' ? 'All tiers' : tier}
                </button>
              ))}
            </div>

            {!pagedTransactions.length ? (
              <div className="empty-state">
                <strong>No matching transactions</strong>
                Try clearing filters or upload a CSV file.
              </div>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Step</th>
                        <th>Type</th>
                        <th>Amount</th>
                        <th>Sender</th>
                        <th>Receiver</th>
                        <th>Risk Score</th>
                        <th>Tier</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedTransactions.map((tx) => {
                        const tier = getRiskTier(tx)
                        const cMeta = getCaseMeta(tx.transaction_id)
                        return (
                          <tr key={`${tx.id}-${tx.transaction_id}`}>
                            <td className="mono" title={tx.transaction_id}>
                              {String(tx.transaction_id || '').slice(0, 12)}
                            </td>
                            <td>{tx.step ?? '—'}</td>
                            <td>{tx.type || tx.transaction_type || '—'}</td>
                            <td style={{ fontWeight: 600 }}>{formatAmount(tx.amount)}</td>
                            <td className="mono">{tx.nameOrig || '—'}</td>
                            <td className="mono">{tx.nameDest || '—'}</td>
                            <td style={{ fontWeight: 700 }}>{formatScore(tx.risk_score)}</td>
                            <td>
                              <span className={`risk ${tier.toLowerCase()}`}>{tier}</span>
                            </td>
                            <td>
                              <span className={`status-pill ${cMeta.status.toLowerCase()}`}>
                                • {cMeta.status}
                              </span>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={() => inspectTransaction(tx)}
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="pagination">
                  <span>
                    Page {safePage} of {totalPages} ({filteredTransactions.length} rows)
                  </span>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={safePage <= 1}
                      onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={safePage >= totalPages}
                      onClick={() => setTxPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {/* ==================== FRAUD ALERTS ==================== */}
        {activeTab === 'alerts' && (
          <section className="panel" style={{ marginTop: '24px' }}>
            <div className="panel-heading" style={{ marginBottom: '16px' }}>
              <div>
                <h3>Flagged fraud alerts</h3>
                <p>
                  {stats.highCount} High · {stats.mediumCount} Medium risk transactions in SQLite
                </p>
              </div>
              <div className="pill-group">
                {[
                  { id: 'ALL_FLAGGED', label: `All flagged (${flaggedRows.length})` },
                  { id: 'HIGH', label: `High (${stats.highCount})` },
                  { id: 'MEDIUM', label: `Medium (${stats.mediumCount})` },
                  { id: 'UNRESOLVED', label: 'Unresolved' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={alertFilter === opt.id ? 'filter-pill active' : 'filter-pill'}
                    onClick={() => setAlertFilter(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {!filteredAlerts.length ? (
              <div className="empty-state">
                <strong>No alerts match this filter</strong>
                {flaggedRows.length === 0
                  ? 'No MEDIUM or HIGH risk transactions were returned in the current dataset.'
                  : 'Switch filters above to view resolved or other-tier alerts.'}
              </div>
            ) : (
              <div className="alert-list">
                {filteredAlerts.map((tx) => {
                  const tier = getRiskTier(tx)
                  const cMeta = getCaseMeta(tx.transaction_id)
                  const ml = mlCache[getFingerprint(tx)]
                  return (
                    <div key={`${tx.id}-${tx.transaction_id}`} className="alert-row">
                      <div className={`alert-icon ${tier === 'MEDIUM' ? 'medium-icon' : ''}`}>
                        !
                      </div>
                      <div className="alert-meta">
                        <strong>
                          {tx.type || tx.transaction_type || 'Transaction'} ·{' '}
                          {formatAmount(tx.amount)}
                        </strong>
                        <small>
                          ID {String(tx.transaction_id || '').slice(0, 14)} · {tx.nameOrig || '—'} →{' '}
                          {tx.nameDest || '—'} · Step {tx.step ?? '—'}
                        </small>
                        {ml?.top_reasons?.length > 0 && (
                          <div className="reason-list" style={{ marginTop: '6px' }}>
                            {ml.top_reasons.slice(0, 3).map((r, idx) => (
                              <span
                                key={idx}
                                className={`reason-chip ${
                                  r.direction === 'up'
                                    ? 'up'
                                    : r.direction === 'down'
                                      ? 'down'
                                      : 'neutral'
                                }`}
                                style={{ fontSize: '10px', padding: '3px 7px' }}
                              >
                                {r.direction === 'up' ? '↑' : r.direction === 'down' ? '↓' : '•'}{' '}
                                {formatFeatureName(r.feature)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="score-col">
                        <strong>{formatScore(tx.risk_score)}</strong>
                        <small>Risk</small>
                      </div>
                      <span className={`risk ${tier.toLowerCase()}`}>{tier}</span>
                      <span className={`status-pill ${cMeta.status.toLowerCase()}`}>
                        • {cMeta.status}
                      </span>
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => inspectTransaction(tx)}
                      >
                        Investigate
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {/* ==================== ANALYTICS ==================== */}
        {activeTab === 'analytics' && (
          <div style={{ marginTop: '24px' }}>
            <section className="stats-grid">
              <article className="stat-card">
                <span>Total volume</span>
                <h2>{formatAmount(stats.totalVolume)}</h2>
                <small>{stats.total} transactions</small>
              </article>
              <article className="stat-card">
                <span>Flagged exposure</span>
                <h2>{formatAmount(stats.flaggedVolume)}</h2>
                <small className="red-text">{stats.flaggedCount} Med+High rows</small>
              </article>
              <article className="stat-card">
                <span>Largest flagged tx</span>
                <h2>{formatAmount(stats.maxFlaggedAmount)}</h2>
                <small>Highest single exposure</small>
              </article>
              <article className="stat-card gradient-card">
                <span>Median risk score</span>
                <h2>{stats.medianScore}</h2>
                <small>Avg: {stats.avgScore} / 100</small>
              </article>
            </section>

            <section className="analytics-grid">
              <article className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Risk tier distribution</h3>
                    <p>Share of SQLite rows by tier</p>
                  </div>
                </div>
                {!analyticsData.tierDist.length ? (
                  <div className="empty-state">No data to chart yet.</div>
                ) : (
                  <>
                    <div className="chart-canvas" style={{ height: '260px', marginTop: '12px' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={analyticsData.tierDist}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius="55%"
                            outerRadius="82%"
                            paddingAngle={3}
                          >
                            {analyticsData.tierDist.map((entry) => (
                              <Cell
                                key={entry.name}
                                fill={TIER_COLORS[entry.name] || '#89849E'}
                                stroke="none"
                              />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="chart-legend-inline" style={{ flexWrap: 'wrap' }}>
                      {analyticsData.tierDist.map((entry) => (
                        <span key={entry.name}>
                          <i
                            className="legend-dot"
                            style={{ background: TIER_COLORS[entry.name] || '#89849E' }}
                          />
                          {entry.name}: {entry.value}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </article>

              <article className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Risk score distribution</h3>
                    <p>Histogram across 0–100 blended risk scores</p>
                  </div>
                </div>
                {!transactions.length ? (
                  <div className="empty-state">No data to chart yet.</div>
                ) : (
                  <div className="chart-canvas" style={{ height: '280px', marginTop: '12px' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analyticsData.scoreBins}
                        margin={{ top: 12, right: 12, left: 0, bottom: 5 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke="rgba(137,132,158,0.2)"
                        />
                        <XAxis
                          dataKey="range"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: '#89849E', fontSize: 12 }}
                        />
                        <YAxis
                          allowDecimals={false}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: '#89849E', fontSize: 11 }}
                          width={40}
                        />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Bar dataKey="count" name="Transactions" fill="#7955E8" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </article>
            </section>

            <section className="panel" style={{ marginTop: '16px' }}>
              <div className="panel-heading">
                <div>
                  <h3>Breakdown by transaction type</h3>
                  <p>Total vs flagged counts per PaySim transaction type</p>
                </div>
              </div>
              {!analyticsData.byType.length ? (
                <div className="empty-state">No data to chart yet.</div>
              ) : (
                <div className="chart-canvas" style={{ height: '280px', marginTop: '12px' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analyticsData.byType}
                      margin={{ top: 12, right: 16, left: 0, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="rgba(137,132,158,0.2)"
                      />
                      <XAxis
                        dataKey="type"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#89849E', fontSize: 12 }}
                      />
                      <YAxis
                        allowDecimals={false}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#89849E', fontSize: 11 }}
                        width={40}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="total" name="Total" fill="#7955E8" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="flagged" name="Flagged (Med+High)" fill="#DC5368" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ==================== INVESTIGATIONS ==================== */}
        {activeTab === 'investigations' && (
          <section className="investigation-grid" style={{ marginTop: '24px' }}>
            <article className="panel">
              <div className="panel-heading">
                <div>
                  <h3>Case queue</h3>
                  <p>{flaggedRows.length ? 'Flagged rows first' : 'Top scored rows'}</p>
                </div>
              </div>

              <input
                type="text"
                className="input"
                style={{ width: '100%', marginTop: '12px' }}
                placeholder="Find by ID or account..."
                value={caseSearch}
                onChange={(e) => setCaseSearch(e.target.value)}
              />

              {!investigationQueue.length ? (
                <div className="empty-state">No cases to review.</div>
              ) : (
                <div className="case-list">
                  {investigationQueue.map((tx) => {
                    const tier = getRiskTier(tx)
                    const isSelected = activeTx?.transaction_id === tx.transaction_id
                    const meta = getCaseMeta(tx.transaction_id)
                    return (
                      <button
                        key={`${tx.id}-${tx.transaction_id}`}
                        type="button"
                        className={isSelected ? 'case-item active' : 'case-item'}
                        onClick={() => inspectTransaction(tx)}
                      >
                        <div className="case-item-top">
                          <span className={`risk ${tier.toLowerCase()}`}>{tier}</span>
                          <strong style={{ fontSize: '13px' }}>
                            Score {formatScore(tx.risk_score)}
                          </strong>
                        </div>
                        <div style={{ fontSize: '13px', fontWeight: 600 }}>
                          {tx.type || tx.transaction_type} · {formatAmount(tx.amount)}
                        </div>
                        <div
                          className="mono"
                          style={{ color: 'var(--muted)', fontSize: '11px', marginTop: '3px' }}
                        >
                          {String(tx.transaction_id || '').slice(0, 16)} · {meta.status}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </article>

            <article className="panel">
              {!activeTx ? (
                <div className="empty-state">
                  <strong>Select a transaction to investigate</strong>
                  Upload a CSV or pick any row from Transactions / Fraud Alerts.
                </div>
              ) : (
                <>
                  <div className="panel-heading">
                    <div>
                      <h3>Investigation record</h3>
                      <p className="mono">{activeTx.transaction_id}</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {detailStatus === 'synced' && (
                        <span className="live-tag">
                          <i className="dot" /> Synced from /transactions/{'{id}'}
                        </span>
                      )}
                      {detailStatus === 'loading' && (
                        <span className="live-tag loading">Fetching live...</span>
                      )}
                      <span className={`risk ${activeTier.toLowerCase()}`}>{activeTier}</span>
                    </div>
                  </div>

                  <div className="detail-grid">
                    <div className="detail-box">
                      <span>Amount</span>
                      <strong>{formatAmount(activeTx.amount)}</strong>
                    </div>
                    <div className="detail-box">
                      <span>Type</span>
                      <strong>{activeTx.type || activeTx.transaction_type || '—'}</strong>
                    </div>
                    <div className="detail-box">
                      <span>Blended risk score</span>
                      <strong>{formatScore(activeTx.risk_score)} / 100</strong>
                    </div>
                    <div className="detail-box">
                      <span>Origin account</span>
                      <strong className="mono">{activeTx.nameOrig || '—'}</strong>
                    </div>
                    <div className="detail-box">
                      <span>Destination account</span>
                      <strong className="mono">{activeTx.nameDest || '—'}</strong>
                    </div>
                    <div className="detail-box">
                      <span>Step / Hour</span>
                      <strong>
                        {activeTx.step ?? '—'}
                        {activeTx.step !== null && activeTx.step !== undefined
                          ? ` (${((Number(activeTx.step) % 24) + 24) % 24}:00)`
                          : ''}
                      </strong>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '16px',
                      borderRadius: '12px',
                      border: '1px solid var(--border)',
                      marginBottom: '16px',
                    }}
                  >
                    <strong style={{ fontSize: '13px' }}>ML & SHAP explanation</strong>
                    {activeMl ? (
                      <>
                        <div className="detail-grid" style={{ marginBottom: '10px' }}>
                          <div className="detail-box">
                            <span>XGBoost probability</span>
                            <strong>
                              {Number.isFinite(Number(activeMl.xgb_prob))
                                ? `${(Number(activeMl.xgb_prob) * 100).toFixed(2)}%`
                                : '—'}
                            </strong>
                          </div>
                          <div className="detail-box">
                            <span>Isolation Forest score</span>
                            <strong>
                              {Number.isFinite(Number(activeMl.iso_score))
                                ? Number(activeMl.iso_score).toFixed(4)
                                : '—'}
                            </strong>
                          </div>
                          <div className="detail-box">
                            <span>Blend formula</span>
                            <strong>0.8×XGB + 0.2×ISO</strong>
                          </div>
                        </div>

                        {activeMl.top_reasons?.length > 0 ? (
                          <div className="reason-list">
                            {activeMl.top_reasons.map((r, i) => {
                              const rawVal =
                                r.shap_value ?? r.impact ?? r.contribution ?? r.value
                              const valNum = Number(rawVal)
                              return (
                                <span
                                  key={i}
                                  className={`reason-chip ${
                                    r.direction === 'up'
                                      ? 'up'
                                      : r.direction === 'down'
                                        ? 'down'
                                        : 'neutral'
                                  }`}
                                >
                                  {r.direction === 'up'
                                    ? '↑ Pushes risk up:'
                                    : r.direction === 'down'
                                      ? '↓ Lowers risk:'
                                      : '•'}{' '}
                                  <strong>{formatFeatureName(r.feature)}</strong>
                                  {rawVal !== undefined && Number.isFinite(valNum)
                                    ? ` (${valNum > 0 ? '+' : ''}${valNum.toFixed(3)})`
                                    : ''}
                                </span>
                              )
                            })}
                          </div>
                        ) : (
                          <p className="muted-note" style={{ marginTop: '8px' }}>
                            No SHAP feature reasons returned for this row.
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="muted-note" style={{ marginTop: '8px', marginBottom: 0 }}>
                        SQLite currently stores the final <span className="mono">risk_score</span>{' '}
                        and <span className="mono">risk_label</span> only. Re-upload this CSV using{' '}
                        <strong>Upload CSV</strong> above to attach and cache{' '}
                        <span className="mono">xgb_prob</span>,{' '}
                        <span className="mono">iso_score</span>, and SHAP{' '}
                        <span className="mono">top_reasons</span> in this browser.
                      </p>
                    )}
                  </div>

                  <div className="form-field">
                    <label>Investigation status (saved locally)</label>
                    <select
                      className="select"
                      style={{ width: '100%' }}
                      value={activeCase?.status || 'Pending'}
                      onChange={(e) => updateCase(activeTx.transaction_id, { status: e.target.value })}
                    >
                      <option>Pending</option>
                      <option>Reviewing</option>
                      <option>Resolved</option>
                    </select>
                  </div>

                  <div className="form-field">
                    <label>Analyst notes</label>
                    <textarea
                      className="textarea"
                      rows={4}
                      style={{ width: '100%', resize: 'vertical' }}
                      placeholder="Add your findings, account checks, or escalation notes..."
                      value={noteDrafts[activeTx.transaction_id] ?? activeCase?.notes ?? ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({
                          ...prev,
                          [activeTx.transaction_id]: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() =>
                        updateCase(activeTx.transaction_id, {
                          notes: noteDrafts[activeTx.transaction_id] ?? activeCase?.notes ?? '',
                        })
                      }
                    >
                      Save notes
                    </button>

                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={activeCase?.status === 'Resolved'}
                      onClick={() => updateCase(activeTx.transaction_id, { status: 'Resolved' })}
                    >
                      {activeCase?.status === 'Resolved' ? 'Resolved' : 'Mark as resolved'}
                    </button>
                  </div>
                </>
              )}
            </article>
          </section>
        )}

        {/* ==================== SETTINGS ==================== */}
        {activeTab === 'settings' && (
          <section className="settings-grid" style={{ marginTop: '24px' }}>
            <article className="panel">
              <h3>FastAPI Backend Connection</h3>
              <p className="muted-note">
                Points every dashboard call (<span className="mono">/</span>,{' '}
                <span className="mono">/upload-csv</span>,{' '}
                <span className="mono">/transactions</span>) to your backend server.
              </p>

              <div className="form-field">
                <label>API Base URL</label>
                <input
                  type="text"
                  className="input mono"
                  style={{ width: '100%' }}
                  value={apiDraft}
                  onChange={(e) => setApiDraft(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                <button type="button" className="btn-primary" onClick={handleSaveApiBase}>
                  Save & reconnect
                </button>
                <button type="button" className="btn-secondary" onClick={handleTestConnection}>
                  Test connection
                </button>
              </div>

              {connectionCheck && (
                <div
                  className={`banner ${
                    connectionCheck.type === 'success'
                      ? 'success'
                      : connectionCheck.type === 'error'
                        ? 'error'
                        : ''
                  }`}
                  style={{ marginTop: '12px' }}
                >
                  {connectionCheck.text}
                </div>
              )}
            </article>

            <article className="panel">
              <h3>Browser cache & persistence</h3>
              <p className="muted-note">
                Transactions are stored in SQLite via FastAPI. Because{' '}
                <span className="mono">db_models.py</span> currently stores{' '}
                <span className="mono">risk_score</span> and{' '}
                <span className="mono">risk_label</span> only, extra ML explanations and analyst
                notes are cached locally in this browser.
              </p>

              <div className="detail-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div className="detail-box">
                  <span>SQLite rows loaded</span>
                  <strong>{stats.total}</strong>
                </div>
                <div className="detail-box">
                  <span>Rows with SHAP cached</span>
                  <strong>{cachedShapCount}</strong>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-danger-outline"
                  onClick={() => {
                    setCaseMap({})
                    setNoteDrafts({})
                    localStorage.removeItem(STORAGE_NOTES_KEY)
                  }}
                >
                  Clear local notes
                </button>
                <button
                  type="button"
                  className="btn-danger-outline"
                  onClick={() => {
                    setMlCache({})
                    localStorage.removeItem(STORAGE_ML_CACHE_KEY)
                  }}
                >
                  Clear SHAP cache
                </button>
              </div>
            </article>
          </section>
        )}

        <footer>FraudLens © 2026 · Intelligent fraud detection</footer>
      </main>
    </div>
  )
}

export default App