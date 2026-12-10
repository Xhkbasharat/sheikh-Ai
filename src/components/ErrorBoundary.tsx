import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[SHEIKH AI ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#04070E] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-2xl border border-cyan-400/25 bg-[#0A101F]/90 p-8 shadow-2xl space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
                <AlertTriangle size={22} />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-white">SHEIKH AI Recovery Shield</h1>
                <p className="text-xs text-slate-400">
                  A component encountered an unexpected state and was safely isolated.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-4 py-3 font-mono text-xs text-amber-200 break-words">
              {this.state.errorMessage}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                }}
                className="px-4 py-2 rounded-lg bg-cyan-400 text-slate-950 font-semibold text-xs hover:bg-cyan-300 transition-colors"
              >
                Retry Render
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 text-xs flex items-center gap-2 transition-colors"
              >
                <RefreshCw size={13} />
                Reload Operating System
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
