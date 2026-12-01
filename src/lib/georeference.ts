import type {
  CameraIntrinsics,
  DetectedObject,
  DisasterMetadata,
  GeoreferencedDetection,
  NavicTelemetry,
  NormalizedBBox,
} from '../types/disaster.ts';

const WGS84_EARTH_RADIUS_METERS = 6378137;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface GroundProjectionResult {
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  groundDistanceMeters: number;
  positionalErrorMeters: number;
}

function getCategoryAltitudeOffset(category: DetectedObject['category']): number {
  switch (category) {
    case 'building':
      return 4.5;
    case 'person':
      return 3.2; // Rooftop or elevated refuge during inundation
    case 'vehicle':
      return 1.2;
    case 'flooded_zone':
    default:
      return 0.4;
  }
}

function resolveNavicCepMeters(telemetry: NavicTelemetry): number {
  const legacy = (telemetry as unknown as { gnssAccuracyMeters?: number }).gnssAccuracyMeters;
  const val =
    typeof telemetry.navicAccuracyMeters === 'number'
      ? telemetry.navicAccuracyMeters
      : typeof legacy === 'number'
        ? legacy
        : 1.6;
  return Math.max(0.5, val);
}

/**
 * Projects a normalized image point (nx, ny in [0, 1]) onto the ground plane
 * using pinhole camera intrinsics, 3-axis gimbal orientation, and ISRO NavIC L1/L5 telemetry.
 */
export function projectNormalizedPointToGround(
  nx: number,
  ny: number,
  telemetry: NavicTelemetry,
  camera: CameraIntrinsics,
  altitudeOffsetMeters = 0
): GroundProjectionResult {
  const clampedNx = Math.min(1, Math.max(0, nx));
  const clampedNy = Math.min(1, Math.max(0, ny));

  const u = clampedNx * camera.imageWidthPx;
  const v = clampedNy * camera.imageHeightPx;

  const cx = camera.imageWidthPx / 2;
  const cy = camera.imageHeightPx / 2;

  const fxPx = (camera.focalLengthMm / Math.max(0.1, camera.sensorWidthMm)) * camera.imageWidthPx;
  const fyPx = (camera.focalLengthMm / Math.max(0.1, camera.sensorHeightMm)) * camera.imageHeightPx;

  const xCam = (u - cx) / fxPx;
  const yCam = -(v - cy) / fyPx;
  const zCam = 1.0;

  const rollRad = telemetry.gimbalRollDeg * DEG_TO_RAD;
  const xRoll = xCam * Math.cos(rollRad) - yCam * Math.sin(rollRad);
  const yRoll = xCam * Math.sin(rollRad) + yCam * Math.cos(rollRad);
  const zRoll = zCam;

  const alpha = (telemetry.gimbalPitchDeg + 90) * DEG_TO_RAD;
  const eastLocal = xRoll;
  const northLocal = yRoll * Math.cos(alpha) + zRoll * Math.sin(alpha);
  const upLocal = yRoll * Math.sin(alpha) - zRoll * Math.cos(alpha);

  const headingRad = telemetry.headingDeg * DEG_TO_RAD;
  const east = eastLocal * Math.cos(headingRad) + northLocal * Math.sin(headingRad);
  const north = -eastLocal * Math.sin(headingRad) + northLocal * Math.cos(headingRad);
  const up = upLocal;

  const aglMeters = Math.max(5, telemetry.altitudeMeters - telemetry.groundElevationMeters);
  const downwardComponent = Math.max(0.12, -up);
  const maxSlantRange = aglMeters * 8;
  const rayScale = Math.min(maxSlantRange, aglMeters / downwardComponent);

  const dEast = east * rayScale;
  const dNorth = north * rayScale;
  const groundDistanceMeters = Math.hypot(dEast, dNorth);
  const slantRangeMeters = Math.hypot(groundDistanceMeters, aglMeters);

  const latRad = telemetry.latitude * DEG_TO_RAD;
  const dLatDeg = (dNorth / WGS84_EARTH_RADIUS_METERS) * RAD_TO_DEG;
  const dLonDeg =
    (dEast / (WGS84_EARTH_RADIUS_METERS * Math.max(0.1, Math.cos(latRad)))) * RAD_TO_DEG;

  // Error propagation: NavIC L1/L5 CEP + gimbal attitude uncertainty (~1.15 deg) + pixel GSD
  const attitudeSigmaRad = 1.15 * DEG_TO_RAD;
  const gsdMeters = slantRangeMeters / Math.max(1, fxPx);
  const attitudeError = slantRangeMeters * attitudeSigmaRad;
  const navicCep = resolveNavicCepMeters(telemetry);
  const positionalErrorMeters = Number(
    Math.hypot(navicCep, attitudeError, gsdMeters * 2).toFixed(2)
  );

  return {
    latitude: Number((telemetry.latitude + dLatDeg).toFixed(6)),
    longitude: Number((telemetry.longitude + dLonDeg).toFixed(6)),
    altitudeMeters: Number((telemetry.groundElevationMeters + altitudeOffsetMeters).toFixed(1)),
    groundDistanceMeters: Number(groundDistanceMeters.toFixed(1)),
    positionalErrorMeters,
  };
}

/**
 * Georeferences an array of detections ([ymin, xmin, ymax, xmax] in 0..1000) using NavIC telemetry.
 */
