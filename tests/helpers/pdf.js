// Small PDFs built in the test, the way issuers' tools write them: a plain
// font with text, a compressed content stream, a two-byte font read through
// its ToUnicode map, and objects packed in an object stream.
import zlib from 'node:zlib'

const hex = (text) => Buffer.from(text, 'latin1').toString('hex')

// lines: [[x, y, content-operators]]; each font is { name, dict, cmap? }.
export function makePdf(content, { compress = false, objectStream = false, unicode = false } = {}) {
  const objects = []
  const add = (body) => objects.push(body) // object number = index + 1
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add('<< /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>')
  add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>')
  const data = Buffer.from(content, 'latin1')
  const stream = compress ? zlib.deflateSync(data) : data
  add({ dict: `<< /Length ${stream.length}${compress ? ' /Filter /FlateDecode' : ''} >>`, stream })
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding << /Differences [128 /uni2014 /percent] >> >>')
  if (unicode) {
    // Codes 0001.. map to "Health Care 9.5%".
    const text = 'Health Care 9.5%'
    const chars = [...text].map((char, index) => `<${(index + 1).toString(16).padStart(4, '0')}> <${char.charCodeAt(0).toString(16).padStart(4, '0')}>`).join('\n')
    const cmap = `/CIDInit /ProcSet findresource begin\nbegincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n${text.length} beginbfchar\n${chars}\nendbfchar\nendcmap`
    add('<< /Type /Font /Subtype /Type0 /BaseFont /Univers /Encoding /Identity-H /ToUnicode 7 0 R >>')
    add({ dict: `<< /Length ${cmap.length} >>`, stream: Buffer.from(cmap) })
  } else add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>')

  const parts = ['%PDF-1.5\n']
  const plain = (number, body) => {
    if (typeof body === 'string') return `${number} 0 obj\n${body}\nendobj\n`
    return Buffer.concat([Buffer.from(`${number} 0 obj\n${body.dict}\nstream\n`), body.stream, Buffer.from('\nendstream\nendobj\n')])
  }
  if (objectStream) {
    // Dictionaries 1, 2, 3 and 5 go in one object stream (number 9).
    const packed = [1, 2, 3, 5]
    let offsets = ''
    let bodies = ''
    for (const number of packed) {
      offsets += `${number} ${bodies.length} `
      bodies += `${objects[number - 1]}\n`
    }
    const raw = zlib.deflateSync(Buffer.from(offsets + bodies))
    objects.forEach((body, index) => { if (!packed.includes(index + 1)) parts.push(plain(index + 1, body)) })
    parts.push(plain(9, { dict: `<< /Type /ObjStm /N ${packed.length} /First ${offsets.length} /Length ${raw.length} /Filter /FlateDecode >>`, stream: raw }))
    parts.push(plain(10, { dict: '<< /Type /XRef /Root 1 0 R /Size 11 /W [1 2 1] /Length 0 >>', stream: Buffer.alloc(0) }))
  } else {
    objects.forEach((body, index) => parts.push(plain(index + 1, body)))
    parts.push('trailer\n<< /Root 1 0 R /Size 8 >>\n')
  }
  parts.push('%%EOF\n')
  return Buffer.concat(parts.map((part) => (Buffer.isBuffer(part) ? part : Buffer.from(part, 'latin1'))))
}

export const unicodeShow = () => `BT /F2 9 Tf 1 0 0 1 72 600 Tm <${Array.from({ length: 16 }, (_, index) => (index + 1).toString(16).padStart(4, '0')).join('')}> Tj ET`
export const hexText = hex
