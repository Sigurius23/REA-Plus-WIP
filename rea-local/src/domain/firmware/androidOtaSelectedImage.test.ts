import { expect, it } from "vitest";
import {
  androidOtaPayload,
  otaField as f,
  otaMessage as m,
  otaExtent as e,
} from "./androidOta.fixture.js";
import { parseAndroidOtaImage } from "./androidOtaImage.js";
import { decodeSelectedAndroidOtaImage } from "./androidOtaSelectedImage.js";
import { resolveFirmwareCapacity } from "./firmwareCapacity.js";
import { createHash } from "node:crypto";
it("shares metadata, record and work admission across parsing and reconstruction", () => {
  const blob = Buffer.from("DATA"),
    bytes = androidOtaPayload({
      blob,
      manifest: m(
        f(3, 4),
        f(
          13,
          m(
            f(1, "x"),
            f(7, f(1, 4)),
            f(
              8,
              m(
                f(1, 0),
                f(2, 0),
                f(3, 4),
                f(6, e(0, 1)),
                f(8, createHash("sha256").update(blob).digest()),
              ),
            ),
          ),
        ),
      ),
    });
  const capacity = resolveFirmwareCapacity(),
    parsed = parseAndroidOtaImage(bytes, capacity);
  if (!parsed.ok) throw Error(parsed.error.message);
  for (const [budget, cost, boundary] of [
    ["maxMetadataBytes", "metadataBytes", "capacity"],
    ["maxElements", "elements", "capacity"],
    ["maxHashBytes", "hashBytes", "cpu"],
  ] as const) {
    const refused = decodeSelectedAndroidOtaImage(
      bytes,
      { ...capacity, [budget]: parsed.value.costs[cost] },
      0,
    );
    expect(refused).toMatchObject({
      ok: false,
      error: { kind: "limit", boundary },
    });
  }
  const output = decodeSelectedAndroidOtaImage(bytes, capacity, 0);
  if (!output.ok) throw Error(output.error.message);
  expect(output.value.metadata.reconstructed_partition).toMatchObject({
    partition_index: 0,
    output_size: 4,
  });
  expect(output.value.costs.hashBytes).toBeGreaterThan(
    parsed.value.costs.hashBytes,
  );
});
