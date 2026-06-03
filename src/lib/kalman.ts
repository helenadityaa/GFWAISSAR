/**
 * Constant-Velocity Kalman Filter for maritime vessel tracking
 * State vector: [x (m), y (m), vx (m/s), vy (m/s)]
 * Uses local meter coordinates internally, converts to lat/lon for output
 */

import { latLonToMeters, metersToLatLon } from "./utils";

export interface KalmanState {
  position: [number, number]; // [lat, lon]
  velocity: [number, number]; // [m/s, m/s]
  positionMatrix: number[][]; // 4x4 covariance matrix
}

const MEASUREMENT_NOISE = 100; // meters, typical AIS error
const PROCESS_NOISE_POS = 1.0; // m/s², process noise for position
const PROCESS_NOISE_VEL = 0.1; // m/s², process noise for velocity

/**
 * Initialize Kalman state from initial AIS position
 */
export function initializeKalmanState(lat: number, lon: number): KalmanState {
  const P = Array(4)
    .fill(null)
    .map(() => Array(4).fill(0));

  P[0][0] = MEASUREMENT_NOISE ** 2; // x position covariance
  P[1][1] = MEASUREMENT_NOISE ** 2; // y position covariance
  P[2][2] = 10 ** 2; // vx covariance
  P[3][3] = 10 ** 2; // vy covariance

  return {
    position: [lat, lon],
    velocity: [0, 0],
    positionMatrix: P,
  };
}

/**
 * Kalman Filter prediction step
 * dt: time step in seconds
 * Returns predicted state at time t+dt
 */
export function predictKalmanState(state: KalmanState, dt: number): KalmanState {
  const [lat, lon] = state.position;
  const [vx, vy] = state.velocity;

  // Convert current lat/lon to meters
  const [x, y] = latLonToMeters(lat, lon);

  // Predict new position in meters
  const x_new = x + vx * dt;
  const y_new = y + vy * dt;

  // Velocity remains constant
  const vx_new = vx;
  const vy_new = vy;

  // State transition matrix F (4x4)
  const F = [
    [1, 0, dt, 0],
    [0, 1, 0, dt],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];

  // Process noise matrix Q (4x4)
  const q_pos = (PROCESS_NOISE_POS * dt) ** 2;
  const q_vel = (PROCESS_NOISE_VEL * dt) ** 2;
  const Q = [
    [q_pos, 0, 0, 0],
    [0, q_pos, 0, 0],
    [0, 0, q_vel, 0],
    [0, 0, 0, q_vel],
  ];

  // Predicted covariance: P = F * P * F^T + Q
  const P_pred = matmulAdd(matmul(F, state.positionMatrix), matmulT(F), Q);

  // Convert back to lat/lon
  const [lat_new, lon_new] = metersToLatLon(x_new, y_new);

  return {
    position: [lat_new, lon_new],
    velocity: [vx_new, vy_new],
    positionMatrix: P_pred,
  };
}

/**
 * Kalman Filter update step
 * Incorporates AIS measurement
 */
export function updateKalmanState(
  state: KalmanState,
  measuredLat: number,
  measuredLon: number,
  measurementCovariance: number = MEASUREMENT_NOISE ** 2
): KalmanState {
  const [lat, lon] = state.position;
  const [x_pred, y_pred] = latLonToMeters(lat, lon);
  const [x_meas, y_meas] = latLonToMeters(measuredLat, measuredLon);

  // Measurement matrix H (2x4): we observe position only
  const H = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
  ];

  // Measurement covariance matrix R (2x2)
  const R = [
    [measurementCovariance, 0],
    [0, measurementCovariance],
  ];

  // Innovation covariance: S = H * P * H^T + R
  const HP = matmul(H, state.positionMatrix);
  const S = matmulAdd(matmulT2x4(HP, H), R);

  // Kalman gain: K = P * H^T * S^-1
  const HT = transpose(H);
  const S_inv = inverse2x2(S);
  const K = matmul(matmul(state.positionMatrix, HT), S_inv);

  // Innovation: y = z - H * x_pred
  const innovation = [x_meas - x_pred, y_meas - y_pred];

  // State update: x = x_pred + K * y
  const delta = matmulVec(K, innovation);
  const x_new = x_pred + delta[0];
  const y_new = y_pred + delta[1];
  const vx_new = state.velocity[0] + delta[2];
  const vy_new = state.velocity[1] + delta[3];

  // Covariance update: P = (I - K * H) * P
  const I_KH = subMatrix(identity(4), matmul(K, H));
  const P_new = matmul(I_KH, state.positionMatrix);

  // Convert back to lat/lon
  const [lat_new, lon_new] = metersToLatLon(x_new, y_new);

  return {
    position: [lat_new, lon_new],
    velocity: [vx_new, vy_new],
    positionMatrix: P_new,
  };
}

