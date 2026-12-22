// Omaha's floating button, on every page while Omaha is on.
// Mounted by main.ts only when the server offers it; Settings turning it on
// or off, and a page asking to open it, arrive as window events.
import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { OPEN_EVENT, PROFILE_EVENT, type OpenRequest } from '../shared/adviser-api.js'
import { getAsset, getProfile, listAccounts, type Profile } from '../shared/wealth-api.js'
import { placeFrom, type Place } from './place.js'
import { openAdviserSheet } from './sheet.js'

// The name the sheet uses for its focus, and an asset's kind.
async function describe(place: Place): Promise<{ label: string, assetKind: string | null }> {
  try {
    if (place.focus.kind === 'asset' && place.focus.id) {
      const asset = await getAsset(place.focus.id)
      return { label: asset.symbol, assetKind: asset.kind }
    }
    if (place.focus.kind === 'account' && place.focus.id) {
      const account = (await listAccounts()).find((entry) => entry.id === place.focus.id)
      if (account) return { label: account.name, assetKind: null }
    }
  } catch {
    // The whole portfolio, then.
  }
  return { label: '', assetKind: null }
}

export function mountAdviserDock(root: HTMLElement): void {
  const button = el('button', { type: 'button', class: 'adviser-fab', 'aria-label': 'Ask Omaha', title: 'Ask Omaha', hidden: true }, icon(ICONS.shield, 26))
  root.append(button)
  let profile: Profile | null = null
  const apply = (next: Profile): void => {
    profile = next
    button.hidden = !next.adviser
  }
  getProfile().then(apply, () => {})
  window.addEventListener(PROFILE_EVENT, (event) => apply((event as CustomEvent<Profile>).detail))

  let opening = false
  const open = async (request: OpenRequest = {}): Promise<void> => {
    if (opening || !profile?.adviser) return
    opening = true
    try {
      const here = placeFrom(window.location.pathname, window.location.search)
      const place: Place = request.focus ? { page: here.page, focus: request.focus } : here
      const { label, assetKind } = await describe(place)
      const focus = label ? place.focus : { kind: 'portfolio' as const, id: null }
      openAdviserSheet({ page: place.page, focus, label, assetKind, amounts: profile.adviserAmounts, conversationId: request.conversationId, list: request.list, thesis: request.thesis, question: request.question })
    } finally {
      opening = false
    }
  }
  button.addEventListener('click', () => { void open() })
  window.addEventListener(OPEN_EVENT, (event) => { void open((event as CustomEvent<OpenRequest>).detail ?? {}) })

  // On a phone it slides away while reading down a page and comes back on
  // the way up, so it does not sit on the last row.
  const phone = window.matchMedia('(max-width: 719px)')
  let lastY = window.scrollY
  let queued = false
  document.addEventListener('scroll', () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      const y = Math.max(0, window.scrollY)
      if (Math.abs(y - lastY) < 8) return
      button.classList.toggle('adviser-fab--tucked', phone.matches && y > lastY && y > 80)
      lastY = y
    })
  }, { passive: true })
}
