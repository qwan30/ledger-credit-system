# MoMo Talent 2027 · Hồ sơ Backend

**Vị trí đã đối chiếu ngày 10/12/2026:** Trainee – Software Engineering, hướng Backend, TP.HCM. Hạn ứng tuyển trường công bố là **18:00 ngày 15/12/2026**, giờ Việt Nam. [MoMo Talent](https://momo.careers/momo-talent) · [JD Software Engineering](https://momo.careers/jobs/trainee-software-engineering-backend-frontend-mobile-20521) · [Thông báo FPT University](https://daihoc.fpt.edu.vn/hcm/momo-chuong-trinh-tuyen-dung-va-dao-tao-tai-nang-tre-thuong-nien-cua-momo/)

## Chốt hồ sơ

| Hạng mục | Trạng thái ngày 10/12 |
|---|---|
| CV | Đã xuất `Tran-Thanh-Quan_MoMo-Talent-2027_Backend.pdf`. Kiểm một trang, văn bản trích xuất, thứ tự Flash Sale → Ledger → AI Hospital và tám liên kết. CV dùng kết quả Redis Lua của một lượt chạy local, với 1.000 đơn, 4.000 lượt hết hàng và 0 bán vượt tồn. Các số 833 → 0, 670+ và 300–500 đã được lược. |
| GPA và bảng điểm | CV ghi 8.0/10. PDF bảng điểm hiện có liệt kê điểm từng học phần. Phần văn bản trích xuất chưa cho thấy GPA tích lũy. FAQ yêu cầu ảnh hoặc bản scan bảng điểm mới nhất hiển thị rõ GPA. Đối chiếu bảng điểm của trường trước khi dùng. Form có ví dụ nhập cả hệ 4 và hệ 10, còn JD ghi mức 3.0/4.0 trở lên. [FAQ MoMo](https://momo.careers/momo-talent#faqs) |
| Tiếng Anh | JD ghi IELTS 6.0, TOEIC 800, Cambridge C1 hoặc tương đương. Trang tổng quan ghi TOEIC 750. Lấy JD của vị trí làm mốc để kiểm minh chứng thực tế. |
| Lịch làm việc | Form hỏi có thể làm toàn thời gian từ **22/02/2027**. Đối chiếu lịch học, đồ án và ngày bảo vệ trước khi chọn. |
| Cổng ứng tuyển | Đã mở form thật đến bước xem trường cần điền. Bảng điểm và CV là bắt buộc, tối đa 5 MB mỗi tệp. Mỗi ứng viên chọn một vị trí. Form yêu cầu đồng ý xử lý dữ liệu cá nhân. Chờ Quân xác nhận thông tin và tự nộp theo kế hoạch. [FAQ MoMo](https://momo.careers/momo-talent#faqs) |
| Portfolio | Bản build local đã hiển thị Flash Sale → Ledger → AI Hospital và đủ ba liên kết GitHub ở 390 px. Website công khai hiện vẫn đặt AI Hospital trước Ledger. [Portfolio](https://quanmariodev.id.vn/) · [GitHub](https://github.com/qwan30) |

## Bằng chứng cho ba dự án

| Dự án | Nội dung dùng trong CV và phỏng vấn |
|---|---|
| Flash Sale | Đã chạy một cặp JMeter 5.000 yêu cầu/lượt trên revision `04f51080fd0919f1f7bf80f2e695e84e1c943c44`. Redis Lua ghi 1.000 đơn, 0 bán vượt tồn và 0 lỗi ngoài kết quả hết hàng. MySQL conditional có 198 phản hồi ngoài kết quả hết hàng nên dừng trước các lượt lặp dành cho so sánh tốc độ. [Repo tại revision đã chạy](https://github.com/qwan30/Flash-Sale-Concurrency-Engine/tree/04f51080fd0919f1f7bf80f2e695e84e1c943c44) |
| Ledger | PostgreSQL 17 và API NestJS. Cố tình giữ lại callback cuối của simulator, cho đối soát và callback tranh cùng một transfer, rồi phát lại sự kiện. Bản gốc của ca từ chối cho số dư 254.000 thay vì 250.000. Bản sửa cho trạng thái `COMPENSATED`, số dư 250.000 và đúng một journal bù. Ca thành công kết thúc `SETTLED`, số dư 246.000 và đúng một journal ghi nhận ban đầu. [Ca tích hợp](../../tests/integration/transfers.spec.ts) |
| AI Hospital | Đã chạy `python -m pytest -p no:cacheprovider tests/test_chat_harness.py -q` trên checkout local dựa trên `47a4124936bd05d4507fb2ed77dc881bedf02634`, có thay đổi làm việc. Kết quả 14/14 test, gồm từ chối truy cập bệnh nhân ngoài phạm vi, lọc nguồn không được phép và từ chối khi evidence thiếu ID. Dùng SQLite in-memory, dữ liệu giả và model stub. [Repo tại revision đã đối chiếu](https://github.com/qwan30/chat-hospital-system/tree/47a4124936bd05d4507fb2ed77dc881bedf02634) |

## Demo Flash Sale trong ba phút

| Kết quả trên 5.000 yêu cầu, 100 thread, tồn đầu 1.000 | MySQL conditional | Redis Lua + compensation |
|---|---:|---:|
| Đơn được ghi | 1.000 | 1.000 |
| Từ chối vì tồn kho | 3.802 | 4.000 |
| Lỗi tạo đơn trong response body | 18 | 0 |
| Phản hồi HTTP 429 | 180 | 0 |
| Lỗi chờ khóa theo counter MySQL | 18 | 0 |
| Đơn bán vượt tồn | 0 | 0 |

1. **0:00–0:50.** Mở cấu hình hai lượt. Mỗi lượt reset MySQL và Redis về 1.000 đơn vị, sau đó gửi 5.000 yêu cầu mua một đơn vị qua `POST /orders`. Cả hai ghi đúng 1.000 đơn và tồn MySQL về 0.
2. **0:50–1:50.** Đọc JTL theo cặp HTTP code và mã trong response body. Mã HTTP 200 cũng xuất hiện với từ chối do hết hàng và lỗi tạo đơn. MySQL phát sinh 18 lỗi chờ khóa và 180 phản hồi mang nhãn rate-limit. Nguyên nhân của nhóm 429 cần được xác minh từ fallback đang nhận nhiều loại lỗi.
3. **1:50–3:00.** Giải thích luồng Redis Lua giữ tồn → transaction ghi đơn và outbox → worker chuyển sự kiện sang Kafka. Nếu transaction lỗi, compensation trả tồn Redis. Lượt Redis cuối có tồn Redis và MySQL cùng bằng 0. Kết quả một cặp chạy này hỗ trợ demo dự án trên máy local. Để kết luận tốc độ, cần hai bên đạt tiêu chí lỗi và chạy đủ các lượt lặp.

**Ca phục hồi Kafka.** Khi broker tắt, một đơn đã ghi bền vững và outbox chuyển sang `FAILED`. Gửi lại cùng idempotency key trả đúng mã đơn ban đầu. Sau khi khởi động broker, outbox chuyển sang `PUBLISHED`. MySQL giữ một đơn, một dòng outbox, tồn giảm từ 2 xuống 1. Consumer kiểm thử đọc hai record cùng key và cùng SHA-256 payload tại partition 0, offsets 2020 và 2021. Ca này chứng minh broker có thể nhận trùng khi phục hồi. Tác động nghiệp vụ ở consumer chưa được đo.

## Demo Ledger trong ba phút

Dùng database PostgreSQL **riêng cho test**. Harness xóa dữ liệu các bảng ứng dụng trước mỗi ca. Cài dependencies, đặt `DATABASE_URL` tới database test, rồi chạy từ thư mục gốc của repo.

```powershell
npm ci
npm run prisma:generate
npx vitest run tests/integration/transfers.spec.ts -t "reconciles a missing callback"
```

1. **0:00–0:45.** Khởi tạo giao dịch 4.000 đơn vị nhỏ nhất qua API. Số dư từ 250.000 xuống 246.000. Chỉ có sự kiện gửi và xác nhận tiếp nhận. Giao dịch ở `PENDING_EXTERNAL`.
2. **0:45–1:45.** Đối soát qua Ops đúng lúc callback đến. Hai request cùng chờ một row trong PostgreSQL. Bản sửa lấy khóa trước khi đọc trạng thái, rồi ghi provider event, kết quả và audit trong một transaction.
3. **1:45–3:00.** Phát lại callback rồi gửi một kết quả trái ngược. Mở hồ sơ đối soát để xem cùng lúc trạng thái đã ghi sổ, callback mâu thuẫn, postings và audit. Ca `SETTLED` giữ một journal ghi nhận ban đầu. Ca `COMPENSATED` có thêm đúng một journal bù. Hai ca dùng rail mô phỏng với dữ liệu giả.

### Chạy worker và xem hồ sơ của một giao dịch

```powershell
npx vitest run tests/integration/reconciliation-job.spec.ts
npx tsx scripts/inspect-reconciliation.ts <transfer-uuid>
```

Ca worker kiểm việc đăng ký lịch và gửi job qua pg-boss thật sau khi khởi động lại. Ca kiểm chủ động gửi job và chỉnh thời điểm thử trước đó để tái hiện đợt retry. Worker quét mỗi phút, mặc định đợi 300 giây và ghi thời điểm thử theo UTC. Giao dịch đủ tuổi và có ACK của đúng provider được đưa vào đối soát. Khi provider chưa có kết quả, giao dịch tiếp tục pending. [Worker và ca kiểm](../../tests/integration/reconciliation-job.spec.ts)

Với token Ops, Auditor hoặc Admin, gọi `GET /api/v1/ops/transfers/{id}/reconciliation-evidence`. API và CLI dùng cùng một snapshot chỉ đọc. Số tiền xuất dạng chuỗi đơn vị nhỏ nhất để giữ chính xác. Hai lượt đọc liên tiếp trả cùng dữ liệu khi không có ghi xen giữa. [Hợp đồng API](../05-api/api-contract.md#interbank-reconciliation-evidence) · [Ca kiểm phân quyền](../../tests/integration/ops.spec.ts) · [Lệnh điều tra](../../scripts/inspect-reconciliation.ts)

### Kết quả kiểm chứng Ledger

- `npm run verify:full` qua migrate, lint, typecheck, build, 120 unit test và 21 integration test. Batch smoke xử lý đủ 5.000/5.000 tài khoản mô phỏng. Hợp đồng OpenAPI sinh lại cùng kết quả.
- CLI và HTTP trả JSON giống nhau trên hai ca PostgreSQL cục bộ. Ca từ chối trả `COMPENSATED`, callback mâu thuẫn `SETTLED`, số tiền `"4000"` và hai journal với bốn postings. Ca giao dịch cũ dùng provider mặc định và giữ chính xác số tiền `"9007199254740993"` khi đọc.
- Ca worker tự đặt múi giờ phiên PostgreSQL thành `Asia/Bangkok`. Worker bỏ qua giao dịch vừa tạo và giao dịch vừa thử lại. Giao dịch cũ có ACK của đúng provider được thử lại qua pg-boss sau khi hết thời gian chờ.
- Production cần cấu hình callback secret ngẫu nhiên tối thiểu 32 ký tự. Thay đổi này đã có trong template triển khai. [Biến môi trường](../10-deployment/env-variables.md)

## Buổi luyện đầu tiên · 45 phút

FAQ công bố bài Cognitive trực tuyến 42 phút, bắt buộc cho mọi vị trí. Technical Assessment phụ thuộc vị trí và có thể là bài lập trình, bài làm tại nhà hoặc phỏng vấn. Phỏng vấn dùng tiếng Việt, tiếng Anh cần cho công việc. [FAQ MoMo](https://momo.careers/momo-talent#faqs)

- [Bài tự luyện Cognitive 42 phút](cognitive-practice.md) có 16 câu, gồm tư duy phản biện, trừu tượng, ngôn ngữ và số.
- [Bộ luyện Technical và Leadership](technical-practice.md) có bài Java, bài SQL, bài làm tại nhà và câu hỏi từ ba dự án trong CV.

| Thời lượng | Câu hỏi | Tự chấm khi hết giờ |
|---|---|---|
| 10 phút | Giữ thứ tự xuất hiện của khóa giao dịch và trả về khóa đầu tiên bị lặp. Giải thích chi phí và ca rỗng. | Một lượt qua mảng, kiểm khóa theo giá trị, phân tích thời gian và bộ nhớ. |
| 10 phút | Với hai mảng thời điểm bắt đầu và kết thúc đã sắp xếp, tính số worker chạy đồng thời lớn nhất. Quy ước job kết thúc được giải phóng trước job bắt đầu cùng thời điểm. | Kiểm ca trùng thời điểm, mảng rỗng và hai con trỏ. Giải thích thời gian chạy. |
| 8 phút | Viết SQL tìm transfer có hơn một journal bù. | Lọc `sourceOperationType = 'INTERBANK_TRANSFER_COMPENSATION'`, nhóm theo `transferRequestId` và lọc `HAVING COUNT(*) > 1`. |
| 12 phút | Kể lại lỗi Ledger và một lỗi Nginx WebSocket hoặc concurrent write lúc UAT. | Nêu quan sát ban đầu, việc Quân làm, kết quả đo được và giới hạn. Với Ledger, giải thích vì sao phải lấy khóa trước khi đọc trạng thái. |
| 5 phút | Viết lại một câu trả lời yếu và chốt câu “Vì sao MoMo?” trong 90 giây. | Gắn một trải nghiệm chuyển tiền pending với hành vi người dùng và cách đo thời gian chờ. |

[Kế hoạch chính](../../plan-strategy-apply-job-momo.md) · [Track Backend](tracks/backend.md) · [Các bước theo Ledger](projects/ledger.md)
