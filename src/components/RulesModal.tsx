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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-[#0d241b] border border-emerald-800/70 shadow-2xl text-stone-100">
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#0d241b]/95 border-b border-emerald-800/60 backdrop-blur-sm">
          <h2
            id="rules-modal-title"
            className="font-display text-xl font-bold text-amber-200"
          >
            Luật Chơi Tiến Lên Miền Nam
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="p-2 rounded-lg text-stone-300 hover:text-white hover:bg-emerald-900/60 transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-sm sm:text-base leading-relaxed text-stone-200">
          <section className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              01. Thứ tự quân bài & chất
            </h3>
            <p className="text-stone-300">
              Giá trị tăng dần:{' '}
              <span className="font-mono text-stone-100">
                3 &lt; 4 &lt; 5 &lt; 6 &lt; 7 &lt; 8 &lt; 9 &lt; 10 &lt; J &lt; Q
                &lt; K &lt; A &lt; 2 (Heo)
              </span>
              . Thứ tự chất:{' '}
              <span className="font-semibold text-stone-100">
                ♠ Bích &lt; ♣ Chuồn &lt; ♦ Rô &lt; ♥ Cơ
              </span>
              . Ván đầu tiên người giữ <strong>3♠</strong> được đánh trước (lượt
              đầu phải kèm 3♠); các ván sau người về Nhất ván trước đánh trước.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              02. Các bộ bài hợp lệ
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-stone-300">
              <li>
                <strong>Rác (Lẻ):</strong> 1 lá bài bất kỳ.
              </li>
              <li>
                <strong>Đôi:</strong> 2 lá cùng số. <strong>Sám cô:</strong> 3 lá
                cùng số.
              </li>
              <li>
                <strong>Sảnh:</strong> Từ 3 lá liên tiếp trở lên (từ 3 đến A,{' '}
                <em>không chứa lá 2</em>). So sánh theo lá lớn nhất của sảnh.
              </li>
              <li>
                <strong>Tứ quý:</strong> 4 lá cùng số.
              </li>
              <li>
                <strong>Đôi thông:</strong> 3 đôi liên tiếp trở lên (ví dụ: 55-66-77,
                không chứa đôi 2).
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              03. Luật Chặt Heo & Chặt Hàng
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-stone-300">
              <li>
                <strong>3 Đôi thông:</strong> Chặt được 1 lá 2 (Heo) hoặc 3 đôi thông
                nhỏ hơn.
              </li>
              <li>
                <strong>Tứ quý:</strong> Chặt được 1 lá 2, Đôi 2 (Đôi Heo), 3 đôi
                thông, hoặc Tứ quý nhỏ hơn.
              </li>
              <li>
                <strong>4 Đôi thông:</strong> Chặt được 1 lá 2, Đôi 2, 3 đôi thông,
                Tứ quý, hoặc 4 đôi thông nhỏ hơn.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              04. Tới Trắng & Hai chế độ tính điểm
            </h3>
            <p className="text-stone-300">
              <strong>Tới Trắng</strong> thắng ngay khi chia bài nếu có: Sảnh rồng
              (3→A), 6 Đôi, 5 Đôi thông, Tứ quý Heo, hoặc Tứ quý 3 ở ván đầu.
            </p>
            <p className="text-stone-300">
              <strong>Miền Nam Chuẩn:</strong> Đánh đến khi tìm đủ Nhất, Nhì, Ba,
              Bét. Người Bét bị tính phạt nếu còn giữ 2 hoặc Hàng (Thối).{' '}
              <strong>Đếm Lá:</strong> Ván kết thúc ngay khi có 1 người hết bài;
              3 người còn lại đền theo số lá còn trên tay cộng tiền Thối/Cóng.
            </p>
          </section>

          <section className="pt-2 border-t border-emerald-800/60 text-xs text-stone-400">
            Phím tắt trên máy tính: <span className="font-mono text-stone-200">Enter</span>{' '}
            để đánh bài · <span className="font-mono text-stone-200">P</span> bỏ lượt ·{' '}
            <span className="font-mono text-stone-200">H</span> gợi ý ·{' '}
            <span className="font-mono text-stone-200">S</span> xếp bài.
          </section>
        </div>
      </div>
    </div>
  );
};
