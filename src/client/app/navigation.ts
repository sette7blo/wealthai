import { el, icon } from '../shared/dom.js'
import { ICONS, type IconName } from '../shared/icons.js'
import { PRIMARY_ROUTES, primaryRouteFor } from './routes.js'

const ROUTE_ICONS: Record<string, IconName> = {
  '/': 'overview',
  '/holdings': 'holdings',
  '/watchlist': 'star',
  '/income': 'income',
  '/transactions': 'activity',
  '/accounts': 'accounts',
  '/settings': 'settings'
}

export interface Navigation {
  sidebar: HTMLElement
  bottom: HTMLElement
  // Where the shell puts the privacy switch on wide screens.
  sidebarTools: HTMLElement
  update: (path: string) => void
}

export function brandMark(): HTMLElement {
  return el('span', { class: 'brand-mark', 'aria-hidden': 'true' }, icon(ICONS.bars, 18))
}

// Two navigations from one list: a sidebar on wide screens (set-up pages at
// its foot) and a bottom bar of five on phones (Settings is the top bar's
// gear there, and Accounts is reached from Settings).
export function createNavigation(): Navigation {
  const links: Array<{ path: string, link: HTMLAnchorElement }> = []

  function link(path: string, label: string): HTMLAnchorElement {
    const element = el('a', { href: path, class: 'nav-link' },
      el('span', { class: 'nav-link-icon' }, icon(ICONS[ROUTE_ICONS[path] ?? 'overview'], 22)),
      el('span', { class: 'nav-link-label', text: label }))
    links.push({ path, link: element })
    return element
  }

  const main = PRIMARY_ROUTES.filter((route) => !route.setup)
  const setup = PRIMARY_ROUTES.filter((route) => route.setup)
  const sidebarTools = el('div', { class: 'sidebar-tools' })
  const sidebar = el('aside', { class: 'app-sidebar' },
    el('a', { href: '/', class: 'sidebar-brand', 'aria-label': 'Wealthai, go to Overview' }, brandMark(), el('strong', { text: 'Wealthai' })),
    el('nav', { class: 'sidebar-nav', 'aria-label': 'Main' }, ...main.map((route) => link(route.path, route.label))),
    el('div', { class: 'sidebar-foot' }, sidebarTools,
      el('nav', { class: 'sidebar-nav sidebar-nav--foot', 'aria-label': 'Set-up' }, ...setup.map((route) => link(route.path, route.label)))))
  const bottom = el('nav', { class: 'bottom-nav', 'aria-label': 'Main' }, ...main.map((route) => link(route.path, route.label)))

  function update(path: string): void {
    const active = primaryRouteFor(path).path
    for (const item of links) {
      item.link.classList.toggle('nav-link--active', item.path === active)
      if (item.path === active) item.link.setAttribute('aria-current', 'page')
      else item.link.removeAttribute('aria-current')
    }
  }

  return { sidebar, bottom, sidebarTools, update }
}
