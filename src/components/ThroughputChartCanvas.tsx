import React, { useEffect, useRef } from 'react';

interface ThroughputChartCanvasProps {
  totalHistory: number[];
  wifiHistory: number[];
}

/**
 * Port of ThroughputChartCanvas.kt:
 * Stacked dual-series area chart (warm terracotta orange Wi-Fi lower layer +
 * neutral silver/gray Cellular upper layer + crisp off-white top contour stroke).
 */
export const ThroughputChartCanvas: React.FC<ThroughputChartCanvasProps> = ({
  totalHistory,
  wifiHistory,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (w <= 0 || h <= 0) return;

      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Subtle horizontal grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      for (const frac of [0.33, 0.66]) {
        const y = Math.round(h * frac) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      if (totalHistory.length < 2) {
        ctx.restore();
        return;
      }

      const dataPeak = Math.max(...totalHistory, 0.2);
      const chartCeiling = Math.max(dataPeak * 1.25, 0.2);
      const count = totalHistory.length;

      const totalPts: Array<{ x: number; y: number }> = [];
      const wifiPts: Array<{ x: number; y: number }> = [];

      for (let i = 0; i < count; i++) {
        const total = totalHistory[i] ?? 0;
        const wifi = Math.min(total, wifiHistory[i] ?? total * 0.72);
        const ratio = total > 0.05 ? Math.min(0.95, Math.max(0.02, total / chartCeiling)) : 0;
        const wifiNorm = total > 0.05 ? Math.min(ratio, (wifi / chartCeiling)) : 0;

        const x = (i / (count - 1)) * w;
        const yTotal = h - ratio * h * 0.9;
        const yWifi = h - wifiNorm * h * 0.9;
        totalPts.push({ x, y: yTotal });
        wifiPts.push({ x, y: yWifi });
      }

      // 1. Lower Series: Warm terracotta orange Wi-Fi area
      ctx.beginPath();
      ctx.moveTo(wifiPts[0].x, h);
      ctx.lineTo(wifiPts[0].x, wifiPts[0].y);
      for (let i = 1; i < wifiPts.length; i++) {
        const prev = wifiPts[i - 1];
        const curr = wifiPts[i];
        const cx = (prev.x + curr.x) / 2;
        ctx.bezierCurveTo(cx, prev.y, cx, curr.y, curr.x, curr.y);
      }
      ctx.lineTo(wifiPts[wifiPts.length - 1].x, h);
      ctx.closePath();
      ctx.fillStyle = 'rgba(168, 67, 16, 0.72)';
      ctx.fill();

      // 2. Upper Series: Neutral silver/gray Cellular area stacked above Wi-Fi
      ctx.beginPath();
      ctx.moveTo(totalPts[0].x, totalPts[0].y);
      for (let i = 1; i < totalPts.length; i++) {
        const prev = totalPts[i - 1];
        const curr = totalPts[i];
        const cx = (prev.x + curr.x) / 2;
        ctx.bezierCurveTo(cx, prev.y, cx, curr.y, curr.x, curr.y);
      }
      ctx.lineTo(wifiPts[wifiPts.length - 1].x, wifiPts[wifiPts.length - 1].y);
      for (let i = wifiPts.length - 1; i >= 1; i--) {
        const curr = wifiPts[i];
        const prev = wifiPts[i - 1];
        const cx = (curr.x + prev.x) / 2;
        ctx.bezierCurveTo(cx, curr.y, cx, prev.y, prev.x, prev.y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(200, 200, 206, 0.50)';
      ctx.fill();

      // 3. Top Boundary: Crisp Off-White Contour Line
      ctx.beginPath();
      ctx.moveTo(totalPts[0].x, totalPts[0].y);
      for (let i = 1; i < totalPts.length; i++) {
        const prev = totalPts[i - 1];
        const curr = totalPts[i];
        const cx = (prev.x + curr.x) / 2;
        ctx.bezierCurveTo(cx, prev.y, cx, curr.y, curr.x, curr.y);
      }
      ctx.strokeStyle = '#EDEDEF';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.restore();
    };

    render();
    const ro = new ResizeObserver(render);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [totalHistory, wifiHistory]);

  return <canvas ref={canvasRef} className="h-[115px] w-full rounded-[8px] block" />;
};