/**
 * Set Kalman velocity from AIS COG and SOG
 * cog: Course Over Ground in degrees (0-360)
 * sog: Speed Over Ground in knots
 * Returns velocity in m/s
 */
export function setKalmanVelocityFromAIS(cog: number, sog: number): [number, number] {
  // Convert SOG from knots to m/s
  const speed_mps = sog * 0.514444;

  // Convert COG from degrees to radians
  const cog_rad = (cog * Math.PI) / 180;

  // COG is measured from north, clockwise
  // In standard Cartesian: north = +y, east = +x
  const vx = speed_mps * Math.sin(cog_rad);
  const vy = speed_mps * Math.cos(cog_rad);

  return [vx, vy];
}

// ───────────────────────────────────────────────────────────────────
// Matrix utilities
// ───────────────────────────────────────────────────────────────────

function matmul(A: number[][], B: number[][]): number[][] {
  const result = Array(A.length)
    .fill(null)
    .map(() => Array(B[0].length).fill(0));

  for (let i = 0; i < A.length; i++) {
    for (let j = 0; j < B[0].length; j++) {
      for (let k = 0; k < B.length; k++) {
        result[i][j] += A[i][k] * B[k][j];
      }
    }
  }

  return result;
}

function matmulT(A: number[][]): number[][] {
  return matmul(A, transpose(A));
}

function matmulT2x4(A: number[][], B: number[][]): number[][] {
  // A is 2x4, B is 2x4, we want A @ B^T -> 2x2
  const BT = transpose(B);
  return matmul(A, BT);
}

function matmulAdd(A: number[][], B: number[][], C: number[][]): number[][] {
  const AB = matmul(A, B);
  return addMatrix(AB, C);
}

function matmulVec(A: number[][], v: number[]): number[] {
  return A.map((row) => row.reduce((sum, a, i) => sum + a * v[i], 0));
}

function transpose(A: number[][]): number[][] {
  const result = Array(A[0].length)
    .fill(null)
    .map(() => Array(A.length).fill(0));

  for (let i = 0; i < A.length; i++) {
    for (let j = 0; j < A[0].length; j++) {
      result[j][i] = A[i][j];
    }
  }

  return result;
}

function inverse2x2(A: number[][]): number[][] {
  const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
  if (Math.abs(det) < 1e-10) {
    // Singular matrix, return pseudo-inverse
    return [[1 / A[0][0], 0], [0, 1 / A[1][1]]];
  }

  return [
    [A[1][1] / det, -A[0][1] / det],
    [-A[1][0] / det, A[0][0] / det],
  ];
}

function identity(n: number): number[][] {
  return Array(n)
    .fill(null)
    .map((_, i) => Array(n)
      .fill(0)
      .map((_, j) => (i === j ? 1 : 0)));
}

function addMatrix(A: number[][], B: number[][]): number[][] {
  return A.map((row, i) => row.map((val, j) => val + B[i][j]));
}

function subMatrix(A: number[][], B: number[][]): number[][] {
  return A.map((row, i) => row.map((val, j) => val - B[i][j]));
}
