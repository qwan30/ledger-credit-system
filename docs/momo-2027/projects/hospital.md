# AI Hospital · truy xuất đúng quyền và kiểm chứng câu trả lời

Dự án AI chính, dự án thứ ba trên CV Backend. README local mô tả trạng thái AI evaluation có điều kiện. Dùng dữ liệu tổng hợp và kiểm lại adapter ở revision chọn. [Repo](https://github.com/qwan30/chat-hospital-system)

## 1. Trước khi nộp · 30–45 phút

- [ ] Một câu hỏi, hai người dùng khác quyền, một nguồn thiếu citation. Chạy demo dữ liệu giả và chỉ ra điểm lọc quyền trước retrieval, câu trả lời, nguồn và lần từ chối. Kiểm claim 670+ pytest theo revision. Nếu chỉ có fixture thì ghi rõ.

## 2. Sau khi nộp · baseline

- [ ] Khóa corpus, phiên bản model, rubric. Xác định case còn draft, tách development và holdout theo tài liệu/người bệnh giả. Chạy hybrid retrieval hiện có qua adapter thật, lưu câu trả lời và nguồn. Chưa dùng case thiếu nhãn để tính kết quả chính.

## 3. Thử một cải tiến mỗi lần

- [ ] Đối chiếu router bằng luật với quyết định có cấu trúc, kể cả Jev nếu có quyền và ngân sách. Thử route SQL cho sự kiện có cấu trúc, hybrid cho văn bản; chỉ thử graph/temporal nếu baseline sai trên câu nhiều bước hoặc nguồn lỗi thời. Kiểm claim theo đoạn và thời điểm, hiệu chỉnh ngưỡng từ chối trên development.

## 4. Nghiệm thu và kể chuyện

- [ ] Trên cùng holdout đo retrieval recall, tỷ lệ claim được nguồn hỗ trợ, trả lời được và từ chối nhầm, lộ dữ liệu khác quyền, chi phí/p95. Dừng rollout khi gặp lỗi phân quyền. Giữ cách đơn giản nhất đạt chất lượng cần thiết. Demo một câu đúng, một câu phải từ chối và một giới hạn còn lại.

[Quay lại master plan](../../../plan-strategy-apply-job-momo.md)
