// What Omaha found on the web about this company, newest first: each fact
// with its source, the source's date and the day it was checked. Omaha's
// own record; the owner deletes what they do not want kept.
// instruction.md 9.12.
import { el } from '../shared/dom.js'
import { deleteFinding, listFindings, type Finding } from '../shared/adviser-api.js'
import { shortDate } from '../shared/money.js'
import { errorText } from './asset-sheets.js'

const dates = (finding: Finding): string => finding.published
  ? `Published ${shortDate(finding.published)}, checked ${shortDate(finding.checked)}`
  : `Checked ${shortDate(finding.checked)}, no date on the source`

function sourceLink(finding: Finding): HTMLElement {
  let host = finding.url
  try {
    host = new URL(finding.url).hostname.replace(/^www\./, '')
  } catch {
    // Kept as it is.
  }
  return el('a', { href: finding.url, target: '_blank', rel: 'noopener noreferrer nofollow', text: finding.title ?? host, title: host })
}

// Empty, it shows nothing; it fills in when the list arrives.
export function findingsBlock(assetId: number): HTMLElement {
  const block = el('div', { class: 'owner-findings' })
  const status = el('p', { class: 'field-error', role: 'status' })
  const draw = (findings: Finding[]): void => {
    if (!findings.length) {
      block.replaceChildren()
      return
    }
    block.replaceChildren(
      el('h3', { class: 'owner-label', text: 'What Omaha found online' }),
      el('ul', { class: 'finding-list' }, ...findings.map((finding) => {
        const remove = el('button', { class: 'button button--small button--quiet', type: 'button', text: 'Delete', 'aria-label': `Delete: ${finding.fact}` }) as HTMLButtonElement
        remove.addEventListener('click', async () => {
          remove.disabled = true
          try {
            await deleteFinding(finding.id)
            draw(findings.filter((other) => other.id !== finding.id))
          } catch (error) {
            status.textContent = errorText(error)
            remove.disabled = false
          }
        })
        return el('li', { class: 'finding' },
          el('p', { class: 'finding__fact', text: finding.fact }),
          el('p', { class: 'finding__source' }, sourceLink(finding), el('span', { text: `. ${dates(finding)}.` })),
          remove)
      })),
      el('p', { class: 'field-hint', text: 'Omaha keeps what it finds with the source\'s date and the day it checked, and searches again when a finding is too old for the question.' }),
      status)
  }
  listFindings(assetId).then(draw, () => block.replaceChildren())
  return block
}
