# Flash Sale Concurrency Engine · chứng minh khả năng chịu tranh chấp

Dự án số một trên CV Backend. Dùng đúng [repo Flash Sale](https://github.com/qwan30/Flash-Sale-Concurrency-Engine); checkout local inventory-flashsale-system là dự án khác.

## 1. Trước khi nộp · 60–90 phút

- [x] Chạy một cặp đối chứng tại revision `04f51080fd0919f1f7bf80f2e695e84e1c943c44`, 5.000 request mỗi lượt, 100 thread và 1.000 đơn vị tồn. Redis Lua với compensation đạt đúng 1.000 đơn, 4.000 lần hết hàng và 0 lần bán vượt tồn. MySQL conditional ghi đủ 1.000 đơn và 0 lần bán vượt tồn, nhưng trả 18 lỗi tạo đơn và 180 phản hồi 429. Chênh lệch counter khóa MySQL là 18 và 0. Số lịch sử 833 → 0 đã được bỏ khỏi CV. [Hướng dẫn benchmark tại revision đã chạy](https://github.com/qwan30/Flash-Sale-Concurrency-Engine/blob/04f51080fd0919f1f7bf80f2e695e84e1c943c44/docs/performance/BENCHMARKING.md)

## 2. Sau khi nộp · tái lập

- [x] Hai lượt đã dùng cùng bước reset và warmup. File JTL lưu mã tình trạng HTTP và mã kết quả ứng dụng cho từng mẫu. Đã dừng trước các lượt lặp còn lại do ca MySQL không đạt điều kiện lỗi. Cần xác định nguyên nhân HTTP 429 trước phép so sánh tốc độ có lặp.
- [x] Tắt broker Kafka của lab, tạo đơn và gửi lại cùng idempotency key. Sau khi bật broker, outbox chuyển từ `FAILED` sang `PUBLISHED`. MySQL có một đơn và một dòng outbox. Consumer kiểm thử đọc được hai bản ghi Kafka cùng key và cùng SHA-256 payload. Tác động nghiệp vụ ở consumer chưa được đo.

## 3. Demo và điểm dừng

- [x] Chuẩn bị kịch bản đọc kết quả từ mã ứng dụng, số đơn và tồn kho. Khi phỏng vấn, giải thích Lua bảo vệ thao tác Redis, transaction MySQL ghi đơn và outbox, còn compensation khôi phục tồn Redis nếu ghi DB lỗi. [Kịch bản và kết quả](../backend-execution.md)
- [ ] Thực hành demo ba phút có bấm giờ.

[Quay lại master plan](../../../plan-strategy-apply-job-momo.md)
