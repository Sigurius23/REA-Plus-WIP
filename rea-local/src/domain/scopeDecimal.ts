/** Nine-place input units; validated decimal strings never pass through Number. */
export const scopeDecimalUnits = (value: string): bigint => {
  const [whole = "0", fraction = ""] = value.split(".");
  return BigInt(whole) * 1_000_000_000n + BigInt(fraction.padEnd(9, "0"));
};

/** Exact finite decimal output, without invoice rounding or exponent notation. */
export const scopeDecimalText = (value: bigint, places: number): string => {
  const digits = value.toString().padStart(places + 1, "0");
  const fraction = digits.slice(-places).replace(/0+$/u, "");
  return digits.slice(0, -places) + (fraction ? "." + fraction : "");
};
