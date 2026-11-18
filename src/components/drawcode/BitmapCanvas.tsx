import React, { useEffect, useRef } from 'react';
import { detectGridSize, unpackBitmap, type GridSize } from '@/lib/drawcode';

interface BitmapCanvasProps {
  /** Either unpacked (4096/16384 bytes) or packed (512/2048 bytes) bitmap */
  bitmap: Uint8Array;
  gridSize?: GridSize;
  size?: number;
  pixelColor?: string;
  bgColor?: string;
  className?: string;
  showBorder?: boolean;
}

function parseHexColor(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return fallback;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return [r, g, b];
}

export const BitmapCanvas: React.FC<BitmapCanvasProps> = ({
  bitmap,
  gridSize,
  size = 128,
  pixelColor = '#171615',
  bgColor = '#f7f3ea',
  className = '',
  showBorder = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const resolvedGrid: GridSize = gridSize || detectGridSize(bitmap);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const packedBytes = resolvedGrid === 128 ? 2048 : 512;
    const totalPixels = resolvedGrid * resolvedGrid;
    const unpacked = bitmap.length === packedBytes ? unpackBitmap(bitmap, resolvedGrid) : bitmap;

    const imgData = ctx.createImageData(resolvedGrid, resolvedGrid);
    const data = imgData.data;

    const [inkR, inkG, inkB] = parseHexColor(pixelColor, [23, 22, 21]);
    const [bgR, bgG, bgB] = parseHexColor(bgColor, [247, 243, 234]);

    for (let i = 0; i < totalPixels; i++) {
      const isInk = unpacked[i] > 0;
      const idx = i * 4;

      if (isInk) {
        data[idx] = inkR;
        data[idx + 1] = inkG;
        data[idx + 2] = inkB;
        data[idx + 3] = 255;
      } else {
        data[idx] = bgR;
        data[idx + 1] = bgG;
        data[idx + 2] = bgB;
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }, [bitmap, resolvedGrid, pixelColor, bgColor]);

  return (
    <canvas
      ref={canvasRef}
      width={resolvedGrid}
      height={resolvedGrid}
      style={{
        width: className.includes('w-full') ? undefined : `${size}px`,
        height: className.includes('h-full') ? undefined : `${size}px`,
        imageRendering: 'pixelated',
        backgroundColor: bgColor,
      }}
      className={`${className.includes('rounded-') ? '' : 'rounded-lg'} ${
        showBorder ? 'border border-zinc-300 shadow-sm' : ''
      } ${className}`}
    />
  );
};
