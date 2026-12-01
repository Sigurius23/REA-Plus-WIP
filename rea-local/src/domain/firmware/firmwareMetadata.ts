import { androidOtaReconstructedPartitionMetadataSchema } from "./androidOtaReconstructionMetadata.js";
import {
  androidBootImageMetadataSchema,
  androidBootEntryMetadataSchema,
} from "./androidBootMetadata.js";
import {
  androidOtaPayloadMetadataSchema,
  androidOtaRegionMetadataSchema,
} from "./androidOtaMetadata.js";
import {
  espFlashImageMetadataSchema,
  espFlashPartitionMetadataSchema,
  espFlashRegionMetadataSchema,
} from "./espFlashMetadata.js";
import {
  uImageMetadataSchema,
  uImageEntryMetadataSchema,
} from "./uimageMetadata.js";
import { fitMetadataSchema, fitImageMetadataSchema } from "./fitMetadata.js";
import {
  espImageMetadataSchema,
  espImageSegmentMetadataSchema,
  espImageSignatureBlockMetadataSchema,
} from "./espMetadata.js";
import { z } from "zod";
import {
  hexRecordsMetadataSchema,
  hexRecordRegionMetadataSchema,
} from "./hexRecordMetadata.js";
import { uf2MetadataSchema, uf2RegionMetadataSchema } from "./uf2Metadata.js";
import {
  dfuSeMetadataSchema,
  dfuSeElementMetadataSchema,
} from "./dfuseMetadata.js";
export const firmwareFormatMetadataSchema = z.discriminatedUnion("kind", [
  androidBootImageMetadataSchema,
  androidBootEntryMetadataSchema,
  androidOtaPayloadMetadataSchema,
  androidOtaRegionMetadataSchema,
  androidOtaReconstructedPartitionMetadataSchema,
  hexRecordsMetadataSchema,
  hexRecordRegionMetadataSchema,
  uImageMetadataSchema,
  uImageEntryMetadataSchema,
  espFlashImageMetadataSchema,
  espFlashPartitionMetadataSchema,
  espFlashRegionMetadataSchema,
  fitMetadataSchema,
  fitImageMetadataSchema,
  espImageMetadataSchema,
  espImageSegmentMetadataSchema,
  espImageSignatureBlockMetadataSchema,
  uf2MetadataSchema,
  uf2RegionMetadataSchema,
  dfuSeMetadataSchema,
  dfuSeElementMetadataSchema,
]);
export type FirmwareFormatMetadata = z.infer<
  typeof firmwareFormatMetadataSchema
>;
