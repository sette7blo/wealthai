// The portfolio API that several features read: accounts, assets,
// transactions, prices and the portfolio itself.
import { request } from './http.js'

export type AccountKind = 'broker' | 'exchange' | 'wallet' | 'bank' | 'pension' | 'other'
export type AssetKind = 'stock' | 'etf' | 'crypto' | 'fund' | 'bond' | 'commodity' | 'other'
export type Provider = 'yahoo' | 'coingecko' | 'manual'
export type TransactionType = 'buy' | 'sell' | 'dividend' | 'interest' | 'fee' | 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out' | 'split' | 'reward'

export interface Account {
  id: number
  name: string
  kind: AccountKind
  currency: string
  costMethod: 'average' | 'fifo'
  // The account's cash is replayed from its transactions and held.
  trackCash: boolean
  notes: string | null
  archived: boolean
}

export interface Asset {
  id: number
  symbol: string
  name: string
  kind: AssetKind
  currency: string
  provider: Provider
  providerId: string
  isin: string | null
  country: string | null
  sector: string | null
  website: string | null
  // Served by Wealthai; null when none was found.
  logo: string | null
}

export interface Transaction {
  id: number
  accountId: number
  assetId: number | null
  type: TransactionType
  date: string
  quantity: number
  price: number
  amount: number
  fee: number
  currency: string
  note: string | null
  imported: boolean
}

export interface HoldingAccount {
  accountId: number
  quantity: number
  costBase: number | null
  valueBase: number | null
}

export interface Holding {
  asset: Asset
  quantity: number
  averagePrice: number | null
  cost: number
  costBase: number | null
  price: number | null
  priceDate: string | null
  value: number | null
  valueBase: number | null
  unrealizedBase: number | null
  dayChangeBase: number | null
  realizedBase: number | null
  dividendsBase: number | null
  weight?: number | null
  accounts: HoldingAccount[]
}

export interface Slice {
  key: string
  label: string
  valueBase: number
  share: number
}

export type AllocationKey = 'kind' | 'currency' | 'account' | 'country' | 'sector'

export interface Summary {
  baseCurrency: string
  // The currency every *Base figure is in: the account's own when filtered.
  currency: string
  asOf: string | null
  summary: {
    valueBase: number
    // Cash of the accounts that track it; part of valueBase.
    cashBase: number
    costBase: number
    unrealizedBase: number
    unrealizedPct: number | null
    dayChangeBase: number
    realizedBase: number
    dividendsBase: number
    withheldBase: number
    incomeBase: number
    feesBase: number
    depositsBase: number
    withdrawalsBase: number
    totalReturnBase: number
  }
  allocation: Record<AllocationKey, Slice[]>
  holdings: Holding[]
  cash: CashHolding[]
  warnings: string[]
}

export type HistoryRange = '1m' | 'ytd' | '1y' | 'max'

export interface HistoryPoint {
  date: string
  value: number
  cost: number
  // Money put into positions less money taken out of them, to that day.
  netDeposits: number
}

export interface History {
  baseCurrency: string
  currency: string
  range: HistoryRange
  from: string | null
  to: string
  // The change in value over the range less the money put in.
  gain: number
  returns: {
    timeWeighted: number | null
    // Yearly when annualised, else over the range.
    moneyWeighted: number | null
    annualised: boolean
  }
  points: HistoryPoint[]
  warnings: string[]
}

export type PeriodGroup = 'year' | 'quarter' | 'month'

export interface PeriodFigures {
  // "2026", "2026-Q2", "2026-05", or "total".
  period: string
  // Sales less standalone fees, as in the summary.
  realized: number
  dividendsGross: number
  withheld: number
  dividends: number
  // Interest and rewards.
  income: number
  tradingFees: number
  accountFees: number
  fees: number
}

export interface Periods {
  baseCurrency: string
  currency: string
  group: PeriodGroup
  from: string | null
  to: string | null
  periods: Array<PeriodFigures & { assets: Array<{ asset: Asset | null, realized: number }> }>
  totals: PeriodFigures
  warnings: string[]
}

export interface AccountFigures extends Account {
  valueBase: number
  costBase: number
  unrealizedBase: number
  // In the account's own currency.
  value: number
  cost: number
  unrealized: number
  // Cash held, for accounts that track it: own currency, then base.
  cash: number
  cashBase: number
  holdings: number
  share: number
}

export interface CashHolding {
  accountId: number
  accountName: string
  currency: string
  amount: number
  valueBase: number | null
}

