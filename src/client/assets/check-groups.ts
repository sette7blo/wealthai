// The checklist's two stages, the business then its price, each test marked
// like a school test with the figure it used. instruction.md 9.11.
import { checkBox, checkFigure } from '../shared/check-box.js'
import { el } from '../shared/dom.js'
import { CHECK_LABELS, STAGE_NAMES, type Checklist, type CheckTest } from '../shared/owner-api.js'

const STAGE_RESULT = (passed: boolean | null): string => (passed === true ? 'passes' : passed === false ? 'does not pass' : 'unknown')

// heading: each stage under a heading of its own, its result beside it.
export function checkGroups(list: Checklist, options: { heading?: boolean } = {}): HTMLElement[] {
  const row = (test: CheckTest): HTMLElement => el('li', { class: `check-row check-row--${test.passed === true ? 'pass' : test.passed === false ? 'fail' : 'unknown'}` },
    checkBox(test.passed),
    el('span', { class: 'check-test', text: CHECK_LABELS[test.key] }),
    el('span', { class: 'check-figure', text: checkFigure(test) }))
  return list.stages.map((stage) => el('div', { class: 'check-group' },
    options.heading
      ? el('h3', { class: 'owner-label check-group-head' }, `${STAGE_NAMES[stage.key]} tests`, el('span', { class: `check-result check-result--${stage.passed === true ? 'pass' : stage.passed === false ? 'fail' : 'unknown'}`, text: STAGE_RESULT(stage.passed) }))
      : el('h4', { class: 'check-group-name', text: `${STAGE_NAMES[stage.key]}: ${STAGE_RESULT(stage.passed)}` }),
    el('ul', {}, ...stage.tests.map(row))))
}
