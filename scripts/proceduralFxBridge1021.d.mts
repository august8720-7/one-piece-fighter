export interface ProceduralReceipt1021 {
  characterId: string; contractId: string; kind: string; materialMode: string; receiptFile: string; receiptSha256: string;
  runtime: { file: string; sha256: string }; authorManifest: { file: string; sha256: string };
  commonDependencies: Array<{ logical: string; file: string; sha256: string }>;
  publicFiles: Array<{ file: string; sha256: string }>; boundFiles: Array<{ file: string; sha256: string }>;
  localAcceptance: { file: string; sha256: string; evidence: Array<{ file: string; sha256: string }> };
  [key: string]: unknown;
}
export function verifyProceduralFxReceipt1021(file: string, root?: string): ProceduralReceipt1021;
export function proceduralFxSummary1021(receipt: ProceduralReceipt1021): { characterId: string; contractId: string; receiptSha256: string; materialMode: string };
export function loadProceduralFxReceipts1021(paths: readonly string[], root?: string,
  verify?: (file: string, root: string) => ProceduralReceipt1021): Record<string, ProceduralReceipt1021>;
export function assertProceduralFxChoice1021(id: string, fxUrls: readonly string[], summary: Record<string, unknown> | undefined,
  receipt: ProceduralReceipt1021 | undefined, records: Record<string, { sourceSha256?: string }>, rawRoot?: string): void;
export function assertProceduralFxSnapshot1021(receipt: ProceduralReceipt1021, root?: string): void;
