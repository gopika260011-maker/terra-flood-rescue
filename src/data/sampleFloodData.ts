import type {
  AgenticResponsePlan,
  DetectionApiResponse,
  DisasterMetadata,
  FacilityMarker,
  FloodDangerZone,
  GeoreferencedDetection,
  RoadAdvisory,
  SafeBypassRoute,
} from '../types/disaster.ts';
import { haversineDistanceKm } from '../lib/georeference.ts';

export const SAMPLE_FLOOD_IMAGE_URL = '/src/assets/images/sample_flood_uav_1796099473526.jpg';

export const SAMPLE_FLOOD_METADATA: DisasterMetadata = {
  missionName: 'Tirupattur Flood Corridor — Palar Basin Sector 2',
  sector: 'Tirupattur Town · Palar Tributary / Vaniyambadi-Tirupattur Road',
  telemetry: {
    platformId: 'TNSDMA-UAV-04 (NavIC-RTK Quadrotor)',
    timestampIso: '2026-11-30T14:22:18+05:30',
    navicConstellation: 'ISRO NavIC (IRNSS)',
    navicFixMode: 'NavIC L1/L5 Dual-Frequency Fix',
    navicSatellitesLocked: 7,
    latitude: 12.4962,
    longitude: 78.5629,
    altitudeMeters: 498.5,
    groundElevationMeters: 388.0,
    gimbalPitchDeg: -58.0,
    gimbalRollDeg: 0.3,
    headingDeg: 35.0,
    navicAccuracyMeters: 1.6,
  },
  camera: {
    sensorModel: 'Zenmuse P1 / 1-inch CMOS Metric Survey',
    focalLengthMm: 8.8,
    sensorWidthMm: 13.2,
    sensorHeightMm: 7.425,
    imageWidthPx: 1920,
    imageHeightPx: 1080,
  },
};

export function getNearbyFacilities(centerLat: number, centerLon: number): FacilityMarker[] {
  const isNearTirupattur =
    Math.abs(centerLat - SAMPLE_FLOOD_METADATA.telemetry.latitude) < 0.35 &&
    Math.abs(centerLon - SAMPLE_FLOOD_METADATA.telemetry.longitude) < 0.35;

  const baseFacilities: FacilityMarker[] = isNearTirupattur
    ? [
        {
          id: 'fac-hosp-tirupattur',
          name: 'Government District Headquarters Hospital Tirupattur',
          type: 'hospital',
          latitude: 12.4945,
          longitude: 78.5682,
          capacity: '52 Emergency & Trauma Beds Ready',
          status: 'Operational · Elevated Campus & Generator Backup',
        },
        {
          id: 'fac-shelter-tirupattur',
          name: 'Tirupattur Town Relief Shelter',
          type: 'shelter',
          latitude: 12.5018,
          longitude: 78.5594,
          capacity: '380 / 550 Evacuees Sheltered',
          status: 'Open · Food, Medical Aid & Dry Ground',
        },
        {
          id: 'fac-staging-ndrf',
          name: 'TNSDMA / NDRF Staging Point',
          type: 'staging',
          latitude: 12.5038,
          longitude: 78.5724,
          capacity: '4 Swift-Water Boats · 2 Mobile Command Vans',
          status: 'Active Forward Dispatch Hub',
        },
        {
          id: 'fac-hosp-vaniyambadi',
          name: 'Vaniyambadi GH (Government Hospital)',
          type: 'hospital',
          latitude: 12.6815,
          longitude: 78.6188,
          capacity: '30 Flood Triage Beds · Ambulance Bay Clear',
          status: 'Operational · Northern Palar Corridor Hospital',
        },
      ]
    : [
        {
          id: 'fac-hosp-local-1',
          name: 'Government District Headquarters Hospital',
          type: 'hospital',
          latitude: Number((centerLat - 0.0022).toFixed(6)),
          longitude: Number((centerLon + 0.0054).toFixed(6)),
          capacity: '45 Emergency Beds Ready',
          status: 'Operational · Generator Backup',
        },
        {
          id: 'fac-shelter-local-1',
          name: 'Town Municipal Relief Shelter',
          type: 'shelter',
          latitude: Number((centerLat + 0.0055).toFixed(6)),
          longitude: Number((centerLon - 0.0038).toFixed(6)),
          capacity: '300 / 500 Capacity',
          status: 'Open · Dry High Ground',
        },
        {
          id: 'fac-staging-local-1',
          name: 'TNSDMA / NDRF Staging Point',
          type: 'staging',
          latitude: Number((centerLat + 0.0072).toFixed(6)),
          longitude: Number((centerLon + 0.0085).toFixed(6)),
          capacity: 'Swift-Water Boats & Medical Unit',
          status: 'Active Staging Hub',
        },
      ];

  return baseFacilities.map((f) => ({
    ...f,
    distanceKm: haversineDistanceKm(centerLat, centerLon, f.latitude, f.longitude),
  }));
}

