import React, { useEffect, useRef } from 'react';

interface SpeedMergerCanvasProps {
  wifiSpeedText: string;
  cellularSpeedText: string;
  isWifiConnected: boolean;
  isWifiActive: boolean;
  isCellularConnected: boolean;
  cellularActive: boolean;
  isPaused: boolean;
  secondaryLabel?: string;
}

/**
 * Port of SpeedMergerCanvas.kt:
 * Renders animated dashed Bezier pipelines for Dual-Stream, Cellular-only,
 * Wi-Fi-only, or Offline converging into a glowing node and white flow arrow.
 */
export const SpeedMergerCanvas: React.FC<SpeedMergerCanvasProps> = ({
  wifiSpeedText,
  cellularSpeedText,
  isWifiConnected,
  isWifiActive,
  isCellularConnected,
  cellularActive,
  isPaused,
  secondaryLabel = 'CELL',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;
    let lastTime = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPaused) {
        phaseRef.current = (phaseRef.current + dt * 28) % 28;
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;

      if (w > 0 && h > 0) {
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, w, h);

          const isWifiUsable = isWifiConnected && isWifiActive;
          const isCellUsable = isCellularConnected && cellularActive;
          const isDual = isWifiUsable && isCellUsable;

          const leftMargin = 2;
          const convY = h * 0.5;
          const phase = phaseRef.current;

          const drawConvergenceAndArrow = (convX: number) => {
            // Outer convergence ring
            ctx.beginPath();
            ctx.arc(convX, convY, 7, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(237, 237, 239, 0.25)';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            // Inner convergence core
            ctx.beginPath();
            ctx.arc(convX, convY, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = '#EDEDEF';
            ctx.fill();

            // Flow arrow stem
            const arrowEndX = Math.max(convX + 16, w - 2);
            ctx.beginPath();
            ctx.moveTo(convX + 7, convY);
            ctx.lineTo(arrowEndX - 7, convY);
            ctx.strokeStyle = '#EDEDEF';
            ctx.lineWidth = 3.2;
            ctx.lineCap = 'round';
            ctx.stroke();

            // Filled arrowhead
            ctx.beginPath();
            ctx.moveTo(arrowEndX, convY);
            ctx.lineTo(arrowEndX - 7, convY - 4.5);
            ctx.lineTo(arrowEndX - 7, convY + 4.5);
            ctx.closePath();
            ctx.fillStyle = '#EDEDEF';
            ctx.fill();
          };

          const measureTextW = (text: string, font: string) => {
            ctx.font = font;
            return ctx.measureText(text).width;
          };

          const labelFont = '500 9.5px "JetBrains Mono", monospace';
          const speedFont = '600 12px "JetBrains Mono", monospace';

          if (isDual) {
            const wifiY = h * 0.26;
            const cellY = h * 0.74;

            const maxTextW = Math.max(
              measureTextW('WI-FI', labelFont),
              measureTextW(wifiSpeedText, speedFont),
              measureTextW(secondaryLabel, labelFont),
              measureTextW(cellularSpeedText, speedFont)
            );
            const nodeX = Math.min(leftMargin + maxTextW + 10, w - 50);
            const convX = Math.max(nodeX + 30, w - 18);

            // 1. Wi-Fi label & speed
            ctx.textBaseline = 'top';
            ctx.font = labelFont;
            ctx.fillStyle = '#A0A0A7';
            ctx.fillText('WI-FI', leftMargin, wifiY - 17);
            ctx.font = speedFont;
            ctx.fillStyle = '#F36712';
            ctx.fillText(wifiSpeedText, leftMargin, wifiY - 3);

            // Wi-Fi node halo & dot
            ctx.beginPath();
            ctx.arc(nodeX, wifiY, 7, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(243, 103, 18, 0.28)';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(nodeX, wifiY, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#F36712';
            ctx.fill();

            // Wi-Fi dashed cubic path
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(nodeX + 4, wifiY);
            ctx.bezierCurveTo(
              nodeX + (convX - nodeX) * 0.45,
              wifiY,
              nodeX + (convX - nodeX) * 0.55,
              convY,
              convX,
              convY
            );
            ctx.strokeStyle = '#F36712';
            ctx.lineWidth = 2.4;
            ctx.lineCap = 'round';
            if (!isPaused) {
              ctx.setLineDash([6, 8]);
              ctx.lineDashOffset = -phase;
            }
            ctx.stroke();
            ctx.restore();

            // 2. Cellular label & speed
            ctx.font = labelFont;
            ctx.fillStyle = '#A0A0A7';
            ctx.fillText(secondaryLabel, leftMargin, cellY - 17);
            ctx.font = speedFont;
            ctx.fillStyle = '#C5C5CB';
            ctx.fillText(cellularSpeedText, leftMargin, cellY - 3);

            // Cellular node halo & dot
            ctx.beginPath();
            ctx.arc(nodeX, cellY, 7, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(197, 197, 203, 0.28)';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(nodeX, cellY, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#C5C5CB';
            ctx.fill();

            // Cellular dashed cubic path
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(nodeX + 4, cellY);
            ctx.bezierCurveTo(
              nodeX + (convX - nodeX) * 0.45,
              cellY,
              nodeX + (convX - nodeX) * 0.55,
              convY,
              convX,
              convY
            );
            ctx.strokeStyle = '#C5C5CB';
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            if (!isPaused) {
              ctx.setLineDash([6, 8]);
              ctx.lineDashOffset = -phase;
            }
            ctx.stroke();
            ctx.restore();

            drawConvergenceAndArrow(convX);
          } else if (isCellUsable || isWifiUsable) {
            const isCell = isCellUsable;
            const label = isCell ? secondaryLabel : 'WI-FI';
            const speedText = isCell ? cellularSpeedText : wifiSpeedText;
            const color = isCell ? '#C5C5CB' : '#F36712';
            const halo = isCell ? 'rgba(197, 197, 203, 0.28)' : 'rgba(243, 103, 18, 0.28)';

            const maxTextW = Math.max(
              measureTextW(label, labelFont),
              measureTextW(speedText, speedFont)
            );
            const nodeX = Math.min(leftMargin + maxTextW + 10, w - 50);
            const convX = Math.max(nodeX + 30, w - 18);

            ctx.textBaseline = 'top';
            ctx.font = labelFont;
            ctx.fillStyle = '#A0A0A7';
            ctx.fillText(label, leftMargin, convY - 17);
            ctx.font = speedFont;
            ctx.fillStyle = color;
            ctx.fillText(speedText, leftMargin, convY - 3);

            ctx.beginPath();
            ctx.arc(nodeX, convY, 7, 0, Math.PI * 2);
            ctx.fillStyle = halo;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(nodeX, convY, 4, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();

            ctx.save();
            ctx.beginPath();
            ctx.moveTo(nodeX + 4, convY);
            ctx.lineTo(convX, convY);
            ctx.strokeStyle = color;
            ctx.lineWidth = 2.4;
            ctx.lineCap = 'round';
            if (!isPaused) {
              ctx.setLineDash([6, 8]);
              ctx.lineDashOffset = -phase;
            }
            ctx.stroke();
            ctx.restore();

            drawConvergenceAndArrow(convX);
          } else {
            ctx.textBaseline = 'middle';
            ctx.font = '500 10px "JetBrains Mono", monospace';
            ctx.fillStyle = '#85858D';
            ctx.fillText('OFFLINE', leftMargin, convY);
            const textW = ctx.measureText('OFFLINE').width;
            ctx.beginPath();
            ctx.arc(leftMargin + textW + 10, convY, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#85858D';
            ctx.fill();
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    wifiSpeedText,
    cellularSpeedText,
    isWifiConnected,
    isWifiActive,
    isCellularConnected,
    cellularActive,
    isPaused,
    secondaryLabel,
  ]);

  return <canvas ref={canvasRef} className="h-[88px] w-full block" />;
};