export function georeferenceDetections(
  detections: DetectedObject[],
  metadata: DisasterMetadata
): GeoreferencedDetection[] {
  return detections.map((det) => {
    const [ymin, xmin, ymax, xmax] = det.box_2d;
    const centerNx = (xmin + xmax) / 2 / 1000;
    const centerNy =
      det.category === 'flooded_zone'
        ? (ymin + ymax) / 2 / 1000
        : (ymin * 0.35 + ymax * 0.65) / 1000;

    const proj = projectNormalizedPointToGround(
      centerNx,
      centerNy,
      metadata.telemetry,
      metadata.camera,
      getCategoryAltitudeOffset(det.category)
    );

    return {
      ...det,
      latitude: proj.latitude,
      longitude: proj.longitude,
      altitudeMeters: proj.altitudeMeters,
      groundDistanceMeters: proj.groundDistanceMeters,
      positionalErrorMeters: proj.positionalErrorMeters,
    };
  });
}

/**
 * Computes the 4 ground-projected corner coordinates of the UAV camera field of view.
 */
export function computeCameraFootprint(metadata: DisasterMetadata): Array<[number, number]> {
  const corners: Array<[number, number]> = [
    [0.02, 0.15],
    [0.98, 0.15],
    [0.98, 0.98],
    [0.02, 0.98],
  ];
  return corners.map(([nx, ny]) => {
    const p = projectNormalizedPointToGround(nx, ny, metadata.telemetry, metadata.camera);
    return [p.latitude, p.longitude];
  });
}

/**
 * Calculates mean positional error in meters across NavIC-georeferenced detections.
 */
export function computeMeanPositionalError(
  detections: GeoreferencedDetection[],
  fallbackTelemetry?: NavicTelemetry
): number {
  if (detections.length === 0) {
    if (fallbackTelemetry) {
      return Number(Math.max(1.5, resolveNavicCepMeters(fallbackTelemetry) + 2.6).toFixed(1));
    }
    return 4.2;
  }
  const total = detections.reduce((acc, item) => acc + item.positionalErrorMeters, 0);
  return Number((total / detections.length).toFixed(1));
}

/**
 * Computes Haversine distance in kilometers between two WGS84 coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number(((WGS84_EARTH_RADIUS_METERS / 1000) * c).toFixed(2));
}

export interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  name: string;
  metadata: {
    missionName: string;
    sector: string;
    timestampIso: string;
    positioningSystem: string;
    navicFixMode: string;
    navicAccuracyMeters: number;
    meanPositionalErrorMeters: number;
    droneLatitude: number;
    droneLongitude: number;
    droneAltitudeMeters: number;
  };
  features: Array<{
    type: 'Feature';
    id: string;
    geometry: {
      type: 'Point';
      coordinates: [number, number, number];
    };
    properties: {
      id: string;
      category: string;
      label: string;
      confidence: number;
      severity: string;
      description: string;
      altitudeMeters: number;
      groundDistanceMeters: number;
      positionalErrorMeters: number;
      box_2d: NormalizedBBox;
    };
  }>;
}

/**
 * Exports NavIC-georeferenced detections as an RFC 7946 GeoJSON FeatureCollection.
 */
export function exportToGeoJSON(
  detections: GeoreferencedDetection[],
  metadata: DisasterMetadata
): GeoJSONFeatureCollection {
  const meanError = computeMeanPositionalError(detections, metadata.telemetry);

  return {
    type: 'FeatureCollection',
    name: `${metadata.missionName.replace(/\s+/g, '_')}_navic_detections`,
    metadata: {
      missionName: metadata.missionName,
      sector: metadata.sector,
      timestampIso: metadata.telemetry.timestampIso,
      positioningSystem: metadata.telemetry.navicConstellation || 'ISRO NavIC (IRNSS)',
      navicFixMode: metadata.telemetry.navicFixMode || 'NavIC L1/L5 Dual-Frequency',
      navicAccuracyMeters: resolveNavicCepMeters(metadata.telemetry),
      meanPositionalErrorMeters: meanError,
      droneLatitude: metadata.telemetry.latitude,
      droneLongitude: metadata.telemetry.longitude,
      droneAltitudeMeters: metadata.telemetry.altitudeMeters,
    },
    features: detections.map((det) => ({
      type: 'Feature',
      id: det.id,
      geometry: {
        type: 'Point',
        coordinates: [det.longitude, det.latitude, det.altitudeMeters],
      },
      properties: {
        id: det.id,
        category: det.category,
        label: det.label,
        confidence: det.confidence,
        severity: det.severity,
        description: det.description,
        altitudeMeters: det.altitudeMeters,
        groundDistanceMeters: det.groundDistanceMeters,
        positionalErrorMeters: det.positionalErrorMeters,
        box_2d: det.box_2d,
      },
    })),
  };
}

function escapeCsvField(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports NavIC-georeferenced detections as an RFC 4180 CSV string.
 */
export function exportToCSV(detections: GeoreferencedDetection[]): string {
  const headers = [
    'id',
    'category',
    'label',
    'confidence',
    'severity',
    'navic_latitude',
    'navic_longitude',
    'altitude_m',
    'ground_distance_m',
    'positional_error_m',
    'bbox_ymin',
    'bbox_xmin',
    'bbox_ymax',
    'bbox_xmax',
    'description',
  ];

  const rows = detections.map((det) => [
    escapeCsvField(det.id),
    escapeCsvField(det.category),
    escapeCsvField(det.label),
    escapeCsvField(det.confidence.toFixed(3)),
    escapeCsvField(det.severity),
    escapeCsvField(det.latitude.toFixed(6)),
    escapeCsvField(det.longitude.toFixed(6)),
    escapeCsvField(det.altitudeMeters.toFixed(1)),
    escapeCsvField(det.groundDistanceMeters.toFixed(1)),
    escapeCsvField(det.positionalErrorMeters.toFixed(2)),
    escapeCsvField(det.box_2d[0]),
    escapeCsvField(det.box_2d[1]),
    escapeCsvField(det.box_2d[2]),
    escapeCsvField(det.box_2d[3]),
    escapeCsvField(det.description),
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
