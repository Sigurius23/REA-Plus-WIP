import { expect, it } from "vitest";
import { inspectDevicetreeInputSchema } from "../../domain/firmware/devicetree.js";
import { DevicetreeProvider } from "./DevicetreeProvider.js";

it("keeps a custom caller cancellation reason classified as cancellation", async () => {
  const provider = new DevicetreeProvider();
  const controller = new AbortController();
  controller.abort({ reason: "caller cancelled" });
  try {
    const result = await provider.inspect(
      inspectDevicetreeInputSchema.parse({ path: "/missing/board.dtb" }),
      { signal: controller.signal },
    );
    expect(result).toMatchObject({
      ok: false,
      error: { _tag: "AnalysisCancelledError" },
    });
  } finally {
    await provider.close();
  }
});
