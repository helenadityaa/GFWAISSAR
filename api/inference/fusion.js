/**
 * API Endpoint: /api/inference/fusion
 * Returns Kalman-filtered AIS-SAR fusion data for maritime surveillance
 *
 * Query parameters:
 * - mmsi: Optional, filter by MMSI
 * - scene: Optional, filter by SAR scene
 * - bounds: Optional, JSON string [[minLon, minLat], [maxLon, maxLat]]
 */

import * as path from "path";
import * as fs from "fs";

// In production, these would be imported from lib files
// For now, we'll read the metadata CSV directly

async function loadSarMetadataCSV(metadataPath) {
  if (!fs.existsSync(metadataPath)) {
    console.warn(`Metadata file not found: ${metadataPath}`);
    return [];
  }

  const fileContent = fs.readFileSync(metadataPath, "utf-8");
  const lines = fileContent.split("\n").filter((line) => line.trim());
  if (lines.length < 2) return [];

  const headers = lines[0].split(",").map((h) => h.trim());
  const records = [];

  for (let i = 1; i < lines.length; i++) {
    // Simple CSV parsing (assumes no commas in quoted values)
    const values = lines[i].split(",").map((v) => v.trim());
    const record = {};

    headers.forEach((header, idx) => {
      record[header] = values[idx] || "";
    });

    records.push(record);
  }

  return records;
}

function parseNumber(val) {
  const num = parseFloat(val);
  return isNaN(num) ? undefined : num;
}

function normalizePatchPath(absolutePath) {
  const match = absolutePath.match(/FULL_FISHING_64_FINAL[/\\](.+)$/i);
  if (match) {
    return `/sar-patches/${match[1].replace(/\\/g, "/")}`;
  }
  const filename = path.basename(absolutePath);
  return `/sar-patches/Patch_RGB/${filename}`;
}

/**
 * Calculate Haversine distance in meters
 */
function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000; // meters
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Calculate suspicious score
 */
function calculateSuspiciousScore(sar, hasAisPosition, kalmanShiftM) {
  let score = 0;
  const reasons = [];
  const hasMmsi = Boolean(sar.MMSI && sar.MMSI.trim() !== "");

  if (!hasMmsi) {
    score += 60;
    reasons.push("SAR object detected but AIS missing");
  }

  if (hasMmsi && !hasAisPosition) {
    score += 55;
    reasons.push("MMSI exists, but AIS position is missing at SAR timestamp");
  }

  if (hasAisPosition && kalmanShiftM > 1000) {
    score += 45;
    reasons.push(`AIS-SAR position mismatch (${Math.round(kalmanShiftM)} m)`);
  }

  // Low speed in fishing area
  const sog = parseNumber(sar.Sog);
  if (sog !== undefined && sog < 1 && sar.category === "Fishing") {
    score += 20;
    reasons.push(`Low speed (${sog.toFixed(1)} kn) in fishing area`);
  }

  score = Math.min(100, Math.max(0, score));
  const reason = reasons.length > 0 ? reasons.join("; ") : "Normal operation";

  return { score, reason };
}

/**
 * Convert SAR metadata row to Fusion data
 */
function singleSarToFusion(sar) {
  const sar_lat = parseNumber(sar.Center_latitude);
  const sar_lon = parseNumber(sar.Center_longitude);
  const ais_lat = parseNumber(sar.AIS_Latitude);
  const ais_lon = parseNumber(sar.AIS_Longitude);
  const has_mmsi = Boolean(sar.MMSI && sar.MMSI.trim() !== "");
  const has_ais = ais_lat !== undefined && ais_lon !== undefined;

  let kalman_lat = sar_lat;
  let kalman_lon = sar_lon;
  let kalman_shift_m = 0;
  let fusion_status = "unmatched";

  if (has_ais) {
    // For now, use AIS position as Kalman estimate (full Kalman would require state tracking)
    kalman_lat = ais_lat;
    kalman_lon = ais_lon;
    kalman_shift_m = haversineDistance(sar_lat, sar_lon, kalman_lat, kalman_lon);

    if (kalman_shift_m < 500) {
      fusion_status = "matched";
    } else if (kalman_shift_m > 1000) {
      fusion_status = "position_mismatch";
    } else {
      fusion_status = "unmatched";
    }
  } else if (has_mmsi) {
    fusion_status = "ais_position_missing";
  } else {
    fusion_status = "dark_vessel_candidate";
  }

  const { score, reason } = calculateSuspiciousScore(sar, has_ais, kalman_shift_m);

  return {
    mmsi: sar.MMSI ? String(sar.MMSI).padStart(9, "0") : undefined,
    scene: sar.scene || "",
    has_mmsi,
    has_ais,
    ais_lat,
    ais_lon,
    sar_lat,
    sar_lon,
    kalman_lat,
    kalman_lon,
    predicted_next_lat: kalman_lat, // TODO: full Kalman prediction
    predicted_next_lon: kalman_lon,
    kalman_shift_m: Math.round(kalman_shift_m),
    fusion_status,
    suspicious_score: score,
    alert_reason: reason,
    patchPreviewVvUrl: sar.patch_rgb_vv ? normalizePatchPath(sar.patch_rgb_vv) : undefined,
    patchPreviewVhUrl: sar.patch_rgb_vh ? normalizePatchPath(sar.patch_rgb_vh) : undefined,
  };
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "public, max-age=3600"); // Cache for 1 hour

  try {
    // Resolve metadata path relative to project root
    const projectRoot = process.cwd();
    const metadataPath = path.join(projectRoot, "FULL_FISHING_64_FINAL", "metadata", "metadata.csv");

    const metadata = await loadSarMetadataCSV(metadataPath);
    if (!metadata || metadata.length === 0) {
      return res.status(200).json({ data: [], total: 0 });
    }

    // Apply filters
    const mmsiFilter = req.query.mmsi ? String(req.query.mmsi).padStart(9, "0") : null;
    const sceneFilter = req.query.scene;
    const boundsParam = req.query.bounds;

    let filtered = metadata;

    if (mmsiFilter) {
      filtered = filtered.filter((row) => row.MMSI === mmsiFilter);
    }

    if (sceneFilter) {
      filtered = filtered.filter((row) => row.scene === sceneFilter);
    }

    if (boundsParam) {
      try {
        const bounds = JSON.parse(boundsParam);
        const [[minLon, minLat], [maxLon, maxLat]] = bounds;
        filtered = filtered.filter((row) => {
          const lon = parseNumber(row.Center_longitude);
          const lat = parseNumber(row.Center_latitude);
          return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
        });
      } catch (e) {
        console.warn("Invalid bounds parameter:", boundsParam);
      }
    }

    // Convert to fusion format
    const fusionData = filtered.map((sar) => singleSarToFusion(sar));

    res.status(200).json({
      total: fusionData.length,
      data: fusionData,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Fusion API error:", error);
    res.status(500).json({ error: error.message });
  }
}
