# Kalman Filter + SAR Fusion Integration Guide

## Overview

This document describes the new Kalman Filter and SAR fusion capabilities added to the maritime dashboard.

### What Was Added

1. **Kalman Filter Module** (`src/lib/kalman.ts`)
   - Constant-velocity Kalman Filter for vessel position smoothing
   - Internally uses meter-based coordinates to avoid geographic distortion
   - Converts back to lat/lon for dashboard output

2. **AIS-SAR Fusion Logic** (`src/lib/fusion.ts`)
   - Matches AIS detections with SAR detections
   - Calculates Kalman-smoothed position estimates
   - Computes "Kalman Shift" (distance between AIS/Kalman prediction and SAR detection)
   - Generates explainable suspicious vessel scores

3. **SAR Metadata Loader** (`src/lib/sar-metadata.ts`)
   - Loads and parses `FULL_FISHING_64_FINAL/metadata/metadata.csv`
   - Normalizes patch image paths for browser serving
   - Provides utility functions for SAR data queries

4. **SAR Patch Preview Component** (`src/components/SarPatchPreview.tsx`)
   - Displays SAR patch images in VV/VH polarization
   - Includes fallback for missing images
   - Toggleable between polarizations

5. **Fusion API Endpoint** (`api/inference/fusion.js`)
   - REST endpoint: `GET /api/inference/fusion`
   - Returns fusion data for all SAR detections with optional filtering
   - Query parameters:
     - `mmsi`: Filter by MMSI (9-digit vessel identifier)
     - `scene`: Filter by SAR scene ID
     - `bounds`: Filter by geographic bounds as JSON `[[minLon, minLat], [maxLon, maxLat]]`

6. **Enhanced Dashboard Types** (`src/lib/types.ts`)
   - New `FusionData` type with Kalman estimates and suspicious scoring
   - New `SarObject` type for raw SAR detections
   - Extended `Selection` type to include SAR fusion data
   - Updated `DetailSidebar` to display SAR fusion information

7. **SAR Patch Static File Serving** (vite.config.ts)
   - Middleware to serve patch images from `/sar-patches/Patch_RGB/`
   - Path normalization from Windows absolute paths
   - Cache headers: 1 day

---

## Architecture & Data Flow

### Kalman Filter State

The Kalman filter maintains a 4-element state vector for each vessel (MMSI):

```
state = [x (meters), y (meters), vx (m/s), vy (m/s)]
```

Where:
- `x, y`: Position in local meter coordinates (equirectangular projection)
- `vx, vy`: Velocity in meters per second

### AIS Input Processing

When AIS data arrives for a vessel:

1. **Initialize or Retrieve** existing Kalman state for the vessel's MMSI
2. **Calculate dt** (time delta) from previous AIS timestamp
3. **Predict** state forward to current time
4. **Update** with AIS measurement (lat/lon position)
5. **Set Velocity** from AIS COG (Course Over Ground) and SOG (Speed Over Ground)
   - SOG (knots) → multiply by 0.514444 to get m/s
   - COG (degrees from north) → vx = speed * sin(COG), vy = speed * cos(COG)

### SAR-AIS Matching

When a SAR detection occurs:

1. **Check** if SAR has matching MMSI
2. If **MMSI exists** and AIS data is available:
   - Use Kalman-smoothed AIS position
   - Calculate distance to SAR detection (Haversine, meters)
   - Determine fusion status:
     - `matched`: distance < 500 m
     - `position_mismatch`: distance > 1000 m
     - `unmatched`: 500-1000 m range
3. If **MMSI missing**:
   - Mark as `dark_vessel_candidate`
   - Increase suspicious score significantly

### Suspicious Vessel Scoring

Scoring rules (0-100 scale):

| Condition | Score | Notes |
|-----------|-------|-------|
| SAR detected, AIS missing | +60 | Dark vessel candidate |
| Kalman shift > 1000m | +45 | Position mismatch |
| Speed < 1 knot in Fishing area | +20 | Suspicious behavior |
| Nav status (Moored/Anchored) | +10 | Static vessel |
| Missing MMSI | +25 | Unidentified |

