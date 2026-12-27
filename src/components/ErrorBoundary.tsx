import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'حدث خطأ غير متوقع.' };
  }

  componentDidCatch(error: Error) {
    console.error('Itqan UI error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#FAFBFC] p-6 text-center">
          <div className="w-full max-w-md rounded-xl border border-[#E5EAF0] bg-white p-8">
            <h1 className="text-lg font-semibold text-[#22304A]">تعذر عرض هذه الصفحة</h1>
            <p className="mt-2 text-sm text-[#5C6B82]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-lg bg-[#1F7A70] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#186259] transition-colors cursor-pointer"
            >
              إعادة تحميل التطبيق
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
