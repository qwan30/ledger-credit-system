# Tự luyện Technical và Leadership cho Backend

FAQ MoMo nêu ba hình thức Technical Assessment có thể gặp: bài lập trình, bài làm tại nhà hoặc phỏng vấn kỹ thuật. Thư mời của vòng tuyển cung cấp hình thức và yêu cầu áp dụng. Phỏng vấn bằng tiếng Việt. [FAQ MoMo](https://momo.careers/momo-talent#faqs)

## Bài lập trình · 35 phút

**15 phút.** Viết hàm Java nhận một danh sách idempotency key theo thứ tự đến và trả về khóa xuất hiện lần thứ hai sớm nhất. Ví dụ [A, B, B, A] trả B. Danh sách rỗng, một phần tử hoặc toàn khóa khác nhau trả kết quả rỗng. Giải thích điều kiện cần để thời gian trung bình là O(n).

**20 phút.** Với bảng journal_entry của Ledger, tìm transfer có hơn một journal với sourceOperationType bằng INTERBANK_TRANSFER_COMPENSATION. Trả cột transferRequestId và số journal bù, bỏ dòng có transferRequestId rỗng. Mô tả vì sao kiểm số journal cần đi kèm kiểm postings hoặc số dư.

<details>
<summary>Kiểm lời giải</summary>

Java dùng HashSet và đi từ trái sang phải. Lần đầu add trả false chính là khóa cần tìm. Bộ nhớ tăng theo số khóa khác nhau. Thời gian trung bình phụ thuộc chi phí băm và so sánh khóa.

```sql
SELECT "transferRequestId", COUNT(*) AS compensation_count
FROM journal_entry
WHERE "sourceOperationType" = 'INTERBANK_TRANSFER_COMPENSATION'
  AND "transferRequestId" IS NOT NULL
GROUP BY "transferRequestId"
HAVING COUNT(*) > 1
ORDER BY "transferRequestId";
```

Mỗi journal có thể cân bằng debit và credit nhưng toàn giao dịch vẫn hoàn thừa nếu có hai journal bù hợp lệ. Kiểm số dư cuối, hướng và số tiền của postings, và quan hệ giữa các journal với transfer.

</details>

## Bài làm tại nhà · 60 phút

Đề tự luyện giao một service nhận sự kiện thanh toán và ghi kết quả trong một database. Vẽ hoặc triển khai hợp đồng API, idempotency và một ca hồi phục khi sự kiện đến muộn. Kèm một lệnh chạy, một đối chứng trước/sau và ghi rõ dữ liệu mô phỏng. Nếu nộp bài thật, đọc quy định công cụ và khai cách dùng AI nếu thư mời yêu cầu.

Tự chấm mỗi tiêu chí từ 0 đến 2. Chấm 0 nếu thiếu, 1 nếu chỉ giải thích, 2 nếu có bằng chứng.

| Tiêu chí | Bằng chứng đạt 2 điểm |
|---|---|
| Hợp đồng API | Ví dụ request hợp lệ, trường hợp dữ liệu sai và phản hồi có trạng thái rõ. |
| Idempotency | Phát lại cùng yêu cầu và kiểm đúng một tác động. |
| Đồng thời | Hai sự kiện tranh cùng transfer. Kết quả cuối và tiền được kiểm chính xác. |
| Khôi phục | Một sự kiện đến muộn hoặc mâu thuẫn đi vào audit trail mà không ghi tiền lần nữa. |
| Tái hiện | Một lệnh chạy, fixture giả, phạm vi kết quả và phần còn mở. |

## Phỏng vấn kỹ thuật · 25 phút

1. **8 phút cho Ledger.** Vẽ API, transfer row, adapter, journal và audit. Giải thích vì sao lấy khóa trước khi đọc trạng thái. Nêu số dư ban đầu 250.000, sau ghi nợ 246.000 và sau đúng một bút toán bù 250.000 đơn vị nhỏ nhất. [Demo và kết quả](backend-execution.md)
2. **8 phút cho Flash Sale.** Vẽ Redis, MySQL, outbox và Kafka. Nêu điều xảy ra khi client thử lại trong lúc broker tắt. Giải thích hai bản ghi Kafka giống nhau có thể dẫn đến hai tác động ở consumer nếu consumer thiếu cơ chế chống lặp. [Kế hoạch Flash Sale](projects/flash.md)
3. **9 phút cho AI Hospital.** Mô tả một yêu cầu được phép, một yêu cầu ngoài phạm vi và một câu trả lời thiếu nguồn. Nêu cách xác nhận trước retrieval và trường hợp kiểm chỉ dùng model stub. [Kế hoạch AI Hospital](projects/hospital.md)

## Leadership · 20 phút

Luyện ba câu, mỗi câu 90 giây. Đưa tình huống, trách nhiệm của mình, hành động cụ thể và kết quả quan sát được. Dùng số liệu dự án đã có trong hồ sơ. Điền số liệu hoặc phản hồi UAT từ ghi chép thực tế của Quân.

| Câu hỏi | Gợi ý câu chuyện |
|---|---|
| Một lỗi bạn đã tìm nguyên nhân tới cùng | Lỗi WebSocket hoặc concurrent write lúc UAT ở FPT. Chọn một lỗi, nêu việc mình làm và cách nhóm biết bản sửa có tác dụng. |
| Khi nào bạn đổi ý dựa trên dữ liệu? | Benchmark Flash Sale phân biệt mã HTTP và kết quả nghiệp vụ. Nêu điểm khiến phải bỏ tuyên bố so sánh tốc độ khỏi CV. |
| Bạn sẽ phục vụ người dùng khi tiền ở trạng thái chờ thế nào? | Mô tả thông báo, thời điểm nên kiểm lại, hướng tự tra cứu và cách giảm bấm gửi lại. Chọn một số đo như thời gian ở trạng thái chờ hoặc tỷ lệ phải gọi hỗ trợ. |

[Quay lại hồ sơ Backend](backend-execution.md)
