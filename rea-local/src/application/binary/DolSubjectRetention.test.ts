import { expect, it } from "vitest";
import { createAnalysisExecution } from "../AnalysisProvider.js";
import { createAnalysisProfile } from "../../domain/analysisProfile.js";
import { createEvidence } from "../../domain/evidence.js";
import type { BinaryTarget } from "../../domain/binaryTargetTypes.js";
import { admitGamecubeDol } from "../../domain/gamecubeDolAdmission.js";
import { buildDolFixture } from "../../domain/gamecubeDol.fixture.js";
import { ok } from "../../domain/result.js";
import { bindExecutionTarget } from "./BinarySessionExecution.js";
import { AnalysisSnapshotCache } from "./AnalysisSnapshotCache.js";

it("retains the complete declared DOL identity through fallback binding and an actual cached execution", () => {
  const admitted = admitGamecubeDol({
    bytes: buildDolFixture(),
    entryPoint: "0x0000000080003100",
  });
  if (!admitted.ok) throw Error(admitted.error.reason);
  const gamecubeDol = admitted.value;
  const target: BinaryTarget = {
    path: "/owned/control.dol",
    sha256: "a".repeat(64),
    kind: "executable",
    format: "gamecube-dol",
    architecture: "powerpc",
    availableArchitectures: ["powerpc"],
    gamecubeDol,
  };
  const provider = {
    id: "owned-static",
    name: "Owned static fixture",
    version: "1",
  };
  const profile = createAnalysisProfile(provider, {
    gamecube_dol: gamecubeDol,
  });
  const bound = bindExecutionTarget(
    ok(
      createAnalysisExecution("observed instructions", provider, {
        analysisProfile: profile,
      }),
    ),
    "read_function_instructions",
    target,
  );
  if (!bound.ok) throw bound.error;
  const cache = new AnalysisSnapshotCache();
  const parameters = { procedure: "0x80003100", document: "control.dol" };
  cache.record({
    target,
    profile,
    operation: "read_function_instructions",
    parameters,
    execution: bound.value,
  });
  const replay = cache.lookup(
    target,
    profile,
    "read_function_instructions",
    parameters,
  );
  if (replay === undefined || replay.subject === null)
    throw new Error("Recorded DOL execution was not replayed");
  expect(replay.subject.gamecubeDol).toEqual(gamecubeDol);
  expect(replay?.limitations).toContain(
    "Loaded from a local REA+ analysis snapshot; this call did not re-run the provider.",
  );
  const evidence = createEvidence(replay.subject, provider, {
    operation: "read_function_instructions",
    parameters,
    result: replay.result,
    analysisProfile: profile,
  });
  expect(evidence.subject?.gamecube_dol).toEqual(gamecubeDol);
  const omitted = admitGamecubeDol({ bytes: buildDolFixture() });
  if (!omitted.ok) throw Error(omitted.error.reason);
  expect(
    cache.lookup(
      { ...target, gamecubeDol: omitted.value },
      profile,
      "read_function_instructions",
      parameters,
    ),
  ).toBeUndefined();
  const canonical = admitGamecubeDol({
    bytes: buildDolFixture(),
    entryPoint: "0x80003100",
  });
  if (!canonical.ok) throw Error(canonical.error.reason);
  expect(
    cache.lookup(
      { ...target, gamecubeDol: canonical.value },
      profile,
      "read_function_instructions",
      parameters,
    ),
  ).toBeUndefined();
});
