import { realpath } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { z } from "zod";

import {
  AnalysisCancelledError,
  AnalysisCapabilityUnavailableError,
} from "../domain/analysisErrorCore.js";
import type { AnalysisError } from "../domain/analysisErrorBase.js";
import { canonicalJson } from "../domain/comparisonSemantics.js";
import { err, ok, type Result } from "../domain/result.js";
import type { GhidraInstallationInspection } from "./GhidraInstallation.js";
import {
  ghidraCompilerResourceDigest as digest,
  readQualifiedGhidraCompilerResource,
  snapshotGhidraCompilerDataModule,
  type QualifiedGhidraCompilerResource,
} from "./GhidraSoftFloatResource.js";

const LANGUAGES = {
  little: {
    languageId: "MIPS:LE:32:REA-o32-soft",
    compilerSpecId: "rea-o32-soft",
  },
  big: {
    languageId: "MIPS:BE:32:REA-o32-soft",
    compilerSpecId: "rea-o32-soft",
  },
} as const;

/** Distinct private languages select the integer-register ABI before analysis. */
export const ghidraMipsSoftFloatLanguage = (byteOrder: "little" | "big") =>
  LANGUAGES[byteOrder];

const LANGUAGE_DIRECTORY = "Ghidra/Processors/MIPS/data/languages";
// Qualified stock 12.1.4 extents bound allocation and all installation authority.
const COMMON_SOURCES = {
  language_definitions: {
    relative_path: `${LANGUAGE_DIRECTORY}/mips.ldefs`,
    bytes: 18986,
    sha256: "d74544199433b5bf15b04b176c4cea6c8178f7e17486ee1c6d0665214140f05c",
  },
  processor: {
    relative_path: `${LANGUAGE_DIRECTORY}/mips32.pspec`,
    bytes: 3711,
    sha256: "736b42d643f09f718e085d3822627661abbc542a3b1f01d04d3efc3de16d2c72",
  },
  dwarf_register_mapping: {
    relative_path: `${LANGUAGE_DIRECTORY}/mips.dwarf`,
    bytes: 951,
    sha256: "54a26dd4ab150bae61ca461cde2ec0871464192b4c1bf3bfdbbe61df57e0c3d4",
  },
} as const;
const SOURCES = {
  little: {
    language_definitions: COMMON_SOURCES.language_definitions,
    decoder: {
      relative_path: `${LANGUAGE_DIRECTORY}/mips32le.sla`,
      bytes: 166213,
      sha256:
        "41292aab14b09adb46fa89382dac083ec90cba8603b5bf3309b404960e890f50",
    },
    processor: COMMON_SOURCES.processor,
    compiler: {
      relative_path: `${LANGUAGE_DIRECTORY}/mips32le.cspec`,
      bytes: 6485,
      sha256:
        "ece4dd9c15895fb7cdb845ee82ca6072a0d4814dadf3e6c4f8fe31cec1620954",
    },
    dwarf_register_mapping: COMMON_SOURCES.dwarf_register_mapping,
  },
  big: {
    language_definitions: COMMON_SOURCES.language_definitions,
    decoder: {
      relative_path: `${LANGUAGE_DIRECTORY}/mips32be.sla`,
      bytes: 166432,
      sha256:
        "35e2a6d8dc08c96460189e2e033811e22a3ee1a26f05927ee75c5bae34a731db",
    },
    processor: COMMON_SOURCES.processor,
    compiler: {
      relative_path: `${LANGUAGE_DIRECTORY}/mips32be.cspec`,
      bytes: 6761,
      sha256:
        "14ed0d57b6b7f7f66f956b617eb354b9f09bf9753751c5d9a310d15229a5e1f3",
    },
    dwarf_register_mapping: COMMON_SOURCES.dwarf_register_mapping,
  },
} as const;

