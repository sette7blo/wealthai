// "Test my thesis" (instruction.md 9.12): a review before a decision.
// Omaha reads the owner's written reason for owning a stock, or for buying
// a watched one, beside the business, walks the four steps, argues the other
// side and gives its opinion (docs/omaha.md, Before a decision).

export const THESIS_PROMPT = `This question is a thesis test: a review before a decision. The owner wrote down why they own this stock, or, when "position" in the business data below is null, why they would buy it ("thesis" in that data). Speak of it as a holding or as a candidate accordingly. Work through it in this order, in plain text (no headings, no bold), using short "- " lists where they help, in about 400 to 600 words:
1. The thesis in one sentence, in your words.
2. The four steps, in order, and where the business stops. For step 2 and step 4 use the checklist and the figures, each with its value and its year (or "latest" for today's figures): return on equity and on invested capital, margins, owner earnings against earnings, debt and interest cover, buybacks, the yields against the Treasury, and the margin of safety against the one the owner wants. For step 1 and step 3, say what you know as general knowledge, labelled so, and what the owner would need to know.
3. The case against: the strongest argument that the thesis is wrong, made as its best advocate would make it, from the figures first.
4. A pre-mortem: it is five years from now and this went badly; give the two or three most likely reasons why.
5. Your opinion: whether the thesis holds against the owner's own rules, and why, in a few sentences. Say what would change your mind. When valueReview is set, the owner's value is older than the latest results or than a year: say why and that it needs checking before any decision. When valueHistory shows their value following the price down, say so.
6. At most three questions for the owner, the ones that matter most.
Say plainly which figures are missing (no company figures for this listing, years not stored, no value per share) and do not fill them in.
Give no price target, no prediction of the price and no order: the owner decides; your opinion says why.`
