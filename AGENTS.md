# iGen ERP Mobile — UI & Style Guidelines

## Nhãn trạng thái / Nhãn màu (Status Badge — Bắt buộc)

Được phép sử dụng nhãn màu ở các tính năng phù hợp (trạng thái đơn từ, hợp đồng, công việc, bảng lương, tuyển dụng, đào tạo, báo giá, v.v.), nhưng **bắt buộc** phải dùng component chung `StatusBadge` (`src/components/StatusBadge.tsx`) hoặc tuân thủ chính xác cùng một style pastel phẳng:

- **Kích thước đồng bộ duy nhất** (mọi nhãn trạng thái / ưu tiên / phân loại phải cùng 1 kích thước, không dùng cái to cái nhỏ):
  - `borderRadius: 10`, `paddingHorizontal: 10`, `paddingVertical: 4`, `alignSelf: 'flex-start'`.
  - **Phẳng & sạch**: **không viền (`borderWidth: 0`)**, **không đổ bóng**, **không chấm tròn / icon bên trong**.
  - **Chữ**: `fontSize: 11.5`, `lineHeight: 15`, `fontWeight: '500'`, 1 dòng (`numberOfLines={1}`).
- **Bảng màu pastel chuẩn** (nền pastel nhẹ + chữ cùng tông đậm rõ nét):
  - `success` (Đã hoàn thành, Đã duyệt, Còn hiệu lực, Đạt, Đã thanh toán): nền `#E3F9E8`, chữ `#1F8A4C`
  - `info` (Đang thực hiện, Đang làm, Đang xử lý, Đang mở): nền `#E0F2FE`, chữ `#0284C7`
  - `warning` (Chờ duyệt, Kiểm tra, Sắp hết hạn, Bắt buộc): nền `#FEF3C7`, chữ `#B45309`
  - `danger` (Từ chối, Quá hạn, Hết hạn, Đã hủy, Đã chấm dứt): nền `#FEE2E2`, chữ `#DC2626`
  - `neutral` (Chưa bắt đầu, Bản nháp, Đã đóng): nền `#F1F5F9`, chữ `#475569`
  - `purple` (Phân loại/nhấn phụ khi cần): nền `#F3E8FF`, chữ `#7E22CE`
