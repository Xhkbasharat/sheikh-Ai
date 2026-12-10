import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  RotateCcw,
  RotateCw,
  Sliders,
  Type,
  UploadCloud,
  Eye,
} from 'lucide-react';

export const CanvasImageEditor: React.FC = () => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('sheikh-edited.png');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturate, setSaturate] = useState(100);
  const [grayscale, setGrayscale] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [overlayText, setOverlayText] = useState('');
  const [overlayColor, setOverlayColor] = useState('#38bdf8');
  const [showOriginal, setShowOriginal] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgObjRef = useRef<HTMLImageElement | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const renderCanvas = () => {
    const canvas = canvasRef.current;
    const img = imgObjRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isRotated90 = Math.abs(rotation) % 180 === 90;
    const targetW = isRotated90 ? img.naturalHeight : img.naturalWidth;
    const targetH = isRotated90 ? img.naturalWidth : img.naturalHeight;
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(targetW, targetH));

    canvas.width = Math.max(1, Math.round(targetW * scale));
    canvas.height = Math.max(1, Math.round(targetH * scale));

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (showOriginal) {
      ctx.filter = 'none';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      return;
    }

    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%) grayscale(${grayscale}%)`;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);

    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    if (overlayText.trim()) {
      ctx.save();
      const fontSize = Math.max(20, Math.round(canvas.width * 0.045));
      ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      const padX = Math.round(canvas.width * 0.04);
      const padY = Math.round(canvas.height * 0.05);
      const metrics = ctx.measureText(overlayText.trim());
      ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
      ctx.fillRect(padX - 14, canvas.height - padY - fontSize - 10, metrics.width + 28, fontSize + 20);
      ctx.fillStyle = overlayColor;
      ctx.fillText(overlayText.trim(), padX, canvas.height - padY);
      ctx.restore();
    }
  };

  useEffect(() => {
    if (!imageUrl) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgObjRef.current = img;
      renderCanvas();
    };
    img.src = imageUrl;
    return () => {
      imgObjRef.current = null;
    };
  }, [imageUrl]);

  useEffect(() => {
    renderCanvas();
  }, [brightness, contrast, saturate, grayscale, rotation, flipH, flipV, overlayText, overlayColor, showOriginal]);

  const handleFilePick = (file: File | null) => {
    if (!file) return;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    setImageUrl(URL.createObjectURL(file));
    setFileName(file.name.replace(/\.[^.]+$/, '') + '-edited.png');
    setBrightness(100);
    setContrast(100);
    setSaturate(100);
    setGrayscale(0);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setShowOriginal(false);
  };

  const resetAdjustments = () => {
    setBrightness(100);
    setContrast(100);
    setSaturate(100);
    setGrayscale(0);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setOverlayText('');
    setShowOriginal(false);
  };

  const exportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Canvas Workspace */}
      <div className="lg:col-span-8 titanium-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sheikh-border)] pb-3">
          <div className="flex items-center gap-2">
            <ImageIcon size={16} className="text-[var(--sheikh-accent)]" />
            <div>
              <h3 className="text-sm font-bold text-[var(--sheikh-text-strong)]">
                Interactive HTML5 Image Editor
              </h3>
              <p className="text-[11px] text-[var(--sheikh-text-muted)]">
                Client-side color grading, rotation, flip, badge overlay, before/after comparison &amp; lossless PNG export.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={uploadRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              onClick={() => uploadRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-xs font-mono text-[var(--sheikh-text)] inline-flex items-center gap-1.5"
            >
              <UploadCloud size={13} />
              Upload Image
            </button>
            {imageUrl && (
              <>
                <button
                  type="button"
                  onClick={() => setShowOriginal((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono inline-flex items-center gap-1.5 ${
                    showOriginal
                      ? 'bg-amber-500/15 border-amber-400/45 text-amber-300'
                      : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text)]'
                  }`}
                >
                  <Eye size={13} />
                  {showOriginal ? 'Original' : 'Edited'}
                </button>
                <button
                  type="button"
                  onClick={exportPng}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5"
                >
                  <Download size={13} />
                  Export PNG
                </button>
              </>
            )}
          </div>
        </div>

        {!imageUrl ? (
          <div
            onClick={() => uploadRef.current?.click()}
            className="h-96 rounded-xl border-2 border-dashed border-slate-700 hover:border-[var(--sheikh-accent)]/60 bg-[#07090F] flex flex-col items-center justify-center gap-3 cursor-pointer transition-colors"
          >
            <UploadCloud size={32} className="text-[var(--sheikh-accent)]" />
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              Drop or click to upload an image (PNG, JPG, WebP)
            </div>
            <div className="text-xs text-[var(--sheikh-text-muted)]">
              Edits render in real time on HTML5 Canvas — zero external uploads required.
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-[#050810] border border-[var(--sheikh-border)] p-3 flex items-center justify-center min-h-[380px] overflow-hidden">
            <canvas ref={canvasRef} className="max-w-full max-h-[520px] rounded-lg shadow-2xl" />
          </div>
        )}
      </div>

      {/* Right: Studio Controls */}
      <div className="lg:col-span-4 titanium-panel rounded-2xl p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-[var(--sheikh-border)] pb-2.5">
          <div className="flex items-center gap-2 text-xs font-mono uppercase text-[var(--sheikh-accent)]">
            <Sliders size={14} />
            Studio Controls
          </div>
          <button
            type="button"
            onClick={resetAdjustments}
            className="text-[11px] font-mono text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)] inline-flex items-center gap-1"
          >
            <RotateCcw size={12} />
            Reset
          </button>
        </div>

        <div className="space-y-3.5 text-xs">
          {[
            { label: 'Brightness', value: brightness, min: 30, max: 200, unit: '%', set: setBrightness },
            { label: 'Contrast', value: contrast, min: 30, max: 200, unit: '%', set: setContrast },
            { label: 'Saturation', value: saturate, min: 0, max: 220, unit: '%', set: setSaturate },
            { label: 'Monochrome', value: grayscale, min: 0, max: 100, unit: '%', set: setGrayscale },
          ].map((ctrl) => (
            <div key={ctrl.label} className="space-y-1">
              <div className="flex justify-between font-mono text-[11px]">
                <span className="text-[var(--sheikh-text)]">{ctrl.label}</span>
                <span className="text-[var(--sheikh-accent)] tabular-nums">
                  {ctrl.value}
                  {ctrl.unit}
                </span>
              </div>
              <input
                type="range"
                min={ctrl.min}
                max={ctrl.max}
                value={ctrl.value}
                onChange={(e) => ctrl.set(Number(e.target.value))}
                className="w-full accent-[var(--sheikh-accent)] cursor-pointer"
              />
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-[var(--sheikh-border)] space-y-2">
          <div className="text-[11px] font-mono uppercase text-[var(--sheikh-text-muted)]">Transform</div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="p-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-xs font-mono flex items-center justify-center gap-1"
            >
              <RotateCw size={13} />
              90°
            </button>
            <button
              type="button"
              onClick={() => setFlipH((v) => !v)}
              className={`p-2 rounded-lg border text-xs font-mono flex items-center justify-center gap-1 ${
                flipH
                  ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)]'
                  : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)]'
              }`}
            >
              <FlipHorizontal size={13} />
              Flip H
            </button>
            <button
              type="button"
              onClick={() => setFlipV((v) => !v)}
              className={`p-2 rounded-lg border text-xs font-mono flex items-center justify-center gap-1 ${
                flipV
                  ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)]'
                  : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)]'
              }`}
            >
              <FlipVertical size={13} />
              Flip V
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--sheikh-border)] space-y-2">
          <div className="text-[11px] font-mono uppercase text-[var(--sheikh-text-muted)] flex items-center gap-1.5">
            <Type size={12} />
            Title / Watermark Badge
          </div>
          <input
            type="text"
            value={overlayText}
            onChange={(e) => setOverlayText(e.target.value)}
            placeholder="e.g., SHEIKH AI · EXECUTIVE BRIEF"
            className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
          />
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-[var(--sheikh-text-muted)]">Badge Accent</span>
            <input
              type="color"
              value={overlayColor}
              onChange={(e) => setOverlayColor(e.target.value)}
              className="w-8 h-6 rounded border border-[var(--sheikh-border)] bg-transparent cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
