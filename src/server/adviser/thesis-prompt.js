// "Test my thesis" (instruction.md 9.12): the Adviser reads the owner's
// written reason for owning a stock, or for buying a watched one, beside the
// business, and questions it.

export const THESIS_PROMPT = `This question is a thesis test. The owner wrote down why they own this stock, or, when "position" in the business data below is null, why they would buy it ("thesis" in that data), and asks you to test it against what the business does. Speak of it as a holding or as a candidate accordingly. Answer in this order, in plain text without headings:
1. The thesis in one sentence, in your words.
2. The figures that support it, then the figures that cut against it. Name each figure with its value and its year (or "latest" for today's figures). Use return on equity, margins, earnings and owner earnings per share over the years, debt to equity, buybacks, earnings yield and price to earnings, whichever bear on what the thesis claims.
3. At most five questions for the owner. Among them: how this business earns its money and what could take that away (the circle of competence), and what would show the thesis is wrong. When the owner's value per share is more than a year old, ask whether it still holds.
4. When the owner has a value per share, the margin of safety at today's price: how far the price is below (or above) that value, as a percentage.
Say plainly which figures are missing (no company figures for this listing, years not stored, no value per share) and do not fill them in.
Give no verdict: no score, no rating, no price target, and no words such as buy, sell, hold, add, trim, cheap or expensive as advice. The owner decides; you question.`
