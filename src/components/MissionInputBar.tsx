import React, { useRef, useState } from 'react';
import { FileJson, Play, SlidersHorizontal, Upload, Waves } from 'lucide-react';
import type { DisasterMetadata } from '../types/disaster';

interface MissionInputBarProps {
  metadata: DisasterMetadata;
  hasMedia: boolean;
  isBusy: boolean;
  onImageFileSelected: (file: File) => void;
  onVideoFileSelected: (file: File) => void;
  onMetadataUpdated: (next: DisasterMetadata) => void;
  onLoadSample: () => void;
  onAnalyzeCurrent: () => void;
}

export const MissionInputBar: React.FC<MissionInputBarProps> = ({
  metadata,
  hasMedia,
  isBusy,
  onImageFileSelected,
  onVideoFileSelected,
  onMetadataUpdated,
  onLoadSample,
  onAnalyzeCurrent,
}) => {
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [showJsonEditor, setShowJsonEditor] = useState(false);
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(metadata, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);

  const handleMediaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith('video/')) {
      onVideoFileSelected(file);
    } else if (file.type.startsWith('image/')) {
      onImageFileSelected(file);
    }
    e.target.value = '';
  };

  const handleJsonFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as DisasterMetadata;
      if (!parsed.telemetry || !parsed.camera) {
        throw new Error('Metadata JSON must contain "telemetry" and "camera" objects.');
      }
      setJsonError(null);
      setJsonDraft(JSON.stringify(parsed, null, 2));
      onMetadataUpdated(parsed);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid metadata JSON file.');
    }
    e.target.value = '';
  };

  const handleApplyJsonDraft = () => {
    try {
      const parsed = JSON.parse(jsonDraft) as DisasterMetadata;
      if (
        typeof parsed?.telemetry?.latitude !== 'number' ||
        typeof parsed?.telemetry?.longitude !== 'number' ||
        typeof parsed?.camera?.focalLengthMm !== 'number'
      ) {
        throw new Error(
          'Missing numeric telemetry.latitude, telemetry.longitude, or camera.focalLengthMm.'
        );
      }
      setJsonError(null);
      onMetadataUpdated(parsed);
      setShowJsonEditor(false);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON syntax.');
    }
  };

  const toggleEditor = () => {
    if (!showJsonEditor) {
      setJsonDraft(JSON.stringify(metadata, null, 2));
      setJsonError(null);
    }
    setShowJsonEditor((prev) => !prev);
  };

  return (
    <section
      id="input-controls"
      aria-labelledby="input-heading"
      className="bg-[#090d16] border border-slate-800 rounded-xl p-5"
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 id="input-heading" className="text-base font-semibold text-white">
            UAV / Satellite Input &amp; ISRO NavIC Telemetry
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Mission: <span className="font-medium text-slate-200">{metadata.missionName}</span>
            <span aria-hidden="true"> · </span>
            NavIC: <span className="font-mono text-cyan-300">{metadata.telemetry.navicFixMode}</span>
            <span aria-hidden="true"> · </span>
            Focal: <span className="font-mono tabular-nums text-slate-200">{metadata.camera.focalLengthMm}mm</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={mediaInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleMediaChange}
            className="sr-only"
            id="upload-disaster-media"
          />
          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            disabled={isBusy}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-100 bg-[#05070c] border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <Upload className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            Upload Image / Video
          </button>

          <input
            ref={jsonInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleJsonFileChange}
            className="sr-only"
            id="upload-navic-json"
          />
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            disabled={isBusy}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-100 bg-[#05070c] border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <FileJson className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            Upload NavIC / Camera JSON
          </button>

          <button
            type="button"
            onClick={toggleEditor}
            aria-expanded={showJsonEditor}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-100 bg-[#05070c] border border-slate-700 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            {showJsonEditor ? 'Hide NavIC JSON' : 'Inspect NavIC JSON'}
          </button>

          {hasMedia && (
            <button
              type="button"
              onClick={onAnalyzeCurrent}
              disabled={isBusy}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              Run AI Detection &amp; Planner
            </button>
          )}

          <button
            type="button"
            onClick={onLoadSample}
            disabled={isBusy}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <Waves className="w-3.5 h-3.5" aria-hidden="true" />
            Load Sample Flood Disaster Data
          </button>
        </div>
      </div>

      {jsonError && (
        <div
          role="alert"
          className="mt-3 p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-200"
        >
          {jsonError}
        </div>
      )}

      {showJsonEditor && (
        <div className="mt-4 pt-4 border-t border-slate-800">
          <label
            htmlFor="telemetry-json-textarea"
            className="block text-xs font-semibold text-slate-200 mb-1.5"
          >
            Camera Intrinsic &amp; ISRO NavIC L1/L5 Telemetry Metadata (JSON)
          </label>
          <textarea
            id="telemetry-json-textarea"
            value={jsonDraft}
            onChange={(e) => setJsonDraft(e.target.value)}
            rows={10}
            className="w-full font-mono text-xs p-3 rounded-lg border border-slate-700 bg-[#05070c] text-cyan-100 focus:outline-2 focus-visible:outline-cyan-400"
          />
          <div className="mt-2.5 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowJsonEditor(false)}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-300 bg-[#05070c] border border-slate-700 rounded-lg hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyJsonDraft}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300"
            >
              Apply &amp; Re-Georeference
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
