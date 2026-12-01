import React from 'react';
import { ArrowRight, MapPin, RefreshCw, ShieldAlert } from 'lucide-react';
import type { AgenticResponsePlan } from '../types/disaster';

interface AgentPlannerPanelProps {
  plan: AgenticResponsePlan | null;
  isPlanning: boolean;
  canPlan: boolean;
  onRunPlan: () => void;
  onFocusCoordinates: (coords: { latitude: number; longitude: number }, targetIds: string[]) => void;
}

const URGENCY_CLASS: Record<string, string> = {
  Immediate: 'text-red-300 bg-red-500/15 border-red-500/40',
  High: 'text-amber-300 bg-amber-500/15 border-amber-500/40',
  Standard: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/40',
};

export const AgentPlannerPanel: React.FC<AgentPlannerPanelProps> = ({
  plan,
  isPlanning,
  canPlan,
  onRunPlan,
  onFocusCoordinates,
}) => {
  return (
    <section
      aria-labelledby="planner-heading"
      className="bg-[#090d16] border border-slate-800 rounded-xl overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-800 bg-[#0a0f1c]">
        <div>
          <h2 id="planner-heading" className="text-base font-semibold text-white">
            Agentic AI Response Planner (TNSDMA / NDRF Workflow)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Sequential 3-agent pipeline: Damage Analyst Agent → Geospatial Risk Agent → Rescue Commander Agent.
          </p>
        </div>

        <button
          type="button"
          onClick={onRunPlan}
          disabled={!canPlan || isPlanning}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isPlanning ? 'animate-spin' : ''}`} aria-hidden="true" />
          {isPlanning ? 'Synthesizing 3-Agent Plan...' : plan ? 'Re-run 3-Agent Planner' : 'Run 3-Agent Planner'}
        </button>
      </div>

      {isPlanning ? (
        <div role="status" aria-live="polite" className="p-8 text-center">
          <div className="inline-block w-7 h-7 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-sm font-medium text-white">
            Executing multi-agent disaster response chain for Tirupattur District...
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Damage Analyst Agent → Geospatial Risk Agent → Rescue Commander Agent
          </p>
        </div>
      ) : !plan ? (
        <div className="p-10 text-center">
          <ShieldAlert className="w-9 h-9 text-slate-500 mx-auto mb-2.5" aria-hidden="true" />
          <p className="text-sm font-medium text-white">
            Response plan awaiting NavIC-georeferenced detections
          </p>
          <p className="text-xs text-slate-400 mt-1 max-w-lg mx-auto">
            Load Tirupattur sample disaster data or run object detection on your uploaded imagery to
            generate a prioritized TNSDMA / NDRF 3-agent rescue plan.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-800">
          <div className="px-5 py-4 bg-[#070b14]">
            <div className="text-xs font-semibold text-cyan-300 mb-1">
              Commander Operational Directive (Tirupattur District)
            </div>
            <p className="text-sm text-slate-100 leading-relaxed">{plan.commanderSummary}</p>
          </div>

          <div className="p-5">
            <h3 className="text-sm font-semibold text-white mb-3">
              Multi-Agent Reasoning Chain
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {plan.agents.map((agent, idx) => (
                <article
                  key={agent.agentName}
                  className="border border-slate-800 rounded-lg p-4 bg-[#0a0f1c] flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-mono font-semibold text-cyan-300">
                        0{idx + 1}. {agent.agentName}
                      </span>
                      {idx < plan.agents.length - 1 && (
                        <ArrowRight className="w-3.5 h-3.5 text-slate-500 hidden lg:block" aria-hidden="true" />
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mb-2.5">{agent.role}</p>
                    <p className="text-xs text-slate-200 leading-relaxed mb-3">{agent.summary}</p>
                    <ul className="space-y-1.5 mb-3">
                      {agent.keyFindings.map((finding, fIdx) => (
                        <li
                          key={fIdx}
                          className="text-xs text-slate-300 leading-snug flex items-start gap-2"
                        >
                          <span className="text-cyan-400 font-bold" aria-hidden="true">·</span>
                          <span>{finding}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="pt-2.5 border-t border-slate-800 text-xs text-slate-400">
                    <span className="font-semibold text-slate-200">Explainable Reasoning: </span>
                    {agent.reasoning}
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
            <div className="lg:col-span-7 p-5">
              <h3 className="text-sm font-semibold text-white mb-3">
                Prioritized Rescue Actions
              </h3>
              <div className="space-y-3">
                {plan.prioritizedActions.map((action) => (
                  <div
                    key={action.priority}
                    className="border border-slate-800 rounded-lg p-3.5 bg-[#0a0f1c]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-cyan-300">
                          P{action.priority}
                        </span>
                        <span className="text-sm font-semibold text-white">
                          {action.actionTitle}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded border ${
                          URGENCY_CLASS[action.urgency] || URGENCY_CLASS.Standard
                        }`}
                      >
                        {action.urgency} · ETA {action.estimatedEtaMinutes} min
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed mb-2.5">
                      {action.rationale}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        Assigned Unit: <strong className="text-slate-100">{action.assignedUnit}</strong>
                        {action.targetObjectIds?.length > 0 && (
                          <> · Targets: <span className="font-mono text-cyan-300">{action.targetObjectIds.join(', ')}</span></>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onFocusCoordinates(action.coordinates, action.targetObjectIds || [])
                        }
                        className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
                      >
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="font-mono tabular-nums">
                          {action.coordinates.latitude.toFixed(5)},{' '}
                          {action.coordinates.longitude.toFixed(5)}
                        </span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 p-5">
              <h3 className="text-sm font-semibold text-white mb-3">
                Resource Allocation Matrix
              </h3>
              <div className="overflow-x-auto border border-slate-800 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0a0f1c] text-slate-300 font-semibold">
                      <th scope="col" className="py-2.5 px-3">Unit Type</th>
                      <th scope="col" className="py-2.5 px-3 text-right">Qty</th>
                      <th scope="col" className="py-2.5 px-3">Sector &amp; Objective</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {plan.resourceAllocation.map((res, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3 font-medium text-white align-top">
                          {res.unitType}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right font-semibold text-emerald-300 align-top">
                          {res.quantity}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 align-top">
                          <div className="font-medium text-slate-100">{res.deploymentSector}</div>
                          <div className="text-slate-400 mt-0.5">{res.primaryObjective}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
