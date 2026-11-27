import React, { useEffect, useRef } from 'react';

interface ChunkMatrixCanvasProps {
  completedChunks: number;
  totalChunks?: number;
  cols?: number;
  downloadedBytes: number;
  totalBytes: number;
  isPaused: boolean;
  droppedIndices?: number[];
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Port of ChunkMatrixCanvas.kt:
 * 200-Chunk Liquid Worker Matrix (20 columns x 10 rows):
 * - Completed chunks: Solid vibrant Orange (#F36712)
 * - Dropped / Error chunks: Crisp White-Grey (#D4D4D8)
 * - Active chunk: Fills bottom-to-top like water filling a bucket
 * - Pending chunks: Sleek dark charcoal (#16161A) with subtle border (#26262E)
 */
export const ChunkMatrixCanvas: React.FC<ChunkMatrixCanvasProps> = ({
  completedChunks,
  totalChunks = 200,
  cols = 20,
  downloadedBytes,
  totalBytes,
  isPaused,
  droppedIndices = [],
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const safeTotal = Math.max(1, totalChunks);
  const rows = Math.ceil(safeTotal / cols);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const render = () => {
      const w = container.clientWidth;
      if (w <= 0) return;

      const gap = 3;
      const cell = Math.floor((w - gap * (cols - 1)) / cols);
      const totalH = Math.max(10, cell * rows + gap * (rows - 1));
      const dpr = window.devicePixelRatio || 1;

      canvas.style.width = `${w}px`;
      canvas.style.height = `${totalH}px`;

      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(totalH * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(totalH * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, totalH);

      const x0 = (w - (cell * cols + gap * (cols - 1))) / 2;
      const droppedSet = new Set(droppedIndices);
      const currentActiveBox = Math.min(safeTotal - 1, Math.max(0, completedChunks));

      const chunkBytes = totalBytes > 0 ? Math.max(1, totalBytes / safeTotal) : 1;
      const bytesInActive = Math.max(
        0,
        Math.min(chunkBytes, downloadedBytes - completedChunks * chunkBytes)
      );
      const fillFraction =
        completedChunks >= safeTotal
          ? 1
          : totalBytes > 0
          ? Math.max(0, Math.min(1, bytesInActive / chunkBytes))
          : 0;

      const borderW = 1.2;
      const radius = 2.5;

      for (let i = 0; i < safeTotal; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = x0 + col * (cell + gap);
        const y = row * (cell + gap);

        const isDropped = droppedSet.has(i);
        const isCompleted = i < completedChunks;
        const isActive = i === currentActiveBox && completedChunks < safeTotal && !isPaused;

        if (isDropped) {
          drawRoundedRectPath(ctx, x, y, cell, cell, radius);
          ctx.fillStyle = '#D4D4D8';
          ctx.fill();
          ctx.strokeStyle = '#E4E4E7';
          ctx.lineWidth = borderW;
          ctx.stroke();
        } else if (isCompleted) {
          drawRoundedRectPath(ctx, x, y, cell, cell, radius);
          ctx.fillStyle = '#F36712';
          ctx.fill();
          ctx.strokeStyle = '#FF7A29';
          ctx.lineWidth = borderW;
          ctx.stroke();
        } else if (isActive) {
          // Dark base background
          drawRoundedRectPath(ctx, x, y, cell, cell, radius);
          ctx.fillStyle = '#1E1E24';
          ctx.fill();

          // Liquid bucket fill bottom-to-top
          const fillH = cell * fillFraction;
          if (fillH > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y + cell - fillH, cell, fillH);
            ctx.clip();
            drawRoundedRectPath(ctx, x, y, cell, cell, radius);
            ctx.fillStyle = '#F36712';
            ctx.fill();
            ctx.restore();
          }

          drawRoundedRectPath(ctx, x, y, cell, cell, radius);
          ctx.strokeStyle = '#FF7A29';
          ctx.lineWidth = borderW;
          ctx.stroke();
        } else {
          drawRoundedRectPath(ctx, x, y, cell, cell, radius);
          ctx.fillStyle = '#16161A';
          ctx.fill();
          ctx.strokeStyle = '#26262E';
          ctx.lineWidth = borderW;
          ctx.stroke();
        }
      }

      ctx.restore();
    };

    render();
    const ro = new ResizeObserver(render);
    ro.observe(container);
    return () => ro.disconnect();
  }, [completedChunks, safeTotal, cols, rows, downloadedBytes, totalBytes, isPaused, droppedIndices]);

  return (
    <div ref={containerRef} className="w-full">
      <canvas ref={canvasRef} className="block w-full" />
    </div>
  );
};
