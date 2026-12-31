// Dividend events, earnings dates and company figures for the assets that are
// followed (held at some point, or watched), each on its own rhythm.
// instruction.md 6.
import { eventSource } from './events.js'
import { isoDate } from './fetch-json.js'
import { isForeignReceipt, missingDividends } from './home-listing.js'

// Upcoming dividends and earnings are asked for at most once a week per asset;
// US earnings dates come from four weeks of Nasdaq's daily calendar, and
// beyond them from Nasdaq's next date for each stock, often estimated.
const EVENT_DAYS = 7
const EARNINGS_AHEAD_DAYS = 28
export const EARNINGS_KEY = 'marketData.earningsSweep'
// The US stocks Nasdaq does not list, from the last sweep: asset ids.
export const UNLISTED_KEY = 'marketData.earningsUnlisted'
// Company figures change quarterly: asked at most once a month per stock;
// figures without a share count or market value, again the next day.
const FINANCIAL_DAYS = 30
// The days a close may be old to take a share count from a market value.
const CLOSE_DAYS = 5
// Asked again early when the price is this far from the one the share count
// was taken at: a split, or a move large enough for new figures.
const FAR = { below: 0.7, above: 1.4 }
// TSX ETFs' splits: one request for all of them, at most once a week.
const SPLIT_DAYS = 7
export const SPLITS_KEY = 'marketData.etfSplits'

