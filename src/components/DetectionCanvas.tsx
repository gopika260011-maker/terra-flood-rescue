import React, { useEffect, useRef, useState } from 'react';
import { Camera, Film, Layers } from 'lucide-react';
import type { GeoreferencedDetection, ObjectCategory } from '../types/disaster';

interface DetectionCanvasProps {
  imageSrc: string | null;
  videoSrc: string | null;
  detections: GeoreferencedDetection[];
  selectedId: string | null;
  activeCategory: ObjectCategory | 'all';
  onCategoryChange: (cat: ObjectCategory | 'all') => void;
  onSelectDetection: (id: string | null) => void;
  onCaptureVideoFrame: (dataUrl: string) => void;
  isDetecting: boolean;
}

const CATEGORY_STYLE: Record<
  ObjectCategory,
  { color: string; label: string; dash: number[]; fillAlpha: number }
> = {
  person: { color: '#EF4444', label: 'Person', dash: [], fillAlpha: 0.16 },
  vehicle: { color: '#F59E0B', label: 'Vehicle', dash: [8, 4], fillAlpha: 0.14 },
  building: { color: '#22D3EE', label: 'Building', dash: [4, 4], fillAlpha: 0.12 },
  flooded_zone: { color: '#38BDF8', label: 'Flood Zone', dash: [2, 4], fillAlpha: 0.16 },
};

/**
 * Fallback procedural UAV flood scene rendered on canvas if an external asset fails to load.
 */
function drawFallbackFloodScene(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#4f4634');
  grad.addColorStop(0.5, '#6b5b43');
  grad.addColorStop(1, '#3b3326');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Flooded Palar street channel
  ctx.fillStyle = '#7c6548';
  ctx.beginPath();
  ctx.moveTo(w * 0.48, h * 0.15);
  ctx.lineTo(w * 0.78, h * 0.15);
  ctx.lineTo(w * 0.85, h);
  ctx.lineTo(w * 0.36, h);
  ctx.closePath();
  ctx.fill();

  // Elevated dry NH-48 bypass viaduct on right
  ctx.fillStyle = '#9ca3af';
  ctx.beginPath();
  ctx.moveTo(w * 0.82, h * 0.12);
  ctx.lineTo(w, h * 0.24);
  ctx.lineTo(w, h * 0.44);
  ctx.lineTo(w * 0.8, h * 0.22);
  ctx.closePath();
  ctx.fill();

  // Central two-story residence with rooftop survivors
  ctx.fillStyle = '#c2b29b';
  ctx.fillRect(w * 0.26, h * 0.49, w * 0.25, h * 0.23);
  ctx.fillStyle = '#2b313a';
  ctx.beginPath();
  ctx.moveTo(w * 0.24, h * 0.5);
  ctx.lineTo(w * 0.39, h * 0.42);
  ctx.lineTo(w * 0.53, h * 0.49);
  ctx.closePath();
  ctx.fill();

  // Stranded residents in bright jackets
  const survivorColors = ['#eab308', '#facc15', '#f97316', '#eab308'];
  survivorColors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(w * (0.362 + i * 0.014), h * 0.47, w * 0.01, h * 0.035);
  });

  // Submerged vehicles
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(w * 0.69, h * 0.56, w * 0.04, h * 0.11);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(w * 0.53, h * 0.76, w * 0.05, h * 0.09);
  ctx.fillRect(w * 0.585, h * 0.62, w * 0.04, h * 0.08);
}

