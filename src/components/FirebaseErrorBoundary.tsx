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
        <div className="min-h-screen w-full velvet-pink-table text-pink-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-[#2d0c20] border border-pink-400/30 p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-pink-200">
              Kim Chi Tiến Lên — Lỗi đồng bộ
            </h2>
            <p className="text-sm text-pink-100/80 leading-relaxed">
              Kết nối tới máy chủ phòng bài gặp sự cố tạm thời. Bạn có thể tải
              lại trang để tiếp tục.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-3 rounded-xl bg-pink-500 text-white font-semibold text-sm hover:bg-pink-400 transition-colors min-h-[44px]"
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
