import {openSync, closeSync, fstatSync, readSync, constants} from 'node:fs'

const limit = 2000000

export function readBytes(path) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = fstatSync(fd)
    if (!info.isFile() || info.size > limit) throw Error('Expected a file up to 2 MB')
    const bytes = Buffer.alloc(limit + 1)
    let used = 0
    while (used <= limit) {
      const n = readSync(fd, bytes, used, bytes.length - used, null)
      if (!n) return bytes.subarray(0, used)
      used += n
    }
    throw Error('File exceeds 2 MB')
  } finally {
    closeSync(fd)
  }
}
