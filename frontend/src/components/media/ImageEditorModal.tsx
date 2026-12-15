import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight,
  Circle,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Highlighter,
  Pencil,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Button, Chip, Dialog, IconButton } from '@/components/ui';

type AspectPreset = 'free' | '1:1' | '4:3' | '16:9';
type ToolMode = 'crop' | 'draw' | 'circle' | 'arrow' | 'highlight';

interface Point {
  x: number;
  y: number;
}

interface Annotation {
  tool: Exclude<ToolMode, 'crop'>;
  color: string;
  points: Point[];
}

/** Crop rectangle in normalized 0..1 image coordinates. */
interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ImageEditorModalProps {
  open: boolean;
  file: File | null;
  onClose: () => void;
  onSave: (blob: Blob, fileName: string) => void | Promise<void>;
}

const MARKUP_COLORS = ['#C97A16', '#B83B2E', '#1B5E4B', '#2D6A9F', '#FFFFFF'];
const DEFAULT_CANVAS_WIDTH_PX = 660;
const DEFAULT_CANVAS_HEIGHT_PX = 420;
const CANVAS_HORIZONTAL_PADDING_PX = 24;
const MIN_CANVAS_SIDE_PX = 220;
const MAX_CANVAS_HEIGHT_PX = 440;
const CANVAS_HEIGHT_VIEWPORT_RATIO = 0.48;

function aspectPresetRatio(preset: AspectPreset): number | null {
  if (preset === '1:1') return 1;
  if (preset === '4:3') return 4 / 3;
  if (preset === '16:9') return 16 / 9;
  return null;
}