export interface SearchResult {
  provider: Provider
  providerId: string
  symbol: string
  name: string
  kind: AssetKind
  exchange: string
}

export interface PricePoint {
  date: string
  close: number
  source: string
}

export interface MarketStatus {
  enabled: boolean
  running: boolean
  currencies: string[]
  lastRun: { startedAt: string, finishedAt: string, assets: number, updated: number, errors: Array<{ assetId: number | null, symbol: string, message: string }> } | null
}

export interface ImportRow {
  line: number
  transaction: Omit<Transaction, 'id' | 'imported'> | null
  duplicate: boolean
  error: string | null
}

export interface ImportPreview {
  columns: string[]
  ignoredColumns: string[]
  rows: ImportRow[]
  errors: number
  duplicates: number
  ready: number
}

export interface DividendSuggestion {
  accountId: number
  accountName: string
  assetId: number
  symbol: string | null
  assetName: string | null
  exDate: string
  payDate: string | null
  date: string
  units: number
  perUnit: number
  currency: string
  amount: number
  withheld: number
}

export interface IncomeHolding {
  assetId: number
  symbol: string
  name: string
  currency: string
  perYear: number | null
  trailingPerUnit: number
  yield: number | null
  yieldOnCost: number | null
  forward: number
  forwardBase: number | null
  next: { exDate: string, payDate: string | null, perUnit: number, amount: number, estimated: boolean } | null
}

export interface IncomeSummary {
  currency: string
  asOf: string
  holdings: IncomeHolding[]
  forwardBase: number | null
  receivedBase: number | null
  yield: number | null
}

export type CalendarType = 'ex' | 'pay' | 'earnings' | 'received'

export interface CalendarEntry {
  type: CalendarType
  date: string
  assetId: number
  symbol: string | null
  name: string | null
  exDate?: string
  perUnit?: number
  currency?: string
  units?: number
  amount?: number
  amountBase?: number | null
  estimated?: boolean
}

export interface IncomeCalendar {
  currency: string
  from: string
  to: string
  entries: CalendarEntry[]
}

const query = (params: Record<string, string | number | null | undefined>): string => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== null && value !== undefined && value !== '') search.set(key, String(value))
  const text = search.toString()
  return text ? `?${text}` : ''
}

export const getProfile = async (): Promise<{ baseCurrency: string }> => (await request<{ profile: { baseCurrency: string } }>('/api/profile')).profile
export const updateProfile = async (changes: { baseCurrency: string }): Promise<{ baseCurrency: string }> => (await request<{ profile: { baseCurrency: string } }>('/api/profile', { method: 'PATCH', body: changes })).profile

export const listAccounts = async (): Promise<Account[]> => (await request<{ accounts: Account[] }>('/api/accounts')).accounts
export const createAccount = async (input: Partial<Account>): Promise<Account> => (await request<{ account: Account }>('/api/accounts', { method: 'POST', body: input })).account
export const updateAccount = async (id: number, input: Partial<Account>): Promise<Account> => (await request<{ account: Account }>(`/api/accounts/${id}`, { method: 'PATCH', body: input })).account
export const deleteAccount = (id: number): Promise<void> => request(`/api/accounts/${id}`, { method: 'DELETE' })

export const listAssets = async (): Promise<Asset[]> => (await request<{ assets: Asset[] }>('/api/assets')).assets
export const getAsset = async (id: number): Promise<Asset> => (await request<{ asset: Asset }>(`/api/assets/${id}`)).asset
export const createAsset = async (input: Record<string, unknown>): Promise<Asset> => (await request<{ asset: Asset }>('/api/assets', { method: 'POST', body: input })).asset
export const updateAsset = async (id: number, input: Partial<Asset>): Promise<Asset> => (await request<{ asset: Asset }>(`/api/assets/${id}`, { method: 'PATCH', body: input })).asset
export const deleteAsset = (id: number): Promise<void> => request(`/api/assets/${id}`, { method: 'DELETE' })
export const searchAssets = async (source: 'yahoo' | 'coingecko', q: string): Promise<SearchResult[]> => (await request<{ results: SearchResult[] }>(`/api/market-data/search${query({ source, q })}`)).results

