import fontkit from "@pdf-lib/fontkit";

/** 保留字形编号和字体度量，仅清空未使用的 TrueType 字形轮廓。
 * 避免通用子集重编号导致中文缺字；复合字形的依赖也必须保留。
 */
export function compactPdfFont(buffer: ArrayBuffer, text: string): Uint8Array {
  const source = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < view.getUint16(4); i++) {
    const p = 12 + i * 16;
    const tag = String.fromCharCode(...source.subarray(p, p + 4));
    tables.set(
      tag,
      source.slice(
        view.getUint32(p + 8),
        view.getUint32(p + 8) + view.getUint32(p + 12),
      ),
    );
  }
  const glyf = tables.get("glyf"),
    loca = tables.get("loca"),
    head = tables.get("head"),
    maxp = tables.get("maxp");
  if (!glyf || !loca || !head || !maxp) return source;
  const count = new DataView(maxp.buffer).getUint16(4);
  const longOffsets = new DataView(head.buffer).getInt16(50) === 1;
  const locations = new DataView(loca.buffer);
  const offsets = Array.from({ length: count + 1 }, (_, i) =>
    longOffsets ? locations.getUint32(i * 4) : locations.getUint16(i * 2) * 2,
  );
  const font = fontkit.create(source);
  const used = new Set<number>([0]);
  for (const char of new Set(text)) {
    for (const glyph of font.layout(char, { tnum: false, liga: false }).glyphs)
      used.add(glyph.id);
  }
  const glyphView = new DataView(glyf.buffer);
  // Set 迭代会访问新加入的复合字形依赖，直到所有依赖都已收集。
  for (const id of used) {
    const start = offsets[id],
      end = offsets[id + 1];
    if (start === end || glyphView.getInt16(start) >= 0) continue;
    let p = start + 10,
      flags: number;
    do {
      flags = glyphView.getUint16(p);
      used.add(glyphView.getUint16(p + 2));
      p += 4 + (flags & 1 ? 4 : 2);
      if (flags & 8) p += 2;
      else if (flags & 64) p += 4;
      else if (flags & 128) p += 8;
    } while (flags & 32);
  }
  const compact = new Uint8Array(glyf.length + count * 3);
  const newLoca = new Uint8Array((count + 1) * 4);
  const newLocations = new DataView(newLoca.buffer);
  let length = 0;
  for (let id = 0; id < count; id++) {
    newLocations.setUint32(id * 4, length);
    if (!used.has(id)) continue;
    const data = glyf.subarray(offsets[id], offsets[id + 1]);
    compact.set(data, length);
    length = (length + data.length + 3) & ~3;
  }
  newLocations.setUint32(count * 4, length);
  tables.set("glyf", compact.slice(0, length));
  tables.set("loca", newLoca);
  new DataView(head.buffer).setInt16(50, 1);
  new DataView(head.buffer).setUint32(8, 0);
  tables.delete("DSIG");
  const entries = [...tables].sort(([a], [b]) => (a < b ? -1 : 1));
  let size = 12 + entries.length * 16;
  for (const [, data] of entries) size += (data.length + 3) & ~3;
  const result = new Uint8Array(size),
    output = new DataView(result.buffer);
  result.set(source.subarray(0, 4));
  output.setUint16(4, entries.length);
  const power = Math.floor(Math.log2(entries.length));
  output.setUint16(6, 2 ** power * 16);
  output.setUint16(8, power);
  output.setUint16(10, entries.length * 16 - 2 ** power * 16);
  const checksum = (data: Uint8Array) => {
    let sum = 0;
    for (let i = 0; i < data.length; i += 4)
      sum =
        (sum +
          (((data[i] || 0) << 24) |
            ((data[i + 1] || 0) << 16) |
            ((data[i + 2] || 0) << 8) |
            (data[i + 3] || 0))) >>>
        0;
    return sum;
  };
  let position = 12 + entries.length * 16,
    headPosition = 0;
  entries.forEach(([tag, data], i) => {
    const p = 12 + i * 16;
    result.set(
      [...tag].map((c) => c.charCodeAt(0)),
      p,
    );
    output.setUint32(p + 4, checksum(data));
    output.setUint32(p + 8, position);
    output.setUint32(p + 12, data.length);
    result.set(data, position);
    if (tag === "head") headPosition = position;
    position += (data.length + 3) & ~3;
  });
  output.setUint32(headPosition + 8, (0xb1b0afba - checksum(result)) >>> 0);
  return result;
}