function computeAspectCrop(
  preset: AspectPreset,
  img: HTMLImageElement | null,
  rotation: number
): CropRect {
  const targetRatio = aspectPresetRatio(preset);
  if (!targetRatio || !img) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  const isSwapped = rotation === 90 || rotation === 270;
  const baseW = isSwapped ? rawH : rawW;
  const baseH = isSwapped ? rawW : rawH;
  if (baseW <= 0 || baseH <= 0) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  const imgRatio = baseW / baseH;

  let w = 1;
  let h = 1;
  if (imgRatio > targetRatio) {
    w = targetRatio / imgRatio;
  } else {
    h = imgRatio / targetRatio;
  }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

export function ImageEditorModal({
  open,
  file,
  onClose,
  onSave,
}: ImageEditorModalProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({
    w: DEFAULT_CANVAS_WIDTH_PX,
    h: DEFAULT_CANVAS_HEIGHT_PX,
  });
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [aspect, setAspect] = useState<AspectPreset>('free');
  const [tool, setTool] = useState<ToolMode>('crop');
  const [color, setColor] = useState(MARKUP_COLORS[0]);
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 1, h: 1 });
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [activeAnnotation, setActiveAnnotation] = useState<Annotation | null>(null);
  const [applying, setApplying] = useState(false);
  const applyingRef = useRef(false);
  const dragStartRef = useRef<Point | null>(null);

  useEffect(() => {
    if (!open) return;
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(
        MIN_CANVAS_SIDE_PX,
        Math.floor(rect.width - CANVAS_HORIZONTAL_PADDING_PX)
      );
      const viewportCapH =
        typeof window !== 'undefined'
          ? Math.max(
              MIN_CANVAS_SIDE_PX,
              Math.min(
                MAX_CANVAS_HEIGHT_PX,
                Math.floor(window.innerHeight * CANVAS_HEIGHT_VIEWPORT_RATIO)
              )
            )
          : DEFAULT_CANVAS_HEIGHT_PX;
      setContainerSize((prev) =>
        prev.w === availW && prev.h === viewportCapH
          ? prev
          : { w: availW, h: viewportCapH }
      );
    };

    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [open]);

  useEffect(() => {
    if (!file || !open) {
      setImg(null);
      setApplying(false);
      applyingRef.current = false;
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      setImg(image);
      setRotation(0);
      setFlipH(false);
      setFlipV(false);
      setAspect('free');
      setTool('crop');
      setCrop({ x: 0, y: 0, w: 1, h: 1 });
      setAnnotations([]);
      setActiveAnnotation(null);
      setApplying(false);
      applyingRef.current = false;
    };
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, open]);

  const applyAspectPreset = (preset: AspectPreset) => {
    setAspect(preset);
    setCrop(computeAspectCrop(preset, img, rotation));
  };

  const handleRotate = (delta: number) => {
    setRotation((prev) => {
      const next = (prev + delta + 360) % 360;
      if (aspect !== 'free') {
        setCrop(computeAspectCrop(aspect, img, next));
      } else {
        setCrop({ x: 0, y: 0, w: 1, h: 1 });
      }
      return next;
    });
  };

  const drawAnnotation = (
    ctx: CanvasRenderingContext2D,
    ann: Annotation,
    cw: number,
    ch: number
  ) => {
    if (ann.points.length < 2) return;
    ctx.save();
    ctx.strokeStyle = ann.color;
    ctx.fillStyle = ann.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const p0 = { x: ann.points[0].x * cw, y: ann.points[0].y * ch };
    const pLast = {
      x: ann.points[ann.points.length - 1].x * cw,
      y: ann.points[ann.points.length - 1].y * ch,
    };

    if (ann.tool === 'draw' || ann.tool === 'highlight') {
      ctx.lineWidth =
        ann.tool === 'highlight' ? Math.max(14, cw * 0.025) : Math.max(3, cw * 0.006);
      ctx.globalAlpha = ann.tool === 'highlight' ? 0.35 : 1;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < ann.points.length; i++) {
        ctx.lineTo(ann.points[i].x * cw, ann.points[i].y * ch);
      }
      ctx.stroke();
    } else if (ann.tool === 'circle') {
      ctx.lineWidth = Math.max(3, cw * 0.006);
      const rx = Math.abs(pLast.x - p0.x) / 2;
      const ry = Math.abs(pLast.y - p0.y) / 2;
      const cx = (p0.x + pLast.x) / 2;
      const cy = (p0.y + pLast.y) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(2, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ann.tool === 'arrow') {
      ctx.lineWidth = Math.max(3, cw * 0.006);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(pLast.x, pLast.y);
      ctx.stroke();
      const angle = Math.atan2(pLast.y - p0.y, pLast.x - p0.x);
      const headLen = Math.max(12, cw * 0.025);
      ctx.beginPath();
      ctx.moveTo(pLast.x, pLast.y);
      ctx.lineTo(
        pLast.x - headLen * Math.cos(angle - Math.PI / 6),
        pLast.y - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.moveTo(pLast.x, pLast.y);
      ctx.lineTo(
        pLast.x - headLen * Math.cos(angle + Math.PI / 6),
        pLast.y - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.stroke();
    }
    ctx.restore();
  };

  const renderPreview = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return;
    const rawW = img.naturalWidth || img.width;
    const rawH = img.naturalHeight || img.height;
    if (rawW <= 0 || rawH <= 0) return;

    const isSwapped = rotation === 90 || rotation === 270;
    const naturalW = isSwapped ? rawH : rawW;
    const naturalH = isSwapped ? rawW : rawH;

    const maxW = containerSize.w;
    const maxH = containerSize.h;
    const scale = Math.min(1, maxW / naturalW, maxH / naturalH);
    const cw = Math.max(1, Math.round(naturalW * scale));
    const ch = Math.max(1, Math.round(naturalH * scale));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    canvas.width = Math.max(1, Math.round(cw * dpr));
    canvas.height = Math.max(1, Math.round(ch * dpr));
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    const drawW = rawW * scale;
    const drawH = rawH * scale;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    for (const ann of annotations) {
      drawAnnotation(ctx, ann, cw, ch);
    }
    if (activeAnnotation) {
      drawAnnotation(ctx, activeAnnotation, cw, ch);
    }

    const cx = crop.x * cw;
    const cy = crop.y * ch;
    const rw = crop.w * cw;
    const rh = crop.h * ch;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, cw, cy);
    ctx.fillRect(0, cy + rh, cw, ch - (cy + rh));
    ctx.fillRect(0, cy, cx, rh);
    ctx.fillRect(cx + rw, cy, cw - (cx + rw), rh);

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx + 1, cy + 1, Math.max(0, rw - 2), Math.max(0, rh - 2));
    ctx.restore();
  }, [img, rotation, flipH, flipV, annotations, activeAnnotation, crop, containerSize]);

  useEffect(() => {
    renderPreview();
  }, [renderPreview]);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (applyingRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    dragStartRef.current = pt;
    if (tool !== 'crop') {
      setActiveAnnotation({ tool, color, points: [pt, pt] });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStartRef.current) return;
    const pt = getNormalizedPoint(e);
    if (tool === 'crop') {
      const start = dragStartRef.current;
      const targetRatio = aspectPresetRatio(aspect);

      if (targetRatio && img) {
        const rawW = img.naturalWidth || img.width;
        const rawH = img.naturalHeight || img.height;
        const isSwapped = rotation === 90 || rotation === 270;
        const baseW = isSwapped ? rawH : rawW;
        const baseH = isSwapped ? rawW : rawH;
        const imgRatio = baseW / baseH;

        const dirX = pt.x >= start.x ? 1 : -1;
        const dirY = pt.y >= start.y ? 1 : -1;
        let w = Math.max(0.05, Math.abs(pt.x - start.x));
        let h = (w * imgRatio) / targetRatio;

        const maxW = dirX > 0 ? 1 - start.x : start.x;
        const maxH = dirY > 0 ? 1 - start.y : start.y;
        if (w > maxW) {
          w = maxW;
          h = (w * imgRatio) / targetRatio;
        }
        if (h > maxH) {
          h = maxH;
          w = (h * targetRatio) / imgRatio;
        }

        const x = dirX > 0 ? start.x : start.x - w;
        const y = dirY > 0 ? start.y : start.y - h;
        setCrop({
          x: Math.max(0, x),
          y: Math.max(0, y),
          w: Math.max(0.05, Math.min(1, w)),
          h: Math.max(0.05, Math.min(1, h)),
        });
      } else {
        const x = Math.min(start.x, pt.x);
        const y = Math.min(start.y, pt.y);
        const w = Math.max(0.05, Math.abs(pt.x - start.x));
        const h = Math.max(0.05, Math.abs(pt.y - start.y));
        setCrop({ x, y, w: Math.min(1 - x, w), h: Math.min(1 - y, h) });
      }
    } else if (activeAnnotation) {
      if (tool === 'draw' || tool === 'highlight') {
        setActiveAnnotation({
          ...activeAnnotation,
          points: [...activeAnnotation.points, pt],
        });
      } else {
        setActiveAnnotation({
          ...activeAnnotation,
          points: [activeAnnotation.points[0], pt],
        });
      }
    }
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    if (activeAnnotation) {
      setAnnotations((prev) => [...prev, activeAnnotation]);
      setActiveAnnotation(null);
    }
  };

  const handleApply = () => {
    if (!img || !file || applyingRef.current) return;
    applyingRef.current = true;
    setApplying(true);

    const rawW = img.naturalWidth || img.width;
    const rawH = img.naturalHeight || img.height;
    const isSwapped = rotation === 90 || rotation === 270;
    const fullW = isSwapped ? rawH : rawW;
    const fullH = isSwapped ? rawW : rawH;

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = fullW;
    fullCanvas.height = fullH;
    const fctx = fullCanvas.getContext('2d');
    if (!fctx) {
      applyingRef.current = false;
      setApplying(false);
      return;
    }

    fctx.save();
    fctx.translate(fullW / 2, fullH / 2);
    fctx.rotate((rotation * Math.PI) / 180);
    fctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    fctx.drawImage(img, -rawW / 2, -rawH / 2, rawW, rawH);
    fctx.restore();

    for (const ann of annotations) {
      drawAnnotation(fctx, ann, fullW, fullH);
    }

    const sx = Math.max(0, Math.min(fullW - 1, Math.round(crop.x * fullW)));
    const sy = Math.max(0, Math.min(fullH - 1, Math.round(crop.y * fullH)));
    const outW = Math.max(1, Math.min(fullW - sx, Math.round(crop.w * fullW)));
    const outH = Math.max(1, Math.min(fullH - sy, Math.round(crop.h * fullH)));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const octx = outCanvas.getContext('2d');
    if (!octx) {
      applyingRef.current = false;
      setApplying(false);
      return;
    }

    octx.drawImage(fullCanvas, sx, sy, outW, outH, 0, 0, outW, outH);

    const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    outCanvas.toBlob(
      async (blob) => {
        try {
          if (blob) {
            await onSave(blob, file.name);
          }
        } finally {
          applyingRef.current = false;
          setApplying(false);
        }
      },
      mime,
      0.9
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !applyingRef.current) onClose();
      }}
      title={t('imageEditor.title')}
      size="xl"
      sheetOnMobile
      footer={
        <>
          <Button variant="ghost" disabled={applying} onClick={onClose}>
            {t('app.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={handleApply}
            loading={applying}
            disabled={!img}
          >
            {t('imageEditor.applyUpload')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="sm"
              variant={tool === 'crop' ? 'primary' : 'secondary'}
              disabled={applying}
              onClick={() => setTool('crop')}
            >
              <Crop className="h-3.5 w-3.5" />
              {t('imageEditor.crop')}
            </Button>
            <Button
              size="sm"
              variant={tool === 'draw' ? 'primary' : 'secondary'}
              disabled={applying}
              onClick={() => setTool('draw')}
            >
              <Pencil className="h-3.5 w-3.5" />
              {t('imageEditor.toolDraw')}
            </Button>
            <Button
              size="sm"
              variant={tool === 'circle' ? 'primary' : 'secondary'}
              disabled={applying}
              onClick={() => setTool('circle')}
            >
              <Circle className="h-3.5 w-3.5" />
              {t('imageEditor.toolCircle')}
            </Button>
            <Button
              size="sm"
              variant={tool === 'arrow' ? 'primary' : 'secondary'}
              disabled={applying}
              onClick={() => setTool('arrow')}
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              {t('imageEditor.toolArrow')}
            </Button>
            <Button
              size="sm"
              variant={tool === 'highlight' ? 'primary' : 'secondary'}
              disabled={applying}
              onClick={() => setTool('highlight')}
            >
              <Highlighter className="h-3.5 w-3.5" />
              {t('imageEditor.toolHighlight')}
            </Button>
          </div>

          <div className="flex items-center gap-1.5">
            <IconButton
              variant="secondary"
              disabled={applying}
              aria-label={t('imageEditor.rotateLeft')}
              title={t('imageEditor.rotateLeft')}
              onClick={() => handleRotate(-90)}
            >
              <RotateCcw className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </IconButton>
            <IconButton
              variant="secondary"
              disabled={applying}
              aria-label={t('imageEditor.rotateRight')}
              title={t('imageEditor.rotateRight')}
              onClick={() => handleRotate(90)}
            >
              <RotateCw className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </IconButton>
            <IconButton
              variant={flipH ? 'primary' : 'secondary'}
              disabled={applying}
              aria-label={t('imageEditor.flipH')}
              title={t('imageEditor.flipH')}
              onClick={() => setFlipH((v) => !v)}
            >
              <FlipHorizontal2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </IconButton>
            <IconButton
              variant={flipV ? 'primary' : 'secondary'}
              disabled={applying}
              aria-label={t('imageEditor.flipV')}
              title={t('imageEditor.flipV')}
              onClick={() => setFlipV((v) => !v)}
            >
              <FlipVertical2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </IconButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[var(--ink-muted)] font-medium">{t('imageEditor.crop')}:</span>
            {(['free', '1:1', '4:3', '16:9'] as AspectPreset[]).map((preset) => (
              <Chip
                key={preset}
                selected={aspect === preset}
                disabled={applying}
                onClick={() => applyAspectPreset(preset)}
              >
                {preset === 'free' ? t('imageEditor.aspectFree') : preset}
              </Chip>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              {MARKUP_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={applying}
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full border-2 cursor-pointer transition-transform disabled:opacity-50 ${
                    color === c
                      ? 'border-[var(--ink-primary)] scale-110'
                      : 'border-[var(--border-subtle)]'
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                />
              ))}
            </div>
            <Button
              size="sm"
              variant="ghost"
              disabled={applying || annotations.length === 0}
              onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
            >
              <Undo2 className="h-3.5 w-3.5" />
              {t('imageEditor.undoMarkup')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={applying || annotations.length === 0}
              onClick={() => setAnnotations([])}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('imageEditor.clearMarkup')}
            </Button>
          </div>
        </div>

        <div
          ref={containerRef}
          className="bg-[var(--surface-inset)] rounded-[var(--radius-card)] p-3 flex items-center justify-center overflow-hidden min-h-[200px] sm:min-h-[260px]"
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="block touch-none cursor-crosshair rounded-[var(--radius-control)]"
          />
        </div>
      </div>
    </Dialog>
  );
}
