import React from 'react';
import { AlertTriangle, Building2, Navigation, ShieldCheck, Siren } from 'lucide-react';
import type { FacilityMarker, RoadAdvisory } from '../types/disaster';

interface PublicAlertViewProps {
  advisories: RoadAdvisory[];
  facilities: FacilityMarker[];
  onFocusCoordinates: (coords: { latitude: number; longitude: number }) => void;
}

const STATUS_BADGE: Record<RoadAdvisory['severity'], string> = {
  danger: 'text-red-300 bg-red-500/15 border-red-500/50',
  caution: 'text-amber-300 bg-amber-500/15 border-amber-500/50',
  safe: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/50',
};

export const PublicAlertView: React.FC<PublicAlertViewProps> = ({
  advisories,
  facilities,
  onFocusCoordinates,
}) => {
  return (
    <div className="space-y-6">
      {/* Crystal-Clear Public & Traveler Alert Banner */}
      <section
        role="region"
        aria-labelledby="public-alert-banner-heading"
        className="bg-red-950/40 border border-red-500/50 rounded-xl p-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <Siren className="w-7 h-7 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="flex flex-wrap items-center gap-2.5 mb-1">
                <span className="px-2.5 py-0.5 text-xs font-bold uppercase rounded bg-red-500/20 border border-red-400/60 text-red-200">
                  Red Flood Alert · Tirupattur District
                </span>
                <span className="text-xs font-mono text-slate-300">
                  Palar River Basin · Tirupattur–Vaniyambadi Corridor
                </span>
              </div>
              <h2 id="public-alert-banner-heading" className="text-lg font-bold text-white">
                Avoid Low-Lying Tirupattur–Vaniyambadi Road &amp; Palar Causeway Approaches
              </h2>
              <p className="text-sm text-slate-200 mt-1 leading-relaxed">
                Floodwaters (1.2m–1.8m) have submerged low-lying town streets. Inbound travelers from
                Vaniyambadi, Ambur, or Krishnagiri must follow the green NH-48 / Jolarpettai elevated
                bypass shown on the map below.
              </p>
            </div>
          </div>

          <div className="shrink-0 bg-[#090d16] border border-slate-800 rounded-lg px-4 py-3 text-xs">
            <div className="text-slate-400 font-medium">TNSDMA Flood Helpline</div>
            <div className="text-base font-mono font-bold text-cyan-300 mt-0.5">
              1077 · 108 · 112
            </div>
            <div className="text-slate-400 mt-0.5">Tirupattur Control Room</div>
          </div>
        </div>
      </section>

      {/* Road Diversion Advisories & Safe Shelters Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section
          aria-labelledby="road-advisories-heading"
          className="lg:col-span-7 bg-[#090d16] border border-slate-800 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-800 bg-[#0a0f1c] flex items-center justify-between gap-3">
            <div>
              <h2 id="road-advisories-heading" className="text-base font-semibold text-white">
                Road Diversion &amp; Traffic Safety Advisories
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Live route guidance for travelers entering Tirupattur Town and Palar corridor.
              </p>
            </div>
            <Navigation className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
          </div>

          <div className="p-5 space-y-3.5">
            {advisories.map((adv) => (
              <article
                key={adv.id}
                className="border border-slate-800 rounded-lg p-4 bg-[#0a0f1c]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <h3 className="text-sm font-semibold text-white">{adv.roadName}</h3>
                  <span
                    className={`px-2.5 py-0.5 text-xs font-semibold rounded border ${
                      STATUS_BADGE[adv.severity]
                    }`}
                  >
                    {adv.status}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed mb-2">{adv.guidance}</p>
                <div className="text-xs text-slate-200 pt-2 border-t border-slate-800 flex items-start gap-2">
                  {adv.severity === 'safe' ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <span>
                    <strong className="text-white">Recommended Action: </strong>
                    {adv.alternativeRoute}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="public-shelters-heading"
          className="lg:col-span-5 bg-[#090d16] border border-slate-800 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-800 bg-[#0a0f1c] flex items-center justify-between gap-3">
            <div>
              <h2 id="public-shelters-heading" className="text-base font-semibold text-white">
                Nearest Relief Shelters &amp; Hospitals
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Click any facility to center it on the Open-Source Leaflet Map.
              </p>
            </div>
            <Building2 className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
          </div>

          <div className="p-5 space-y-3">
            {facilities.map((fac) => {
              const badgeStyle =
                fac.type === 'hospital'
                  ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/40'
                  : fac.type === 'staging'
                    ? 'text-amber-300 bg-amber-500/15 border-amber-500/40'
                    : 'text-cyan-300 bg-cyan-500/15 border-cyan-500/40';
              const typeText =
                fac.type === 'hospital'
                  ? 'Hospital'
                  : fac.type === 'staging'
                    ? 'NDRF / TNSDMA Hub'
                    : 'Relief Shelter';

              return (
                <button
                  key={fac.id}
                  type="button"
                  onClick={() =>
                    onFocusCoordinates({ latitude: fac.latitude, longitude: fac.longitude })
                  }
                  className="w-full text-left border border-slate-800 rounded-lg p-3.5 bg-[#0a0f1c] hover:border-cyan-500/50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-semibold text-white">{fac.name}</span>
                    <span className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${badgeStyle}`}>
                      {typeText}
                    </span>
                  </div>
                  <div className="text-xs text-slate-300">{fac.capacity}</div>
                  <div className="flex items-center justify-between gap-2 mt-1.5 text-xs">
                    <span className="text-emerald-300 font-medium">{fac.status}</span>
                    <span className="font-mono tabular-nums text-cyan-300">
                      {fac.distanceKm ?? '—'} km away
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
