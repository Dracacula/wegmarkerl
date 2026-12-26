import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';
import { Input, type InputProps } from '@/components/ui';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { cn } from '@/lib/utils';

export interface AuthLayoutProps {
  brandTo?: string;
  showLogout?: boolean;
  mainClassName?: string;
  boxClassName?: string;
  children: React.ReactNode;
}

export function AuthLayout({
  brandTo,
  showLogout = false,
  mainClassName,
  boxClassName,
  children,
}: AuthLayoutProps) {
  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--surface)] sm:bg-[var(--canvas)] text-[var(--ink-primary)]">
      <AppHeader
        leading={<BrandMark to={brandTo} />}
        trailing={<SettingsMenu showLogout={showLogout} />}
      />
      <main className={cn('flex-1 flex flex-col sm:items-center sm:justify-center sm:p-6 sm:atlas-contour', mainClassName)}>
        <div
          className={cn(
            'w-full sm:max-w-[400px] px-4 py-6 sm:p-8 sm:bg-[var(--surface)] sm:rounded-[var(--radius-card)] sm:border sm:border-[var(--border-subtle)] sm:shadow-[var(--elevation-card)]',
            boxClassName
          )}
        >
          {children}
        </div>
      </main>
    </div>
  );
}

export function PasswordInput({
  className = '',
  ...props
}: Omit<InputProps, 'type' | 'placeholder'>) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`pe-11 ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')}
        aria-pressed={visible}
        className="absolute top-0.5 end-0.5 h-10 w-10 sm:h-9 sm:w-9 coarse:h-10 coarse:w-10 inline-flex items-center justify-center rounded-[var(--radius-control)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] atlas-interactive cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