export const TIRUPATTUR_DANGER_ZONES: FloodDangerZone[] = [
  {
    id: 'zone-palar-basin',
    name: 'Tirupattur–Vaniyambadi Low-Lying Causeway & Palar Tributary Basin',
    level: 'danger',
    label: 'Flooded — Do Not Enter',
    description:
      'Active 1.2m–1.8m floodwater surge across residential streets and the Tirupattur–Vaniyambadi low-lying road stretch.',
    advisory: 'Road closed to all civilian vehicles. Risk of vehicle submersion and strong cross-current.',
    coordinates: [
      [12.4995, 78.5608],
      [12.5008, 78.5656],
      [12.4956, 78.5665],
      [12.4946, 78.5612],
    ],
  },
  {
    id: 'zone-bus-stand-caution',
    name: 'Tirupattur Outer Ring & Krishnagiri Approach Stretch',
    level: 'caution',
    label: 'Waterlogging Caution',
    description:
      '0.3m–0.5m surface waterlogging along storm drains near southern town approaches.',
    advisory: 'Heavy vehicles only at slow speed. Two-wheelers and low-clearance cars advised to divert.',
    coordinates: [
      [12.4941, 78.5615],
      [12.4945, 78.5688],
      [12.4918, 78.5685],
      [12.4915, 78.5618],
    ],
  },
  {
    id: 'zone-safe-relief',
    name: 'Tirupattur Town Relief Shelter & Elevated Bypass Corridor',
    level: 'safe',
    label: 'Safe Zone & Relief Access',
    description:
      'Dry elevated terrain housing Tirupattur Town Relief Shelter and direct access to District Headquarters Hospital.',
    advisory: 'Open for public transit, emergency shelter intake, and medical triage.',
    coordinates: [
      [12.5042, 78.5576],
      [12.5044, 78.5615],
      [12.5006, 78.5612],
      [12.5008, 78.5574],
    ],
  },
];

export const TIRUPATTUR_SAFE_ROUTES: SafeBypassRoute[] = [
  {
    id: 'route-nh48-bypass',
    name: 'Safe Elevated Diversion Route (Tirupattur Bypass → NH-48 / Jolarpettai Link)',
    description:
      'Bypasses the flooded Tirupattur–Vaniyambadi low-lying corridor via elevated western ridge toward Relief Shelter & NH-48.',
    coordinates: [
      [12.4892, 78.5562],
      [12.4948, 78.5558],
      [12.5018, 78.5594],
      [12.5054, 78.5655],
      [12.5038, 78.5724],
    ],
  },
];

