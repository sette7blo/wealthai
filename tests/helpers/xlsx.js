// A minimal .xlsx for tests: shared strings for text, numbers as values.
import zlib from 'node:zlib'

const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function zip(files, store) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, text] of files) {
    const raw = Buffer.from(text, 'utf8')
    const data = store ? raw : zlib.deflateRawSync(raw)
    const nameBytes = Buffer.from(name, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(store ? 0 : 8, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(store ? 0 : 8, 10)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameBytes, data)
    centrals.push(central, nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

export function makeXlsx(rows, { store = false, sheetName = 'xl/worksheets/sheet1.xml' } = {}) {
  const strings = []
  const cell = (value) => {
    if (typeof value === 'number') return `<c><v>${value}</v></c>`
    strings.push(value)
    return `<c t="s"><v>${strings.length - 1}</v></c>`
  }
  const sheet = `<worksheet><sheetData>${rows.map((row, i) => `<row r="${i + 1}">${row.map(cell).join('')}</row>`).join('')}</sheetData></worksheet>`
  const shared = `<sst>${strings.map((value) => `<si><t>${escape(value)}</t></si>`).join('')}</sst>`
  return zip([['[Content_Types].xml', '<Types/>'], ['xl/sharedStrings.xml', shared], [sheetName, sheet]], store)
}
