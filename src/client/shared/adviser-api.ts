// Omaha's conversations (instruction.md 9.12). Shared, so a page can
// count an asset's conversations and open the dock without importing it.
import { ApiError, request } from './http.js'

export type FocusKind = 'portfolio' | 'account' | 'asset'

export interface AdviserFocus {
  kind: FocusKind
  id: number | null
}

export interface Conversation {
  id: number
  title: string
  focus: AdviserFocus
  messages: number
  // An answer is being written in it now.
  answering: boolean
  createdAt: string
  updatedAt: string
}

// What an answer took, web searches included, by the provider's own count.
// costUsd: null when it gives no cost; complete: false when a part is unknown.
export interface AnswerUsage { requests: number, searches: number, input: number, output: number, costUsd: number | null, complete: boolean }

export interface UsageMonth {
  month: string
  requests: number
  // Requests whose cost the provider did not say.
  unknown: number
  input: number
  output: number
  costUsd: number | null
  purposes: Array<{ purpose: string, requests: number, unknown: number, input: number, output: number, costUsd: number | null }>
}
export const getAiUsage = (): Promise<{ since: string | null, current: UsageMonth, previous: UsageMonth }> => request('/api/ai/usage')

export interface AdviserMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  usage: AnswerUsage | null
}

// A note Omaha proposes for the owner's profile, waiting for them.
export interface NoteProposal {
  id: string
  text: string
  conversationId: number | null
  createdAt: string
}

// Why the owner owns something, drafted by Omaha from their answers, waiting
// for them to edit and save it.
export interface ReasonDraft {
  assetId: number
  symbol: string
  text: string
  // The asset has a reason already, which saving would replace.
  replaces: boolean
}

// A fact Omaha found on the web about a company, with its source, the
// source's date (published, when it gives one) and the day it was checked.
export interface Finding {
  id: number
  fact: string
  url: string
  title: string | null
  published: string | null
  checked: string
}

export const listFindings = async (assetId: number): Promise<Finding[]> =>
  (await request<{ findings: Finding[] }>(`/api/adviser/findings?assetId=${assetId}`)).findings
export const deleteFinding = (id: number): Promise<void> => request(`/api/adviser/findings/${id}`, { method: 'DELETE' })

// News looked up ahead of time: whether the provider can search, the stocks
// held, the last one looked up and those whose last search failed.
export interface NewsStatus {
  available: boolean
  looking: boolean
  stocks: number
  perNight: number
  last: { symbol: string, date: string } | null
  failed: string[]
}
export const getNewsStatus = (): Promise<NewsStatus> => request('/api/adviser/news')

// Asks the dock to open, on a conversation or on the list for a focus.
export const OPEN_EVENT = 'wealthai:adviser-open'
// Sent by the chat when a reason was saved on an asset, with its id.
export const REASON_EVENT = 'wealthai:reason-saved'
// Sent by Settings when Omaha is turned on or off.
export const PROFILE_EVENT = 'wealthai:adviser-profile'

export interface OpenRequest {
  focus?: AdviserFocus
  conversationId?: number
  list?: boolean
  // Starts a thesis test on the focus (a stock with a written thesis).
  thesis?: boolean
  // Asks this at once.
  question?: string
}

export function openAdviser(detail: OpenRequest): void {
  window.dispatchEvent(new CustomEvent<OpenRequest>(OPEN_EVENT, { detail }))
}

export const listConversations = async (focus?: AdviserFocus): Promise<Conversation[]> => {
  const search = focus ? `?focus=${focus.kind}${focus.id ? `&id=${focus.id}` : ''}` : ''
  return (await request<{ conversations: Conversation[] }>(`/api/adviser/conversations${search}`)).conversations
}
// The answer being written: its text so far, the tool it reads with, and how
// long it has been going.
export interface Progress {
  text: string
  tool: string | null
  elapsedMs: number
}
export type FullConversation = Conversation & { messageList: AdviserMessage[], proposals: NoteProposal[], reasons: ReasonDraft[], progress: Progress | null }
export const getConversation = async (id: number): Promise<FullConversation> =>
  (await request<{ conversation: FullConversation }>(`/api/adviser/conversations/${id}`)).conversation
