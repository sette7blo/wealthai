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
  createdAt: string
  updatedAt: string
}

export interface AdviserMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  createdAt: string
}

// A note Omaha proposes for the owner's profile, waiting for them.
export interface NoteProposal {
  id: string
  text: string
  conversationId: number | null
  createdAt: string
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

// Asks the dock to open, on a conversation or on the list for a focus.
export const OPEN_EVENT = 'wealthai:adviser-open'
// Sent by Settings when Omaha is turned on or off.
export const PROFILE_EVENT = 'wealthai:adviser-profile'

export interface OpenRequest {
  focus?: AdviserFocus
  conversationId?: number
  list?: boolean
  // Starts a thesis test on the focus (a stock with a written thesis).
  thesis?: boolean
}

export function openAdviser(detail: OpenRequest): void {
  window.dispatchEvent(new CustomEvent<OpenRequest>(OPEN_EVENT, { detail }))
}

export const listConversations = async (focus?: AdviserFocus): Promise<Conversation[]> => {
  const search = focus ? `?focus=${focus.kind}${focus.id ? `&id=${focus.id}` : ''}` : ''
  return (await request<{ conversations: Conversation[] }>(`/api/adviser/conversations${search}`)).conversations
}
export type FullConversation = Conversation & { messageList: AdviserMessage[], proposals: NoteProposal[] }
export const getConversation = async (id: number): Promise<FullConversation> =>
  (await request<{ conversation: FullConversation }>(`/api/adviser/conversations/${id}`)).conversation
export const createConversation = async (focus: AdviserFocus): Promise<Conversation> =>
  (await request<{ conversation: Conversation }>('/api/adviser/conversations', { method: 'POST', body: { focus } })).conversation
export const deleteConversation = (id: number): Promise<void> => request(`/api/adviser/conversations/${id}`, { method: 'DELETE' })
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
  signal?: AbortSignal
  mode?: 'thesis'
}

// One question; the answer streams in through the handlers and the stored
// message is returned at the end.
export async function askAdviser(conversationId: number, content: string, handlers: AskHandlers): Promise<AdviserMessage> {
  let response: Response
  try {
    response = await fetch(`/api/adviser/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, ...(handlers.mode ? { mode: handlers.mode } : {}) }),
      signal: handlers.signal
    })
  } catch {
    if (handlers.signal?.aborted) throw new ApiError('The question was stopped.', 499)
    throw new ApiError('Wealthai could not be reached. Check the connection and try again.', 0)
  }
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null) as { error?: string } | null
    throw new ApiError(data?.error || `Request failed (${response.status})`, response.status)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>
    try {
      chunk = await reader.read()
    } catch {
      throw new ApiError(handlers.signal?.aborted ? 'The question was stopped.' : 'The answer was cut off. Try asking again.', 499)
    }
    if (chunk.done) break
    buffer += decoder.decode(chunk.value, { stream: true })
    const { events, rest } = readEvents(buffer)
    buffer = rest
    for (const { event, data } of events) {
      const body = (data ?? {}) as { text?: string, name?: string, message?: AdviserMessage, error?: string, proposal?: NoteProposal }
      if (event === 'text' && typeof body.text === 'string') handlers.onText(body.text)
      else if (event === 'tool' && typeof body.name === 'string') handlers.onTool(body.name)
      else if (event === 'proposal' && body.proposal) handlers.onProposal?.(body.proposal)
      else if (event === 'done' && body.message) return body.message
      else if (event === 'error') throw new ApiError(body.error || 'Omaha could not answer.', 502)
    }
  }
  throw new ApiError('The answer was cut off. Try asking again.', 502)
}
