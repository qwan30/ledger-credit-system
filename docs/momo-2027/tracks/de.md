# Track Data Engineering

Track có điều kiện khi Quân muốn làm ingestion, chất lượng và vận hành dữ liệu. So JD Data hiện hành với phần sở hữu thực tế; biên tập CV từ bản Backend hoặc AI theo dự án mạnh hơn.

## 1. Chốt điều kiện và bằng chứng

- [ ] Mở JD đúng vị trí và địa điểm từ [MoMo Talent](https://momo.careers/momo-talent). Ghi ngày kiểm, GPA, tiếng Anh, thời gian có thể đi làm và minh chứng thực tế.
- [ ] Ưu tiên đọc theo thứ tự [Financial Data Pipeline](../projects/data.md) → [AML](../projects/aml.md) → [Ledger Credit](../projects/ledger.md).
- [ ] Dẫn một pipeline replay được và một phép đối chiếu nguồn–đích. Kiểm repository public hoặc chuẩn bị artifact được phép chia sẻ. Chỉ dùng claim throughput có workload và cấu hình.

## 2. Từ nộp đến vòng kỹ thuật

- [ ] Khi chọn track này làm hồ sơ chính, kiểm PDF, tự nộp một bản, lưu xác nhận. Dùng cùng lịch cognitive và đề bấm giờ trong master. Cập nhật theo thư mời thực tế.
- [ ] Luyện SQL window/CTE, CDC, watermark, schema evolution, partition, backfill và dedup. Mock một dashboard sai tổng tiền sau khi job retry; lần ngược về grain, event time và checkpoint.

## 3. Mock, leadership và kết quả

- [ ] Demo restart/backfill trên dữ liệu tổng hợp và đối chiếu count, freshness, tổng theo currency. Giải thích cho stakeholder cách phát hiện báo cáo thiếu dữ liệu và khi nào số liệu đã đủ để dùng.
- [ ] Sau mock ghi câu trả lời sai, evidence còn thiếu và ngày làm lại. Sau vòng thật, ghi feedback, hạn phản hồi. Khi có offer, đối chiếu track, địa điểm, ngày bắt đầu, lịch học và hạn trả lời.

[Master plan và lịch chung](../../../plan-strategy-apply-job-momo.md)
