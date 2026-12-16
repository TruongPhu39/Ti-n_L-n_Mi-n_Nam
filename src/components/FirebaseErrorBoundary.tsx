import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Đã xảy ra lỗi kết nối dữ liệu.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#071811] text-stone-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#0b2319] border border-emerald-800/70 p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-amber-200">
              Không thể đồng bộ phòng chơi
            </h2>
            <p className="text-sm text-stone-300 leading-relaxed">
              Kết nối tới máy chủ phòng bài gặp sự cố tạm thời. Bạn có thể tải
              lại trang để tiếp tục.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-lg bg-amber-400 text-stone-950 font-semibold text-sm hover:bg-amber-300 transition-colors"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
