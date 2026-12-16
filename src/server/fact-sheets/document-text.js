// The readable text of a fact sheet: a PDF's text, a spreadsheet's cells, a
// web page's words without its markup, or plain text such as a CSV. Nothing
// else in the document is kept.
import { pdfText } from './pdf-text.js'
import { isZip, sheetText } from './sheet-text.js'
import { httpError } from '../shared/http.js'

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', eacute: 'é' }

export function htmlText(html) {
  return String(html)
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d|\/table|\/section)\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
      if (name[0] === '#') {
        const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
        return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' '
      }
      return ENTITIES[name.toLowerCase()] ?? whole
    })
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n[\s]*/g, '\n')
    .trim()
}

const isPdf = (bytes) => bytes.subarray(0, 1024).includes('%PDF-')

export function documentText(bytes, type = '') {
  let text
  if (isPdf(bytes)) {
    try {
      text = pdfText(bytes)
    } catch (error) {
      if (error.statusCode) throw error
      throw httpError('The PDF could not be read', 422)
    }
  } else if (isZip(bytes)) text = sheetText(bytes)
  else if (/html|xml/i.test(type) || /^\s*</.test(bytes.subarray(0, 200).toString('latin1'))) text = htmlText(bytes.toString('utf8'))
  // Text by its type, or by having no control bytes, as a CSV sent as a download.
  else if (/^text\/|csv/i.test(type) || !/[\x00-\x08\x0e-\x1f]/.test(bytes.subarray(0, 4096).toString('latin1'))) text = bytes.toString('utf8')
  else throw httpError('That is not a PDF, a spreadsheet or a web page', 415)
  if (text.replace(/\s/g, '').length < 200) {
    throw httpError('No fact-sheet text was found in it. If the page builds itself in the browser, give the PDF\'s link or upload the PDF.', 422)
  }
  return text
}
