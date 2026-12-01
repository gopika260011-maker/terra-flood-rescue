import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMeanPositionalError,
  exportToCSV,
  exportToGeoJSON,
  georeferenceDetections,
  projectNormalizedPointToGround,
} from '../src/lib/georeference.ts';
import type { DetectedObject, DisasterMetadata } from '../src/types/disaster.ts';

const TEST_METADATA: DisasterMetadata = {
  missionName: 'Unit Test Tirupattur Flood Sector',
  sector: 'Palar Basin Corridor',
  telemetry: {
    platformId: 'TNSDMA-UAV-TEST-01',
    timestampIso: '2026-11-30T12:00:00+05:30',
    navicConstellation: 'ISRO NavIC (IRNSS)',
    navicFixMode: 'NavIC L1/L5 Dual-Frequency Fix',
    navicSatellitesLocked: 7,
    latitude: 12.4962,
    longitude: 78.5629,
    altitudeMeters: 488,
    groundElevationMeters: 388, // AGL = 100m
    gimbalPitchDeg: -90, // Straight down nadir
    gimbalRollDeg: 0,
    headingDeg: 0, // Facing True North
    navicAccuracyMeters: 1.5,
  },
  camera: {
    sensorModel: 'Test Pinhole',
    focalLengthMm: 10,
    sensorWidthMm: 10,
    sensorHeightMm: 10,
    imageWidthPx: 1000,
    imageHeightPx: 1000,
  },
};

test('nadir image center projects directly onto drone NavIC lat/lon', () => {
  const result = projectNormalizedPointToGround(
    0.5,
    0.5,
    TEST_METADATA.telemetry,
    TEST_METADATA.camera,
    0
  );

  assert.equal(result.latitude, 12.4962);
  assert.equal(result.longitude, 78.5629);
  assert.equal(result.altitudeMeters, 388);
  assert.equal(result.groundDistanceMeters, 0);
  assert.ok(result.positionalErrorMeters > 0 && result.positionalErrorMeters <= 10);
});

test('nadir top-center pixel shifts North and bottom-center pixel shifts South', () => {
  const northPt = projectNormalizedPointToGround(
    0.5,
    0.2,
    TEST_METADATA.telemetry,
    TEST_METADATA.camera
  );
  const southPt = projectNormalizedPointToGround(
    0.5,
    0.8,
    TEST_METADATA.telemetry,
    TEST_METADATA.camera
  );

  assert.ok(northPt.latitude > TEST_METADATA.telemetry.latitude);
  assert.ok(southPt.latitude < TEST_METADATA.telemetry.latitude);
  assert.ok(Math.abs(northPt.longitude - TEST_METADATA.telemetry.longitude) < 1e-5);
});

test('oblique pitch (-58 deg) projects center point forward along heading', () => {
  const obliqueTelemetry = {
    ...TEST_METADATA.telemetry,
    gimbalPitchDeg: -58,
    headingDeg: 90, // Facing East
  };

  const result = projectNormalizedPointToGround(0.5, 0.5, obliqueTelemetry, TEST_METADATA.camera);

  assert.ok(result.longitude > obliqueTelemetry.longitude);
  assert.ok(result.groundDistanceMeters > 50);
});

test('georeferenceDetections and computeMeanPositionalError produce valid coordinates under target', () => {
  const detections: DetectedObject[] = [
    {
      id: 'DET-01',
      category: 'person',
      label: 'Stranded Rooftop Resident',
      confidence: 0.94,
      severity: 'critical',
      description: 'Resident waving on roof',
      box_2d: [400, 450, 500, 550],
    },
    {
      id: 'DET-02',
      category: 'vehicle',
      label: 'Submerged Sedan, Palar Road',
      confidence: 0.89,
      severity: 'high',
      description: 'Car partially underwater',
      box_2d: [600, 600, 720, 750],
    },
  ];

  const georef = georeferenceDetections(detections, TEST_METADATA);
  assert.equal(georef.length, 2);
  assert.equal(georef[0].altitudeMeters, 391.2); // 388m ground + 3.2m rooftop offset
  assert.equal(georef[1].altitudeMeters, 389.2); // 388m ground + 1.2m vehicle offset

  const meanError = computeMeanPositionalError(georef, TEST_METADATA.telemetry);
  assert.ok(meanError > 0 && meanError <= 10, `Expected meanError <= 10, got ${meanError}`);
});

test('exportToGeoJSON produces RFC 7946 FeatureCollection with NavIC metadata and [lon, lat, alt] coordinates', () => {
  const georef = georeferenceDetections(
    [
      {
        id: 'DET-01',
        category: 'building',
        label: 'Flooded House Tirupattur',
        confidence: 0.91,
        severity: 'high',
        description: 'Water up to porch level',
        box_2d: [300, 300, 500, 550],
      },
    ],
    TEST_METADATA
  );

  const geojson = exportToGeoJSON(georef, TEST_METADATA);
  assert.equal(geojson.type, 'FeatureCollection');
  assert.equal(geojson.metadata.positioningSystem, 'ISRO NavIC (IRNSS)');
  assert.equal(geojson.features.length, 1);

  const feature = geojson.features[0];
  assert.equal(feature.type, 'Feature');
  assert.equal(feature.geometry.type, 'Point');
  assert.equal(feature.geometry.coordinates.length, 3);
  assert.equal(feature.geometry.coordinates[0], georef[0].longitude);
  assert.equal(feature.geometry.coordinates[1], georef[0].latitude);
  assert.equal(feature.geometry.coordinates[2], georef[0].altitudeMeters);
  assert.equal(feature.properties.id, 'DET-01');
  assert.equal(feature.properties.category, 'building');
});

test('exportToCSV produces properly escaped CSV rows with NavIC headers', () => {
  const georef = georeferenceDetections(
    [
      {
        id: 'DET-02',
        category: 'vehicle',
        label: 'Delivery Van, Submerged',
        confidence: 0.88,
        severity: 'high',
        description: 'Van stalled near "Vaniyambadi" bridge',
        box_2d: [500, 650, 620, 760],
      },
    ],
    TEST_METADATA
  );

  const csv = exportToCSV(georef);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('id,category,label,confidence,severity,navic_latitude,navic_longitude'));
  assert.ok(lines[1].includes('"Delivery Van, Submerged"'));
  assert.ok(lines[1].includes('"Van stalled near ""Vaniyambadi"" bridge"'));
});