const definitions = (byteOrder: "little" | "big"): string => {
  const endian = byteOrder === "little" ? "le" : "be";
  return `<?xml version="1.0" encoding="UTF-8"?>
<language_definitions>
  <language processor="MIPS" endian="${byteOrder}" size="32" variant="REA-o32-soft" version="1.9" slafile="rea-mips32${endian}-o32-soft.sla" processorspec="rea-mips32-o32-soft.pspec" id="${LANGUAGES[byteOrder].languageId}">
    <description>REA+ MIPS32 o32 integer-register analysis convention</description>
    <compiler name="REA+ o32 soft-float analysis convention" spec="rea-mips32${endian}-o32-soft.cspec" id="rea-o32-soft"/>
    <external_name tool="DWARF.register.mapping.file" name="rea-mips32-o32-soft.dwarf"/>
  </language>
</language_definitions>
`;
};
const MANIFEST = "";
const GENERATED = {
  little: {
    language_definitions: {
      relative_path: "data/languages/rea-mips32le-o32-soft.ldefs",
      bytes: 589,
      sha256:
        "c778f45eaf31bcfe8041016b2455862953bf664acc42f2836253d67bedce3296",
    },
    compiler: {
      relative_path: "data/languages/rea-mips32le-o32-soft.cspec",
      bytes: 4358,
      sha256:
        "15599455e1201411eb38906b5947383dedbc8d1fb95288aacd6f5b53bcd49ecf",
    },
    manifest: {
      relative_path: "Module.manifest",
      bytes: 0,
      sha256:
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    },
  },
  big: {
    language_definitions: {
      relative_path: "data/languages/rea-mips32be-o32-soft.ldefs",
      bytes: 586,
      sha256:
        "568ec9b7ec969dea82b06af595c3a811f776cc5f8e996cc2765e59620926a6be",
    },
    compiler: {
      relative_path: "data/languages/rea-mips32be-o32-soft.cspec",
      bytes: 4634,
      sha256:
        "771a11d6b41caa74ecb184e3e09ad736a11262ac5eb444d028a8056389c55d32",
    },
    manifest: {
      relative_path: "Module.manifest",
      bytes: 0,
      sha256:
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    },
  },
} as const;
const content = (byteOrder: "little" | "big") =>
  ({
    id:
      byteOrder === "little"
        ? "rea-mips32le-o32-soft"
        : "rea-mips32be-o32-soft",
    policy: "owned-readonly-decoder-o32-soft-module-stock12.1.4-v1",
    ghidra_version: "12.1.4",
    language_id: LANGUAGES[byteOrder].languageId,
    compiler_spec_id: LANGUAGES[byteOrder].compilerSpecId,
    sources: SOURCES[byteOrder],
    generated_files: GENERATED[byteOrder],
  }) as const;
const CONTENT = { little: content("little"), big: content("big") };
const CONTENT_DIGEST = {
  little: digest(canonicalJson(CONTENT.little, "MIPS soft-float module")),
  big: digest(canonicalJson(CONTENT.big, "MIPS soft-float module")),
};
const fileSchema = (file: QualifiedGhidraCompilerResource) =>
  z.strictObject({
    relative_path: z.literal(file.relative_path),
    bytes: z.literal(file.bytes),
    sha256: z.literal(file.sha256),
  });
const moduleSchema = (byteOrder: "little" | "big") => {
  const committed = CONTENT[byteOrder];
  return z.strictObject({
    id: z.literal(committed.id),
    policy: z.literal(committed.policy),
    installation_root: z.string().refine(isAbsolute),
    ghidra_version: z.literal(committed.ghidra_version),
    language_id: z.literal(committed.language_id),
    compiler_spec_id: z.literal(committed.compiler_spec_id),
    sources: z.strictObject({
      language_definitions: fileSchema(committed.sources.language_definitions),
      decoder: fileSchema(committed.sources.decoder),
      processor: fileSchema(committed.sources.processor),
      compiler: fileSchema(committed.sources.compiler),
      dwarf_register_mapping: fileSchema(
        committed.sources.dwarf_register_mapping,
      ),
    }),
    generated_files: z.strictObject({
      language_definitions: fileSchema(
        committed.generated_files.language_definitions,
      ),
      compiler: fileSchema(committed.generated_files.compiler),
      manifest: fileSchema(committed.generated_files.manifest),
    }),
    sha256: z.literal(CONTENT_DIGEST[byteOrder]),
  });
};

/** The two exact commitments reject mixed-endian or caller-altered resources. */
export const ghidraMipsSoftFloatModuleSchema = z.union([
  moduleSchema("little"),
  moduleSchema("big"),
]);
export type GhidraMipsSoftFloatModule = z.infer<
  typeof ghidraMipsSoftFloatModuleSchema
>;

// This is an exact qualified-source transform, not an arbitrary XML rewriter.
// The four removed blocks are: f12_13/f14_15 input pentries; all four float-only
// input rules (including varargs/general consumption) and their comments;
// f0_1 output pentry; and the float-only output rule. All remaining bytes,
// including integer/stack joins and BE aggregate reverse justification, survive.
const COMPILER_REMOVALS = [
  {
    offsets: { little: 769, big: 816 },
    bytes: 224,
    sha256: "8448802fe122dc7a87e37bf3a8c204ed5cce87ecbb1d200aded3b05dc59f408f",
  },
  {
    offsets: { little: 1472, big: 1519 },
    bytes: 1690,
    sha256: "1015525f8f578686b2e7b0e9b50e0a13e3bd17d06f3ab74ecdfe0321fa284620",
  },
  {
    offsets: { little: 3379, big: 3665 },
    bytes: 110,
    sha256: "d722b85552bfbecb695d02d95fe4554c1fb2934cb33ab9d545ecd2b6ebb63719",
  },
  {
    offsets: { little: 3665, big: 3951 },
    bytes: 103,
    sha256: "30793150540bdf91bdf77685f736d15144556a4c42c0ec77d25d77acc5cb46f7",
  },
] as const;

