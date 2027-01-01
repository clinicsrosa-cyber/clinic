import React from 'react';
import { getCurrentLanguage, TRANSLATIONS } from '../lib/i18n';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    const t = TRANSLATIONS[getCurrentLanguage()];
    return { hasError: true, message: error.message || t.common.unexpectedError };
  }

  componentDidCatch(error: Error) {
    console.error('Rosa UI error:', error);
  }

  render() {
    if (this.state.hasError) {
      const t = TRANSLATIONS[getCurrentLanguage()];
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F8F9F4] p-6 text-center">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-8">
            <h1 className="text-lg font-bold text-[#0B3F3A]">{t.common.cannotDisplayPage}</h1>
            <p className="mt-2 text-sm text-[#4E615C]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#082F2B] transition-colors cursor-pointer"
            >
              {t.common.reloadApp}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
