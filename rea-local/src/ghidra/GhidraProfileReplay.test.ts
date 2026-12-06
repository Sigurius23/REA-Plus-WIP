import { createHash } from "node:crypto";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { parseConfig } from "../config/parseConfig.js";
import type {
  BinaryTarget,
  MipsAbiFlags,
} from "../domain/binaryTargetTypes.js";
import { buildDolFixture } from "../domain/gamecubeDol.fixture.js";
import { admitGamecubeDol } from "../domain/gamecubeDolAdmission.js";
import { parseMipsGnuAttributes } from "../domain/mipsGnuAttributes.js";
import { admitRawBinary } from "../domain/rawBinary.js";
import { ok } from "../domain/result.js";
import { silentLogger } from "../logger.js";
import type { GhidraInstallationHost } from "./GhidraInstallation.js";
import { GhidraProvider } from "./GhidraProvider.js";

// These tests exercise profile ownership at the adapter constructor seam.
// No file is opened, no provider session starts, and no fixture code executes.
const host: GhidraInstallationHost = {
  platform: "linux",
  architecture: "x64",
  readText: () => "application.version=12.1.4\n",
  executable: () => true,
  probeJava: () => ({
    version: "21.0.11",
    major: 21,
    home: "/jdk",
    bits: 64,
    runtime: "jdk",
  }),
};
const configuration = () => {
  const parsed = parseConfig({ GHIDRA_INSTALL_DIR: "/ghidra" });
  if (!parsed.ok) throw parsed.error;
  return parsed.value;
};

const mipsTarget = (abiFlags: MipsAbiFlags | null): BinaryTarget => {
  // An authored file-scope GNU FP1 source: the original, declared-o32 GNU lane.
  const bytes = Buffer.from("410f000000676e750001070000000401", "hex");
  const parsed = parseMipsGnuAttributes(bytes, "little", {
    fileOffset: 256,
    representationBudgetBytes: 4096,
  });
  if (!parsed.ok) throw Error(parsed.error);
  return {
    path: abiFlags === null ? "/declared-gnu.elf" : "/modern-hard.elf",
    sha256: (abiFlags === null ? "a" : "b").repeat(64),
    kind: "executable",
    format: "elf",
    architecture: "mips",
    availableArchitectures: ["mips"],
    mips: {
      elfClass: 32,
      byteOrder: "little",
      type: 2,
      flags: 0x70001001,
      abiFlags,
      gnuAttributes: {
        status: "complete",
        representation: {
          capacityBytes: 4096,
          retainedChargeBytes: parsed.value.representationBytes,
        },
        tables: [
          {
            kind: "section",
            fileOffset: 512,
            entryBytes: 40,
            declared: 3,
            examined: 3,
            extendedNumbering: false,
          },
        ],
        sources: [
          {
            ...parsed.value.section,
            origin: { kind: "section", index: 2 },
            fileOffset: 256,
            size: bytes.length,
            sourceBytes: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
            sectionFlags: "0",
            capture: { kind: "complete", rawHex: bytes.toString("hex") },
          },
        ],
        limitations: [],
      },
    },
  };
};
const receivingTargets = (): readonly BinaryTarget[] => [
  mipsTarget({
    version: 0,
    isaLevel: 32,
    isaRevision: 2,
    gprSize: 1,
    cpr1Size: 1,
    cpr2Size: 0,
    fpAbi: 1,
    isaExtension: 0,
    ases: 0,
    flags1: 1,
    flags2: 0,
  }),
  {
    path: "/ordinary.elf",
    sha256: "c".repeat(64),
    kind: "executable",
    format: "elf",
    architecture: "x86_64",
    availableArchitectures: ["x86_64"],
  },
];
const rawTarget = (): BinaryTarget => {
  const admitted = admitRawBinary({
    architecture: "arm",
    loadAddress: "0x8000",
    entryPoint: "0x8004",
    fileBytes: 64,
  });
  if (!admitted.ok) throw Error(admitted.error.reason);
  return {
    path: "/declared.raw",
    sha256: "d".repeat(64),
    kind: "executable",
    format: "raw-binary",
    architecture: admitted.value.architecture,
    availableArchitectures: [admitted.value.architecture],
    rawBinary: admitted.value,
  };
};
const dolTarget = (): BinaryTarget => {
  const bytes = buildDolFixture();
  const admitted = admitGamecubeDol({ bytes });
  if (!admitted.ok) throw Error(admitted.error.reason);
  return {
    path: "/mapped.dol",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    kind: "executable",
    format: "gamecube-dol",
    architecture: "powerpc",
    availableArchitectures: ["powerpc"],
    gamecubeDol: admitted.value,
  };
};
const sourceTargets = {
  GNU: () => mipsTarget(null),
  raw: rawTarget,
  DOL: dolTarget,
};
const recordingProvider = () => {
  const start = vi.fn(async () => {
    throw Error("A source test must not start a provider session");
  });
  const callTool = vi.fn(async () => {
    throw Error("A source test must not call a provider");
  });
  const close = vi.fn(async () => ok(null));
  const factory = vi.fn(() => ({ start, callTool, close }));
  return {
    provider: new GhidraProvider(
      configuration(),
      silentLogger,
      {},
      host,
      factory,
    ),
    factory,
    start,
    callTool,
    close,
  };
};

describe.each(["GNU", "raw", "DOL"] as const)(
  "%s profile replay ownership",
  (kind) => {
    it("rejects replay onto otherwise-supported unpinned ELF targets before construction or start", async () => {
      const recorded = recordingProvider();
      const source = sourceTargets[kind]();
      const resolved = await recorded.provider.resolveAnalysisProfile(source);
      if (!resolved.ok) throw resolved.error;
      if (resolved.value.profile === null)
        throw Error(`Missing ${kind} source profile`);
      for (const receiving of receivingTargets()) {
        expect(recorded.provider.inspectTargetSupport(receiving).status).toBe(
          "supported",
        );
        const client = recorded.provider.createClient(
          receiving,
          resolved.value.profile,
        );
        onTestFinished(async () => {
          const closed = await client.close();
          if (!closed.ok) throw closed.error;
        });
        const result = await client.execute("health", {});
        expect(result).toMatchObject({
          ok: false,
          error: { _tag: "ProviderAdapterError" },
        });
      }
      expect(recorded.factory).not.toHaveBeenCalled();
      expect(recorded.start).not.toHaveBeenCalled();
      expect(recorded.callTool).not.toHaveBeenCalled();
    });

    it("allows matching source/profile construction without starting a session", async () => {
      const recorded = recordingProvider();
      const source = sourceTargets[kind]();
      expect(recorded.provider.inspectTargetSupport(source).status).toBe(
        "supported",
      );
      const resolved = await recorded.provider.resolveAnalysisProfile(source);
      if (!resolved.ok) throw resolved.error;
      if (resolved.value.profile === null)
        throw Error(`Missing ${kind} source profile`);
      const client = recorded.provider.createClient(
        source,
        resolved.value.profile,
      );
      onTestFinished(async () => {
        const closed = await client.close();
        if (!closed.ok) throw closed.error;
        expect(recorded.close).toHaveBeenCalledOnce();
      });
      expect(recorded.factory).toHaveBeenCalledOnce();
      expect(recorded.start).not.toHaveBeenCalled();
      expect(recorded.callTool).not.toHaveBeenCalled();
    });
  },
);
