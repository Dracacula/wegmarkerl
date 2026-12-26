import type { Ref } from 'react';
import { cn } from '@/lib/utils';
import { NOTE_CUT } from '../../config/noteDesigns';
import { FOCUS } from '../../config/shell';

export type Ring = 'focus' | 'hover' | undefined;

export interface ReadAll {
  name: string;
  open(origin: HTMLElement): void;
}

export interface ScrolledReadAll extends ReadAll {
  buttonRef: Ref<HTMLButtonElement>;
  onFocused(focused: boolean): void;
  onHovered(hovered: boolean): void;
}

/** Covers an element that does not show everything. */
export function ReadTrigger({ name, open }: ReadAll) {
  return (
    <button
      type="button"
      data-turn-through="true"
      className={cn('pointer-events-auto', NOTE_CUT.trigger, FOCUS, 'focus-visible:outline-offset-2')}
      aria-label={name}
      title={name}
      onClick={(event) => open(event.currentTarget)}
    />
  );
}

/** Lies behind an element that scrolls: takes the taps beside the scroller and shows the ring of the button inside, which would be cut off there. */
export function ReadTriggerUnder({ name, open, ring }: ReadAll & { ring: Ring }) {
  return (
    <button
      type="button"
      data-turn-through="true"
      data-read-under=""
      data-ring={ring}
      className={cn('pointer-events-auto -z-10', NOTE_CUT.trigger, NOTE_CUT.triggerUnder)}
      aria-hidden="true"
      tabIndex={-1}
      title={name}
      onClick={(event) => open(event.currentTarget)}
    />
  );
}

/** Lies on the content, so a wheel or a finger on it scrolls. */
export function ReadTriggerInside({ name, open, buttonRef, onFocused, onHovered }: ScrolledReadAll) {
  return (
    <button
      ref={buttonRef}
      type="button"
      data-turn-through="true"
      data-read-inside=""
      className="pointer-events-auto absolute inset-0 cursor-pointer border-0 bg-transparent p-0 outline-none"
      aria-label={name}
      title={name}
      onFocus={(event) => onFocused(event.currentTarget.matches(':focus-visible'))}
      onBlur={() => onFocused(false)}
      onPointerEnter={(event) => onHovered(event.pointerType === 'mouse')}
      onPointerLeave={() => onHovered(false)}
      onClick={(event) => {
        event.stopPropagation();
        open(event.currentTarget);
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    />
  );
}
