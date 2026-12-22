// Omaha's conversations and their messages.
const CONVERSATION = `c.id, c.title, c.focus_kind, c.focus_id, c.created_at, c.updated_at,
  (SELECT COUNT(*) FROM adviser_messages m WHERE m.conversation_id = c.id) AS messages`

export function createConversationRepository(db) {
  function list({ focusKind = null, focusId = null } = {}) {
    if (focusKind) {
      return db.prepare(`SELECT ${CONVERSATION} FROM adviser_conversations c WHERE c.focus_kind = ? AND c.focus_id IS ? ORDER BY c.updated_at DESC, c.id DESC`).all(focusKind, focusId)
    }
    return db.prepare(`SELECT ${CONVERSATION} FROM adviser_conversations c ORDER BY c.updated_at DESC, c.id DESC`).all()
  }

  const get = (id) => db.prepare(`SELECT ${CONVERSATION} FROM adviser_conversations c WHERE c.id = ?`).get(id) ?? null

  function create({ title, focusKind, focusId }) {
    const result = db.prepare('INSERT INTO adviser_conversations (title, focus_kind, focus_id) VALUES (?, ?, ?)').run(title, focusKind, focusId)
    return get(Number(result.lastInsertRowid))
  }

  const messages = (conversationId) => db.prepare('SELECT id, role, content, created_at, usage FROM adviser_messages WHERE conversation_id = ? ORDER BY id').all(conversationId)

  function addMessage(conversationId, role, content, usage = null) {
    const result = db.prepare('INSERT INTO adviser_messages (conversation_id, role, content, usage) VALUES (?, ?, ?, ?)').run(conversationId, role, content, usage && JSON.stringify(usage))
    db.prepare("UPDATE adviser_conversations SET updated_at = datetime('now') WHERE id = ?").run(conversationId)
    return Number(result.lastInsertRowid)
  }

  const removeMessage = (id) => db.prepare('DELETE FROM adviser_messages WHERE id = ?').run(id)
  // Questions with no answer after them, and conversations left with nothing.
  function removeUnanswered() {
    const rows = db.prepare(`SELECT m.id, m.conversation_id FROM adviser_messages m WHERE m.role = 'user'
      AND m.id = (SELECT MAX(id) FROM adviser_messages WHERE conversation_id = m.conversation_id)`).all()
    for (const row of rows) {
      removeMessage(row.id)
      if (!messages(row.conversation_id).length) remove(row.conversation_id)
    }
  }
  const setTitle = (id, title) => db.prepare('UPDATE adviser_conversations SET title = ? WHERE id = ?').run(title, id)
  const remove = (id) => db.prepare('DELETE FROM adviser_conversations WHERE id = ?').run(id).changes > 0
  const removeAll = () => Number(db.prepare('DELETE FROM adviser_conversations').run().changes)

  return { list, get, create, messages, addMessage, removeMessage, removeUnanswered, setTitle, remove, removeAll }
}
