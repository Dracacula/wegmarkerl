import React, { createContext, useCallback, useContext, useState } from 'react';
import * as RadixToast from '@radix-ui/react-toast';
import { cva } from 'class-variance-authority';
import { X } from 'lucide-react';

export const toastVariants = cva('atlas-popover px-3.5 py-2.5 flex items-center gap-3 text-sm', {
  variants: {
    tone: {
      default: '',
      danger: 'border-s-4 border-s-[var(--danger)]',
    },
  },
  defaultVariants: {
    tone: 'default',
  },
});

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone?: 'default' | 'danger';
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((item: Omit<ToastItem, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...item, id }]);
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      <RadixToast.Provider swipeDirection="right">
        {children}
        {toasts.map((toast) => (
          <RadixToast.Root
            key={toast.id}
            open
            duration={toast.durationMs ?? 4000}
            onOpenChange={(open) => {
              if (!open) dismiss(toast.id);
            }}
            className={toastVariants({ tone: toast.tone })}
          >
            <div className="min-w-0 flex-1">
              <RadixToast.Title className="font-medium text-[var(--ink-primary)]">
                {toast.title}
              </RadixToast.Title>
              {toast.description && (
                <RadixToast.Description className="text-xs text-[var(--ink-muted)] mt-0.5">
                  {toast.description}
                </RadixToast.Description>
              )}
            </div>
            {toast.actionLabel && toast.onAction && (
              <RadixToast.Action altText={toast.actionLabel} asChild>
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    dismiss(toast.id);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded-[var(--radius-control)] bg-[var(--route-primary)] text-[var(--ink-inverse)] cursor-pointer shrink-0"
                >
                  {toast.actionLabel}
                </button>
              </RadixToast.Action>
            )}
            <RadixToast.Close
              aria-label="Close"
              className="h-9 w-9 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-[var(--radius-control)] text-[var(--ink-muted)] atlas-interactive cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </RadixToast.Close>
          </RadixToast.Root>
        ))}
        <RadixToast.Viewport
          style={{ bottom: 'calc(var(--chrome-bottom, 0px) + 12px + var(--safe-bottom))' }}
          className="fixed inset-x-3 sm:inset-x-auto sm:end-4 z-[100] flex flex-col gap-2 w-auto sm:w-full max-w-[380px] mx-auto sm:mx-0 outline-none"
        />
      </RadixToast.Provider>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
