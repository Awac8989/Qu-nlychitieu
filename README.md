# Quản Lý Chi Tiêu

Ứng dụng quản lý chi tiêu cá nhân **100% offline** cho Android & iOS (React Native 0.88 + TypeScript + WatermelonDB SQLite + Redux Toolkit + MMKV).

- **Repository**: https://github.com/Awac8989/Qu-nlychitieu
- **Application ID / Bundle ID**: `com.awac8989.quanlychitieu`

## Tính năng chính

- **Chi tiêu hàng ngày**: thêm, sửa, xóa giao dịch; tự động gợi ý danh mục từ lịch sử tiêu đề; máy tính biểu thức trực tiếp trong ô nhập tiền; hỗ trợ hoàn tiền (Refund).
- **Thu nhập & Công nợ**: ghi nhận dòng tiền vào (Money In) và theo dõi vay/cho vay theo từng người (Debts/Debtors) tách biệt với tổng chi tiêu tháng.
- **Danh mục tùy biến**: tạo/sửa/xóa danh mục với icon, màu sắc và kéo thả sắp xếp thứ tự.
- **Ngân sách & Báo cáo**: biểu đồ tròn (Donut chart), lịch nhiệt (Heatmap calendar), trung bình chi tiêu/ngày và hạn mức ngân sách tháng tự chia theo số ngày còn lại.
- **Widget & Quick Add**: widget màn hình chính, Quick Settings tile và launcher shortcuts trên Android; Quick Add & Shortcuts trên iOS.
- **Sao lưu cục bộ**: xuất/nhập toàn bộ dữ liệu JSON, xuất CSV, tùy chỉnh giao diện Sáng/Tối và tiền tệ ISO 4217.

## Privacy

- 100% offline: bản release không khai báo quyền `INTERNET`.
- Toàn bộ dữ liệu lưu cục bộ bằng SQLite trên thiết bị, không có máy chủ, không theo dõi người dùng.
- Chạy `bun run check:no-read` để kiểm tra không có quyền nhạy cảm trong manifest/dependencies.

## Phát triển & Build cục bộ

### Yêu cầu môi trường

- Node.js >= 22.13
- Bun >= 1.4.4
- Android SDK (API 37, Build-Tools 37.0.0, NDK 28.0.12916984, CMake 3.22.1)

### Cài đặt & chạy

```bash
git clone https://github.com/Awac8989/Qu-nlychitieu.git
cd Qu-nlychitieu
bun install

# Chạy Android
bun run android

# Kiểm tra chất lượng mã nguồn & test
bun run typecheck
bun run lint
bun run format:check
bun run test
bun run test:sqlite
bun run check:no-read
```

## License

Dự án được phát hành theo giấy phép **GNU General Public License v3.0 or later** — xem chi tiết trong file [LICENSE](LICENSE) và [NOTICE](NOTICE).