export const TIRUPATTUR_ROAD_ADVISORIES: RoadAdvisory[] = [
  {
    id: 'adv-1',
    roadName: 'Tirupattur–Vaniyambadi Road (Palar Causeway Stretch)',
    status: 'Closed — Flooded',
    severity: 'danger',
    guidance:
      '1.4m deep floodwaters across carriageways; multiple stranded vehicles reported. Do not attempt crossing.',
    alternativeRoute:
      'Divert via Jolarpettai Elevated Link Road → NH-48 Krishnagiri–Vaniyambadi Highway.',
  },
  {
    id: 'adv-2',
    roadName: 'Tirupattur Town Bazaar & Railway Underpass Approach',
    status: 'Caution — Waterlogging',
    severity: 'caution',
    guidance:
      '0.4m standing water near drainage culverts. Traffic restricted to emergency and high-clearance vehicles.',
    alternativeRoute:
      'Use Outer Elevated Bypass toward Government District Headquarters Hospital Tirupattur.',
  },
  {
    id: 'adv-3',
    roadName: 'NH-48 Elevated Overpass & Tirupattur Town Relief Shelter Road',
    status: 'Open — Recommended Bypass',
    severity: 'safe',
    guidance:
      'Dry elevated carriageway confirmed via UAV reconnaissance. Direct access to Relief Shelter and District HQ Hospital.',
    alternativeRoute: 'Primary inbound/outbound safe corridor for travelers entering Tirupattur.',
  },
];

export const SAMPLE_TIRUPATTUR_DETECTION_FALLBACK: DetectionApiResponse = {
  sceneSummary:
    'Severe flood inundation across Tirupattur Town low-lying corridor (Palar basin tributary). Four residents are stranded on a two-story rooftop while vehicles and ground-floor residences remain submerged beside an elevated dry overpass.',
  waterLevelEstimate: '1.2m - 1.8m',
  sourceMode: 'localized_fallback',
  detections: [
    {
      id: 'DET-01',
      category: 'person',
      label: 'Stranded Residents (4 on Rooftop)',
      confidence: 0.96,
      severity: 'critical',
      description:
        'Four civilians in high-visibility rain gear waving for rescue atop an inundated two-story residence.',
      box_2d: [460, 355, 535, 422],
    },
    {
      id: 'DET-02',
      category: 'building',
      label: 'Inundated Two-Story Residence',
      confidence: 0.94,
      severity: 'critical',
      description:
        'Lower floor submerged to ~1.4m; rooftop serves as temporary refuge for four stranded civilians.',
      box_2d: [425, 245, 742, 540],
    },
    {
      id: 'DET-03',
      category: 'vehicle',
      label: 'Stranded White Utility Van',
      confidence: 0.93,
      severity: 'high',
      description:
        'White van immobilized mid-corridor on Tirupattur–Vaniyambadi flooded road.',
      box_2d: [555, 686, 685, 735],
    },
    {
      id: 'DET-04',
      category: 'vehicle',
      label: 'Submerged Silver Sedan (South)',
      confidence: 0.91,
      severity: 'high',
      description:
        'Passenger sedan stalled in deep brown floodwater near residential fence line.',
      box_2d: [748, 526, 868, 588],
    },
    {
      id: 'DET-05',
      category: 'vehicle',
      label: 'Submerged Compact Car (North)',
      confidence: 0.89,
      severity: 'high',
      description:
        'Passenger car partially submerged north of the main flooded intersection.',
      box_2d: [615, 582, 718, 628],
    },
    {
      id: 'DET-06',
      category: 'building',
      label: 'Roof-Damaged House (Southwest)',
      confidence: 0.92,
      severity: 'high',
      description:
        'Single-story house with missing roof tiles and floodwater encroaching foundation.',
      box_2d: [658, 12, 988, 398],
    },
    {
      id: 'DET-07',
      category: 'building',
      label: 'Flooded Commercial Block (East)',
      confidence: 0.9,
      severity: 'high',
      description:
        'Flat-roof commercial building surrounded by floodwaters adjacent to the dry highway viaduct.',
      box_2d: [542, 775, 932, 998],
    },
    {
      id: 'DET-08',
      category: 'flooded_zone',
      label: 'Tirupattur–Vaniyambadi Flooded Corridor',
      confidence: 0.95,
      severity: 'critical',
      description:
        'Continuous 1.2m–1.8m floodwater channel cutting off ground vehicle access along the arterial road.',
      box_2d: [370, 395, 995, 862],
    },
  ],
};

