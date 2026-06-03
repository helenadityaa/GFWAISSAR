/**
 * AIS-SAR Fusion Logic
 * Combines Kalman filtering with SAR detection for maritime situational awareness
 */

import {
  initializeKalmanState,
  predictKalmanState,
  updateKalmanState,
  setKalmanVelocityFromAIS,
  type KalmanState,
} from "./kalman";
import { haversineDistance } from "./utils";
import type { FusionData, SarObject } from "./types";

/**
 * Configuration for fusion algorithm
 */
export const FUSION_CONFIG = {
  // Distance thresholds (meters)
  POSITION_MATCH_THRESHOLD: 500, // SAR-AIS distance < 500m = matched
  POSITION_MISMATCH_THRESHOLD: 1000, // SAR-AIS distance > 1000m = mismatch
  DARK_VESSEL_THRESHOLD: 50000, // SAR detection without nearby AIS

  // Suspicious scoring thresholds
  SUSPICIOUS_SCORE_SAR_NO_AIS: 60, // SAR detected but no AIS
  SUSPICIOUS_SCORE_POSITION_MISMATCH: 45, // Large AIS-SAR distance
  SUSPICIOUS_SCORE_LOW_SPEED: 20, // Speed < 1 knot in fishing area
  SUSPICIOUS_SCORE_DARK_VESSEL: 70, // No AIS, only SAR
  SUSPICIOUS_SCORE_MISSING_MMSI: 25,

  // Time constraints
  MAX_TIME_DELTA_S: 3600, // 1 hour, prevent huge predictions
  MIN_TIME_DELTA_S: 1, // Minimum 1 second
};

/**
 * Track Kalman state for each MMSI to maintain persistent estimate
 */
const kalmanStateRegistry = new Map<string, KalmanState>();

/**
 * Update or create Kalman state for a vessel
 * mmsi: vessel identifier
 * lat, lon: AIS position
 * sog, cog: Speed and Course Over Ground
 * timestamp: current timestamp (ISO or number in ms)
 * previousTimestamp: previous update timestamp
 */
export function updateKalmanForVessel(
  mmsi: string,
  lat: number,
  lon: number,
  sog: number | undefined,
  cog: number | undefined,
  timestamp: string | number,
  previousTimestamp?: string | number
): KalmanState {
  let state = kalmanStateRegistry.get(mmsi);

  if (!state) {
    state = initializeKalmanState(lat, lon);
    if (sog !== undefined && cog !== undefined) {
      const [vx, vy] = setKalmanVelocityFromAIS(cog, sog);
      state.velocity = [vx, vy];
    }
    kalmanStateRegistry.set(mmsi, state);
    return state;
  }

  // Calculate time delta
  let dt = 1.0; // default 1 second
  if (previousTimestamp !== undefined && timestamp !== undefined) {
    const current = typeof timestamp === "string" ? new Date(timestamp).getTime() : (timestamp as number);
    const previous =
      typeof previousTimestamp === "string"
        ? new Date(previousTimestamp).getTime()
        : (previousTimestamp as number);
    dt = Math.max(
      FUSION_CONFIG.MIN_TIME_DELTA_S,
      Math.min(FUSION_CONFIG.MAX_TIME_DELTA_S, (current - previous) / 1000)
    );
  }

  // Predict to current time
  state = predictKalmanState(state, dt);

  // Update with AIS measurement
  state = updateKalmanState(state, lat, lon);

  // Update velocity if available
  if (sog !== undefined && cog !== undefined) {
    const [vx, vy] = setKalmanVelocityFromAIS(cog, sog);
    state.velocity = [vx, vy];
  }

  kalmanStateRegistry.set(mmsi, state);
  return state;
}

/**
 * Predict next vessel position
 */
export function predictNextPosition(
  mmsi: string,
  deltaSeconds: number = 600 // 10 minutes default
): [number, number] | null {
  const state = kalmanStateRegistry.get(mmsi);
  if (!state) return null;

  const predicted = predictKalmanState(state, deltaSeconds);
  return predicted.position;
}

/**
 * Calculate fusion result for SAR detection
 * Matches SAR with AIS via Kalman Filter
 */
