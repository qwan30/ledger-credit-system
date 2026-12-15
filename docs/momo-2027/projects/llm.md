# LLM Factual Verification · tái lập một kết quả nghiên cứu

Nguồn cho CV AI (28). Đối chiếu manuscript, bộ dữ liệu và revision ở research-paper với từng con số trên PDF.

## 1. Trước khi dùng CV AI

- [ ] Chọn một claim và lập bảng mẫu số, split, metric, model và commit. Kiểm 4.608+ trials, +43,75 điểm phần trăm và 0/360 với đúng thí nghiệm, ghi rõ mức độ hoàn thành bản thảo và quyền công khai dữ liệu.

## 2. Replay sau nộp

- [ ] Từ artifact đã đóng băng, tái tạo một bảng bằng lệnh có sẵn. So một verifier luật với một model trên cùng đầu vào. Tách false accept và false reject, nêu giới hạn nhãn, đối chứng, holdout và khoảng bất định. Xin ngân sách riêng nếu cần inference trả phí.

## 3. Đầu ra

- [ ] Một figure/table có thể tái tạo và ví dụ verifier sai. Luyện giải thích kết quả 0 lỗi quan sát trên cỡ mẫu hữu hạn. Gỡ số liệu chưa đối chứng khỏi CV; không dùng trạng thái bản thảo làm bằng chứng đã công bố.

[Quay lại master plan](../../../plan-strategy-apply-job-momo.md)
