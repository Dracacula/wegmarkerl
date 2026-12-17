import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

export interface FloatingPoint {
  x: number;
  y: number;
}

export interface UseFloatingToolboxOptions {
  designMode: boolean;
  isSpread: boolean;
  panelWidthPx?: number;
  handleSizePx?: number;
}

const EDGE_MARGIN_PX = 12;
const TOP_SAFE_PX = 64;
const DRAG_THRESHOLD_PX = 6;

function clampPoint(
  x: number,
  y: number,
  itemW: number,
  itemH: number
): FloatingPoint {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(EDGE_MARGIN_PX, window.innerWidth - itemW - EDGE_MARGIN_PX);
  const maxY = Math.max(TOP_SAFE_PX, window.innerHeight - itemH - EDGE_MARGIN_PX);
  return {
    x: Math.round(Math.max(EDGE_MARGIN_PX, Math.min(maxX, x))),
    y: Math.round(Math.max(TOP_SAFE_PX, Math.min(maxY, y))),
  };
}

function snapHandleToNearestEdge(
  x: number,
  y: number,
  handleSize: number
): FloatingPoint {
  if (typeof window === 'undefined') return { x, y };
  const clamped = clampPoint(x, y, handleSize, handleSize);
  const center = clamped.x + handleSize / 2;
  const distLeft = center;
  const distRight = window.innerWidth - center;
  const snapThreshold = 44;
  if (distLeft <= snapThreshold) {
    return { x: EDGE_MARGIN_PX, y: clamped.y };
  }
  if (distRight <= snapThreshold) {
    return {
      x: Math.max(EDGE_MARGIN_PX, window.innerWidth - handleSize - EDGE_MARGIN_PX),
      y: clamped.y,
    };
  }
  return clamped;
}

export function useFloatingToolbox({
  designMode,
  isSpread,
  panelWidthPx = 324,
  handleSizePx = 48,
}: UseFloatingToolboxOptions) {
  const [toolboxOpen, setToolboxOpen] = useState(false);

  const [panelPos, setPanelPos] = useState<FloatingPoint>(() =>
    clampPoint(
      typeof window !== 'undefined' ? window.innerWidth - panelWidthPx - 16 : 900,
      72,
      panelWidthPx,
      160
    )
  );

  const [handlePos, setHandlePos] = useState<FloatingPoint>(() =>
    clampPoint(
      typeof window !== 'undefined' ? window.innerWidth - handleSizePx - 16 : 320,
      typeof window !== 'undefined' ? window.innerHeight - handleSizePx - 28 : 680,
      handleSizePx,
      handleSizePx
    )
  );

  const prevDesignModeRef = useRef(designMode);
  useEffect(() => {
    if (designMode && !prevDesignModeRef.current) {
      setToolboxOpen(true);
    } else if (!designMode && prevDesignModeRef.current) {
      setToolboxOpen(false);
    }
    prevDesignModeRef.current = designMode;
  }, [designMode]);

  useEffect(() => {
    const onResize = () => {
      setPanelPos((prev) => clampPoint(prev.x, prev.y, panelWidthPx, 160));
      setHandlePos((prev) => clampPoint(prev.x, prev.y, handleSizePx, handleSizePx));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [handleSizePx, panelWidthPx]);

  const minimizeToolbox = useCallback(() => {
    setToolboxOpen(false);
  }, []);

  const expandToolbox = useCallback(() => {
    setToolboxOpen(true);
  }, []);

  const toggleToolbox = useCallback(() => {
    setToolboxOpen((prev) => !prev);
  }, []);

  const startPanelDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest('button, input, select, textarea')) return;
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const origin = panelPos;
      const effectiveWidth = isSpread
        ? panelWidthPx
        : Math.min(panelWidthPx, typeof window !== 'undefined' ? window.innerWidth - 24 : panelWidthPx);

      const onMove = (ev: PointerEvent) => {
        setPanelPos(
          clampPoint(
            origin.x + (ev.clientX - startX),
            origin.y + (ev.clientY - startY),
            effectiveWidth,
            140
          )
        );
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [isSpread, panelPos, panelWidthPx]
  );

  const handleDraggedRef = useRef(false);

  const startHandleDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const origin = handlePos;
      let dragged = false;
      handleDraggedRef.current = false;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!dragged && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        dragged = true;
        handleDraggedRef.current = true;
        setHandlePos(clampPoint(origin.x + dx, origin.y + dy, handleSizePx, handleSizePx));
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (dragged) {
          setHandlePos(
            snapHandleToNearestEdge(
              origin.x + (ev.clientX - startX),
              origin.y + (ev.clientY - startY),
              handleSizePx
            )
          );
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [handlePos, handleSizePx]
  );

  const handleFloatingButtonClick = useCallback(() => {
    if (handleDraggedRef.current) {
      handleDraggedRef.current = false;
      return;
    }
    setToolboxOpen(true);
  }, []);

  return {
    toolboxOpen,
    panelPos,
    handlePos,
    minimizeToolbox,
    expandToolbox,
    toggleToolbox,
    startPanelDrag,
    startHandleDrag,
    handleFloatingButtonClick,
  };
}
