import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onResetWorkspace?: () => void;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering issue occurred.',
    };
  }

  private handleRecover = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onResetWorkspace?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-8 max-w-lg rounded-2xl bg-[#11111B] border border-rose-500/35 p-6 text-left space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F5F3FF]">
                Studio view paused to protect your work
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9292A6]">
                Your scripts, projects, and saved WAV audio remain stored safely inside IndexedDB on this device.
              </p>
            </div>
          </div>

          {this.state.message && (
            <p className="rounded-xl bg-[#09090F] border border-white/[0.06] px-3.5 py-2.5 text-xs text-rose-200 font-mono-tabular break-words">
              {this.state.message}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRecover}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A78BFA] px-4 text-xs font-semibold text-[#09090F] hover:bg-[#E9D5FF]"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Return to Studio Home</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[#191925] border border-white/[0.08] px-4 text-xs font-medium text-[#E9D5FF]"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
