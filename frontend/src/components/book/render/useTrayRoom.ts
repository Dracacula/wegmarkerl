import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DOUBLE_PRESS_MS } from '../config/design';

/** The old room stays while a pointer is down on the book and for `DOUBLE_PRESS_MS` after: rescaling then would break a drag or double press. */
export function useTrayRoom(height: number) {
  const [room, setRoom] = useState(height);
  const [pressed, setPressed] = useState(false);
  const pointers = useRef(new Set<number>());
  const holdUntil = useRef(0);

  const onPress = useCallback(({ pointerId }: { pointerId: number }) => {
    pointers.current.add(pointerId);
    holdUntil.current = Date.now() + DOUBLE_PRESS_MS;
    setPressed(true);
  }, []);

  useEffect(() => {
    if (!pressed) return;
    const lift = (event: PointerEvent) => {
      pointers.current.delete(event.pointerId);
      if (pointers.current.size === 0) setPressed(false);
    };
    window.addEventListener('pointerup', lift, true);
    window.addEventListener('pointercancel', lift, true);
    return () => {
      window.removeEventListener('pointerup', lift, true);
      window.removeEventListener('pointercancel', lift, true);
    };
  }, [pressed]);

  useLayoutEffect(() => {
    if (room === height) return;
    const comesOrGoes = room === 0 || height === 0;
    if (pressed && !comesOrGoes) return;
    const left = comesOrGoes ? 0 : holdUntil.current - Date.now();
    if (left <= 0) {
      setRoom(height);
      return;
    }
    const timer = setTimeout(() => setRoom(height), left);
    return () => clearTimeout(timer);
  }, [height, room, pressed]);

  return { room, onPress };
}
