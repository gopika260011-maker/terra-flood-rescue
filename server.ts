import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildTirupatturFallbackPlan,
  SAMPLE_FLOOD_METADATA,
  SAMPLE_TIRUPATTUR_DETECTION_FALLBACK,
} from './src/data/sampleFloodData.ts';
import { georeferenceDetections } from './src/lib/georeference.ts';
import type { DisasterMetadata, GeoreferencedDetection } from './src/types/disaster.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const LITE_MODEL = 'gemini-3.1-flash-lite';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isQuotaError(error: unknown): boolean {
  const errObj = error as { status?: number; message?: string };
  return (
    errObj?.status === 429 ||
    (typeof errObj?.message === 'string' &&
      (errObj.message.includes('RESOURCE_EXHAUSTED') || errObj.message.includes('429')))
  );
}

async function generateWithFallbackModel(
  ai: GoogleGenAI,
  buildParams: (model: string, useThinking: boolean) => Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  try {
    return await ai.models.generateContent(buildParams(PRIMARY_MODEL, true));
  } catch (primaryErr) {
    if (isQuotaError(primaryErr)) {
      // Try lightweight model once if primary free-tier RPD quota is exhausted
      return await ai.models.generateContent(buildParams(LITE_MODEL, false));
    }
    throw primaryErr;
  }
}

function clampBox(box: unknown): [number, number, number, number] {
  if (!Array.isArray(box) || box.length !== 4) {
    return [100, 100, 300, 300];
  }
  const nums = box.map((val) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.min(1000, Math.max(0, Math.round(n)));
  });
  const ymin = Math.min(nums[0], nums[2]);
  const ymax = Math.max(nums[0] + 10, nums[2]);
  const xmin = Math.min(nums[1], nums[3]);
  const xmax = Math.max(nums[1] + 10, nums[3]);
  return [
    Math.min(990, ymin),
    Math.min(990, xmin),
    Math.min(1000, ymax),
    Math.min(1000, xmax),
  ];
}

