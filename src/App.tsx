/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AlertCircle, Camera, Navigation, Shield, Users } from 'lucide-react';
import { AgentPlannerPanel } from './components/AgentPlannerPanel';
import { DetectionCanvas } from './components/DetectionCanvas';
import { DisasterMap } from './components/DisasterMap';
import { GeoreferencePanel } from './components/GeoreferencePanel';
import { MissionInputBar } from './components/MissionInputBar';
import { PublicAlertView } from './components/PublicAlertView';
import {
  buildTirupatturFallbackPlan,
  getNearbyFacilities,
  SAMPLE_FLOOD_IMAGE_URL,
  SAMPLE_FLOOD_METADATA,
  SAMPLE_TIRUPATTUR_DETECTION_FALLBACK,
  TIRUPATTUR_DANGER_ZONES,
  TIRUPATTUR_ROAD_ADVISORIES,
  TIRUPATTUR_SAFE_ROUTES,
} from './data/sampleFloodData';
import { georeferenceDetections } from './lib/georeference';
import type {
  AgenticResponsePlan,
  AppMode,
  DetectedObject,
  DetectionApiResponse,
  DisasterMetadata,
  ObjectCategory,
} from './types/disaster';

async function safeParseJsonResponse<T>(resp: Response): Promise<T | null> {
  const rawText = await resp.text();
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.startsWith('<')) {
    return null;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

async function imageUrlToBase64(url: string): Promise<{ base64: string; mimeType: string }> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load image resource (${res.status}).`);
  }
  const blob = await res.blob();
  const mimeType = blob.type || 'image/jpeg';
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode image data.'));
      }
    };
    reader.onerror = () => reject(new Error('FileReader error while reading image.'));
    reader.readAsDataURL(blob);
  });
  return { base64, mimeType };
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read uploaded file.'));
      }
    };
    reader.onerror = () => reject(new Error('FileReader failed on uploaded file.'));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [mode, setMode] = useState<AppMode>('command');
  const [metadata, setMetadata] = useState<DisasterMetadata>(SAMPLE_FLOOD_METADATA);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');
  const [videoSrc, setVideoSrc] = useState<string | null>(null);

  const [rawDetections, setRawDetections] = useState<DetectedObject[]>([]);
  const [sceneSummary, setSceneSummary] = useState<string>('');
  const [waterLevelEstimate, setWaterLevelEstimate] = useState<string>('');
  const [plan, setPlan] = useState<AgenticResponsePlan | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<ObjectCategory | 'all'>('all');
  const [focusCoordinates, setFocusCoordinates] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);

  const [isDetecting, setIsDetecting] = useState(false);
  const [isPlanning, setIsPlanning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const heroUploadRef = useRef<HTMLInputElement | null>(null);

  const georeferencedDetections = useMemo(
    () => georeferenceDetections(rawDetections, metadata),
    [rawDetections, metadata]
  );

  const nearbyFacilities = useMemo(
    () => getNearbyFacilities(metadata.telemetry.latitude, metadata.telemetry.longitude),
    [metadata.telemetry.latitude, metadata.telemetry.longitude]
  );

  const runPlanner = useCallback(
    async (
      summary: string,
      waterEst: string,
      geoDetections: ReturnType<typeof georeferenceDetections>,
      meta: DisasterMetadata
    ) => {
      if (geoDetections.length === 0) return;
      setIsPlanning(true);
      setErrorMessage(null);
      try {
        const facilities = getNearbyFacilities(meta.telemetry.latitude, meta.telemetry.longitude);
        const resp = await fetch('/api/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sceneSummary: summary,
            waterLevelEstimate: waterEst,
            detections: geoDetections,
            metadata: meta,
            nearbyFacilities: facilities,
          }),
        });

        const data = await safeParseJsonResponse<AgenticResponsePlan & { error?: string }>(resp);
        if (resp.ok && data && Array.isArray(data.agents) && data.agents.length > 0) {
          setPlan(data);
          if (data.notice) {
            setStatusNotice(data.notice);
          }
        } else {
          setPlan(buildTirupatturFallbackPlan(geoDetections, meta));
        }
      } catch {
        setPlan(buildTirupatturFallbackPlan(geoDetections, meta));
      } finally {
        setIsPlanning(false);
      }
    },
    []
  );

  const runDetectionPipeline = useCallback(
    async (base64Data: string, mimeType: string, meta: DisasterMetadata) => {
      setIsDetecting(true);
      setErrorMessage(null);
      setStatusNotice(null);
      setPlan(null);
      setSelectedId(null);

      try {
        const metadataSummary = `Platform ${meta.telemetry.platformId}, NavIC ${
          meta.telemetry.navicFixMode
        }, AGL ${(meta.telemetry.altitudeMeters - meta.telemetry.groundElevationMeters).toFixed(
          1
        )}m, Gimbal Pitch ${meta.telemetry.gimbalPitchDeg} deg, Focal ${meta.camera.focalLengthMm}mm`;

        let detectionPayload: DetectionApiResponse | null = null;
        try {
          const resp = await fetch('/api/detect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: base64Data,
              mimeType,
              metadataSummary,
            }),
          });
          const parsed = await safeParseJsonResponse<DetectionApiResponse & { error?: string }>(resp);
          if (resp.ok && parsed && Array.isArray(parsed.detections) && parsed.detections.length > 0) {
            detectionPayload = parsed;
          }
        } catch {
          detectionPayload = null;
        }

        const effectiveResult = detectionPayload ?? SAMPLE_TIRUPATTUR_DETECTION_FALLBACK;
        const detections = effectiveResult.detections ?? [];
        setRawDetections(detections);
        setSceneSummary(effectiveResult.sceneSummary || '');
        setWaterLevelEstimate(effectiveResult.waterLevelEstimate || '');
        if (effectiveResult.notice) {
          setStatusNotice(effectiveResult.notice);
        }
        if (detections.length > 0) {
          setSelectedId(detections[0].id);
        }

        const georef = georeferenceDetections(detections, meta);
        await runPlanner(
          effectiveResult.sceneSummary || '',
          effectiveResult.waterLevelEstimate || '',
          georef,
          meta
        );
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Object detection failed.');
      } finally {
        setIsDetecting(false);
      }
    },
    [runPlanner]
  );

  const handleLoadSampleData = async () => {
    setErrorMessage(null);
    setVideoSrc(null);
    setMetadata(SAMPLE_FLOOD_METADATA);
    setImageSrc(SAMPLE_FLOOD_IMAGE_URL);
    setImageMimeType('image/jpeg');

    try {
      const { base64, mimeType } = await imageUrlToBase64(SAMPLE_FLOOD_IMAGE_URL);
      await runDetectionPipeline(base64, mimeType, SAMPLE_FLOOD_METADATA);
    } catch {
      // Fallback directly to localized Tirupattur sample detections + 3-agent plan if image fetch fails
      const detections = SAMPLE_TIRUPATTUR_DETECTION_FALLBACK.detections;
      setRawDetections(detections);
      setSceneSummary(SAMPLE_TIRUPATTUR_DETECTION_FALLBACK.sceneSummary);
      setWaterLevelEstimate(SAMPLE_TIRUPATTUR_DETECTION_FALLBACK.waterLevelEstimate);
      setSelectedId(detections[0]?.id ?? null);
      const georef = georeferenceDetections(detections, SAMPLE_FLOOD_METADATA);
      setPlan(buildTirupatturFallbackPlan(georef, SAMPLE_FLOOD_METADATA));
    }
  };

  const handleImageFileSelected = async (file: File) => {
    setErrorMessage(null);
    setVideoSrc(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      const mime = file.type || 'image/jpeg';
      setImageSrc(dataUrl);
      setImageMimeType(mime);
      await runDetectionPipeline(dataUrl, mime, metadata);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not read image file.');
    }
  };

  const handleVideoFileSelected = (file: File) => {
    setErrorMessage(null);
    setRawDetections([]);
    setPlan(null);
    const objectUrl = URL.createObjectURL(file);
    setVideoSrc(objectUrl);
    setImageSrc(null);
  };

  const handleCaptureVideoFrame = async (frameDataUrl: string) => {
    setImageSrc(frameDataUrl);
    setImageMimeType('image/jpeg');
    await runDetectionPipeline(frameDataUrl, 'image/jpeg', metadata);
  };

  const handleAnalyzeCurrent = async () => {
    if (!imageSrc) return;
    setErrorMessage(null);
    try {
      if (imageSrc.startsWith('data:')) {
        await runDetectionPipeline(imageSrc, imageMimeType, metadata);
      } else {
        const { base64, mimeType } = await imageUrlToBase64(imageSrc);
        await runDetectionPipeline(base64, mimeType, metadata);
      }
    } catch {
      await runDetectionPipeline('fallback-sample', 'image/jpeg', metadata);
    }
  };

  const handleMetadataUpdated = (nextMeta: DisasterMetadata) => {
    setMetadata(nextMeta);
    setFocusCoordinates({
      latitude: nextMeta.telemetry.latitude,
      longitude: nextMeta.telemetry.longitude,
    });
  };

  const handleFocusActionCoordinates = (
    coords: { latitude: number; longitude: number },
    targetIds: string[]
  ) => {
    setFocusCoordinates(coords);
    if (targetIds.length > 0) {
      setSelectedId(targetIds[0]);
    }
  };

  const scrollToWorkspace = (targetId = 'workspace-section') => {
    window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleHeroCitizenMode = () => {
    setMode('public');
    scrollToWorkspace('workspace-section');
  };

  const handleHeroRescueMode = () => {
    setMode('command');
    scrollToWorkspace('workspace-section');
    void handleLoadSampleData();
  };

  const handleHeroUploadClick = () => {
    setMode('command');
    scrollToWorkspace('input-controls');
    heroUploadRef.current?.click();
  };

  const handleHeroFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMode('command');
    scrollToWorkspace('vision-heading');
    if (file.type.startsWith('video/')) {
      handleVideoFileSelected(file);
    } else if (file.type.startsWith('image/')) {
      void handleImageFileSelected(file);
    }
    e.target.value = '';
  };

  const selectedDetection = georeferencedDetections.find((d) => d.id === selectedId) ?? null;

  return (
    <div className="min-h-screen flex flex-col bg-[#05070c] text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-cyan-400 focus:text-slate-950 focus:rounded-lg focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Top Tactical Header with Operational Mode Toggle */}
      <header className="bg-[#090d16] border-b border-slate-800 px-4 sm:px-6 py-3.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <a
            href="#main-content"
            className="font-brand text-xl sm:text-2xl font-extrabold tracking-wide bg-gradient-to-r from-cyan-300 via-teal-200 to-emerald-300 bg-clip-text text-transparent whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            Terra
          </a>

          <div
            role="tablist"
            aria-label="Operational Mode"
            className="flex items-center gap-1 p-1 bg-[#05070c] border border-slate-800 rounded-lg shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'command'}
              onClick={() => setMode('command')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                mode === 'command'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/50'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <Shield className="w-3.5 h-3.5" aria-hidden="true" />
              Rescue Command Mode
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'public'}
              onClick={() => setMode('public')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                mode === 'public'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Public &amp; Traveler Flood Alert Mode
            </button>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleLoadSampleData}
              disabled={isDetecting || isPlanning}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
            >
              Load Sample Flood Disaster Data
            </button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6"
      >
        <input
          ref={heroUploadRef}
          type="file"
          accept="image/*,video/*"
          onChange={handleHeroFileChange}
          className="sr-only"
          aria-label="Scan or upload flood photo or video"
        />

        {/* Hero Welcome Banner & App Overview */}
        <section
          aria-labelledby="terra-hero-heading"
          className="bg-[#090d16] border border-slate-800 rounded-xl p-6 sm:p-8"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-4xl space-y-3">
              <div className="text-xs font-medium text-cyan-300 tracking-wide">
                Terra · Real-Time Flood Alert, ISRO NavIC Mapping &amp; Rescue Command
              </div>
              <h1
                id="terra-hero-heading"
                className="font-brand text-2xl sm:text-4xl font-extrabold tracking-tight text-white text-balance leading-tight"
              >
                <span className="bg-gradient-to-r from-cyan-300 via-teal-200 to-emerald-300 bg-clip-text text-transparent">
                  Terra
                </span>{' '}
                — Spot Flooded Roads, Find Safe Routes &amp; Coordinate Rescue
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-3xl">
                Stay safe during heavy rains and floods. Terra detects flooded zones from aerial
                imagery, guides travelers and locals around danger zones to nearby relief shelters,
                and gives NDRF/TNSDMA rescue teams ISRO NavIC coordinates for rapid life-saving
                dispatch.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleHeroCitizenMode}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                >
                  <Navigation className="w-4 h-4" aria-hidden="true" />
                  I&apos;m a Traveler / Citizen (Check Safe Roads &amp; Shelters)
                </button>

                <button
                  type="button"
                  onClick={handleHeroRescueMode}
                  disabled={isDetecting || isPlanning}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                >
                  <Shield className="w-4 h-4" aria-hidden="true" />
                  I&apos;m Rescue / Authority (Open Command Center)
                </button>

                <button
                  type="button"
                  onClick={handleHeroUploadClick}
                  disabled={isDetecting || isPlanning}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-100 bg-[#05070c] border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
                >
                  <Camera className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                  Scan / Upload Flood Photo
                </button>
              </div>
            </div>

            {sceneSummary && mode === 'command' && (
              <div className="text-xs text-slate-200 bg-[#0a0f1c] border border-slate-800 rounded-lg px-4 py-3 lg:max-w-sm shrink-0">
                <span className="font-semibold text-cyan-300">Active Situation Summary: </span>
                {sceneSummary}
                {waterLevelEstimate && (
                  <span className="block mt-1.5 font-mono text-amber-300">
                    Estimated Water Depth: {waterLevelEstimate}
                  </span>
                )}
              </div>
            )}
          </div>
        </section>

        <div id="workspace-section" className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <h2 className="text-lg font-semibold text-white">
            {mode === 'command'
              ? 'Tirupattur Tactical Rescue & NavIC Reconnaissance'
              : 'Tirupattur Public & Traveler Flood Safety Portal'}
          </h2>
          <span className="text-xs text-slate-400">
            {mode === 'command'
              ? 'Palar River Basin · ISRO NavIC L1/L5 · 3-Agent TNSDMA/NDRF Planner'
              : 'Red = Flooded / Do Not Enter · Amber = Caution · Green = Safe Bypass & Shelters'}
          </span>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-3 p-4 rounded-xl bg-red-500/15 border border-red-500/40 text-red-100 text-sm"
          >
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Operation Notice</p>
              <p className="text-xs text-red-200 mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        {statusNotice && !errorMessage && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-100 text-xs"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{statusNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-amber-300 hover:text-amber-100 font-semibold whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <div aria-live="polite" className="sr-only">
          {selectedDetection
            ? `Selected ${selectedDetection.id}: ${selectedDetection.label} at NavIC latitude ${selectedDetection.latitude}, longitude ${selectedDetection.longitude}`
            : ''}
        </div>

        {mode === 'public' ? (
          <div className="space-y-6">
            <PublicAlertView
              advisories={TIRUPATTUR_ROAD_ADVISORIES}
              facilities={nearbyFacilities}
              onFocusCoordinates={(coords) => setFocusCoordinates(coords)}
            />
            <DisasterMap
              mode="public"
              metadata={metadata}
              detections={georeferencedDetections}
              facilities={nearbyFacilities}
              dangerZones={TIRUPATTUR_DANGER_ZONES}
              safeRoutes={TIRUPATTUR_SAFE_ROUTES}
              selectedId={selectedId}
              focusCoordinates={focusCoordinates}
              onSelectDetection={setSelectedId}
            />
          </div>
        ) : (
          <>
            <MissionInputBar
              metadata={metadata}
              hasMedia={Boolean(imageSrc)}
              isBusy={isDetecting || isPlanning}
              onImageFileSelected={handleImageFileSelected}
              onVideoFileSelected={handleVideoFileSelected}
              onMetadataUpdated={handleMetadataUpdated}
              onLoadSample={handleLoadSampleData}
              onAnalyzeCurrent={handleAnalyzeCurrent}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7">
                <DetectionCanvas
                  imageSrc={imageSrc}
                  videoSrc={videoSrc}
                  detections={georeferencedDetections}
                  selectedId={selectedId}
                  activeCategory={activeCategory}
                  onCategoryChange={setActiveCategory}
                  onSelectDetection={setSelectedId}
                  onCaptureVideoFrame={handleCaptureVideoFrame}
                  isDetecting={isDetecting}
                />
              </div>
              <div className="lg:col-span-5">
                <DisasterMap
                  mode="command"
                  metadata={metadata}
                  detections={georeferencedDetections}
                  facilities={nearbyFacilities}
                  dangerZones={TIRUPATTUR_DANGER_ZONES}
                  safeRoutes={TIRUPATTUR_SAFE_ROUTES}
                  selectedId={selectedId}
                  focusCoordinates={focusCoordinates}
                  onSelectDetection={setSelectedId}
                />
              </div>
            </div>

            <GeoreferencePanel
              metadata={metadata}
              detections={georeferencedDetections}
              selectedId={selectedId}
              onSelectDetection={(id) => setSelectedId(id)}
            />

            <AgentPlannerPanel
              plan={plan}
              isPlanning={isPlanning}
              canPlan={georeferencedDetections.length > 0 && !isDetecting}
              onRunPlan={() =>
                runPlanner(sceneSummary, waterLevelEstimate, georeferencedDetections, metadata)
              }
              onFocusCoordinates={handleFocusActionCoordinates}
            />
          </>
        )}
      </main>

      <footer className="border-t border-slate-800 bg-[#090d16] px-6 py-4 mt-8">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <span>
            <strong className="text-slate-200">Terra</strong> — Real-Time Flood Alert, ISRO NavIC
            Mapping &amp; Rescue Command
          </span>
          <span>Tirupattur District, Tamil Nadu · Open-Source Map (Leaflet + OpenStreetMap)</span>
        </div>
      </footer>
    </div>
  );
}
