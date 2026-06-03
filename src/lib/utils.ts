import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Convert lat/lon to local meter coordinates (Web Mercator)
 * Using a fixed reference point near equator to minimize distortion
 */
const EARTH_RADIUS = 6371000; // meters
const REF_LAT = 0; // Use equator as reference
const REF_LON = 0;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function latLonToMeters(lat: number, lon: number): [number, number] {
  // Simple equirectangular projection
  const x = (lon - REF_LON) * EARTH_RADIUS * Math.cos(toRad(REF_LAT));
  const y = (lat - REF_LAT) * EARTH_RADIUS;
  return [x, y];
}

export function metersToLatLon(x: number, y: number): [number, number] {
  // Inverse equirectangular projection
  const lon = x / (EARTH_RADIUS * Math.cos(toRad(REF_LAT))) + REF_LON;
  const lat = y / EARTH_RADIUS + REF_LAT;
  return [lat, lon];
}

/**
 * Calculate Haversine distance between two lat/lon points in meters
 */
export function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000; // Earth radius in meters
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