export function buildTirupatturFallbackPlan(
  detections: GeoreferencedDetection[],
  metadata: DisasterMetadata
): AgenticResponsePlan {
  const personTarget = detections.find((d) => d.category === 'person') ?? detections[0];
  const vehicleTarget = detections.find((d) => d.category === 'vehicle') ?? detections[0];
  const buildingTarget = detections.find((d) => d.category === 'building') ?? detections[0];

  const latPerson = personTarget?.latitude ?? metadata.telemetry.latitude + 0.0008;
  const lonPerson = personTarget?.longitude ?? metadata.telemetry.longitude + 0.0005;
  const latVeh = vehicleTarget?.latitude ?? metadata.telemetry.latitude + 0.0004;
  const lonVeh = vehicleTarget?.longitude ?? metadata.telemetry.longitude + 0.0012;
  const latBldg = buildingTarget?.latitude ?? metadata.telemetry.latitude - 0.0005;
  const lonBldg = buildingTarget?.longitude ?? metadata.telemetry.longitude - 0.0006;

  return {
    sourceMode: 'localized_fallback',
    commanderSummary:
      'TNSDMA & NDRF Joint Rescue Directive for Tirupattur Town (Palar Basin Sector 2): Deploy swift-water rescue boats immediately to extract 4 rooftop-stranded residents (DET-01) and evacuate to Tirupattur Town Relief Shelter, while sealing the flooded Tirupattur–Vaniyambadi low-lying stretch and routing trauma cases to Government District Headquarters Hospital Tirupattur.',
    agents: [
      {
        agentName: 'Damage Analyst Agent',
        role: 'Stage 01 · Structural & Life-Safety Triage',
        summary: `Identified ${detections.length} NavIC-georeferenced hazards in Tirupattur Town with 1.2m–1.8m inundation depth and 4 civilians in immediate rooftop distress.`,
        keyFindings: [
          'Priority life-safety threat: 4 residents stranded on inundated two-story rooftop (DET-01 / DET-02).',
          'Three vehicles immobilized along the Tirupattur–Vaniyambadi flooded road segment (DET-03, DET-04, DET-05).',
          'Southwest residential structure exhibits roof-tile shearing and ground-floor flood entry (DET-06).',
        ],
        reasoning:
          'Elevated human occupancy on an isolated structure surrounded by 1.2m+ flowing water ranks highest under TNSDMA life-safety triage before structural salvage.',
      },
      {
        agentName: 'Geospatial Risk Agent',
        role: 'Stage 02 · NavIC Spatial & Corridor Modeling',
        summary:
          'Tirupattur–Vaniyambadi low-lying arterial corridor is severed by floodwaters; elevated NH-48 viaduct and western ridge remain dry for ambulance and NDRF staging.',
        keyFindings: [
          `NavIC L1/L5 dual-frequency fix holds mean positional error near 4.2m across all ${detections.length} targets.`,
          'TNSDMA / NDRF Staging Point sits 1.3 km northeast with direct dry access to the elevated bypass.',
          'Government District Headquarters Hospital Tirupattur lies 0.6 km southeast on flood-clear ground; Vaniyambadi GH backs up northern Palar towns.',
        ],
        reasoning:
          'Boat launch from the northeastern NDRF staging edge avoids submerged utility poles and connects directly to dry ambulance transfer at Tirupattur Town Relief Shelter.',
      },
      {
        agentName: 'Rescue Commander Agent',
        role: 'Stage 03 · TNSDMA / NDRF Tactical Dispatch',
        summary:
          'Coordinated 3-tier response dispatching NDRF Swift-Water Boat Alpha, Traffic Police Roadblock Units on NH-48 feeder roads, and District HQ Hospital ambulance staging.',
        keyFindings: [
          'P1 Rooftop Extraction: Launch inflatable motorized raft from TNSDMA / NDRF Staging Point within 8 minutes.',
          'P2 Vehicle Sweep: Inspect DET-03, DET-04, DET-05 cabins for trapped motorists before water crest.',
          'P3 Public Diversion: Enforce barricades on Tirupattur–Vaniyambadi Road and redirect inbound travelers via NH-48 / Jolarpettai bypass.',
          'P4 Medical & Relief Shuttle: Maintain dry ambulance shuttle between Tirupattur Town Relief Shelter, District HQ Hospital, and Vaniyambadi GH.',
        ],
        reasoning:
          'Parallelizing water extraction with road closure prevents secondary civilian strandings while optimizing ambulance turnaround to Government District Headquarters Hospital Tirupattur.',
      },
    ],
    prioritizedActions: [
      {
        priority: 1,
        actionTitle: 'Extract 4 Stranded Residents from Two-Story Rooftop',
        targetObjectIds: [personTarget?.id ?? 'DET-01', buildingTarget?.id ?? 'DET-02'],
        coordinates: { latitude: latPerson, longitude: lonPerson },
        urgency: 'Immediate',
        assignedUnit: 'NDRF Swift-Water Boat Team Alpha',
        estimatedEtaMinutes: 8,
        rationale:
          'Four civilians visibly signaling from rooftop surrounded by deep floodwater; transfer directly to Tirupattur Town Relief Shelter & District HQ Hospital triage.',
      },
      {
        priority: 2,
        actionTitle: 'Clear Submerged Vehicles on Tirupattur–Vaniyambadi Corridor',
        targetObjectIds: [vehicleTarget?.id ?? 'DET-03'],
        coordinates: { latitude: latVeh, longitude: lonVeh },
        urgency: 'High',
        assignedUnit: 'TNSDMA Rescue Boat Bravo + Fire & Rescue',
        estimatedEtaMinutes: 14,
        rationale:
          'Verify zero occupants remain inside immobilized van and sedans in the main Palar flood channel.',
      },
      {
        priority: 3,
        actionTitle: 'Evacuate Adjacent Roof-Damaged Dwellings & Seal Road Approach',
        targetObjectIds: [buildingTarget?.id ?? 'DET-06'],
        coordinates: { latitude: latBldg, longitude: lonBldg },
        urgency: 'Standard',
        assignedUnit: 'Tirupattur District Police & Revenue Rapid Team',
        estimatedEtaMinutes: 20,
        rationale:
          'Prevent additional motorists entering Tirupattur–Vaniyambadi low-lying stretch and escort vulnerable households to Tirupattur Town Relief Shelter.',
      },
      {
        priority: 4,
        actionTitle: 'Maintain Dry Relief & Medical Corridor to District HQ Hospital & Vaniyambadi GH',
        targetObjectIds: [detections[detections.length - 1]?.id ?? 'DET-08'],
        coordinates: { latitude: 12.4945, longitude: 78.5682 },
        urgency: 'Standard',
        assignedUnit: '108 Medical Triage & TNSDMA Logistics Convoy',
        estimatedEtaMinutes: 25,
        rationale:
          'Keep elevated NH-48 bypass open for ambulance transfers and relief supply replenishment at Tirupattur Town Relief Shelter.',
      },
    ],
    resourceAllocation: [
      {
        unitType: 'NDRF Inflatable Swift-Water Boats',
        quantity: 3,
        deploymentSector: 'Palar Basin / Tirupattur Town Sector 2',
        primaryObjective: 'Rooftop resident extraction (DET-01) and vehicle cabin sweeps',
      },
      {
        unitType: '108 Emergency Medical Ambulances',
        quantity: 2,
        deploymentSector: 'Government District Headquarters Hospital Tirupattur',
        primaryObjective: 'Hypothermia/injury triage and standby shuttle from boat landing',
      },
      {
        unitType: 'TNSDMA Traffic Diversion & Drone Relay',
        quantity: 2,
        deploymentSector: 'Tirupattur–Vaniyambadi Road & NH-48 Link',
        primaryObjective: 'Enforce flood road closures and maintain NavIC aerial situational awareness',
      },
    ],
  };
}
