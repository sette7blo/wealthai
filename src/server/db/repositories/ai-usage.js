// What each request to the AI provider used (instruction.md 9.20).
export function createAiUsageRepository(db) {
  const insert = ({ date, purpose, model, input, cached, output, costUsd }) => db.prepare(`
    INSERT INTO ai_usage (date, purpose, model, input, cached, output, cost_usd) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(date, purpose, model, input, cached, output, costUsd)

  // unknown: requests whose cost the provider did not say.
  const month = (key) => db.prepare(`
    SELECT purpose, COUNT(*) AS requests, SUM(cost_usd IS NULL) AS unknown, SUM(input) AS input, SUM(output) AS output, SUM(cost_usd) AS cost_usd
    FROM ai_usage WHERE substr(date, 1, 7) = ? GROUP BY purpose ORDER BY SUM(cost_usd) DESC, purpose
  `).all(key)

  const firstDate = () => db.prepare('SELECT MIN(date) AS date FROM ai_usage').get().date
  return { insert, month, firstDate }
}
