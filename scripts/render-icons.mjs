// Draws the Wealthai mark as PNG icons, without an image library.
// Run after changing the mark: node scripts/render-icons.mjs
// The shapes match public/icons/wealthai-icon.svg (a 64 unit square).
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const INK = [0x15, 0x17, 0x1c]
const BRASS = [0xd9, 0xa4, 0x41]
const SAMPLES = 4
// x, top, opacity: three rising bars, 8 wide, down to y = 49.
const BARS = [[15, 36, 0.55], [28, 27, 0.8], [41, 16, 1]]

function rounded(x, y, left, top, width, height, radius) {
  if (x < left || x > left + width || y < top || y > top + height) return false
  const cx = Math.min(Math.max(x, left + radius), left + width - radius)
  const cy = Math.min(Math.max(y, top + radius), top + height - radius)
  return Math.hypot(x - cx, y - cy) <= radius
}

// `bleed` fills the whole square (home screens round it themselves) and
// shrinks the mark into the safe zone of maskable icons.
function pixel(u, v, { bleed, scale }) {
  const x = 32 + (u - 32) / scale
  const y = 32 + (v - 32) / scale
  const background = bleed ? (u >= 0 && u <= 64 && v >= 0 && v <= 64) : rounded(u, v, 0, 0, 64, 64, 14)
  if (!background) return null
  for (const [left, top, alpha] of BARS) {
    if (rounded(x, y, left, top, 8, 49 - top, 2)) return { color: BRASS, alpha }
  }
  return { color: INK, alpha: 1 }
}

function render(size, options) {
  const data = Buffer.alloc(size * (size * 4 + 1))
  for (let row = 0; row < size; row++) {
    data[row * (size * 4 + 1)] = 0
    for (let col = 0; col < size; col++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const u = ((col + (sx + 0.5) / SAMPLES) / size) * 64
          const v = ((row + (sy + 0.5) / SAMPLES) / size) * 64
          const hit = pixel(u, v, options)
          if (!hit) continue
          // Fainter bars are drawn over the ink.
          const color = hit.color.map((c, i) => c * hit.alpha + INK[i] * (1 - hit.alpha))
          r += color[0]; g += color[1]; b += color[2]; a += 1
        }
      }
      const offset = row * (size * 4 + 1) + 1 + col * 4
      const n = SAMPLES * SAMPLES
      data[offset] = a ? Math.round(r / a) : 0
      data[offset + 1] = a ? Math.round(g / a) : 0
      data[offset + 2] = a ? Math.round(b / a) : 0
      data[offset + 3] = Math.round((a / n) * 255)
    }
  }
  return png(size, data)
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, body) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(body.length)
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), body])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(typed))
  return Buffer.concat([length, typed, crc])
}

function png(size, raw) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const ICONS = [
  ['wealthai-icon-32.png', 32, { bleed: false, scale: 1 }],
  ['wealthai-icon-192.png', 192, { bleed: false, scale: 1 }],
  ['wealthai-icon-512.png', 512, { bleed: false, scale: 1 }],
  ['wealthai-icon-180.png', 180, { bleed: true, scale: 1 }],
  ['wealthai-icon-maskable-512.png', 512, { bleed: true, scale: 0.8 }]
]

const directory = path.resolve('public/icons')
for (const [name, size, options] of ICONS) {
  fs.writeFileSync(path.join(directory, name), render(size, options))
  console.log(`public/icons/${name}`)
}
