import { ok, type Result } from "../result.js";
import type { FirmwareCapacity } from "./firmwareCapacity.js";
import type { RegionDecodeFailure } from "./regionDecoder.js";
import {
  parseAndroidOtaImage,
  ANDROID_OTA_OPERATION_NAMES_LIMITATION,
  type AndroidOtaImage,
} from "./androidOtaImage.js";
import { reconstructAndroidOtaPartition } from "./androidOtaReconstruction.js";
import type { AndroidOtaReconstructedPartitionMetadata } from "./androidOtaReconstructionMetadata.js";

interface SelectedImage extends Omit<AndroidOtaImage, "regions"> {
  readonly regions: readonly {
    path: string;
    offset: number | null;
    bytes: Uint8Array;
    metadata:
      | AndroidOtaImage["regions"][number]["metadata"]
      | AndroidOtaReconstructedPartitionMetadata;
  }[];
}
/** Optional derived member shares manifest admission; omission preserves the stored interpretation. */
export function decodeSelectedAndroidOtaImage(
  bytes: Uint8Array,
  capacity: FirmwareCapacity,
  partitionIndex?: number,
  signal?: AbortSignal,
): Result<SelectedImage, RegionDecodeFailure> {
  const parsed = parseAndroidOtaImage(bytes, capacity, signal);
  if (!parsed.ok || partitionIndex === undefined) return parsed;
  const image = parsed.value;
  const reconstructed = reconstructAndroidOtaPartition(
    bytes,
    image.metadata,
    partitionIndex,
    {
      maxOutputBytes: capacity.maxOutputBytes,
      maxHashBytes: capacity.maxHashBytes - image.costs.hashBytes,
      maxMetadataBytes: capacity.maxMetadataBytes - image.costs.metadataBytes,
      maxElements: capacity.maxElements - image.costs.elements,
    },
    signal,
  );
  if (!reconstructed.ok) return reconstructed;
  const result = reconstructed.value;
  const proof = result.metadata;
  return ok({
    ...image,
    costs: {
      hashBytes: image.costs.hashBytes + result.costs.hashBytes,
      metadataBytes: image.costs.metadataBytes + result.costs.metadataBytes,
      elements: image.costs.elements + result.costs.elements,
    },
    metadata: {
      ...image.metadata,
      partition_images_reconstructed: true,
      reconstructed_partition: {
        partition_index: partitionIndex,
        path: proof.path,
        output_size: proof.output_size,
        sha256: proof.sha256,
        partition_hash_status: proof.partition_hash.status,
      },
      partitions: image.metadata.partitions.map((partition) =>
        partition.index !== partitionIndex
          ? partition
          : {
              ...partition,
              partition_image_reconstructed: true,
              new_partition_info:
                partition.new_partition_info === null
                  ? null
                  : {
                      ...partition.new_partition_info,
                      hash_verified: proof.partition_hash.status === "valid",
                    },
            },
      ),
    },
    regions: [
      ...image.regions,
      { path: proof.path, offset: null, bytes: result.bytes, metadata: proof },
    ],
    limitations: [
      "Stored OTA metadata/operation blobs are retained alongside one caller-selected derived partition image. Only its admitted source-independent REPLACE/ZERO operations were applied; other partitions remain stored declarations.",
      "Reconstruction is a deterministic offline interpretation, not device execution, boot/update acceptance or publisher authentication. Source hashes and metadata/payload signatures remain unverified; a matching selected partition SHA-256 proves consistency only.",
      ANDROID_OTA_OPERATION_NAMES_LIMITATION,
      ...image.layoutLimitations,
    ],
    integrityFailures: [
      ...image.integrityFailures,
      ...result.integrityFailures,
    ],
  });
}