const verifyGenerated = (
  bytes: Buffer,
  file: QualifiedGhidraCompilerResource,
): Buffer => {
  if (bytes.length !== file.bytes || digest(bytes) !== file.sha256)
    throw new Error(
      `MIPS compiler generated resource differs from its qualified bytes: ${file.relative_path}`,
    );
  return bytes;
};

const softCompiler = (source: Buffer, byteOrder: "little" | "big"): Buffer => {
  const retained: Buffer[] = [];
  let start = 0;
  for (const removal of COMPILER_REMOVALS) {
    const offset = removal.offsets[byteOrder];
    if (
      digest(source.subarray(offset, offset + removal.bytes)) !== removal.sha256
    )
      throw new Error(
        "MIPS compiler source does not match the qualified floating-storage edit recipe.",
      );
    retained.push(source.subarray(start, offset));
    start = offset + removal.bytes;
  }
  retained.push(source.subarray(start));
  return verifyGenerated(
    Buffer.concat(retained),
    GENERATED[byteOrder].compiler,
  );
};

/** Resolve only qualified installed resources without modifying the installation. */
export const resolveGhidraMipsSoftFloatModule = async (
  installation: GhidraInstallationInspection,
  byteOrder: "little" | "big",
  signal?: AbortSignal,
): Promise<Result<GhidraMipsSoftFloatModule, AnalysisError>> => {
  try {
    signal?.throwIfAborted();
    if (
      installation.status !== "available" ||
      installation.platform === "win32" ||
      installation.providerVersion !== "12.1.4"
    )
      throw new Error(
        "The initial MIPS32 o32 soft-float compiler module requires qualified POSIX Ghidra 12.1.4 resources.",
      );
    const root = await realpath(installation.installDir);
    for (const [kind, source] of Object.entries(SOURCES[byteOrder])) {
      const bytes = await readQualifiedGhidraCompilerResource(
        root,
        source,
        "MIPS",
        signal,
      );
      if (kind === "compiler") softCompiler(bytes, byteOrder);
    }
    verifyGenerated(
      Buffer.from(definitions(byteOrder)),
      GENERATED[byteOrder].language_definitions,
    );
    verifyGenerated(Buffer.from(MANIFEST), GENERATED[byteOrder].manifest);
    return ok(
      ghidraMipsSoftFloatModuleSchema.parse({
        ...CONTENT[byteOrder],
        installation_root: root,
        sha256: CONTENT_DIGEST[byteOrder],
      }),
    );
  } catch (cause: unknown) {
    if (signal?.aborted)
      return err(
        new AnalysisCancelledError("resolve_analysis_profile", { cause }),
      );
    const reason = `MIPS_SOFT_FLOAT_MODULE_UNAVAILABLE: ${cause instanceof Error ? cause.message : String(cause)}`;
    return err(
      new AnalysisCapabilityUnavailableError(
        "ghidra",
        "resolve_analysis_profile",
        reason,
        { cause, userMessage: reason },
      ),
    );
  }
};

/** Materialize a data-only module under the launcher's private cleanup authority. */
export const snapshotGhidraMipsSoftFloatModule = async (
  input: GhidraMipsSoftFloatModule,
  runtimeRoot: string,
  signal?: AbortSignal,
): Promise<string> => {
  const committed = ghidraMipsSoftFloatModuleSchema.parse(input);
  const byteOrder =
    committed.language_id === LANGUAGES.little.languageId ? "little" : "big";
  const endian = byteOrder === "little" ? "le" : "be";
  const generated = GENERATED[byteOrder];
  return snapshotGhidraCompilerDataModule(
    {
      installationRoot: committed.installation_root,
      runtimeRoot,
      moduleDirectory: `mips32${endian}-o32-soft-module`,
      resourceName: "MIPS",
      sources: SOURCES[byteOrder],
      files: (sources) => [
        [`data/languages/rea-mips32${endian}-o32-soft.sla`, sources.decoder],
        ["data/languages/rea-mips32-o32-soft.pspec", sources.processor],
        [
          "data/languages/rea-mips32-o32-soft.dwarf",
          sources.dwarf_register_mapping,
        ],
        [
          generated.compiler.relative_path,
          softCompiler(sources.compiler, byteOrder),
        ],
        [
          generated.language_definitions.relative_path,
          verifyGenerated(
            Buffer.from(definitions(byteOrder)),
            generated.language_definitions,
          ),
        ],
        [
          generated.manifest.relative_path,
          verifyGenerated(Buffer.from(MANIFEST), generated.manifest),
        ],
      ],
    },
    signal,
  );
};
