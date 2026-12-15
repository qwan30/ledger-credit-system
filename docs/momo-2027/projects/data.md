# Financial Data Pipeline · từ nguồn dữ liệu tới bảng đối soát

Ứng viên dự án cho Data Engineering. README local mô tả platform Java/DDD với nhiều source và sink. Cần xác minh remote công khai và một đường chạy thật trước khi đưa vào CV.

## 1. Chọn phạm vi

- [ ] Chọn một nguồn transaction giả và một bảng đích. Chốt grain, schema, event time, khóa dedup, điều kiện quarantine và cách biểu diễn số tiền. Ghi nguồn gốc dataset.

## 2. Chạy từ đầu đến cuối

- [ ] Nạp batch ban đầu, thêm incremental với event trùng, đến muộn và lỗi schema. Dừng job giữa chừng, resume rồi backfill một ngày. Đối chiếu count, distinct ID và tổng tiền theo currency giữa nguồn và đích.

## 3. Bàn giao

- [ ] Lưu manifest, checkpoint, SQL kiểm, lag và hướng dẫn replay. Demo một bản ghi từ nguồn tới báo cáo. Nếu repo chưa có đường chạy công khai, dùng phần batch/stream được chứng minh ở AML cho hồ sơ Data.

[Quay lại master plan](../../../plan-strategy-apply-job-momo.md)
