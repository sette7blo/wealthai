import { el, icon } from '../shared/dom.js'
import { ICONS } from '../shared/icons.js'
import { ApiError } from '../shared/http.js'
import { BACKUP_URL, restoreBackup } from './api.js'

export function backupSection(): HTMLElement {
  const result = el('div', { role: 'status' })
  const file = el('input', { type: 'file', accept: '.wealthai,application/vnd.wealthai.backup,application/gzip', class: 'visually-hidden', id: 'settings-restore-file' })
  const choose = el('label', { class: 'button', for: 'settings-restore-file' }, icon(ICONS.upload, 16), 'Restore from a file')

  file.addEventListener('change', async () => {
    const selected = file.files?.[0]
    file.value = ''
    if (!selected) return
    const confirmed = window.confirm(
      `Restore "${selected.name}"? Every account, transaction, price and setting is replaced with the backup. ` +
      'A safety backup of the current data is saved first.'
    )
    if (!confirmed) return
    result.replaceChildren(el('p', { class: 'message', text: 'Restoring...' }))
    try {
      const restored = await restoreBackup(selected)
      result.replaceChildren(el('p', { class: 'message message--success',
        text: `Restored. The previous data was saved as ${restored.safetyBackup}. Reload the page to see it.` }))
    } catch (error) {
      result.replaceChildren(el('p', { class: 'message message--error',
        text: `Nothing was changed. ${error instanceof ApiError ? error.message : 'The restore failed.'}` }))
    }
  })

  return el('div', { class: 'settings-fields' },
    el('p', { class: 'field-hint', text: 'One file with every account, transaction, price and setting. Keep it somewhere private: it is your financial history.' }),
    el('div', { class: 'row' },
      el('a', { class: 'button button--primary', href: BACKUP_URL, download: true }, icon(ICONS.download, 16), 'Download a backup'),
      choose, file),
    result)
}
