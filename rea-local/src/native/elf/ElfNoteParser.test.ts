import { expect, it } from "vitest";
import { inspectElfNotesInputSchema } from "../../domain/native/elfNotes.js";
import { parseElfNotes } from "./ElfNoteParser.js";

it("preserves a preexisting non-Error cancellation reason before source validation", () => {
  const controller = new AbortController();
  const reason = { request: "cancelled-before-parse" };
  controller.abort(reason);
  const input = inspectElfNotesInputSchema.parse({ path: "/owned.elf" });
  const result = parseElfNotes(
    Buffer.alloc(0),
    { path: input.path, bytes: 0, sha256: "0".repeat(64) },
    input,
    controller.signal,
  );
  if (result.ok) throw Error("A cancelled parse cannot return source facts");
  expect(result.error.kind).toBe("cancelled");
  expect(result.error.cause).toBe(reason);
});