export function createCompanyRefresh({ providers, listAssets, dividends, financials, fundSplits, settings, today, pause, pauseMs, fxTable = () => null, lastClose = () => null }) {
  // Followed: held at some point, or on the watchlist.
  async function refreshEvents(assetIds, followed, errors) {
    if (!providers.events) return
    const wanted = listAssets().filter((asset) => eventSource(asset) && (!assetIds || assetIds.includes(asset.id)) && followed.has(asset.id))
    for (const asset of wanted) {
      const checked = dividends.checkedAt(asset.id)
      if (checked && Date.parse(today()) - Date.parse(checked) < EVENT_DAYS * 86_400_000) continue
      try {
        const found = await providers.events.lookup(asset)
        const source = eventSource(asset).source
        dividends.upsert(asset.id, found.dividends.map((row) => ({ ...row, currency: row.currency ?? asset.currency })), source)
        if (source === 'tmx') dividends.setEarnings(asset.id, found.earnings.filter((date) => date >= today()), source, today())
        dividends.setChecked(asset.id, today())
      } catch (error) {
        errors.push({ assetId: asset.id, symbol: asset.symbol, message: error.message })
      }
    }
  }

  // Nasdaq's earnings calendar names every US listing reporting on a day.
  async function refreshUsEarnings(followed, errors) {
    if (!providers.events) return
    const us = listAssets().filter((asset) => followed.has(asset.id) && asset.kind === 'stock' && eventSource(asset)?.source === 'nasdaq')
    if (!us.length) return
    const last = settings.getMany([EARNINGS_KEY])[EARNINGS_KEY]
    if (last && Date.parse(today()) - Date.parse(last) < EVENT_DAYS * 86_400_000) return
    const byTicker = new Map(us.map((asset) => [eventSource(asset).ticker, []]))
    try {
      for (let day = 0; day < EARNINGS_AHEAD_DAYS; day++) {
        const date = isoDate(Date.parse(`${today()}T00:00:00Z`) + day * 86_400_000)
        const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
        if (weekday === 0 || weekday === 6) continue
        if (day > 0) await pause(Math.min(pauseMs, 1000))
        for (const symbol of await providers.events.earningsDay(date)) byTicker.get(symbol)?.push(date)
      }
    } catch (error) {
      errors.push({ assetId: null, symbol: 'Earnings calendar', message: error.message })
      return
    }
    const unlisted = []
    for (const asset of us) {
      const dates = byTicker.get(eventSource(asset).ticker)
      let source = 'nasdaq'
      // Not reporting within four weeks: the next date Nasdaq gives, set by
      // the company or estimated by its data vendor. A failure leaves none.
      if (!dates.length && providers.events.earningsDate) {
        await pause(Math.min(pauseMs, 1000))
        const next = await providers.events.earningsDate(eventSource(asset).ticker).catch(() => null)
        if (next?.unlisted) unlisted.push(asset.id)
        else if (next && next.date >= today()) {
          dates.push(next.date)
          if (next.estimated) source = 'nasdaq-estimate'
        }
      }
      dividends.setEarnings(asset.id, dates, source, today())
    }
    settings.setMany([[EARNINGS_KEY, today()], [UNLISTED_KEY, unlisted]])
  }

  const recentClose = (asset) => lastClose(asset.id, isoDate(Date.parse(today()) - CLOSE_DAYS * 86_400_000))

  // Whether a share count from Nasdaq's market value has to be taken (again):
  // none was kept with it, or the price has moved far since.
  function countIsOff(asset) {
    const { marketValue, shares } = financials.nasdaqCount(asset.id)
    const price = marketValue ? recentClose(asset) : null
    if (!price) return false
    if (!shares) return true
    const moved = price / (marketValue / shares)
    return moved < FAR.below || moved > FAR.above
  }

  // Each stock's business figures, monthly, for stocks held or watched.
  async function refreshFinancials(assetIds, followed, errors) {
    if (!providers.financials) return
    const wanted = listAssets().filter((asset) => asset.kind === 'stock' && eventSource(asset) && (!assetIds || assetIds.includes(asset.id)) && followed.has(asset.id))
    for (const asset of wanted) {
      const checked = financials.checkedAt(asset.id)
      if (checked && Date.parse(today()) - Date.parse(checked) < FINANCIAL_DAYS * 86_400_000 && !countIsOff(asset)) continue
      try {
        const found = await providers.financials.lookup(asset)
        // Nasdaq's market value is at the latest price: over that day's close it
        // gives the share count, kept, so later prices do not change it.
        const close = found?.source === 'nasdaq' && found.current?.marketValue && !found.current.shares ? recentClose(asset) : null
        if (close) found.current = { ...found.current, shares: Math.round(found.current.marketValue / close) }
        const home = await homeListing(asset)
        // Without a Nasdaq or TMX share count, an ADR's is its company's shares
        // over the shares per receipt, from its home listing or its others.
        if (found && !found.current?.shares && !found.current?.marketValue) {
          const count = home?.shares ? home : await providers.homeListing?.shareCount?.(asset).catch(() => null)
          if (count?.shares) {
            found.current = { ...found.current, shares: count.shares, sharesPerReceipt: count.ratio }
            found.currentSource = 'yahoo'
          }
        }
        // Without a share count no per-share figure can be shown: dated so
        // that tomorrow's refresh asks again.
        const incomplete = found && !found.current?.shares && !found.current?.marketValue
        const checkedAt = incomplete ? isoDate(Date.parse(today()) - (FINANCIAL_DAYS - 1) * 86_400_000) : today()
        if (found) financials.replace(asset.id, found, checkedAt)
        else financials.setChecked(asset.id, today())
      } catch (error) {
        errors.push({ assetId: asset.id, symbol: asset.symbol, message: error.message })
      }
    }
  }

  // An ADR's home listing, with the dividends its own history lacks. A
  // failure leaves what is known.
  async function homeListing(asset) {
    if (!providers.homeListing || !isForeignReceipt(asset)) return null
    const home = await providers.homeListing.lookup(asset).catch(() => null)
    const fx = fxTable()
    if (!home || !fx) return home
    const own = dividends.allDividends().filter((row) => Number(row.asset_id) === Number(asset.id) && row.source !== 'home').map((row) => row.ex_date)
    dividends.replaceHome(asset.id, missingDividends(home.dividends.filter((row) => row.exDate <= today()), own, fx.convert, asset.currency))
    return home
  }

  // Followed TSX ETFs' splits, weekly. A refresh of named assets (one just
  // added or traded) asks only for an ETF that has no split yet.
  async function refreshEtfSplits(assetIds, followed, errors) {
    if (!providers.etfSplits || !fundSplits) return
    const tsxEtf = (asset) => asset.kind === 'etf' && eventSource(asset)?.source === 'tmx'
    const known = fundSplits.all()
    const wanted = listAssets().filter((asset) => tsxEtf(asset) && (assetIds ? assetIds.includes(Number(asset.id)) && !known.has(Number(asset.id)) : followed.has(Number(asset.id))))
    if (!wanted.length) return
    if (!assetIds) {
      const last = settings.getMany([SPLITS_KEY])[SPLITS_KEY]
      if (last && Date.parse(today()) - Date.parse(last) < SPLIT_DAYS * 86_400_000) return
    }
    let splits
    try {
      splits = await providers.etfSplits.all()
    } catch (error) {
      errors.push({ assetId: null, symbol: 'ETF splits', message: error.message })
      return
    }
    for (const asset of wanted) {
      const split = splits.get(eventSource(asset).ticker)
      if (split) fundSplits.replace(Number(asset.id), split, 'tmx', today())
      else fundSplits.remove(Number(asset.id))
    }
    if (!assetIds) settings.setMany([[SPLITS_KEY, today()]])
  }

  return { refreshEvents, refreshUsEarnings, refreshFinancials, refreshEtfSplits }
}
