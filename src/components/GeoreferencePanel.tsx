import React from 'react';
import { CheckCircle2, AlertTriangle, Download, Satellite } from 'lucide-react';
import type { DisasterMetadata, GeoreferencedDetection } from '../types/disaster';
import {
  computeMeanPositionalError,
  exportToCSV,
  exportToGeoJSON,
} from '../lib/georeference';

interface GeoreferencePanelProps {
  metadata: DisasterMetadata;
  detections: GeoreferencedDetection[];
  selectedId: string | null;
  onSelectDetection: (id: string) => void;
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const SEVERITY_BADGE: Record<string, string> = {
  critical: 'text-red-300 bg-red-500/15 border-red-500/40',
  high: 'text-amber-300 bg-amber-500/15 border-amber-500/40',
  moderate: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/40',
  low: 'text-slate-300 bg-slate-800 border-slate-700',
};

export const GeoreferencePanel: React.FC<GeoreferencePanelProps> = ({
  metadata,
  detections,
  selectedId,
  onSelectDetection,
}) => {
  const meanError = computeMeanPositionalError(detections, metadata.telemetry);
  const withinTarget = meanError <= 10;
  const aglAltitude = Math.max(
    0,
    metadata.telemetry.altitudeMeters - metadata.telemetry.groundElevationMeters
  ).toFixed(1);

  const handleDownloadGeoJSON = () => {
    const geojson = exportToGeoJSON(detections, metadata);
    triggerDownload(
      JSON.stringify(geojson, null, 2),
      'tirupattur_navic_detections.geojson',
      'application/geo+json'
    );
  };

  const handleDownloadCSV = () => {
    const csv = exportToCSV(detections);
    triggerDownload(csv, 'tirupattur_navic_detections.csv', 'text/csv;charset=utf-8;');
  };

  return (
    <section
      aria-labelledby="georef-heading"
      className="bg-[#090d16] border border-slate-800 rounded-xl overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-800 bg-[#0a0f1c]">
        <div>
          <h2 id="georef-heading" className="text-base font-semibold text-white">
            ISRO NavIC L1/L5 Georeferencing &amp; Photogrammetric Coordinates
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            WGS84 Latitude, Longitude, and Altitude calculated from{' '}
            <span className="text-cyan-300 font-medium">{metadata.telemetry.navicFixMode}</span> and
            camera focal length math.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadGeoJSON}
            disabled={detections.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-100 bg-[#05070c] border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            Download GeoJSON
          </button>
          <button
            type="button"
            onClick={handleDownloadCSV}
            disabled={detections.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download CSV
          </button>
        </div>
      </div>

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 border-b border-slate-800 bg-[#070b14]">
        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-400 font-medium">NavIC Positional Accuracy</div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-sm font-semibold font-mono tabular-nums text-white">
              Mean Positional Error: {meanError.toFixed(1)}m (Target ≤ 10m)
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs">
            {withinTarget ? (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                NavIC Fix Verified (≤ 10m)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-medium">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Exceeds 10m Oblique Target
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-400 font-medium">NavIC-Locked Targets</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-white">
            {detections.length}
          </div>
          <div className="mt-1 text-xs text-slate-300">
            {detections.filter((d) => d.category === 'person').length} People ·{' '}
            {detections.filter((d) => d.category === 'vehicle').length} Vehicles ·{' '}
            {detections.filter((d) => d.category === 'building').length} Buildings
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-400 font-medium">ISRO NavIC L1/L5 Telemetry</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-cyan-300 flex items-center gap-2">
            <Satellite className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            {metadata.telemetry.navicSatellitesLocked} Sats
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-300">
            AGL {aglAltitude}m · NavIC CEP ±{metadata.telemetry.navicAccuracyMeters}m
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-400 font-medium">Camera Focal &amp; Gimbal</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-white">
            {metadata.camera.focalLengthMm}mm
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-300">
            Pitch {metadata.telemetry.gimbalPitchDeg}° · Heading {metadata.telemetry.headingDeg}°
          </div>
        </div>
      </div>

      {/* Georeferenced Detections Data Table */}
      <div className="overflow-x-auto">
        {detections.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            Load Tirupattur sample flood data or run object detection to populate NavIC coordinates and export files.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0a0f1c] text-slate-300 font-semibold">
                <th scope="col" className="py-2.5 px-4">ID</th>
                <th scope="col" className="py-2.5 px-4">Category</th>
                <th scope="col" className="py-2.5 px-4">Target Label</th>
                <th scope="col" className="py-2.5 px-4">Severity</th>
                <th scope="col" className="py-2.5 px-4 text-right">NavIC Latitude</th>
                <th scope="col" className="py-2.5 px-4 text-right">NavIC Longitude</th>
                <th scope="col" className="py-2.5 px-4 text-right">Altitude (m)</th>
                <th scope="col" className="py-2.5 px-4 text-right">Error (±m)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {detections.map((det) => {
                const isSelected = det.id === selectedId;
                return (
                  <tr
                    key={det.id}
                    tabIndex={0}
                    role="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectDetection(det.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectDetection(det.id);
                      }
                    }}
                    className={`cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-cyan-400 ${
                      isSelected ? 'bg-cyan-500/15' : 'hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono font-semibold text-cyan-300 whitespace-nowrap">
                      {det.id}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300 capitalize whitespace-nowrap">
                      {det.category.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 px-4 text-white font-medium">{det.label}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold uppercase ${
                          SEVERITY_BADGE[det.severity] ?? SEVERITY_BADGE.low
                        }`}
                      >
                        {det.severity}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-200 whitespace-nowrap">
                      {det.latitude.toFixed(6)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-200 whitespace-nowrap">
                      {det.longitude.toFixed(6)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-200 whitespace-nowrap">
                      {det.altitudeMeters.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-emerald-300 whitespace-nowrap">
                      ±{det.positionalErrorMeters.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
};
