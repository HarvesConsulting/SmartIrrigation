import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ErrorBoundary extends React.Component<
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
      errorMessage: error?.message || 'Unexpected error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let isEn = false;
      try {
        isEn = typeof window !== 'undefined' && localStorage.getItem('app_language') === 'en';
      } catch {
        isEn = false;
      }
      return (
        <div className="min-h-screen bg-gray-200 dark:bg-black flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-gray-900 rounded-[2rem] p-7 shadow-2xl border border-red-200 dark:border-red-900/50 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-900/30 text-red-500 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-black text-gray-900 dark:text-white">
              {isEn ? 'Something went wrong' : 'Виникла помилка додатку'}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-medium leading-relaxed break-words">
              {isEn
                ? 'Please reload the page to restore your dashboard.'
                : 'Перезавантажте сторінку, щоб відновити роботу панелі.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider shadow-md transition-all active:scale-95"
            >
              <RefreshCw className="w-4 h-4" />
              {isEn ? 'Reload' : 'Перезавантажити'}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
