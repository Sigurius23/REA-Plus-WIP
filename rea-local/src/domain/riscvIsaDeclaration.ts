import { err, ok, type Result } from "./result.js";

/** Observations about a versioned declaration, not a decoder coverage inventory. */
export type RiscvIsaDeclaration = {
  readonly xlen: 32 | 64;
  readonly base: "i" | "e";
  readonly baseVersion: { readonly major: string; readonly minor: string };
  readonly extensionCount: number;
  readonly floatingRegisters: boolean;
  readonly doublePrecision: boolean;
  readonly compressed: boolean;
  readonly floatingInIntegerRegisters: boolean;
  readonly totalStoreOrder: boolean;
};

/** Read the explicit version/underscore form without expanding or repairing it. */
export const parseRiscvIsaDeclaration = (
  source: string,
): Result<RiscvIsaDeclaration, string> => {
  const prefix = source.slice(0, 4);
  if (prefix !== "rv32" && prefix !== "rv64")
    return err("RISC-V ISA declaration must start with lowercase rv32 or rv64");
  const declaration = {
    xlen: prefix === "rv32" ? (32 as const) : (64 as const),
    base: "i" as "i" | "e",
    baseVersion: { major: "", minor: "" },
    extensionCount: 0,
    floatingRegisters: false,
    doublePrecision: false,
    compressed: false,
    floatingInIntegerRegisters: false,
    totalStoreOrder: false,
  };
  let start = 4;
  let first = true;
  while (start < source.length) {
    const separator = source.indexOf("_", start);
    const end = separator < 0 ? source.length : separator;
    const token = source.slice(start, end);
    const p = token.lastIndexOf("p");
    if (p <= 0 || !/^[0-9]+$/u.test(token.slice(p + 1)))
      return err(
        "RISC-V ISA declarations require an explicit major/minor version for each component",
      );
    let version = p;
    while (version > 0) {
      const code = token.charCodeAt(version - 1);
      if (code < 48 || code > 57) break;
      version--;
    }
    const name = token.slice(0, version);
    if (version === p || !/^[a-z][a-z0-9]*$/u.test(name))
      return err(
        "RISC-V ISA components require lowercase names and explicit versions",
      );
    if (first) {
      if (name !== "i" && name !== "e")
        return err(
          "RISC-V ISA base must be an explicit i or e declaration; abbreviations are not expanded",
        );
      declaration.base = name;
      declaration.baseVersion = {
        major: token.slice(version, p),
        minor: token.slice(p + 1),
      };
      first = false;
    } else {
      declaration.extensionCount++;
      if (name === "f") declaration.floatingRegisters = true;
      if (name === "d") declaration.doublePrecision = true;
      if (name === "c" || name === "zca") declaration.compressed = true;
      if (["zfinx", "zdinx", "zhinx", "zhinxmin"].includes(name))
        declaration.floatingInIntegerRegisters = true;
      if (name === "ztso") declaration.totalStoreOrder = true;
    }
    if (separator < 0) break;
    start = end + 1;
    if (start === source.length)
      return err("RISC-V ISA declaration has an empty final component");
  }
  return first
    ? err("RISC-V ISA declaration has no explicit base version")
    : ok(declaration);
};