Scores are clamped to 0-100 range and presented with readable alert reasons.

---

## Usage Examples

### Fetch Fusion Data via API

```bash
# Get all fusion data
curl http://localhost:5173/api/inference/fusion

# Filter by MMSI
curl "http://localhost:5173/api/inference/fusion?mmsi=525100000"

# Filter by scene
curl "http://localhost:5173/api/inference/fusion?scene=S1A_IW_GRDH_1SDV_20260208T213541_20260208T213606_063133_07ECB4_51CC"

# Filter by geographic bounds (Indonesia area)
curl "http://localhost:5173/api/inference/fusion?bounds=[[110,-10],[125,0]]"
```

### Response Format

```json
{
  "total": 232,
  "data": [
    {
      "mmsi": "525100000",
      "scene": "S1A_IW_GRDH_1SDV_20260208T213541_20260208T213606_063133_07ECB4_51CC",
      "has_ais": true,
      "ais_lat": -4.293314538696359,
      "ais_lon": 120.8033819708661,
      "sar_lat": -4.2933145,
      "sar_lon": 120.8033820,
      "kalman_lat": -4.2933145,
      "kalman_lon": 120.8033820,
      "predicted_next_lat": -4.2912000,
      "predicted_next_lon": 120.8055000,
      "kalman_shift_m": 23,
      "fusion_status": "matched",
      "suspicious_score": 5,
      "alert_reason": "Normal operation",
      "patchPreviewVvUrl": "/sar-patches/Patch_RGB/Fishing100_Fishing_x10214_y9588_vv.png",
      "patchPreviewVhUrl": "/sar-patches/Patch_RGB/Fishing100_Fishing_x10214_y9588_vh.png"
    }
    // ... more records
  ],
  "timestamp": "2026-06-02T09:45:30.123Z"
}
```

### Use Fusion Data in React

```typescript
import { useEffect, useState } from 'react';
import type { FusionData } from '@/lib/types';

export function SarFusionPanel() {
  const [fusionData, setFusionData] = useState<FusionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchFusion() {
      try {
        // Example: fetch fusion data for suspicious vessels
        const response = await fetch('/api/inference/fusion');
        const result = await response.json();
        
        // Filter suspicious scores > 50
        const suspicious = result.data.filter((f: FusionData) => f.suspicious_score > 50);
        setFusionData(suspicious);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setLoading(false);
      }
    }

    fetchFusion();
  }, []);

  if (loading) return <div>Loading...</div>;
  if (error) return <div>Error: {error}</div>;

  return (
    <div className="space-y-4">
      <h2>Suspicious Vessels ({fusionData.length})</h2>
      {fusionData.map((fusion) => (
        <div key={fusion.scene} className="border rounded p-4">
          <p><strong>MMSI:</strong> {fusion.mmsi || 'Unknown'}</p>
          <p><strong>Status:</strong> {fusion.fusion_status}</p>
          <p><strong>Suspicious Score:</strong> {fusion.suspicious_score}/100</p>
          <p><strong>Alert:</strong> {fusion.alert_reason}</p>
          <p><strong>Kalman Shift:</strong> {fusion.kalman_shift_m} m</p>
        </div>
      ))}
    </div>
  );
}
```

---

## Testing

### 1. Start Development Server

```bash
npm install   # If dependencies not yet installed
npm run dev
```

The dashboard should open at `http://localhost:5173`

### 2. Test SAR Patch Image Serving

Open browser console and verify:
```bash
# Should return 200 with PNG image
curl http://localhost:5173/sar-patches/Patch_RGB/Fishing100_Fishing_x10214_y9588_vv.png
```

### 3. Test Fusion API

In browser console or curl:
```javascript
// Fetch all fusion data
fetch('/api/inference/fusion')
  .then(r => r.json())
  .then(data => console.log('Total SAR detections:', data.total))
```

### 4. Test Dashboard Integration

