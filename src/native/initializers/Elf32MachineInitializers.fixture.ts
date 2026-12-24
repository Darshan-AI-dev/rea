import { cStringTable } from "./NativeInitializers.fixture.js";
import { integerWriter } from "../BinaryInteger.fixture.js";

export interface Elf32InitializerMachine {
  readonly machine: number;
  readonly little: boolean;
  readonly encoding: "rel" | "rela";
  readonly kinds: {
    readonly local: number;
    readonly symbolic: number;
  };
}

const LOCAL_CODE = 0x100;
const DEFINED_CODE = 0x108;

export const elf32MachineInitializers = (
  { machine, little, encoding, kinds }: Elf32InitializerMachine,
  linked: boolean,
  isaBit = 0,
): Buffer => {
  const bytes = Buffer.alloc(0x900);
  const { u16, u32 } = integerWriter(bytes, 32, little);
  const base = linked ? LOCAL_CODE : 0;
  const explicit = encoding === "rela";
  const recordBytes = explicit ? 12 : 8;
  const symbols = cStringTable(["local_ctor", "defined_ctor", "external_ctor"]);
  const names = cStringTable([
    ".text",
    ".init_array",
    ".reloc",
    ".symbols",
    ".strings",
    ".dynamic",
    ".names",
  ]);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 1, little ? 1 : 2, 1]);
  u16(16, linked ? 3 : 1);
  u16(18, machine);
  u32(20, 1);
  u32(28, linked ? 52 : 0);
  u32(32, 0x700);
  u16(40, 52);
  u16(42, 32);
  u16(44, linked ? 2 : 0);
  u16(46, 40);
  u16(48, 8);
  u16(50, 7);
  const dynamic = [
    [25, 0x200],
    [27, 12],
    [explicit ? 7 : 17, 0x400],
    [explicit ? 8 : 18, 3 * recordBytes],
    [explicit ? 9 : 19, recordBytes],
    [5, 0x580],
    [6, 0x500],
    [10, symbols.bytes.length],
    [11, 16],
    [0, 0],
  ] as const;
  if (linked) {
    [1, 0, 0, 0, bytes.length, bytes.length, 7, 4].forEach((value, index) =>
      u32(52 + index * 4, value),
    );
    [
      2,
      0x300,
      0x300,
      0x300,
      dynamic.length * 8,
      dynamic.length * 8,
      6,
      4,
    ].forEach((value, index) => u32(84 + index * 4, value));
    dynamic.forEach(([tag, value], index) => {
      u32(0x300 + index * 8, tag);
      u32(0x304 + index * 8, value);
    });
  }
  const records = [
    linked
      ? [0, kinds.local, LOCAL_CODE + isaBit]
      : [1, kinds.symbolic, isaBit],
    [2, kinds.symbolic, 0],
    [3, kinds.symbolic, 0],
  ] as const;
  records.forEach(([symbol, kind, addend], index) => {
    const at = 0x400 + index * recordBytes;
    u32(at, (linked ? 0x200 : 0) + index * 4);
    u32(at + 4, (symbol << 8) | kind);
    if (explicit) u32(at + 8, addend);
    else u32(0x200 + index * 4, addend);
  });
  [base, base + DEFINED_CODE - LOCAL_CODE, 0].forEach((value, index) => {
    const at = 0x510 + index * 16;
    u32(at, symbols.offsets[index]!);
    u32(at + 4, value);
    bytes[at + 12] = index === 0 ? 0x02 : 0x12;
    u16(at + 14, index === 2 ? 0 : 1);
  });
  symbols.bytes.copy(bytes, 0x580);
  names.bytes.copy(bytes, 0x600);
  const sections = [
    [1, 6, LOCAL_CODE, 0x20, 0, 0, 0],
    [14, 3, 0x200, 12, 0, 0, 4],
    [
      explicit ? 4 : 9,
      2,
      0x400,
      3 * recordBytes,
      4,
      linked ? 0 : 2,
      recordBytes,
    ],
    [linked ? 11 : 2, 2, 0x500, 64, 5, 2, 16],
    [3, 2, 0x580, symbols.bytes.length, 0, 0, 0],
    [linked ? 6 : 1, 3, 0x300, dynamic.length * 8, 5, 0, 8],
    [3, 0, 0x600, names.bytes.length, 0, 0, 0],
  ] as const;
  sections.forEach(([type, flags, offset, size, link, info, entry], index) =>
    [
      names.offsets[index]!,
      type,
      flags,
      linked && flags !== 0 ? offset : 0,
      offset,
      size,
      link,
      info,
      4,
      entry,
    ].forEach((value, field) =>
      u32(0x700 + (index + 1) * 40 + field * 4, value),
    ),
  );
  return bytes;
};
