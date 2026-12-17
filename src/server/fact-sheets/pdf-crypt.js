// A PDF's standard security handler, opened with the empty user password:
// how a company's report is often "encrypted" only to forbid editing, and
// any viewer opens it. RC4 and AES-128 (revisions 2 to 4) and AES-256
// (revision 6). A file that needs a password is not opened.
import crypto from 'node:crypto'

const PAD = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex')

function rc4(key, data) {
  const s = new Uint8Array(256)
  for (let i = 0; i < 256; i += 1) s[i] = i
  for (let i = 0, j = 0; i < 256; i += 1) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]]
  }
  const out = Buffer.alloc(data.length)
  for (let n = 0, i = 0, j = 0; n < data.length; n += 1) {
    i = (i + 1) & 255
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]]
    out[n] = data[n] ^ s[(s[i] + s[j]) & 255]
  }
  return out
}

const md5 = (...parts) => crypto.createHash('md5').update(Buffer.concat(parts)).digest()

// A stream whose length was not known may carry the end-of-line before
// "endstream": AES data is whole blocks, so the extra bytes are dropped.
function aesDecrypt(key, whole) {
  const data = whole.subarray(0, whole.length - (whole.length % 16))
  if (data.length < 32) return null
  try {
    const decipher = crypto.createDecipheriv(key.length === 32 ? 'aes-256-cbc' : 'aes-128-cbc', key, data.subarray(0, 16))
    return Buffer.concat([decipher.update(data.subarray(16)), decipher.final()])
  } catch {
    return null
  }
}

const bytesOf = (value) => (value instanceof Uint8Array ? Buffer.from(value) : null)

// Revisions 2 to 4: the file key from the empty password, checked against U.
function legacyKey(dict, id, revision) {
  const o = bytesOf(dict.get('O'))
  const u = bytesOf(dict.get('U'))
  const p = Number(dict.get('P'))
  if (!o || !u || !Number.isInteger(p)) return null
  const length = revision === 2 ? 5 : Math.min(16, Math.max(5, (Number(dict.get('Length')) || 40) / 8))
  const pBytes = Buffer.alloc(4)
  pBytes.writeUInt32LE(p >>> 0) // written signed or unsigned
  const metadata = revision >= 4 && dict.get('EncryptMetadata') === false ? Buffer.from([255, 255, 255, 255]) : Buffer.alloc(0)
  let key = md5(PAD, o.subarray(0, 32), pBytes, id, metadata).subarray(0, length)
  if (revision >= 3) for (let i = 0; i < 50; i += 1) key = md5(key).subarray(0, length)
  let check
  if (revision === 2) check = rc4(key, PAD)
  else {
    check = rc4(key, md5(PAD, id))
    for (let i = 1; i <= 19; i += 1) check = rc4(key.map((byte) => byte ^ i), check)
  }
  const size = revision === 2 ? 32 : 16
  return check.subarray(0, size).equals(u.subarray(0, size)) ? key : null
}

// Revision 6's hash (ISO 32000-2, algorithm 2.B), for the empty password.
function hash6(salt, extra = Buffer.alloc(0)) {
  let k = crypto.createHash('sha256').update(Buffer.concat([salt, extra])).digest()
  for (let round = 0; ; round += 1) {
    const k1 = Buffer.concat(Array(64).fill(Buffer.concat([k, extra])))
    const cipher = crypto.createCipheriv('aes-128-cbc', k.subarray(0, 16), k.subarray(16, 32)).setAutoPadding(false)
    const e = Buffer.concat([cipher.update(k1), cipher.final()])
    let sum = 0
    for (let i = 0; i < 16; i += 1) sum += e[i]
    k = crypto.createHash(['sha256', 'sha384', 'sha512'][sum % 3]).update(e).digest()
    if (round >= 63 && e[e.length - 1] <= round - 32) break
  }
  return k.subarray(0, 32)
}

function aes256Key(dict) {
  const u = bytesOf(dict.get('U'))
  const ue = bytesOf(dict.get('UE'))
  if (!u || u.length < 48 || !ue || ue.length < 32) return null
  if (!hash6(u.subarray(32, 40)).equals(u.subarray(0, 32))) return null
  const decipher = crypto.createDecipheriv('aes-256-cbc', hash6(u.subarray(40, 48)), Buffer.alloc(16)).setAutoPadding(false)
  return Buffer.concat([decipher.update(ue.subarray(0, 32)), decipher.final()])
}

// dict: the Encrypt dictionary; id: the trailer's first ID. Returns
// decrypt(data, num, gen) for strings and streams, or null when the empty
// password does not open the file.
export function createDecryptor(dict, id) {
  if (!(dict instanceof Map) || dict.get('Filter')?.name !== 'Standard') return null
  const version = Number(dict.get('V'))
  const revision = Number(dict.get('R'))
  if (version === 5 && revision === 6) {
    const key = aes256Key(dict)
    return key && ((data) => aesDecrypt(key, data))
  }
  if (![2, 3, 4].includes(revision) || !id) return null
  const key = legacyKey(dict, id, revision)
  if (!key) return null
  const method = version === 4 ? dict.get('CF')?.get?.(dict.get('StmF')?.name)?.get?.('CFM')?.name : 'V2'
  if (method === 'None') return (data) => data
  const aes = method === 'AESV2'
  return (data, num, gen) => {
    const ref = Buffer.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, gen & 255, (gen >> 8) & 255])
    const objectKey = md5(key, ref, aes ? Buffer.from('sAlT') : Buffer.alloc(0)).subarray(0, Math.min(key.length + 5, 16))
    return aes ? aesDecrypt(objectKey, data) : rc4(objectKey, data)
  }
}
