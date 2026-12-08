import { request } from '../shared/http.js'

export interface ApiKey {
  id: number
  name: string
  prefix: string
  scope: 'admin' | 'read'
  createdAt: string
  lastUsedAt: string | null
}

export interface RestoreResult {
  restored: boolean
  safetyBackup: string
}

export async function listApiKeys(): Promise<ApiKey[]> {
  return (await request<{ apiKeys: ApiKey[] }>('/api/api-keys')).apiKeys
}

export function createApiKey(name: string, scope: 'admin' | 'read'): Promise<{ key: string, apiKey: ApiKey }> {
  return request('/api/api-keys', { method: 'POST', body: { name, scope } })
}

export function revokeApiKey(id: number): Promise<void> {
  return request(`/api/api-keys/${id}`, { method: 'DELETE' })
}

export async function getVersion(): Promise<string> {
  return (await request<{ version: string }>('/api/version')).version
}

export const BACKUP_URL = '/api/backup'

export function restoreBackup(file: File): Promise<RestoreResult> {
  return request('/api/backup/restore', {
    method: 'POST',
    raw: file,
    headers: { 'Content-Type': 'application/vnd.wealthai.backup', 'X-Wealthai-Restore-Confirm': 'replace' }
  })
}
