import type { ComponentPropsWithRef, PointerEvent } from 'react';

type Owned = 'value' | 'onChange' | 'onPointerDown' | 'type';

type ElementInputProps = { value: string | null | undefined; onValue(value: string): void } & (
  | ({ multiline?: false } & Omit<ComponentPropsWithRef<'input'>, Owned>)
  | ({ multiline: true } & Omit<ComponentPropsWithRef<'textarea'>, Owned>)
);

const stopDrag = (e: PointerEvent) => e.stopPropagation();

/** A field typed straight onto an element. The press must not reach the element, which would drag it. */
export function ElementInput({ value, onValue, ...props }: ElementInputProps) {
  const shared = { value: value ?? '', onPointerDown: stopDrag };
  if (props.multiline) {
    const { multiline: _, className = '', ...rest } = props;
    return <textarea {...rest} {...shared} className={`bg-transparent border-0 outline-none ${className}`} onChange={(e) => onValue(e.target.value)} />;
  }
  const { multiline: _, className = '', ...rest } = props;
  return <input {...rest} {...shared} type="text" className={`bg-transparent border-0 outline-none ${className}`} onChange={(e) => onValue(e.target.value)} />;
}
