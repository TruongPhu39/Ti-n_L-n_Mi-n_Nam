import React from 'react';
import { X } from 'lucide-react';

interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#2a0a1d] border-t sm:border border-pink-400/30 shadow-2xl text-pink-50">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 sm:px-6 py-4 bg-[#2a0a1d]/95 border-b border-pink-400/20 backdrop-blur-sm">
          <h2
            id="rules-modal-title"
            className="font-display text-lg sm:text-xl font-bold text-pink-200"
          >
            Luật Chơi Kim Chi Tiến Lên
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="p-2 rounded-xl text-pink-200/80 hover:text-white hover:bg-pink-900/60 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 text-sm sm:text-base leading-relaxed text-pink-100/90 pb-safe">
          <section className="space-y-1.5">
            <h3 className="font-semibold text-pink-300">
              01. Thứ tự quân bài & chất
            </h3>
            <p className="text-pink-100/80">
              Giá trị tăng dần:{' '}
              <span className="font-mono text-pink-50">
                3 &lt; 4 &lt; 5 &lt; 6 &lt; 7 &lt; 8 &lt; 9 &lt; 10 &lt; J &lt; Q
                &lt; K &lt; A &lt; 2 (Heo)
              </span>
              . Thứ tự chất:{' '}
              <span className="font-semibold text-pink-50">
                ♠ Bích &lt; ♣ Chuồn &lt; ♦ Rô &lt; ♥ Cơ
              </span>
              . Ván đầu người cầm <strong>3♠</strong> đánh trước (kèm 3♠); các ván
              sau người về Nhất đi trước.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-pink-300">
              02. Các bộ bài hợp lệ
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-pink-100/80">
              <li>
                <strong>Rác (Lẻ):</strong> 1 lá bài bất kỳ.
              </li>
              <li>
                <strong>Đôi:</strong> 2 lá cùng số. <strong>Sám cô:</strong> 3 lá
                cùng số.
              </li>
              <li>
                <strong>Sảnh:</strong> Từ 3 lá liên tiếp trở lên (từ 3 đến A,{' '}
                <em>không chứa lá 2</em>).
              </li>
              <li>
                <strong>Tứ quý:</strong> 4 lá cùng số.
              </li>
              <li>
                <strong>Đôi thông:</strong> 3 đôi liên tiếp trở lên (không chứa
                đôi 2).
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-pink-300">
              03. Luật Chặt Heo & Tính Tiền VNĐ
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-pink-100/80">
              <li>
                <strong>3 Đôi thông:</strong> Chặt 1 lá 2 hoặc 3 đôi thông nhỏ hơn.
              </li>
              <li>
                <strong>Tứ quý:</strong> Chặt 1 lá 2, Đôi 2, 3 đôi thông hoặc Tứ
                quý nhỏ hơn.
              </li>
              <li>
                <strong>4 Đôi thông:</strong> Chặt 1 lá 2, Đôi 2, 3 đôi thông, Tứ
                quý hoặc 4 đôi thông nhỏ hơn.
              </li>
              <li>
                <strong>Mức cược VNĐ:</strong> Ví dụ cược{' '}
                <span className="font-mono text-pink-50">1.000 VNĐ</span> — mỗi
                lần chặt Heo / chặt Hàng trong ván sẽ được{' '}
                <strong>cộng trừ trực tiếp ngay lúc chặt</strong>; cuối ván chỉ
                tính tiền theo số lá bài / thứ hạng còn lại.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-pink-300">
              04. Tới Trắng & Hai chế độ chơi
            </h3>
            <p className="text-pink-100/80">
              <strong>Tới Trắng</strong> thắng ngay khi chia bài nếu có: Sảnh rồng
              (3→A), 6 Đôi, 5 Đôi thông, Tứ quý Heo, hoặc Tứ quý 3 ở ván đầu.
            </p>
            <p className="text-pink-100/80">
              <strong>Miền Nam Chuẩn:</strong> Đánh tới khi đủ Nhất, Nhì, Ba, Bét.{' '}
              <strong>Đếm Lá:</strong> Ván kết thúc ngay khi 1 người hết bài, 3
              người còn lại đền theo số lá cộng tiền Thối/Cóng.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
