// Selectively adapted from upstream REA f7849cad3fe3bffb207b4dc30f34394978c20297.
import type { Result } from "../result.js";

/** A whole-file refusal from a firmware decoder; no partial regions accompany it. */
export interface RegionDecodeFailure {
  readonly kind: "format" | "limit" | "unsupported";
  readonly message: string;
  /** A producer-specific remedy when increasing a caller budget cannot resolve the refusal. */
  readonly remediationAction?: string;
  readonly boundary?: "file-size" | "capacity" | "cpu";
}

/** A streaming firmware decoder, fed the admitted file bytes in order. */
export interface RegionDecoder<Image> {
  write(chunk: Uint8Array): Result<void, RegionDecodeFailure>;
  finish(): Result<Image, RegionDecodeFailure>;
}
