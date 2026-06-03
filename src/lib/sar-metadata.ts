/**
 * SAR Metadata Loader and Parser
 * Loads FULL_FISHING_64_FINAL/metadata/metadata.csv
 * Normalizes paths for browser-friendly patch preview URLs
 */

import * as fs from "fs";
import * as path from "path";

export interface SarMetadataRow {
  scene: string;
  Center_longitude: number;
  Center_latitude: number;
  patch: string;
  patch_rgb_vv: string;
  patch_rgb_vh: string;
  category: string;
  MMSI?: string;
  Nav_Status?: string;
  Sog?: number;
  Cog?: number;
  True_Head?: number;
  AIS_Longitude?: number;
  AIS_Latitude?: number;
  Ship_Type?: string;
  // ... other fields can be extended
}

interface SarDataset {
  metadata: SarMetadataRow[];
  patchBaseUrl: string; // e.g., "/sar-patches/" or "/public/sar-patches/"
}

let cachedDataset: SarDataset | null = null;

/**
 * Simple CSV parser (assumes no commas in quoted values)
 */
function parseCSV(content: string): Record<string, string>[] {
  const lines = content.split("\n").filter((line) => line.trim());
  if (lines.length < 2) return [];

  const headers = lines[0].split(",").map((h) => h.trim());
  const records: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(",").map((v) => v.trim());
    const record: Record<string, string> = {};

    headers.forEach((header, idx) => {
      record[header] = values[idx] || "";
    });

    records.push(record);
  }

  return records;
}

/**
 * Load SAR metadata from CSV file
 * Call this once on app initialization
 */
export async function loadSarMetadata(metadataPath: string): Promise<SarMetadataRow[]> {
  if (cachedDataset?.metadata) {
    return cachedDataset.metadata;
  }

  if (!fs.existsSync(metadataPath)) {
    console.warn(`SAR metadata file not found: ${metadataPath}`);
    return [];
  }

  const fileContent = fs.readFileSync(metadataPath, "utf-8");
  const records = parseCSV(fileContent);

  const metadata: SarMetadataRow[] = records.map((row) => ({
    scene: row.scene || "",
    Center_longitude: parseFloat(row.Center_longitude) || 0,
    Center_latitude: parseFloat(row.Center_latitude) || 0,
    patch: row.patch || "",
    patch_rgb_vv: row.patch_rgb_vv || "",
    patch_rgb_vh: row.patch_rgb_vh || "",
    category: row.category || "",
    MMSI: row.MMSI ? String(row.MMSI).padStart(9, "0") : undefined,
    Nav_Status: row.Nav_Status || undefined,
    Sog: row.Sog ? parseFloat(row.Sog) : undefined,
    Cog: row.Cog ? parseFloat(row.Cog) : undefined,
    True_Head: row.True_Head ? parseFloat(row.True_Head) : undefined,
    AIS_Longitude: row.AIS_Longitude ? parseFloat(row.AIS_Longitude) : undefined,
    AIS_Latitude: row.AIS_Latitude ? parseFloat(row.AIS_Latitude) : undefined,
    Ship_Type: row.Ship_Type || undefined,
  }));

  cachedDataset = {
    metadata,
    patchBaseUrl: "/sar-patches/",
  };

  console.log(`Loaded ${metadata.length} SAR metadata records`);
  return metadata;
}

/**
 * Get SAR object by MMSI (for matching with AIS)
 */
export function getSarByMmsi(mmsi: string, metadata: SarMetadataRow[]): SarMetadataRow | undefined {
  const paddedMmsi = String(mmsi).padStart(9, "0");
  return metadata.find((row) => row.MMSI === paddedMmsi);
}

/**
 * Get SAR object by scene ID
 */
export function getSarByScene(scene: string, metadata: SarMetadataRow[]): SarMetadataRow | undefined {
  return metadata.find((row) => row.scene === scene);
}

/**
 * Get patch preview URLs for a SAR metadata row
 * Assumes patches are served from /sar-patches/Patch_RGB/
 */
export function getPatchPreviewUrls(
  row: SarMetadataRow,
  baseUrl: string = "/sar-patches/"
): { vv?: string; vh?: string } {
  return {
    vv: row.patch_rgb_vv ? `${baseUrl}Patch_RGB/${row.patch_rgb_vv}` : undefined,
    vh: row.patch_rgb_vh ? `${baseUrl}Patch_RGB/${row.patch_rgb_vh}` : undefined,
  };
}

/**
 * Get all SAR records in a geographic bounding box
 */
export function getSarInBounds(
  metadata: SarMetadataRow[],
  bounds: [[number, number], [number, number]]
): SarMetadataRow[] {
  const [[minLon, minLat], [maxLon, maxLat]] = bounds;
  return metadata.filter((row) => {
    const lon = row.Center_longitude;
    const lat = row.Center_latitude;
    return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
  });
}

/**
 * Normalize absolute file paths from manifest to relative URLs
 * Input: E:\FILEALE\...\FULL_FISHING_64_FINAL\Patch_RGB\file.png
 * Output: /sar-patches/Patch_RGB/file.png
 */
export function normalizePatchPath(absolutePath: string): string {
  const match = absolutePath.match(/FULL_FISHING_64_FINAL[/\\](.+)$/i);
  if (match) {
    // Convert backslashes to forward slashes for URLs
    return `/sar-patches/${match[1].replace(/\\/g, "/")}`;
  }
  // Fallback: extract just the filename
  const filename = path.basename(absolutePath);
  return `/sar-patches/Patch_RGB/${filename}`;
}

/**
 * Get cached metadata (after loadSarMetadata has been called)
 */
export function getCachedSarMetadata(): SarMetadataRow[] {
  return cachedDataset?.metadata || [];
}
