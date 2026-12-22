import { inflateRawSync } from 'node:zlib';

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_HEADER = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;
const END_RECORD_SIZE = 22;
const CENTRAL_HEADER_SIZE = 46;
const LOCAL_HEADER_SIZE = 30;
const STORED = 0;
const DEFLATED = 8;

/** The result when unpacking would pass the limit. */
export const TOO_BIG = Number.POSITIVE_INFINITY;

/**
 * How many bytes a zip unpacks to, measured by unpacking each entry with a cap, never trusting
 * the sizes the file declares. An .xlsx is a zip, and a 1 MB upload could unpack to gigabytes
 * (a "zip bomb"), so this runs before the spreadsheet library opens it.
 *
 * Returns the unpacked size, TOO_BIG once it passes `limit`, or null when the zip is malformed.
 */
export function zipUnpackedSize(buffer: Buffer, limit: number): number | null {
  try {
    return unpackedSize(buffer, limit);
  } catch (err) {
    // zlib stops at maxOutputLength with this code.
    if (err instanceof RangeError && 'code' in err && err.code === 'ERR_BUFFER_TOO_LARGE') {
      return TOO_BIG;
    }
    // Out-of-range reads and corrupt deflate data both mean a broken zip.
    return null;
  }
}

function unpackedSize(buffer: Buffer, limit: number): number | null {
  // The end record sits at the very end, followed only by a comment of up to 64 KB.
  const searchFrom = Math.max(0, buffer.length - END_RECORD_SIZE - 0xffff);
  let end = -1;
  for (let i = buffer.length - END_RECORD_SIZE; i >= searchFrom; i--) {
    if (buffer.readUInt32LE(i) === END_OF_CENTRAL_DIRECTORY) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;

  const entries = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (buffer.readUInt32LE(offset) !== CENTRAL_DIRECTORY_HEADER) return null;
    const method = buffer.readUInt16LE(offset + 10);
    const packedSize = buffer.readUInt32LE(offset + 20);
    const local = buffer.readUInt32LE(offset + 42);
    offset +=
      CENTRAL_HEADER_SIZE +
      buffer.readUInt16LE(offset + 28) +
      buffer.readUInt16LE(offset + 30) +
      buffer.readUInt16LE(offset + 32);

    if (buffer.readUInt32LE(local) !== LOCAL_FILE_HEADER) return null;
    const start =
      local + LOCAL_HEADER_SIZE + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const packed = buffer.subarray(start, start + packedSize);
    if (packed.length !== packedSize) return null;

    if (method === STORED) {
      total += packed.length;
    } else if (method === DEFLATED) {
      // One byte over what is left is enough to know the limit is passed.
      total += inflateRawSync(packed, { maxOutputLength: limit - total + 1 }).length;
    } else {
      return null;
    }
    if (total > limit) return TOO_BIG;
  }
  return total;
}
