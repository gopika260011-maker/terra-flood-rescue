export type AppMode = 'command' | 'public';

export type ObjectCategory = 'person' | 'vehicle' | 'building' | 'flooded_zone';

export type SeverityLevel = 'critical' | 'high' | 'moderate' | 'low';

export interface NavicTelemetry {
  platformId: string;
  timestampIso: string;
  navicConstellation: string;
  navicFixMode: string;
  navicSatellitesLocked: number;
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  groundElevationMeters: number;
  gimbalPitchDeg: number;
  gimbalRollDeg: number;
  headingDeg: number;
  navicAccuracyMeters: number;
}

export interface CameraIntrinsics {
  sensorModel: string;
  focalLengthMm: number;
  sensorWidthMm: number;
  sensorHeightMm: number;
  imageWidthPx: number;
  imageHeightPx: number;
}

export interface DisasterMetadata {
  missionName: string;
  sector: string;
  telemetry: NavicTelemetry;
  camera: CameraIntrinsics;
}

/** Normalized bounding box in 0..1000 image coordinates: [ymin, xmin, ymax, xmax] */
export type NormalizedBBox = [number, number, number, number];

export interface DetectedObject {
  id: string;
  category: ObjectCategory;
  label: string;
  confidence: number;
  severity: SeverityLevel;
  description: string;
  box_2d: NormalizedBBox;
}

export interface GeoreferencedDetection extends DetectedObject {
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  groundDistanceMeters: number;
  positionalErrorMeters: number;
}

export interface FacilityMarker {
  id: string;
  name: string;
  type: 'hospital' | 'shelter' | 'staging';
  latitude: number;
  longitude: number;
  capacity: string;
  status: string;
  distanceKm?: number;
}

export interface FloodDangerZone {
  id: string;
  name: string;
  level: 'danger' | 'caution' | 'safe';
  label: string;
  description: string;
  advisory: string;
  coordinates: Array<[number, number]>;
}

export interface SafeBypassRoute {
  id: string;
  name: string;
  description: string;
  coordinates: Array<[number, number]>;
}

export interface RoadAdvisory {
  id: string;
  roadName: string;
  status: 'Closed — Flooded' | 'Caution — Waterlogging' | 'Open — Recommended Bypass';
  severity: 'danger' | 'caution' | 'safe';
  guidance: string;
  alternativeRoute: string;
}

export interface AgentStageOutput {
  agentName: string;
  role: string;
  summary: string;
  keyFindings: string[];
  reasoning: string;
}

export interface RescueAction {
  priority: number;
  actionTitle: string;
  targetObjectIds: string[];
  coordinates: {
    latitude: number;
    longitude: number;
  };
  urgency: 'Immediate' | 'High' | 'Standard';
  assignedUnit: string;
  estimatedEtaMinutes: number;
  rationale: string;
}

export interface ResourceAllocation {
  unitType: string;
  quantity: number;
  deploymentSector: string;
  primaryObjective: string;
}

export interface AgenticResponsePlan {
  commanderSummary: string;
  agents: AgentStageOutput[];
  prioritizedActions: RescueAction[];
  resourceAllocation: ResourceAllocation[];
  sourceMode?: 'gemini' | 'localized_fallback';
  notice?: string;
}

export interface DetectionApiResponse {
  sceneSummary: string;
  waterLevelEstimate: string;
  detections: DetectedObject[];
  sourceMode?: 'gemini' | 'localized_fallback';
  notice?: string;
}
