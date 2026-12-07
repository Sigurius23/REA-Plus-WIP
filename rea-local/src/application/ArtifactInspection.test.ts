import { expect, it } from "vitest";
import { ArtifactReaderFailure } from "../artifacts/ArtifactReader.js";
import { artifactInspectorFailure } from "./ArtifactInspection.js";
import { createEvidence } from "../domain/evidence.js";
import { projectAnalysisError } from "../domain/analysisErrorProjection.js";

const cleanup = {
  reason: "descriptor close remains unconfirmed",
  resources: ["selected artifact descriptor"],
};
const failure = artifactInspectorFailure({
  operation: "inspect_fixture",
  formatErrors: [],
  notReadable: "Fixture is not readable",
});

it.each([
  ["cancelled", "AnalysisCancelledError"],
  ["integrity", "AnalysisArtifactChangedError"],
  ["format", "AnalysisInputError"],
] as const)(
  "retains cleanup through typed %s artifact failure mapping",
  (reason, tag) => {
    const cause = ArtifactReaderFailure.withCleanup(
      new ArtifactReaderFailure(reason, "primary failure"),
      cleanup,
    );
    const mapped = failure("/selected")(cause);
    expect(mapped).toMatchObject({ _tag: tag, cause, cleanup });
    expect(mapped.cleanupIncomplete).toBe(true);
    expect(mapped.cleanupResources).toEqual(cleanup.resources);
  },
);

it("keeps a field-attributed failure's cleanup alongside its input issue", () => {
  const fieldFailure = artifactInspectorFailure({
    operation: "inspect_fixture",
    fieldErrors: [{ error: ArtifactReaderFailure, field: "selected_path" }],
    formatErrors: [],
    notReadable: "Fixture is not readable",
  });
  const cause = ArtifactReaderFailure.withCleanup(
    new ArtifactReaderFailure("path", "not an admitted path"),
    cleanup,
  );
  expect(fieldFailure("/selected")(cause)).toMatchObject({
    _tag: "AnalysisInputError",
    cause,
    cleanup,
    issues: [{ path: ["selected_path"] }],
  });
});

it.each(["EACCES", "EPERM"] as const)(
  "retains native %s permission identity through cleanup attachment",
  (code) => {
    const primary = Object.assign(new Error("descriptor read denied"), {
      code,
    });
    const cause = ArtifactReaderFailure.withCleanup(primary, cleanup);
    expect(failure("/selected")(cause)).toMatchObject({
      _tag: "AnalysisAccessDeniedError",
      systemCode: code,
      path: "/selected",
      cause,
      cleanup,
    });
  },
);

const broadFormatFailure = artifactInspectorFailure({
  operation: "inspect_fixture",
  formatErrors: [ArtifactReaderFailure, RangeError],
  notReadable: "Not a supported fixture",
});

it.each(["EIO", "EBADF", "EMFILE", "ENFILE", "ENOMEM"])(
  "keeps native %s host failures distinct from invalid selected bytes",
  (code) => {
    const cause = Object.assign(new Error("native artifact read failed"), {
      code,
    });
    const mapped = broadFormatFailure("/selected")(cause);
    expect(mapped).toMatchObject({ _tag: "AnalysisOutputError", cause });
    expect(projectAnalysisError(mapped)).toMatchObject({
      code: "unreadable_output",
    });
  },
);

it("keeps completed Evidence and the primary native cause through nested cleanup wrappers", () => {
  const observation = createEvidence(
    { path: "/selected", sha256: "a".repeat(64), format: "file" },
    { id: "reader", name: "Fixture reader", version: "1" },
    {
      operation: "inspect_fixture",
      parameters: {},
      result: { completed: true },
    },
  );
  const native = Object.assign(new Error("native EIO"), { code: "EIO" });
  const cause = ArtifactReaderFailure.withCleanup(
    ArtifactReaderFailure.withCleanup(native, cleanup, observation),
    { reason: "retry close unconfirmed", resources: ["retry descriptor"] },
  );
  const mapped = broadFormatFailure("/selected")(cause);
  expect(mapped).toMatchObject({
    _tag: "AnalysisOutputError",
    cause,
    partialObservation: observation,
    cleanupResources: ["selected artifact descriptor", "retry descriptor"],
  });
  expect(mapped.cleanupIncomplete).toBe(true);
});

it.each(["io", "unavailable"] as const)(
  "does not let broad format classes relabel an explicit %s reader failure",
  (reason) => {
    const cause = new ArtifactReaderFailure(
      reason,
      "owned resource is unavailable",
    );
    expect(broadFormatFailure("/selected")(cause)).toMatchObject({
      _tag: "AnalysisOutputError",
      cause,
    });
  },
);

it.each(["ENOENT", "ENOTDIR", "ELOOP", "ENAMETOOLONG", "EISDIR", "ENOTFILE"])(
  "keeps a native %s selected-path error as input, without a format prefix",
  (code) => {
    const native = Object.assign(new Error("selected path was not admitted"), {
      code,
    });
    const cause = ArtifactReaderFailure.withCleanup(native, cleanup);
    const mapped = broadFormatFailure("/selected")(cause);
    expect(mapped).toMatchObject({
      _tag: "AnalysisInputError",
      cause,
      cleanup,
      issues: [{ path: ["path"], message: "selected path was not admitted" }],
    });
  },
);

it("preserves explicit format errors and the legacy generic-error fallback", () => {
  const format = new ArtifactReaderFailure("format", "bad note bytes");
  expect(broadFormatFailure("/selected")(format)).toMatchObject({
    _tag: "AnalysisInputError",
    issues: [{ message: "Not a supported fixture: bad note bytes" }],
  });
  const range = new RangeError("bad range");
  expect(broadFormatFailure("/selected")(range)).toMatchObject({
    _tag: "AnalysisInputError",
    issues: [{ message: "Not a supported fixture: bad range" }],
  });
  const opaque = new Error("legacy generic failure");
  expect(broadFormatFailure("/selected")(opaque)).toMatchObject({
    _tag: "AnalysisInputError",
    cause: opaque,
    issues: [{ message: "legacy generic failure" }],
  });
});
