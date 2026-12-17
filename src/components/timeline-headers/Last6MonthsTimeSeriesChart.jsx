import React, { useState, useId } from 'react';
import { TimelineColor } from '../../enums/index.js';
import { formatCurrency } from '../../utils/formatCurrency';

/** Net result of the last six months (up to the projection horizon) as a small line chart with a hover readout. */
export default function Last6MonthsTimeSeriesChart({ series = [], t }) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const rawId = useId();
  const gradId = 'tsGrad_' + rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const activeMonth = series.find((m) => m.key === hoveredKey) || series[series.length - 1];

  const svgWidth = 260;
  const svgHeight = 80;
  const padX = 28;
  const usableWidth = svgWidth - padX - 16;
  const stepX = usableWidth / Math.max(1, series.length - 1);

  const topY = 16;
  const bottomY = 56;
  const plotSpan = bottomY - topY; // 40px

  const safeNets = (series || []).map((m) => {
    const val = Number(m?.net);
    return Number.isFinite(val) ? val : 0;
  });
  const maxVal = Math.max(...safeNets, 0);
  const minVal = Math.min(...safeNets, 0);

  // Escala linear exata com zero estritamente ancorado
  const getY = (val) => {
    const safeVal = Number.isFinite(val) ? val : 0;
    if (maxVal === 0 && minVal === 0) {
      return (topY + bottomY) / 2;
    }
    if (minVal >= 0) {
      const range = maxVal || 1;
      return bottomY - (safeVal / range) * plotSpan;
    }
    if (maxVal <= 0) {
      const range = Math.abs(minVal) || 1;
      return topY + (Math.abs(safeVal) / range) * plotSpan;
    }
    const totalRange = maxVal - minVal;
    if (totalRange <= 0) return (topY + bottomY) / 2;
    return topY + ((maxVal - safeVal) / totalRange) * plotSpan;
  };

  const zeroY = getY(0);

  const points = (series || []).map((m, idx) => {
    const safeNet = Number.isFinite(Number(m?.net)) ? Number(m.net) : 0;
    const x = padX + idx * stepX;
    const y = getY(safeNet);
    return { ...m, net: safeNet, x, y };
  });

  const pathD = points.reduce((acc, pt, idx, arr) => {
    if (idx === 0) return `M ${pt.x} ${pt.y}`;
    const prev = arr[idx - 1];
    const cX = prev.x + (pt.x - prev.x) / 2;
    return `${acc} C ${cX} ${prev.y}, ${cX} ${pt.y}, ${pt.x} ${pt.y}`;
  }, '');

  const isAllPositive = points.every((p) => p.net >= 0);
  const isAllNegative = points.every((p) => p.net < 0);
  const strokeColor = isAllPositive
    ? TimelineColor.SUCCESS
    : isAllNegative
      ? TimelineColor.EXPENSE
      : `url(#${gradId})`;

  const formatCompact = (val) => {
    const abs = Math.abs(val);
    const sign = val >= 0 ? '+' : '-';
    if (abs >= 1000) {
      return `${sign}${(abs / 1000).toFixed(1).replace('.0', '')}k`;
    }
    return `${sign}${Math.round(abs)}€`;
  };

  return (
    <div style={{ borderTop: '1px solid var(--border-glass)', paddingTop: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '0.68rem', color: 'var(--text-dim)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
          {t('balanceHeader.last6MonthsBalance')}
        </span>
        {activeMonth && (
          <span style={{ fontSize: '0.68rem', fontWeight: '800', color: activeMonth.net >= 0 ? TimelineColor.SUCCESS : TimelineColor.EXPENSE }}>
            <span style={{ color: 'var(--text-dim)', fontWeight: '600', textTransform: 'capitalize', marginRight: '4px' }}>{activeMonth.label}:</span>
            {activeMonth.net >= 0 ? '+' : ''}{formatCurrency(activeMonth.net)}
          </span>
        )}
      </div>

      <div style={{ width: '100%', height: '80px', position: 'relative' }}>
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          style={{ width: '100%', height: '100%', display: 'block', overflow: 'visible' }}
        >
          <defs>
            <linearGradient
              id={gradId}
              gradientUnits="userSpaceOnUse"
              x1={padX}
              y1="0"
              x2={padX + usableWidth}
              y2="0"
            >
              {points.map((pt, idx) => {
                const pct = (idx / Math.max(1, points.length - 1)) * 100;
                const color = pt.net >= 0 ? TimelineColor.SUCCESS : TimelineColor.EXPENSE;
                return <stop key={pt.key || idx} offset={`${pct}%`} stopColor={color} />;
              })}
            </linearGradient>
          </defs>

          {/* Linha Horizontal do Zero e Rótulo 0 bem visíveis e destacados */}
          <line
            x1={padX - 4}
            y1={zeroY}
            x2={svgWidth - 8}
            y2={zeroY}
            stroke="var(--text-muted)"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          <text
            x={padX - 7}
            y={zeroY + 3}
            textAnchor="end"
            fill="var(--text-muted)"
            fontSize="8.5"
            fontWeight="800"
          >
            0
          </text>

          {/* Linha da série temporal (verde no positivo, vermelho no negativo) */}
          <path
            d={pathD}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Pontos de cada mês */}
          {points.map((pt) => {
            const isPos = pt.net >= 0;
            const ptColor = isPos ? TimelineColor.SUCCESS : TimelineColor.EXPENSE;
            const isHovered = hoveredKey === pt.key;
            const textY = isPos ? Math.max(9, pt.y - 5) : Math.min(67, pt.y + 11);

            return (
              <g
                key={pt.key}
                onMouseEnter={() => setHoveredKey(pt.key)}
                onMouseLeave={() => setHoveredKey(null)}
                style={{ cursor: 'pointer' }}
              >
                <title>{`${pt.label} (${pt.key}): ${isPos ? '+' : ''}${formatCurrency(pt.net)}`}</title>

                {/* Área de captura de hover transparente */}
                <circle cx={pt.x} cy={pt.y} r={14} fill="transparent" />

                {/* Nó pontual da time series */}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 5 : (pt.isCurrent ? 4 : 3)}
                  fill={ptColor}
                  stroke="var(--bg-app)"
                  strokeWidth="1.5"
                  style={{ transition: 'r 0.15s ease' }}
                />

                {/* Valor compacto do mês */}
                <text
                  x={pt.x}
                  y={textY}
                  textAnchor="middle"
                  fill={ptColor}
                  fontSize="7.5"
                  fontWeight="800"
                >
                  {formatCompact(pt.net)}
                </text>

                {/* Rótulo do Mês */}
                <text
                  x={pt.x}
                  y={svgHeight - 2}
                  textAnchor="middle"
                  fill={pt.isCurrent ? 'var(--text-main)' : 'var(--text-dim)'}
                  fontSize="8.5"
                  fontWeight={pt.isCurrent ? '800' : '600'}
                  style={{ textTransform: 'capitalize' }}
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
