import { expect, it } from "vitest";
import { calculateProjectScope } from "./ProjectScopeService.js";

it.each([null, { reason: "stop" }])(
  "preserves exact pre-abort reason before parsing or calculation: %j",
  (reason) => {
    const abort = new AbortController();
    abort.abort(reason);
    const result = calculateProjectScope(undefined, { signal: abort.signal });
    expect(result.ok).toBe(false);
    if (result.ok) throw Error("Aborted calculation unexpectedly succeeded");
    expect(result.error._tag).toBe("AnalysisCancelledError");
    expect(result.error.cause).toBe(reason);
  },
);
