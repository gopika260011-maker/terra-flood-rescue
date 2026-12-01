import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type {
  AppMode,
  DisasterMetadata,
  FacilityMarker,
  FloodDangerZone,
  GeoreferencedDetection,
  ObjectCategory,
  SafeBypassRoute,
} from '../types/disaster';
import { computeCameraFootprint } from '../lib/georeference';

interface DisasterMapProps {
  mode: AppMode;
  metadata: DisasterMetadata;
  detections: GeoreferencedDetection[];
  facilities: FacilityMarker[];
  dangerZones: FloodDangerZone[];
  safeRoutes: SafeBypassRoute[];
  selectedId: string | null;
  focusCoordinates: { latitude: number; longitude: number } | null;
  onSelectDetection: (id: string | null) => void;
}

const CATEGORY_COLORS: Record<ObjectCategory, string> = {
  person: '#EF4444',
  vehicle: '#F59E0B',
  building: '#22D3EE',
  flooded_zone: '#38BDF8',
};

const ZONE_COLORS: Record<FloodDangerZone['level'], { stroke: string; fill: string }> = {
  danger: { stroke: '#EF4444', fill: '#EF4444' },
  caution: { stroke: '#F59E0B', fill: '#F59E0B' },
  safe: { stroke: '#10B981', fill: '#10B981' },
};

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const DisasterMap: React.FC<DisasterMapProps> = ({
  mode,
  metadata,
  detections,
  facilities,
  dangerZones,
  safeRoutes,
  selectedId,
  focusCoordinates,
  onSelectDetection,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markerMapRef = useRef<Map<string, L.Layer>>(new Map());
  const [corridorScope, setCorridorScope] = useState<'sector' | 'corridor'>('sector');

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [metadata.telemetry.latitude, metadata.telemetry.longitude],
      zoom: 15,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    markerMapRef.current.clear();

    const boundsPoints: Array<[number, number]> = [];
    const dronePos: [number, number] = [
      metadata.telemetry.latitude,
      metadata.telemetry.longitude,
    ];

    if (mode === 'public') {
      // Public & Traveler Flood Alert Mode: Color-coded Flood Danger Zones & Safe Diversion Routes
      for (const zone of dangerZones) {
        const palette = ZONE_COLORS[zone.level];
        L.polygon(zone.coordinates, {
          color: palette.stroke,
          weight: 2.5,
          fillColor: palette.fill,
          fillOpacity: zone.level === 'danger' ? 0.34 : 0.24,
        })
          .bindPopup(
            `<div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;min-width:210px;">
              <div style="font-weight:700;color:${palette.stroke};">${escapeHtml(zone.label)}</div>
              <div style="font-weight:600;color:#F8FAFC;margin-top:2px;">${escapeHtml(zone.name)}</div>
              <div style="color:#CBD5E1;margin-top:4px;">${escapeHtml(zone.description)}</div>
              <div style="color:#E2E8F0;margin-top:4px;font-weight:500;">${escapeHtml(zone.advisory)}</div>
            </div>`
          )
          .addTo(group);

        zone.coordinates.forEach((pt) => boundsPoints.push(pt));
      }

      for (const route of safeRoutes) {
        L.polyline(route.coordinates, {
          color: '#10B981',
          weight: 5,
          opacity: 0.92,
          dashArray: '10, 6',
        })
          .bindPopup(
            `<div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;min-width:200px;">
              <div style="font-weight:700;color:#10B981;">Safe Diversion Route</div>
              <div style="font-weight:600;color:#F8FAFC;margin-top:2px;">${escapeHtml(route.name)}</div>
              <div style="color:#CBD5E1;margin-top:4px;">${escapeHtml(route.description)}</div>
            </div>`
          )
          .addTo(group);

        route.coordinates.forEach((pt) => boundsPoints.push(pt));
      }
    } else {
      // Rescue Command Mode: UAV Footprint, NavIC Drone Position, and Georeferenced Detections
      const footprint = computeCameraFootprint(metadata);
      L.polygon(footprint, {
        color: '#22D3EE',
        weight: 1.5,
        dashArray: '6, 4',
        fillColor: '#06B6D4',
        fillOpacity: 0.08,
      })
        .bindPopup(
          `<div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.4;">
            <strong style="color:#22D3EE;">UAV Camera Ground Footprint</strong><br/>
            <span style="color:#E2E8F0;">${escapeHtml(metadata.telemetry.platformId)}</span><br/>
            <span style="color:#94A3B8;">Pitch: ${metadata.telemetry.gimbalPitchDeg}° · Heading: ${metadata.telemetry.headingDeg}°</span>
          </div>`
        )
        .addTo(group);
      footprint.forEach((pt) => boundsPoints.push(pt));

      boundsPoints.push(dronePos);
      const droneIcon = L.divIcon({
        className: 'uav-marker',
        html: `<div style="width:30px;height:24px;border-radius:6px;background:#0891B2;color:#FFFFFF;border:2px solid #E0F2FE;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;font-family:monospace;box-shadow:0 0 12px rgba(34,211,238,0.6);">UAV</div>`,
        iconSize: [30, 24],
        iconAnchor: [15, 12],
      });

      L.marker(dronePos, { icon: droneIcon })
        .bindPopup(
          `<div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;">
            <div style="font-weight:700;color:#22D3EE;">${escapeHtml(metadata.telemetry.platformId)}</div>
            <div style="color:#CBD5E1;">${escapeHtml(metadata.telemetry.navicFixMode)} (${metadata.telemetry.navicSatellitesLocked} NavIC Sats)</div>
            <div style="font-family:monospace;font-size:11px;color:#E2E8F0;margin-top:4px;">
              Lat/Lon: ${metadata.telemetry.latitude.toFixed(6)}, ${metadata.telemetry.longitude.toFixed(6)}<br/>
              Alt: ${metadata.telemetry.altitudeMeters}m MSL
            </div>
          </div>`
        )
        .addTo(group);

      for (const det of detections) {
        const color = CATEGORY_COLORS[det.category] || '#22D3EE';
        const isSelected = det.id === selectedId;
        const pos: [number, number] = [det.latitude, det.longitude];
        boundsPoints.push(pos);

        const popupHtml = `
          <div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;min-width:200px;">
            <div style="font-weight:700;color:${color};">${escapeHtml(det.id)} · ${escapeHtml(det.label)}</div>
            <div style="color:#CBD5E1;margin:3px 0 6px;">${escapeHtml(det.description)}</div>
            <div style="font-family:monospace;font-size:11px;color:#E2E8F0;">
              NavIC Lat: ${det.latitude.toFixed(6)}<br/>
              NavIC Lon: ${det.longitude.toFixed(6)}<br/>
              Alt: ${det.altitudeMeters.toFixed(1)}m · Err: ±${det.positionalErrorMeters.toFixed(2)}m
            </div>
          </div>
        `;

        let layer: L.Layer;
        if (det.category === 'flooded_zone') {
          layer = L.circle(pos, {
            radius: isSelected ? 42 : 34,
            color: isSelected ? '#FFFFFF' : color,
            weight: isSelected ? 3 : 2,
            fillColor: color,
            fillOpacity: isSelected ? 0.38 : 0.24,
          }).bindPopup(popupHtml);
        } else {
          layer = L.circleMarker(pos, {
            radius: det.category === 'person' ? (isSelected ? 10 : 8) : isSelected ? 9 : 7,
            color: isSelected ? '#FFFFFF' : '#05070c',
            weight: isSelected ? 3 : 2,
            fillColor: color,
            fillOpacity: 0.95,
          }).bindPopup(popupHtml);
        }

        layer.on('click', () => {
          onSelectDetection(det.id);
        });
        layer.addTo(group);
        markerMapRef.current.set(det.id, layer);
      }
    }

    // Plot Tirupattur Emergency Hospitals, Shelters & NDRF Staging Point in both modes
    for (const fac of facilities) {
      const pos: [number, number] = [fac.latitude, fac.longitude];
      const badgeBg =
        fac.type === 'hospital' ? '#10B981' : fac.type === 'staging' ? '#F59E0B' : '#0284C7';
      const badgeCode =
        fac.type === 'hospital' ? 'H' : fac.type === 'staging' ? 'NDRF' : 'S';
      const badgeWidth = fac.type === 'staging' ? 40 : 24;

      const facIcon = L.divIcon({
        className: 'facility-marker',
        html: `<div style="width:${badgeWidth}px;height:24px;border-radius:4px;background:${badgeBg};color:#05070c;border:2px solid #F8FAFC;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;font-family:monospace;box-shadow:0 0 10px rgba(0,0,0,0.6);">${badgeCode}</div>`,
        iconSize: [badgeWidth, 24],
        iconAnchor: [badgeWidth / 2, 12],
      });

      const typeLabel =
        fac.type === 'hospital'
          ? 'Government Hospital'
          : fac.type === 'staging'
            ? 'TNSDMA / NDRF Staging Hub'
            : 'Relief Shelter';

      L.marker(pos, { icon: facIcon })
        .bindPopup(
          `<div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;min-width:200px;">
            <div style="font-weight:700;color:#F8FAFC;">${escapeHtml(fac.name)}</div>
            <div style="color:#94A3B8;">${typeLabel} · ${fac.distanceKm ?? '—'} km from sector</div>
            <div style="margin-top:4px;color:#E2E8F0;">${escapeHtml(fac.capacity)}</div>
            <div style="color:#34D399;font-weight:600;margin-top:2px;">${escapeHtml(fac.status)}</div>
          </div>`
        )
        .addTo(group);

      if (corridorScope === 'corridor' || (fac.distanceKm ?? 0) < 5) {
        boundsPoints.push(pos);
      }
    }

    if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        padding: [34, 34],
        maxZoom: corridorScope === 'corridor' ? 12 : 16,
      });
    } else {
      map.setView(dronePos, 15);
    }
  }, [mode, metadata, detections, facilities, dangerZones, safeRoutes, corridorScope]);

  useEffect(() => {
    if (!selectedId || !mapRef.current || mode !== 'command') return;
    const layer = markerMapRef.current.get(selectedId);
    if (layer && 'openPopup' in layer) {
      (layer as L.CircleMarker).openPopup();
    }
  }, [selectedId, mode]);

  useEffect(() => {
    if (!focusCoordinates || !mapRef.current) return;
    mapRef.current.setView([focusCoordinates.latitude, focusCoordinates.longitude], 16, {
      animate: true,
    });
  }, [focusCoordinates]);

  return (
    <section
      aria-labelledby="map-heading"
      className="bg-[#090d16] border border-slate-800 rounded-xl overflow-hidden flex flex-col h-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800 bg-[#0a0f1c]">
        <div>
          <h2 id="map-heading" className="text-base font-semibold text-white">
            Open-Source Map (Leaflet + OpenStreetMap)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {mode === 'public'
              ? 'Tirupattur Flood Danger Zones (Red = Do Not Enter, Amber = Caution, Green = Safe Bypass & Shelters).'
              : 'NavIC-projected targets, UAV footprint, Tirupattur hospitals (H), shelters (S), and NDRF staging.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Map zoom scope"
            className="flex items-center gap-1 p-0.5 bg-[#05070c] border border-slate-800 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setCorridorScope('sector')}
              aria-pressed={corridorScope === 'sector'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                corridorScope === 'sector'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              Tirupattur Sector
            </button>
            <button
              type="button"
              onClick={() => setCorridorScope('corridor')}
              aria-pressed={corridorScope === 'corridor'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                corridorScope === 'corridor'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              Full Corridor (Vaniyambadi GH)
            </button>
          </div>
        </div>
      </div>

      <div
        ref={containerRef}
        role="region"
        aria-label="Open-Source Leaflet and OpenStreetMap disaster map for Tirupattur District"
        className={`leaflet-dark-map w-full ${
          mode === 'public' ? 'h-[500px]' : 'flex-1 min-h-[420px]'
        } bg-[#05070c]`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 bg-[#0a0f1c] border-t border-slate-800 text-xs text-slate-300">
        {mode === 'public' ? (
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-red-500/70 border border-red-400 inline-block" aria-hidden="true" />
              Flooded / Do Not Enter
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-amber-500/70 border border-amber-400 inline-block" aria-hidden="true" />
              Waterlogging Caution
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-emerald-500/70 border border-emerald-400 inline-block" aria-hidden="true" />
              Safe Diversion &amp; Relief
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" aria-hidden="true" />
              Victim
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" aria-hidden="true" />
              Vehicle
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block" aria-hidden="true" />
              Building
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-mono text-[10px] font-bold" aria-hidden="true">
                H
              </span>
              Hospital
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-sky-500 text-slate-950 font-mono text-[10px] font-bold" aria-hidden="true">
                S
              </span>
              Shelter
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-[10px] font-bold" aria-hidden="true">
                NDRF
              </span>
              Staging
            </span>
          </div>
        )}

        <span className="font-mono tabular-nums text-slate-400">
          NavIC: {metadata.telemetry.latitude.toFixed(4)}° N, {metadata.telemetry.longitude.toFixed(4)}° E
        </span>
      </div>
    </section>
  );
};
