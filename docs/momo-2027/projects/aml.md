# Financial Crime Intelligence · từ cảnh báo đến hồ sơ điều tra

Track chính ML Engineering, bổ trợ AI và Data. Checkout financial-crime-intelligence-platform có README mô tả TraceBench, feature theo thời điểm và so sánh batch/stream.

## 1. Trước khi chọn track · 45 phút

- [ ] Chọn một alert tổng hợp và truy được transaction, feature, model version, evidence ID. Với Backend hiện tại chỉ chuẩn bị ví dụ dự phòng.

## 2. Thực nghiệm sau nộp

- [ ] Chốt thời điểm cutoff, chia train/validation/test theo thời gian. So logistic regression, LightGBM và graph model trên cùng cửa sổ, ngân sách cảnh báo và seeds. Kiểm dữ liệu tương lai bằng ca biên. Đo precision ở ngân sách review cố định, recall, PR-AUC, biến thiên và độ trễ.

## 3. Từ model tới người dùng

- [ ] Replay cùng chuỗi sự kiện qua batch và stream, so feature và score theo từng ID. Chèn duplicate, late event, restart. Demo điều tra viên mở alert, đối chiếu evidence và ghi phản hồi. Giữ baseline khi model phức tạp không tăng số alert đúng ở cùng sức xử lý.

[Quay lại master plan](../../../plan-strategy-apply-job-momo.md)
