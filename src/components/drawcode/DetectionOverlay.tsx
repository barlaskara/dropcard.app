import React from 'react';
import { getSquaredDetectionBox, type MarkerDetectionResult, type Point } from '@/lib/drawcode';

interface DetectionOverlayProps {
  detection: MarkerDetectionResult | null;
  videoWidth: number;
  videoHeight: number;
  isProcessing?: boolean;
  statusLabel?: string;
}

function getInsetQuad(corners: [Point, Point, Point, Point], insetRatio = 0.15): Point[] {
  const cx = (corners[0].x + corners[1].x + corners[2].x + corners[3].x) / 4;
  const cy = (corners[0].y + corners[1].y + corners[2].y + corners[3].y) / 4;

  return corners.map((p) => ({
    x: p.x + (cx - p.x) * insetRatio,
    y: p.y + (cy - p.y) * insetRatio,
  }));
}

export const DetectionOverlay: React.FC<DetectionOverlayProps> = ({
  detection,
  videoWidth,
  videoHeight,
  statusLabel,
}) => {
  if (!videoWidth || !videoHeight) return null;

  const corners = detection?.corners;
  const isFound = Boolean(detection?.found && corners && corners.length === 4);
  const hints = detection?.hints || [];
  const innerQuad = isFound && corners ? getInsetQuad(corners, 0.15) : null;

  const { x: boxX, y: boxY, width: boxSize } = getSquaredDetectionBox(videoWidth, videoHeight);
  const cornerBracketLen = Math.max(20, Math.round(boxSize * 0.08));

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden select-none">
      <svg
        className="w-full h-full"
        viewBox={`0 0 ${videoWidth} ${videoHeight}`}
        preserveAspectRatio="xMidYMid slice"
      >
        {/* Dim the entire area outside the squared detection area */}
        <path
          d={`M 0 0 H ${videoWidth} V ${videoHeight} H 0 Z M ${boxX} ${boxY} V ${boxY + boxSize} H ${boxX + boxSize} V ${boxY} Z`}
          fill="rgba(0, 0, 0, 0.42)"
          fillRule="evenodd"
        />

        {/* Square Box Boundary */}
        <rect
          x={boxX}
          y={boxY}
          width={boxSize}
          height={boxSize}
          fill="none"
          stroke={isFound ? 'rgba(16, 185, 129, 0.6)' : 'rgba(255, 255, 255, 0.4)'}
          strokeWidth="1.5"
          strokeDasharray={isFound ? 'none' : '4 4'}
          rx="12"
        />

        {/* High-visibility corner targeting brackets */}
        {/* Top-Left */}
        <path
          d={`M ${boxX} ${boxY + cornerBracketLen} V ${boxY + 8} Q ${boxX} ${boxY} ${boxX + 8} ${boxY} H ${boxX + cornerBracketLen}`}
          fill="none"
          stroke={isFound ? '#10b981' : '#ffffff'}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* Top-Right */}
        <path
          d={`M ${boxX + boxSize - cornerBracketLen} ${boxY} H ${boxX + boxSize - 8} Q ${boxX + boxSize} ${boxY} ${boxX + boxSize} ${boxY + 8} V ${boxY + cornerBracketLen}`}
          fill="none"
          stroke={isFound ? '#10b981' : '#ffffff'}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* Bottom-Right */}
        <path
          d={`M ${boxX + boxSize} ${boxY + boxSize - cornerBracketLen} V ${boxY + boxSize - 8} Q ${boxX + boxSize} ${boxY + boxSize} ${boxX + boxSize - 8} ${boxY + boxSize} H ${boxX + boxSize - cornerBracketLen}`}
          fill="none"
          stroke={isFound ? '#10b981' : '#ffffff'}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* Bottom-Left */}
        <path
          d={`M ${boxX + cornerBracketLen} ${boxY + boxSize} H ${boxX + 8} Q ${boxX} ${boxY + boxSize} ${boxX} ${boxY + boxSize - 8} V ${boxY + boxSize - cornerBracketLen}`}
          fill="none"
          stroke={isFound ? '#10b981' : '#ffffff'}
          strokeWidth="3.5"
          strokeLinecap="round"
        />

        {/* Center alignment guide tick marks when searching */}
        {!isFound && (
          <g stroke="rgba(255, 255, 255, 0.35)" strokeWidth="1.5">
            <line x1={boxX + boxSize / 2 - 10} y1={boxY + boxSize / 2} x2={boxX + boxSize / 2 + 10} y2={boxY + boxSize / 2} />
            <line x1={boxX + boxSize / 2} y1={boxY + boxSize / 2 - 10} x2={boxX + boxSize / 2} y2={boxY + boxSize / 2 + 10} />
          </g>
        )}

        {/* Detected DrawCode elements inside the square */}
        {isFound && corners && (
          <g>
            <polygon
              points={`${corners[0].x},${corners[0].y} ${corners[1].x},${corners[1].y} ${corners[2].x},${corners[2].y} ${corners[3].x},${corners[3].y}`}
              fill="rgba(16, 185, 129, 0.12)"
              stroke="#10b981"
              strokeWidth="2.5"
              strokeDasharray="4 3"
              strokeLinejoin="round"
            />

            {innerQuad && (
              <polygon
                points={`${innerQuad[0].x},${innerQuad[0].y} ${innerQuad[1].x},${innerQuad[1].y} ${innerQuad[2].x},${innerQuad[2].y} ${innerQuad[3].x},${innerQuad[3].y}`}
                fill="rgba(16, 185, 129, 0.22)"
                stroke="#10b981"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
            )}

            {/* Corner Reticles (Top-Left Anchor Mark / Donut & Other Corners) */}
            {corners.map((p, idx) => {
              const isTL = idx === 0;
              const markerMeta = detection?.overlay?.markerCenters?.[idx];
              const isBorderMode = detection?.mode === 'border' || Boolean(markerMeta?.isCornerMark);
              const isDonut = isTL && !isBorderMode && (markerMeta ? Boolean(markerMeta.isDonut) : true);
              const isSquare = isTL && !isDonut;

              return (
                <g key={idx} transform={`translate(${p.x}, ${p.y})`}>
                  <line x1="-10" y1="0" x2="10" y2="0" stroke="#171615" strokeWidth="2.5" />
                  <line x1="0" y1="-10" x2="0" y2="10" stroke="#171615" strokeWidth="2.5" />

                  {isBorderMode && isTL ? (
                    <g>
                      <rect x="-14" y="-14" width="28" height="28" rx="4" fill="#10b981" stroke="#171615" strokeWidth="2.5" />
                      <polygon points="-7,-7 7,-7 -7,7" fill="#ffffff" />
                    </g>
                  ) : isBorderMode ? (
                    <g>
                      <circle r="10" fill="#10b981" stroke="#171615" strokeWidth="2.5" />
                      <circle r="3.5" fill="#ffffff" />
                    </g>
                  ) : isDonut ? (
                    <g>
                      <circle r="15" fill="#10b981" stroke="#171615" strokeWidth="2.5" />
                      <circle r="6.5" fill="#ffffff" stroke="#171615" strokeWidth="1.5" />
                    </g>
                  ) : isSquare ? (
                    <g>
                      <rect x="-15" y="-15" width="30" height="30" fill="#10b981" stroke="#171615" strokeWidth="2.5" />
                      <rect x="-5" y="-5" width="10" height="10" fill="#ffffff" />
                    </g>
                  ) : (
                    <g>
                      <circle r="13" fill="#10b981" stroke="#171615" strokeWidth="2.5" />
                      <circle r="4" fill="#ffffff" />
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        )}
      </svg>

      {/* Floating status & hints overlay */}
      <div className="absolute top-3 inset-x-0 flex flex-col items-center gap-1.5 px-4 pointer-events-none">
        {statusLabel && (
          <div className="bg-[#171615]/90 text-white text-xs px-3.5 py-1.5 rounded-full backdrop-blur-sm shadow-md flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                isFound ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            <span className="font-medium tracking-wide">{statusLabel}</span>
          </div>
        )}

        {hints.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5 max-w-sm">
            {hints.map((hint, idx) => (
              <span
                key={idx}
                className="bg-amber-500/95 text-stone-950 font-semibold text-xs px-3 py-1 rounded-full shadow-md backdrop-blur-sm"
              >
                {hint}
              </span>
            ))}
          </div>
        )}
      </div>

      {!isFound && (
        <div className="absolute bottom-3 inset-x-0 flex justify-center pointer-events-none">
          <div className="bg-black/60 backdrop-blur-xs text-white/90 text-[11px] font-mono px-3 py-1 rounded-full border border-white/20">
            Fit drawn box (□ + ◤ TL) inside square
          </div>
        </div>
      )}
    </div>
  );
};
