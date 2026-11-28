// Read GPS latitude/longitude only. The TIFF offsets must remain inside this EXIF segment.
function gpsPoint(tiff: DataView) {
  const little = tiff.getUint16(0) === 0x4949;
  if (
    (!little && tiff.getUint16(0) !== 0x4d4d) ||
    tiff.getUint16(2, little) !== 42
  )
    return null;
  const u16 = (n: number) => tiff.getUint16(n, little),
    u32 = (n: number) => tiff.getUint32(n, little);
  function entry(dir: number, tag: number, type: number, count: number) {
    const size = u16(dir);
    if (dir + 2 + 12 * size > tiff.byteLength) return null;
    for (let i = 0; i < size; i++) {
      const p = dir + 2 + 12 * i;
      if (u16(p) === tag && u16(p + 2) === type && u32(p + 4) === count)
        return p + 8;
    }
    return null;
  }
  const gps = entry(u32(4), 0x8825, 4, 1);
  if (gps === null) return null;
  const dir = u32(gps);
  function coordinate(
    refTag: number,
    valueTag: number,
    positive: string,
    negative: string,
    max: number,
  ) {
    const ref = entry(dir, refTag, 2, 2),
      value = entry(dir, valueTag, 5, 3);
    if (ref === null || value === null) return null;
    const sign = String.fromCharCode(tiff.getUint8(ref));
    if (sign !== positive && sign !== negative) return null;
    const offset = u32(value);
    const [d, m, s] = [0, 8, 16].map(
      (i) => u32(offset + i) / u32(offset + i + 4),
    );
    const angle = d + m / 60 + s / 3600;
    return Number.isFinite(angle) && angle <= max && m < 60 && s < 60
      ? sign === positive
        ? angle
        : -angle
      : null;
  }
  const lat = coordinate(1, 2, "N", "S", 90),
    lon = coordinate(3, 4, "E", "W", 180);
  return lat === null || lon === null
    ? null
    : {
        lat,
        lon,
        alt: null,
        accuracyM: null,
        source: "photo metadata" as const,
      };
}
export async function photoLocation(file: Blob) {
  const bytes = await file.arrayBuffer(),
    v = new DataView(bytes);
  try {
    if (v.getUint16(0) !== 0xffd8) return null;
    for (let i = 2; i + 4 <= v.byteLength;) {
      if (v.getUint8(i++) !== 0xff) break;
      while (v.getUint8(i) === 0xff) i++;
      const tag = v.getUint8(i++);
      if (tag === 0xda || tag === 0xd9) break;
      const n = v.getUint16(i);
      if (n < 2 || i + n > v.byteLength) break;
      if (
        tag === 0xe1 &&
        n >= 16 &&
        v.getUint32(i + 2) === 0x45786966 &&
        v.getUint16(i + 6) === 0
      ) {
        const point = gpsPoint(new DataView(bytes, i + 8, n - 8));
        if (point) return point;
      }
      i += n;
    }
  } catch {
    /* Truncated or unsupported metadata is unavailable. */
  }
  return null;
}

// Inspect dimensions before allowing the browser decoder to allocate a full image.
export async function validateStill(file: Blob) {
  const v = new DataView(await file.arrayBuffer());
  const invalid = () =>
    Error(
      "Choose a still JPEG or PNG up to 50 megapixels and 16,000 pixels per side.",
    );
  let w = 0,
    h = 0;
  if (
    file.type === "image/png" &&
    v.byteLength >= 33 &&
    v.getUint32(0) === 0x89504e47 &&
    v.getUint32(4) === 0x0d0a1a0a &&
    v.getUint32(12) === 0x49484452
  ) {
    w = v.getUint32(16);
    h = v.getUint32(20);
    for (let i = 8; i + 12 <= v.byteLength;) {
      const n = v.getUint32(i);
      if (n > v.byteLength - i - 12 || v.getUint32(i + 4) === 0x6163544c)
        throw invalid();
      i += n + 12;
    }
  } else if (
    file.type === "image/jpeg" &&
    v.byteLength >= 4 &&
    v.getUint16(0) === 0xffd8
  ) {
    for (let i = 2; i + 4 <= v.byteLength;) {
      if (v.getUint8(i++) !== 255) break;
      while (i < v.byteLength && v.getUint8(i) === 255) i++;
      if (i + 3 > v.byteLength) break;
      const marker = v.getUint8(i++),
        size = v.getUint16(i);
      if (size < 2 || i + size > v.byteLength || marker === 0xda) break;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && size >= 8) {
        h = v.getUint16(i + 3);
        w = v.getUint16(i + 5);
        break;
      }
      i += size;
    }
  }
  if (!w || !h || w > 16000 || h > 16000 || w * h > 50000000) throw invalid();
}