export function calculateFusion(
  sarObject: SarObject,
  aisLat?: number,
  aisLon?: number,
  previousAisTimestamp?: string | number,
  currentTimestamp?: string | number
): FusionData {
  const mmsi = sarObject.mmsi;
  const has_ais = aisLat !== undefined && aisLon !== undefined;

  let kalman_lat = sarObject.sar_lat;
  let kalman_lon = sarObject.sar_lon;
  let predicted_next_lat = sarObject.sar_lat;
  let predicted_next_lon = sarObject.sar_lon;
  let kalman_shift_m = 0;

  if (has_ais && mmsi && aisLat !== undefined && aisLon !== undefined) {
    // Update Kalman with AIS data
    const kalmanState = updateKalmanForVessel(
      mmsi,
      aisLat,
      aisLon,
      sarObject.sog,
      sarObject.cog,
      currentTimestamp || Date.now(),
      previousAisTimestamp
    );

    kalman_lat = kalmanState.position[0];
    kalman_lon = kalmanState.position[1];

    // Predict next position (10 minutes ahead)
    const nextPos = predictNextPosition(mmsi, 600);
    if (nextPos) {
      predicted_next_lat = nextPos[0];
      predicted_next_lon = nextPos[1];
    }

    // Calculate shift between SAR detection and Kalman prediction
    kalman_shift_m = haversineDistance(sarObject.sar_lat, sarObject.sar_lon, kalman_lat, kalman_lon);
  }

  // Determine fusion status
  let fusion_status: FusionData["fusion_status"];
  if (!has_ais) {
    fusion_status = "dark_vessel_candidate";
  } else if (kalman_shift_m < FUSION_CONFIG.POSITION_MATCH_THRESHOLD) {
    fusion_status = "matched";
  } else if (kalman_shift_m > FUSION_CONFIG.POSITION_MISMATCH_THRESHOLD) {
    fusion_status = "position_mismatch";
  } else {
    fusion_status = "unmatched";
  }

  // Calculate suspicious score
  const suspicious_data = calculateSuspiciousScore(
    sarObject,
    has_ais,
    kalman_shift_m,
    fusion_status
  );

  return {
    mmsi,
    scene: sarObject.scene,
    has_ais,
    ais_lat: aisLat,
    ais_lon: aisLon,
    sar_lat: sarObject.sar_lat,
    sar_lon: sarObject.sar_lon,
    kalman_lat,
    kalman_lon,
    predicted_next_lat,
    predicted_next_lon,
    kalman_shift_m: Math.round(kalman_shift_m),
    fusion_status,
    suspicious_score: suspicious_data.score,
    alert_reason: suspicious_data.reason,
    patchPreviewVvUrl: sarObject.patch_rgb_vv,
    patchPreviewVhUrl: sarObject.patch_rgb_vh,
  };
}

/**
 * Calculate suspicious vessel score with explainable reasoning
 */
function calculateSuspiciousScore(
  sar: SarObject,
  has_ais: boolean,
  kalman_shift_m: number,
  fusion_status: string
): { score: number; reason: string } {
  let score = 0;
  const reasons: string[] = [];

  // Rule 1: SAR detected but AIS missing
  if (!has_ais) {
    score += FUSION_CONFIG.SUSPICIOUS_SCORE_SAR_NO_AIS;
    reasons.push("SAR object detected but AIS missing");
  }

  // Rule 2: Large position mismatch
  if (fusion_status === "position_mismatch" && kalman_shift_m > FUSION_CONFIG.POSITION_MISMATCH_THRESHOLD) {
    score += FUSION_CONFIG.SUSPICIOUS_SCORE_POSITION_MISMATCH;
    reasons.push(`AIS-Kalman position mismatch > ${Math.round(kalman_shift_m)} m`);
  }

  // Rule 3: Very low speed
  if (sar.sog !== undefined && sar.sog < 1 && sar.category === "Fishing") {
    score += FUSION_CONFIG.SUSPICIOUS_SCORE_LOW_SPEED;
    reasons.push(`Low speed (${sar.sog?.toFixed(1)} kn) in fishing area`);
  }

  // Rule 4: Suspicious navigation status
  if (sar.nav_status && ["Moored", "Anchored", "UnderConstruction"].includes(sar.nav_status)) {
    score += 10;
    reasons.push(`Suspicious nav status: ${sar.nav_status}`);
  }

  // Rule 5: Missing MMSI
  if (!sar.mmsi) {
    score += FUSION_CONFIG.SUSPICIOUS_SCORE_MISSING_MMSI;
    reasons.push("Missing MMSI identifier");
  }

  // Clamp score to 0-100
  score = Math.min(100, Math.max(0, score));

  const reason = reasons.length > 0 ? reasons.join("; ") : "Normal operation";

  return { score, reason };
}

/**
 * Clear Kalman state cache (for testing or memory management)
 */
export function clearKalmanRegistry(): void {
  kalmanStateRegistry.clear();
}

/**
 * Get current Kalman state for debugging
 */
export function getKalmanState(mmsi: string): KalmanState | undefined {
  return kalmanStateRegistry.get(mmsi);
}
