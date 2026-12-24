import React from 'react';

/** Public page; its address is the privacy policy link on the Google OAuth consent screen. */
const SECTIONS: Array<[string, string]> = [
  [
    'Dữ liệu chúng tôi thu thập',
    'Họ tên, địa chỉ email và ảnh đại diện của tài khoản. Khi bạn đăng nhập bằng Google, BadmintonAI chỉ nhận ba thông tin này từ Google và không nhận mật khẩu Google của bạn. Ngoài ra còn có video, đường dẫn YouTube, thông tin trận đấu, ghi chú và nội dung trò chuyện với AI Coach do bạn cung cấp.',
  ],
  [
    'Mục đích sử dụng',
    'Tạo và xác thực tài khoản, gửi email đặt lại mật khẩu và báo kết quả phân tích, phân tích trận đấu và hiển thị kết quả cho bạn.',
  ],
  [
    'Lưu trữ và bên xử lý',
    'Dữ liệu được lưu và xử lý trên hạ tầng của các nhà cung cấp dịch vụ đám mây. Câu hỏi gửi cho AI Coach được chuyển tới Google Gemini để tạo câu trả lời. Chúng tôi không bán dữ liệu của bạn.',
  ],
  [
    'Lưu trên trình duyệt',
    'Trình duyệt của bạn lưu mã đăng nhập để giữ phiên làm việc. Đăng xuất sẽ xóa mã này.',
  ],
  [
    'Quyền của bạn',
    'Bạn có thể yêu cầu xem, sửa hoặc xóa dữ liệu của mình qua email hỗ trợ hiển thị trên màn hình đăng nhập Google.',
  ],
];

export const PrivacyPage: React.FC = () => (
  <div className="max-w-3xl mx-auto py-6 font-vn space-y-5">
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold text-ink">Chính sách quyền riêng tư</h1>
      <p className="text-sm text-ink/70 mt-1">BadmintonAI là đồ án PBL6, Trường Đại học Bách Khoa, Đại học Đà Nẵng.</p>
    </div>
    {SECTIONS.map(([title, body]) => (
      <section key={title}>
        <h2 className="text-base font-bold text-ink">{title}</h2>
        <p className="text-sm text-ink/80 mt-1 leading-relaxed">{body}</p>
      </section>
    ))}
  </div>
);
