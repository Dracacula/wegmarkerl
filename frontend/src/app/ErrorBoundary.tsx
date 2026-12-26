import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import i18n from '@/i18n';
import { Button } from '@/components/ui';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReload?: () => void;
  /** Stands in for the children only, instead of the page that says the app has crashed. */
  fallback?: (retry: () => void) => React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Unhandled UI error:', error, info);
  }

  private handleReload = () => {
    if (this.props.onReload) {
      this.props.onReload();
      return;
    }
    window.location.reload();
  };

  private retry = () => this.setState({ hasError: false });

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback(this.retry);
      return (
        <div
          role="alert"
          className="min-h-[100dvh] flex items-center justify-center p-6 bg-[var(--canvas)] text-[var(--ink-primary)]"
        >
          <div className="atlas-card max-w-md w-full p-6 text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-full bg-[var(--danger-soft)] text-[var(--danger-ink)] inline-flex items-center justify-center">
              <AlertCircle className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base font-semibold text-[var(--ink-primary)]">
                {i18n.t('app.crashTitle')}
              </h1>
              <p className="text-sm text-[var(--ink-muted)]">
                {i18n.t('app.crashDescription')}
              </p>
            </div>
            <div className="pt-1 flex justify-center">
              <Button variant="primary" onClick={this.handleReload}>
                <RefreshCw className="h-4 w-4" />
                {i18n.t('app.reload')}
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
