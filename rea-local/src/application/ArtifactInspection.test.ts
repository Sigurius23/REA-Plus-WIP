import { expect, it } from "vitest";
import { ArtifactReaderFailure } from "../artifacts/ArtifactReader.js";
import { artifactInspectorFailure } from "./ArtifactInspection.js";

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
