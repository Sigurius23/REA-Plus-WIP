import type { PeImageSource } from "./PeImageSource.js";
interface Region {
  id: number;
  start: number;
  end: number;
  backedEnd: number;
  file: number;
  name: string | null;
}
interface Cell {
  start: number;
  end: number;
  owner: Region | null;
}
/** A sweep partitions all declarations, including zero-fill and header aliases.
 * Lookup is logarithmic and requires one unambiguous owner for the whole span. */
export function createPeRvaFileMap(image: PeImageSource, fileSize: number) {
  const regions: Region[] = [
    {
      id: -1,
      start: 0,
      end: image.headers,
      backedEnd: image.headers,
      file: 0,
      name: null,
    },
  ];
  for (const s of image.sections()) {
    const extent = s.virtual_size || s.raw_size;
    if (!extent) continue;
    regions.push({
      id: s.index,
      start: s.virtual_address,
      end: Math.min(0x100000000, s.virtual_address + extent),
      backedEnd: s.virtual_address + Math.min(extent, s.raw_size),
      file: s.raw_offset,
      name: s.name,
    });
  }
  const events: { at: number; add: boolean; region: Region }[] = [];
  for (const r of regions) {
    events.push(
      { at: r.start, add: true, region: r },
      { at: r.end, add: false, region: r },
    );
  }
  events.sort((a, b) => a.at - b.at);
  const active = new Map<number, Region>(),
    cells: Cell[] = [];
  for (let i = 0; i < events.length;) {
    const at = events[i]!.at;
    while (i < events.length && events[i]!.at === at) {
      const e = events[i++]!;
      if (e.add) active.set(e.region.id, e.region);
      else active.delete(e.region.id);
    }
    const next = events[i]?.at;
    if (next === undefined || next <= at) continue;
    const owner =
        active.size === 1 ? (active.values().next().value ?? null) : null,
      previous = cells[cells.length - 1];
    if (previous && previous.end === at && previous.owner === owner)
      previous.end = next;
    else cells.push({ start: at, end: next, owner });
  }
  return (
    rva: number,
    bytes: number,
  ):
    | { offset: number; section: string | null; section_index: number | null }
    | undefined => {
    if (
      !Number.isInteger(rva) ||
      !Number.isInteger(bytes) ||
      rva < 0 ||
      bytes < 1 ||
      rva > 0x100000000 - bytes
    )
      return undefined;
    let low = 0,
      high = cells.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (cells[mid]!.start <= rva) low = mid + 1;
      else high = mid;
    }
    const cell = cells[low - 1],
      r = cell?.owner;
    if (!cell || !r || rva + bytes > cell.end || rva + bytes > r.backedEnd)
      return undefined;
    const offset = r.file + (rva - r.start);
    if (offset > fileSize - bytes) return undefined;
    return { offset, section: r.name, section_index: r.id < 0 ? null : r.id };
  };
}