export const DetectionCanvas: React.FC<DetectionCanvasProps> = ({
  imageSrc,
  videoSrc,
  detections,
  selectedId,
  activeCategory,
  onCategoryChange,
  onSelectDetection,
  onCaptureVideoFrame,
  isDetecting,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const [useFallbackScene, setUseFallbackScene] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 1920, h: 1080 });

  const filteredDetections =
    activeCategory === 'all'
      ? detections
      : detections.filter((d) => d.category === activeCategory);

  useEffect(() => {
    setUseFallbackScene(false);
    if (!imageSrc) {
      loadedImageRef.current = null;
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImageRef.current = img;
      setNaturalSize({
        w: img.naturalWidth || 1920,
        h: img.naturalHeight || 1080,
      });
    };
    img.onerror = () => {
      loadedImageRef.current = null;
      setUseFallbackScene(true);
    };
    img.src = imageSrc;
  }, [imageSrc]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!loadedImageRef.current && !useFallbackScene) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = naturalSize.w;
    const height = naturalSize.h;
    canvas.width = width;
    canvas.height = height;

    ctx.clearRect(0, 0, width, height);
    if (loadedImageRef.current) {
      ctx.drawImage(loadedImageRef.current, 0, 0, width, height);
    } else if (useFallbackScene) {
      drawFallbackFloodScene(ctx, width, height);
    }

    const ordered = [...filteredDetections].sort((a, b) => {
      if (a.id === selectedId) return 1;
      if (b.id === selectedId) return -1;
      if (a.category === 'flooded_zone' && b.category !== 'flooded_zone') return -1;
      if (b.category === 'flooded_zone' && a.category !== 'flooded_zone') return 1;
      return 0;
    });

    const baseLineWidth = Math.max(2.5, Math.round(width / 460));
    const fontSize = Math.max(13, Math.round(width / 80));

    for (const det of ordered) {
      const [ymin, xmin, ymax, xmax] = det.box_2d;
      const x = (xmin / 1000) * width;
      const y = (ymin / 1000) * height;
      const w = Math.max(12, ((xmax - xmin) / 1000) * width);
      const h = Math.max(12, ((ymax - ymin) / 1000) * height);

      const style = CATEGORY_STYLE[det.category] || CATEGORY_STYLE.building;
      const isSelected = det.id === selectedId;

      ctx.save();
      ctx.fillStyle = style.color;
      ctx.globalAlpha = isSelected ? style.fillAlpha + 0.14 : style.fillAlpha;
      ctx.fillRect(x, y, w, h);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = isSelected ? '#FFFFFF' : style.color;
      ctx.lineWidth = isSelected ? baseLineWidth * 2 : baseLineWidth;
      ctx.setLineDash(isSelected ? [] : style.dash);
      ctx.strokeRect(x, y, w, h);

      if (isSelected) {
        ctx.strokeStyle = style.color;
        ctx.lineWidth = baseLineWidth;
        ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
      }

      const tagText = `${det.id} · ${det.label} (${Math.round(det.confidence * 100)}%)`;
      ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
      const textMetrics = ctx.measureText(tagText);
      const padX = 8;
      const labelH = fontSize + 10;
      const labelW = Math.min(width - x, textMetrics.width + padX * 2);
      const labelY = y - labelH >= 0 ? y - labelH : y;

      ctx.fillStyle = '#05070c';
      ctx.fillRect(x, labelY, labelW, labelH);
      ctx.strokeStyle = style.color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.strokeRect(x, labelY, labelW, labelH);

      ctx.fillStyle = '#F8FAFC';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, x + padX, labelY + labelH / 2, Math.max(40, labelW - padX * 2));
      ctx.restore();
    }
  }, [filteredDetections, naturalSize, selectedId, imageSrc, useFallbackScene]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || filteredDetections.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    const clickNx = ((e.clientX - rect.left) / rect.width) * 1000;
    const clickNy = ((e.clientY - rect.top) / rect.height) * 1000;

    const hits = filteredDetections
      .filter((d) => {
        const [ymin, xmin, ymax, xmax] = d.box_2d;
        return clickNx >= xmin && clickNx <= xmax && clickNy >= ymin && clickNy <= ymax;
      })
      .sort((a, b) => {
        const areaA = (a.box_2d[2] - a.box_2d[0]) * (a.box_2d[3] - a.box_2d[1]);
        const areaB = (b.box_2d[2] - b.box_2d[0]) * (b.box_2d[3] - b.box_2d[1]);
        return areaA - areaB;
      });

    if (hits.length > 0) {
      onSelectDetection(hits[0].id);
    } else {
      onSelectDetection(null);
    }
  };

  const handleExtractFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const offscreen = document.createElement('canvas');
    offscreen.width = video.videoWidth || 1280;
    offscreen.height = video.videoHeight || 720;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, offscreen.width, offscreen.height);
    onCaptureVideoFrame(offscreen.toDataURL('image/jpeg', 0.92));
  };

  const counts = {
    all: detections.length,
    person: detections.filter((d) => d.category === 'person').length,
    vehicle: detections.filter((d) => d.category === 'vehicle').length,
    building: detections.filter((d) => d.category === 'building').length,
    flooded_zone: detections.filter((d) => d.category === 'flooded_zone').length,
  };

  return (
    <section
      aria-labelledby="vision-heading"
      className="bg-[#090d16] border border-slate-800 rounded-xl overflow-hidden flex flex-col h-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800 bg-[#0a0f1c]">
        <div>
          <h2 id="vision-heading" className="text-base font-semibold text-white">
            Aerial Vision Detection &amp; Canvas Overlay
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Click any bounding box on the canvas to inspect its ISRO NavIC coordinates on the map.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter detected object categories"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#05070c] border border-slate-800 rounded-lg"
        >
          {(
            [
              ['all', 'All'],
              ['person', 'People'],
              ['vehicle', 'Vehicles'],
              ['building', 'Buildings'],
              ['flooded_zone', 'Flood Zones'],
            ] as const
          ).map(([key, label]) => {
            const active = activeCategory === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onCategoryChange(key)}
                aria-pressed={active}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-300 hover:text-white border border-transparent'
                }`}
              >
                {label} <span className="font-mono tabular-nums text-slate-400">({counts[key]})</span>
              </button>
            );
          })}
        </div>
      </div>

      {videoSrc && (
        <div className="p-4 bg-[#05070c] border-b border-slate-800 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4 text-slate-100">
            <div className="flex items-center gap-2 text-xs font-medium">
              <Film className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              <span>UAV Video Feed Loaded — Pause on target frame to capture &amp; analyze</span>
            </div>
            <button
              type="button"
              onClick={handleExtractFrame}
              disabled={isDetecting}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Capture Frame &amp; Detect
            </button>
          </div>
          <video
            ref={videoRef}
            src={videoSrc}
            controls
            aria-label="Uploaded disaster UAV video"
            className="w-full max-h-72 rounded-lg bg-black object-contain"
          />
        </div>
      )}

      <div className="relative bg-[#05070c] flex items-center justify-center flex-1 min-h-[360px]">
        {!imageSrc && !useFallbackScene ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-16 text-slate-300 max-w-md">
            <Layers className="w-10 h-10 text-cyan-400/70 mb-3" aria-hidden="true" />
            <p className="text-sm font-medium text-white">No aerial disaster imagery loaded yet</p>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Upload a UAV/Satellite image or video above, or click Load Sample Flood Disaster Data to
              inspect the Tirupattur District flood corridor with NavIC georeferencing.
            </p>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            role="img"
            aria-label={`Aerial disaster image annotated with ${filteredDetections.length} detected objects`}
            className="w-full h-auto max-h-[520px] object-contain cursor-crosshair block"
          />
        )}

        {isDetecting && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 bg-[#05070c]/80 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-white px-4"
          >
            <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium">Running AI Vision Object Detection...</p>
            <p className="text-xs text-slate-300">
              Detecting stranded residents, vehicles, damaged buildings, and floodwater zones
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 bg-[#0a0f1c] border-t border-slate-800 text-xs text-slate-300">
        <div className="flex flex-wrap items-center gap-4">
          {Object.entries(CATEGORY_STYLE).map(([cat, cfg]) => (
            <span key={cat} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 rounded-xs border-2 inline-block"
                style={{
                  borderColor: cfg.color,
                  borderStyle: cfg.dash.length ? 'dashed' : 'solid',
                }}
              />
              <span>{cfg.label}</span>
            </span>
          ))}
        </div>
        <span className="font-mono tabular-nums text-slate-400">
          Resolution: {naturalSize.w} × {naturalSize.h}px
        </span>
      </div>
    </section>
  );
};