export const createConversation = async (focus: AdviserFocus): Promise<Conversation> =>
  (await request<{ conversation: Conversation }>('/api/adviser/conversations', { method: 'POST', body: { focus } })).conversation
export const deleteConversation = (id: number): Promise<void> => request(`/api/adviser/conversations/${id}`, { method: 'DELETE' })
export const stopAnswer = (id: number): Promise<void> => request(`/api/adviser/conversations/${id}/answer`, { method: 'DELETE' })
export const dismissReason = (assetId: number): Promise<void> => request(`/api/profile/reasons/${assetId}`, { method: 'DELETE' })
export const deleteAllConversations = (): Promise<{ deleted: number }> => request('/api/adviser/conversations', { method: 'DELETE' })

export interface StreamEvent {
  event: string
  data: unknown
}

// Splits server-sent events out of text as it arrives; the rest waits for
// the next piece.
export function readEvents(buffer: string): { events: StreamEvent[], rest: string } {
  const events: StreamEvent[] = []
  const blocks = buffer.split('\n\n')
  const rest = blocks.pop() ?? ''
  for (const block of blocks) {
    let event = 'message'
    let data = ''
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) data += line.slice(5).trim()
    }
    try {
      events.push({ event, data: data ? JSON.parse(data) : null })
    } catch {
      // A broken event is skipped; the answer goes on.
    }
  }
  return { events, rest }
}

export interface AskHandlers {
  onText: (text: string) => void
  onTool: (name: string) => void
  onProposal?: (proposal: NoteProposal) => void
  onReason?: (reason: ReasonDraft) => void
  signal?: AbortSignal
  mode?: 'thesis'
}

// The connection is taken for lost after this long without a byte; the server
// sends one every 15 seconds.
const SILENCE_MS = 45_000

// One question; the answer streams in through the handlers and the stored
// message is returned at the end. An ApiError with status 0 means the
// connection was lost, not the answer: the server goes on writing it.
export async function askAdviser(conversationId: number, content: string, handlers: AskHandlers): Promise<AdviserMessage> {
  const link = new AbortController()
  const leave = (): void => link.abort()
  let timer = window.setTimeout(leave, SILENCE_MS)
  const heard = (): void => {
    window.clearTimeout(timer)
    timer = window.setTimeout(leave, SILENCE_MS)
  }
  handlers.signal?.addEventListener('abort', leave)
  try {
    return await readAnswer(conversationId, content, handlers, link.signal, heard)
  } finally {
    window.clearTimeout(timer)
    handlers.signal?.removeEventListener('abort', leave)
  }
}

async function readAnswer(conversationId: number, content: string, handlers: AskHandlers, signal: AbortSignal, heard: () => void): Promise<AdviserMessage> {
  const lost = (): ApiError => new ApiError('The connection was lost.', 0)
  let response: Response
  try {
    response = await fetch(`/api/adviser/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, ...(handlers.mode ? { mode: handlers.mode } : {}) }),
      signal
    })
  } catch {
    throw lost()
  }
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null) as { error?: string } | null
    // A proxy that gave up waiting, not Wealthai refusing.
    if (!data?.error && response.status >= 500) throw lost()
    throw new ApiError(data?.error || `Request failed (${response.status})`, response.status)
  }
  heard()
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>
    try {
      chunk = await reader.read()
    } catch {
      throw lost()
    }
    if (chunk.done) break
    heard()
    buffer += decoder.decode(chunk.value, { stream: true })
    const { events, rest } = readEvents(buffer)
    buffer = rest
    for (const { event, data } of events) {
      const body = (data ?? {}) as { text?: string, name?: string, message?: AdviserMessage, error?: string, proposal?: NoteProposal, reason?: ReasonDraft }
      if (event === 'text' && typeof body.text === 'string') handlers.onText(body.text)
      else if (event === 'tool' && typeof body.name === 'string') handlers.onTool(body.name)
      else if (event === 'proposal' && body.proposal) handlers.onProposal?.(body.proposal)
      else if (event === 'reason' && body.reason) handlers.onReason?.(body.reason)
      else if (event === 'done' && body.message) return body.message
      else if (event === 'error') throw new ApiError(body.error || 'Omaha could not answer.', 502)
    }
  }
  throw lost()
}