interface RawDetection {
  id?: string;
  category?: string;
  label?: string;
  confidence?: number;
  severity?: string;
  description?: string;
  box_2d?: unknown;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', hasKey: Boolean(getGeminiClient()) });
  });

  app.post('/api/detect', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, metadataSummary } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        metadataSummary?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const safeMime =
        typeof mimeType === 'string' && ALLOWED_IMAGE_MIME_TYPES.has(mimeType)
          ? mimeType
          : 'image/jpeg';

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      if (cleanBase64.length > 18 * 1024 * 1024) {
        res.status(413).json({ error: 'Uploaded image exceeds 12MB binary limit.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.json({
          ...SAMPLE_TIRUPATTUR_DETECTION_FALLBACK,
          notice: 'Running localized Tirupattur baseline detection (configure GEMINI_API_KEY in Settings > Secrets for live vision inference).',
        });
        return;
      }

      const detectionPrompt = [
        'You are an aerial disaster reconnaissance computer vision system analyzing a UAV or satellite image over Tamil Nadu (Tirupattur District / Palar River basin).',
        metadataSummary ? `NavIC sensor context: ${metadataSummary}` : '',
        'Detect all clearly visible disaster-relevant objects across these four exact categories:',
        '1. "person" — stranded residents, rescuees on rooftops, pedestrians in hazard zones.',
        '2. "vehicle" — submerged, stranded, or emergency vehicles on flooded roads.',
        '3. "building" — flooded, structurally damaged, or threatened residential/commercial buildings.',
        '4. "flooded_zone" — distinct inundated street corridors, submerged yards, or standing floodwater basins.',
        'Return accurate tight bounding boxes in box_2d as [ymin, xmin, ymax, xmax] normalized to 0..1000.',
        'Include 6 to 12 high-signal detections covering all visible categories present in the frame.',
        'Assign severity ("critical", "high", "moderate", or "low") based on immediate threat to human life and inundation depth.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await generateWithFallbackModel(ai, (model, useThinking) => ({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: cleanBase64,
              },
            },
            { text: detectionPrompt },
          ],
        },
        config: {
          ...(useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sceneSummary: {
                type: Type.STRING,
                description: 'Concise 2-sentence operational summary of the disaster scene.',
              },
              waterLevelEstimate: {
                type: Type.STRING,
                description: 'Estimated floodwater depth range, e.g. "1.2m - 1.8m".',
              },
              detections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    category: {
                      type: Type.STRING,
                      description: 'Must be one of: person, vehicle, building, flooded_zone',
                    },
                    label: {
                      type: Type.STRING,
                      description: 'Short label, e.g. "Stranded Residents (Rooftop)"',
                    },
                    confidence: { type: Type.NUMBER },
                    severity: {
                      type: Type.STRING,
                      description: 'Must be one of: critical, high, moderate, low',
                    },
                    description: { type: Type.STRING },
                    box_2d: {
                      type: Type.ARRAY,
                      items: { type: Type.INTEGER },
                      description: 'Normalized [ymin, xmin, ymax, xmax] on 0..1000 scale.',
                    },
                  },
                  required: [
                    'id',
                    'category',
                    'label',
                    'confidence',
                    'severity',
                    'description',
                    'box_2d',
                  ],
                },
              },
            },
            required: ['sceneSummary', 'waterLevelEstimate', 'detections'],
          },
        },
      }));

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        sceneSummary?: string;
        waterLevelEstimate?: string;
        detections?: RawDetection[];
      };

      const validCategories = new Set(['person', 'vehicle', 'building', 'flooded_zone']);
      const validSeverities = new Set(['critical', 'high', 'moderate', 'low']);

      const normalizedDetections = (parsed.detections ?? []).map((det, idx) => {
        const category = validCategories.has(det.category ?? '')
          ? det.category!
          : 'building';
        const severity = validSeverities.has(det.severity ?? '')
          ? det.severity!
          : 'moderate';
        const confRaw = Number(det.confidence);
        const confidence = Number.isFinite(confRaw)
          ? Math.min(0.99, Math.max(0.4, confRaw))
          : 0.85;

        return {
          id:
            det.id && typeof det.id === 'string'
              ? det.id
              : `DET-${String(idx + 1).padStart(2, '0')}`,
          category,
          label: det.label || 'Detected Hazard',
          confidence: Number(confidence.toFixed(2)),
          severity,
          description: det.description || 'Identified in aerial UAV imagery.',
          box_2d: clampBox(det.box_2d),
        };
      });

      if (normalizedDetections.length === 0) {
        res.json(SAMPLE_TIRUPATTUR_DETECTION_FALLBACK);
        return;
      }

      res.json({
        sceneSummary:
          parsed.sceneSummary || SAMPLE_TIRUPATTUR_DETECTION_FALLBACK.sceneSummary,
        waterLevelEstimate: parsed.waterLevelEstimate || '1.2m - 1.8m',
        detections: normalizedDetections,
        sourceMode: 'gemini',
      });
    } catch (error) {
      const notice = isQuotaError(error)
        ? 'Gemini API free-tier quota reached; displaying localized Tirupattur baseline detection. Select a billing-enabled key in Settings > Secrets for higher quota.'
        : 'Using localized Tirupattur baseline detection due to an upstream API interruption.';
      res.json({
        ...SAMPLE_TIRUPATTUR_DETECTION_FALLBACK,
        notice,
      });
    }
  });

  app.post('/api/plan', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      sceneSummary?: string;
      waterLevelEstimate?: string;
      detections?: GeoreferencedDetection[];
      metadata?: DisasterMetadata;
      nearbyFacilities?: Array<Record<string, unknown>>;
    };

    const meta = body.metadata ?? SAMPLE_FLOOD_METADATA;
    const detections =
      Array.isArray(body.detections) && body.detections.length > 0
        ? body.detections
        : georeferenceDetections(SAMPLE_TIRUPATTUR_DETECTION_FALLBACK.detections, meta);

    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.json({
          ...buildTirupatturFallbackPlan(detections, meta),
          notice:
            'Running localized Tirupattur TNSDMA/NDRF baseline plan (configure GEMINI_API_KEY in Settings > Secrets for live Gemini planning).',
        });
        return;
      }

      const contextDigest = JSON.stringify({
        sceneSummary: body.sceneSummary ?? SAMPLE_TIRUPATTUR_DETECTION_FALLBACK.sceneSummary,
        waterLevelEstimate: body.waterLevelEstimate ?? '1.2m - 1.8m',
        mission: meta,
        detections: detections.slice(0, 16),
        nearbyFacilities: body.nearbyFacilities ?? [],
      });

      // Execute the 3-agent sequential reasoning pipeline in one structured call to minimize quota consumption
      const response = await generateWithFallbackModel(ai, (model, useThinking) => ({
        model,
        contents: `Execute a 3-agent sequential disaster response workflow for Tirupattur District, Tamil Nadu using this NavIC-georeferenced situational data:\n${contextDigest}`,
        config: {
          systemInstruction: [
            'Simulate a strict 3-agent sequential pipeline in order:',
            '1) Damage Analyst Agent (Stage 01 · Structural & Life-Safety Triage): evaluate trapped residents, submerged vehicles, and damaged buildings using exact detection IDs.',
            '2) Geospatial Risk Agent (Stage 02 · NavIC Spatial & Corridor Modeling): consume Stage 01 findings and evaluate Tirupattur Town, Palar River basin, NH-48 / Tirupattur-Vaniyambadi road closures, NavIC L1/L5 accuracy, and routes to Government District Headquarters Hospital Tirupattur, Tirupattur Town Relief Shelter, Vaniyambadi GH, and TNSDMA / NDRF Staging Point.',
            '3) Rescue Commander Agent (Stage 03 · TNSDMA / NDRF Tactical Dispatch): synthesize Stages 01 and 02 into 4 ranked prioritizedActions (Priority 1 through 4) with exact detection coordinates, resourceAllocation (NDRF swift-water boats, 108 ambulances, police diversion teams), and explainable reasoning.',
          ].join('\n'),
          ...(useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              commanderSummary: { type: Type.STRING },
              damageAnalystAgent: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  keyFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
                  reasoning: { type: Type.STRING },
                },
                required: ['summary', 'keyFindings', 'reasoning'],
              },
              geospatialRiskAgent: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  keyFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
                  reasoning: { type: Type.STRING },
                },
                required: ['summary', 'keyFindings', 'reasoning'],
              },
              rescueCommanderAgent: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  keyFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
                  reasoning: { type: Type.STRING },
                },
                required: ['summary', 'keyFindings', 'reasoning'],
              },
              prioritizedActions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    priority: { type: Type.INTEGER },
                    actionTitle: { type: Type.STRING },
                    targetObjectIds: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    coordinates: {
                      type: Type.OBJECT,
                      properties: {
                        latitude: { type: Type.NUMBER },
                        longitude: { type: Type.NUMBER },
                      },
                      required: ['latitude', 'longitude'],
                    },
                    urgency: {
                      type: Type.STRING,
                      description: 'Must be Immediate, High, or Standard',
                    },
                    assignedUnit: { type: Type.STRING },
                    estimatedEtaMinutes: { type: Type.INTEGER },
                    rationale: { type: Type.STRING },
                  },
                  required: [
                    'priority',
                    'actionTitle',
                    'targetObjectIds',
                    'coordinates',
                    'urgency',
                    'assignedUnit',
                    'estimatedEtaMinutes',
                    'rationale',
                  ],
                },
              },
              resourceAllocation: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    unitType: { type: Type.STRING },
                    quantity: { type: Type.INTEGER },
                    deploymentSector: { type: Type.STRING },
                    primaryObjective: { type: Type.STRING },
                  },
                  required: ['unitType', 'quantity', 'deploymentSector', 'primaryObjective'],
                },
              },
            },
            required: [
              'commanderSummary',
              'damageAnalystAgent',
              'geospatialRiskAgent',
              'rescueCommanderAgent',
              'prioritizedActions',
              'resourceAllocation',
            ],
          },
        },
      }));

      const payload = JSON.parse((response.text ?? '{}').trim()) as {
        commanderSummary?: string;
        damageAnalystAgent?: { summary: string; keyFindings: string[]; reasoning: string };
        geospatialRiskAgent?: { summary: string; keyFindings: string[]; reasoning: string };
        rescueCommanderAgent?: { summary: string; keyFindings: string[]; reasoning: string };
        prioritizedActions?: unknown[];
        resourceAllocation?: unknown[];
      };

      res.json({
        sourceMode: 'gemini',
        commanderSummary: payload.commanderSummary || '',
        agents: [
          {
            agentName: 'Damage Analyst Agent',
            role: 'Stage 01 · Structural & Life-Safety Triage',
            summary: payload.damageAnalystAgent?.summary ?? '',
            keyFindings: payload.damageAnalystAgent?.keyFindings ?? [],
            reasoning: payload.damageAnalystAgent?.reasoning ?? '',
          },
          {
            agentName: 'Geospatial Risk Agent',
            role: 'Stage 02 · NavIC Spatial & Corridor Modeling',
            summary: payload.geospatialRiskAgent?.summary ?? '',
            keyFindings: payload.geospatialRiskAgent?.keyFindings ?? [],
            reasoning: payload.geospatialRiskAgent?.reasoning ?? '',
          },
          {
            agentName: 'Rescue Commander Agent',
            role: 'Stage 03 · TNSDMA / NDRF Tactical Dispatch',
            summary: payload.rescueCommanderAgent?.summary ?? '',
            keyFindings: payload.rescueCommanderAgent?.keyFindings ?? [],
            reasoning: payload.rescueCommanderAgent?.reasoning ?? '',
          },
        ],
        prioritizedActions: payload.prioritizedActions ?? [],
        resourceAllocation: payload.resourceAllocation ?? [],
      });
    } catch (error) {
      const notice = isQuotaError(error)
        ? 'Gemini API free-tier quota reached; displaying localized Tirupattur TNSDMA/NDRF baseline plan. Select a billing-enabled key in Settings > Secrets for higher quota.'
        : 'Using localized Tirupattur TNSDMA/NDRF baseline plan due to an upstream API interruption.';
      res.json({
        ...buildTirupatturFallbackPlan(detections, meta),
        notice,
      });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      const status = (err as { status?: number })?.status || 500;
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(status).json({ error: message });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Disaster Assessment Server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp();