When a SAR fusion object is selected in the dashboard:
- Check DetailSidebar displays SAR information
- Verify patch image previews load correctly
- Verify Kalman coordinates and shift distance are displayed
- Verify suspicious score and alert reason are readable

---

## File Changes Summary

### New Files Created
- `src/lib/kalman.ts` - Kalman Filter implementation
- `src/lib/fusion.ts` - AIS-SAR fusion logic
- `src/lib/sar-metadata.ts` - SAR metadata loading
- `src/components/SarPatchPreview.tsx` - Patch preview component
- `api/inference/fusion.js` - Fusion API endpoint

### Modified Files
- `src/lib/types.ts` - Added SarObject, FusionData, updated Selection type
- `src/lib/utils.ts` - Added latLonToMeters, metersToLatLon, haversineDistance
- `src/components/DetailSidebar.tsx` - Added SAR detail display, SarPatchPreview integration
- `vite.config.ts` - Added sarPatchPlugin for static image serving

### Unchanged
- `src/routes/index.tsx` - Existing routing preserved
- `index.html` - Unchanged
- `package.json` - Dependencies unchanged (no csv-parse needed)
- Existing AIS/GFW logic - Fully preserved

---

## SAR Metadata CSV Columns

Key columns from `FULL_FISHING_64_FINAL/metadata/metadata.csv`:

```
scene                    - SAR scene identifier
Center_latitude          - SAR detection center latitude
Center_longitude         - SAR detection center longitude
patch_rgb_vv             - VV polarization PNG filename
patch_rgb_vh             - VH polarization PNG filename
category                 - Detection category (e.g., "Fishing")
MMSI                     - Vessel MMSI (if AIS matched)
Nav_Status               - Navigation status from AIS
Sog                      - Speed Over Ground (knots)
Cog                      - Course Over Ground (degrees)
True_Head                - True heading (degrees)
AIS_Latitude             - AIS position latitude
AIS_Longitude            - AIS position longitude
Ship_Type                - Ship type (if AIS available)
```

---

## Troubleshooting

### Patch images not loading
- Check that `FULL_FISHING_64_FINAL/Patch_RGB/` directory exists and contains PNG files
- Verify vite dev server is running
- Check browser Network tab for 404 errors
- Ensure file names match CSV metadata exactly (case-sensitive on Linux)

### Fusion API returns empty results
- Verify metadata CSV exists at `FULL_FISHING_64_FINAL/metadata/metadata.csv`
- Check CSV has proper headers and data rows
- Try accessing API with no filters: `/api/inference/fusion`

### Kalman estimates look wrong
- Verify AIS data has valid COG and SOG values
- Check timestamp differences are reasonable (dt not > 1 hour)
- Confirm coordinate system is lat/lon (not projected coordinates)

### SAR patch URLs malformed
- Verify CSV contains `patch_rgb_vv` and `patch_rgb_vh` columns
- Check file paths don't have double backslashes or spaces
- Ensure patch PNG files exist in Patch_RGB directory

---

## Performance Considerations

- **Kalman State Registry**: Maintains in-memory state for each MMSI. For large fleets (10k+ vessels), consider implementing periodic cleanup.
- **CSV Parsing**: SAR metadata is parsed on first API request. Subsequent requests use cached data.
- **Image Serving**: PNG images are cached by browser (1-day cache header). For deployment, consider CDN.
- **Haversine Distance**: Calculated for each SAR-AIS pair. Acceptable for < 1000 detections.

---

## Future Enhancements

1. **SAR Markers on Map**: Add SAR detection markers with hover/click to detail panel
2. **Historical Tracking**: Store Kalman state changes for temporal analysis
3. **Machine Learning Suspicious Score**: Replace rule-based scoring with ML model
4. **Batch Kalman Processing**: Pre-compute Kalman estimates for all AIS data
5. **Patch Image Compression**: Cache thumbnail versions for faster loading
6. **Custom Fusion Rules**: Dashboard UI to configure thresholds and scoring weights

