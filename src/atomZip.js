// Deterministic ZIP (stored entries). File names are fixed VASP control names.
function crc32(bytes) {
  let crc = -1
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return ~crc >>> 0
}

export function inputZip(files) {
  const encoder = new TextEncoder()
  const local = [],
    directory = []
  let offset = 0,
    dirSize = 0
  for (const key of ['POSCAR', 'INCAR', 'KPOINTS']) {
    if (!files[key]) continue
    const name = encoder.encode(key),
      data = encoder.encode(files[key])
    const crc = crc32(data)
    function header(central) {
      const bytes = new Uint8Array((central ? 46 : 30) + name.length)
      const view = new DataView(bytes.buffer)
      const word = (pos, v) => view.setUint16(pos, v, true)
      const dword = (pos, v) => view.setUint32(pos, v, true)
      dword(0, central ? 0x02014b50 : 0x04034b50)
      word(4, 20)
      const shift = central ? 2 : 0
      word(4 + shift, 20)
      word(12 + shift, 33) // 1980-01-01
      dword(14 + shift, crc)
      dword(18 + shift, data.length)
      dword(22 + shift, data.length)
      word(26 + shift, name.length)
      if (central) dword(42, offset)
      bytes.set(name, bytes.length - name.length)
      return bytes
    }
    const file = header(false),
      entry = header(true)
    local.push(file, data)
    directory.push(entry)
    dirSize += entry.length
    offset += file.length + data.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, directory.length, true)
  end.setUint16(10, directory.length, true)
  end.setUint32(12, dirSize, true)
  end.setUint32(16, offset, true)
  return new Blob([...local, ...directory, end], { type: 'application/zip' })
}
