"use client";

import { useState } from "react";
import { formatCurrency } from "@/lib/format";

export interface MrrChartPoint {
  month: string;
  label: string;
  projected: number;
  target: number;
  realized: number | null;
}

interface MrrEvolutionChartProps {
  data: MrrChartPoint[];
}

export function MrrEvolutionChart({ data }: MrrEvolutionChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">
        Sem dados de projeção configurados.
      </div>
    );
  }

  const width = 760;
  const height = 270;
  const pad = { top: 20, right: 24, bottom: 38, left: 68 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    1000,
    ...data.flatMap((d) => [d.projected, d.target, d.realized ?? 0])
  );
  const yMax = Math.ceil((maxVal * 1.12) / 500) * 500;
  const yTicks = 4;

  const xAt = (idx: number) =>
    data.length === 1
      ? pad.left + plotW / 2
      : pad.left + (idx / (data.length - 1)) * plotW;

  const yAt = (val: number) => pad.top + plotH - (val / yMax) * plotH;

  const buildPath = (points: { x: number; y: number }[]) =>
    points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");

  const projectedPts = data.map((d, i) => ({ x: xAt(i), y: yAt(d.projected) }));
  const targetPts = data.map((d, i) => ({ x: xAt(i), y: yAt(d.target) }));
  const realizedPts = data
    .map((d, i) =>
      d.realized !== null ? { x: xAt(i), y: yAt(d.realized), idx: i } : null
    )
    .filter((p): p is { x: number; y: number; idx: number } => p !== null);

  const projectedArea =
    projectedPts.length > 1
      ? `${buildPath(projectedPts)} L ${projectedPts[projectedPts.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${projectedPts[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : "";

  const activePoint = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="space-y-3">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Realizado (contratos/pagamentos)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-[#0F766E]" />
            Projetado 2027
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-0.5 w-4 border-t-2 border-dotted border-amber-500" />
            Meta
          </span>
        </div>

        {activePoint ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs">
            <span className="font-semibold text-slate-900">
              {activePoint.label}
            </span>
            <span className="text-[#0F766E]">
              Proj.: <strong>{formatCurrency(activePoint.projected)}</strong>
            </span>
            <span className="text-amber-700">
              Meta: <strong>{formatCurrency(activePoint.target)}</strong>
            </span>
            <span className="text-emerald-700">
              Real.:{" "}
              <strong>
                {activePoint.realized !== null
                  ? formatCurrency(activePoint.realized)
                  : "Aguardando"}
              </strong>
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">
            Passe o mouse nos pontos para ver os valores detalhados
          </span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-64 w-full min-w-[540px]"
          role="img"
          aria-label="Gráfico de evolução do MRR 2027"
        >
          <defs>
            <linearGradient id="mrrProjFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f766e" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#0f766e" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid + Y Axis */}
          {Array.from({ length: yTicks + 1 }).map((_, idx) => {
            const value = (yMax / yTicks) * idx;
            const y = yAt(value);
            return (
              <g key={idx}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={pad.left + plotW}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={idx === 0 ? undefined : "3 3"}
                />
                <text
                  x={pad.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748b"
                >
                  {`R$ ${value >= 1000 ? `${(value / 1000).toFixed(1).replace(".0", "")}k` : value}`}
                </text>
              </g>
            );
          })}

          {/* Projected Area */}
          {projectedArea ? (
            <path d={projectedArea} fill="url(#mrrProjFill)" />
          ) : null}

          {/* Target Line (dotted amber) */}
          <path
            d={buildPath(targetPts)}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="2"
            strokeDasharray="2 4"
          />

          {/* Projected Line (dashed teal) */}
          <path
            d={buildPath(projectedPts)}
            fill="none"
            stroke="#0f766e"
            strokeWidth="2.5"
            strokeDasharray="6 4"
          />

          {/* Realized Line (solid emerald) */}
          {realizedPts.length > 1 ? (
            <path
              d={buildPath(realizedPts)}
              fill="none"
              stroke="#10b981"
              strokeWidth="3"
            />
          ) : null}

          {/* Hover vertical guide */}
          {hoverIdx !== null ? (
            <line
              x1={xAt(hoverIdx)}
              y1={pad.top}
              x2={xAt(hoverIdx)}
              y2={pad.top + plotH}
              stroke="#94a3b8"
              strokeDasharray="3 3"
            />
          ) : null}

          {/* Dots & X labels */}
          {data.map((d, i) => {
            const cx = xAt(i);
            const isHovered = hoverIdx === i;
            const isKeyMilestone = ["2026-12", "2027-03", "2027-06", "2027-09", "2027-12"].includes(
              d.month
            );
            return (
              <g key={d.month}>
                {/* Projected dot */}
                <circle
                  cx={cx}
                  cy={yAt(d.projected)}
                  r={isHovered ? 5.5 : isKeyMilestone ? 4 : 2.5}
                  fill="#0f766e"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />

                {/* Realized dot */}
                {d.realized !== null ? (
                  <circle
                    cx={cx}
                    cy={yAt(d.realized)}
                    r={isHovered ? 6 : 5}
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                ) : null}

                {/* X-axis label */}
                <text
                  x={cx}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isKeyMilestone ? 600 : 400}
                  fill={isKeyMilestone ? "#0f172a" : "#64748b"}
                >
                  {d.label}
                </text>

                {/* Invisible wide hover target */}
                <rect
                  x={cx - plotW / (data.length * 2)}
                  y={pad.top}
                  width={plotW / data.length}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