export const listTransactions = async (filter: { account?: number | null, asset?: number | null, type?: string | null } = {}): Promise<Transaction[]> => (await request<{ transactions: Transaction[] }>(`/api/transactions${query(filter)}`)).transactions
export const createTransaction = async (input: Record<string, unknown>): Promise<Transaction> => (await request<{ transaction: Transaction }>('/api/transactions', { method: 'POST', body: input })).transaction
export const updateTransaction = async (id: number, input: Record<string, unknown>): Promise<Transaction> => (await request<{ transaction: Transaction }>(`/api/transactions/${id}`, { method: 'PATCH', body: input })).transaction
export const deleteTransaction = (id: number): Promise<void> => request(`/api/transactions/${id}`, { method: 'DELETE' })
export const previewImport = async (accountId: number, csv: string): Promise<ImportPreview> => (await request<{ preview: ImportPreview }>('/api/transactions/import/preview', { method: 'POST', body: { accountId, csv } })).preview
export const commitImport = (accountId: number, csv: string): Promise<{ added: number, duplicates: number }> => request('/api/transactions/import', { method: 'POST', body: { accountId, csv } })

export const getSummary = (account?: number | null): Promise<Summary> => request(`/api/portfolio/summary${query({ account })}`)
export const getHistory = (range: HistoryRange, account?: number | null): Promise<History> => request(`/api/portfolio/history${query({ range, account })}`)
export const getPeriods = (filter: { group: PeriodGroup, from?: string | null, to?: string | null, account?: number | null }): Promise<Periods> =>
  request(`/api/portfolio/periods${query({ group: filter.group, from: filter.from, to: filter.to, account: filter.account })}`)
export const getHoldings = (filter: { account?: number | null, closed?: boolean } = {}): Promise<{ baseCurrency: string, currency: string, asOf: string | null, holdings: Holding[], cash: CashHolding[], closed: Holding[], warnings: string[] }> =>
  request(`/api/portfolio/holdings${query({ account: filter.account, closed: filter.closed ? 1 : null })}`)
export const getDividendSuggestions = async (account?: number | null): Promise<DividendSuggestion[]> => (await request<{ suggestions: DividendSuggestion[] }>(`/api/income/suggestions${query({ account })}`)).suggestions
export const dismissDividend = (input: { accountId: number, assetId: number, exDate: string }): Promise<void> => request('/api/income/suggestions/dismiss', { method: 'POST', body: input })
export const getIncomeSummary = (account?: number | null): Promise<IncomeSummary> => request(`/api/income/summary${query({ account })}`)
export const getIncomeCalendar = (filter: { from?: string | null, to?: string | null, account?: number | null } = {}): Promise<IncomeCalendar> =>
  request(`/api/income/calendar${query({ from: filter.from, to: filter.to, account: filter.account })}`)
export const getAccountFigures = (): Promise<{ baseCurrency: string, accounts: AccountFigures[] }> => request('/api/portfolio/accounts')
export const getAssetPosition = (id: number): Promise<{ baseCurrency: string, holding: Holding | null, accounts: Array<HoldingAccount & { account: Account }> }> => request(`/api/portfolio/assets/${id}`)

export const getPrices = async (id: number, from?: string): Promise<PricePoint[]> => (await request<{ prices: PricePoint[] }>(`/api/assets/${id}/prices${query({ from })}`)).prices
export const setPrice = (id: number, input: { date?: string, close: number }): Promise<unknown> => request(`/api/assets/${id}/prices`, { method: 'POST', body: input })
export const getMarketStatus = (): Promise<MarketStatus> => request('/api/market-data/status')
export const refreshMarketData = (): Promise<{ run: NonNullable<MarketStatus['lastRun']> }> => request('/api/market-data/refresh', { method: 'POST' })
export const listCurrencies = async (): Promise<string[]> => (await request<{ currencies: string[] }>('/api/currencies')).currencies

export const ACCOUNT_KINDS: Array<[AccountKind, string]> = [['broker', 'Broker'], ['exchange', 'Exchange'], ['wallet', 'Wallet'], ['bank', 'Bank'], ['pension', 'Pension'], ['other', 'Other']]
export const ASSET_KINDS: Array<[AssetKind, string]> = [['stock', 'Stock'], ['etf', 'ETF'], ['crypto', 'Crypto'], ['fund', 'Fund'], ['bond', 'Bond'], ['commodity', 'Commodity'], ['other', 'Other']]
export const TYPE_LABELS: Record<TransactionType, string> = {
  buy: 'Buy', sell: 'Sell', dividend: 'Dividend', interest: 'Interest', fee: 'Fee', deposit: 'Deposit', withdrawal: 'Withdrawal',
  transfer_in: 'Transfer in', transfer_out: 'Transfer out', split: 'Split', reward: 'Reward'
}
