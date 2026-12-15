# Ledger Credit System · điều tra một giao dịch treo

Backend dùng dự án này để giải thích tính đúng đắn của tiền. Ca tích hợp kiểm chính xác trạng thái, số dư và bút toán khi callback đến đồng thời hoặc sai thứ tự. [Service](../../../src/modules/transfers/external-rail.service.ts) · [Test](../../../tests/integration/transfers.spec.ts)

Các bước triển khai tiếp theo, hợp đồng dữ liệu và tiêu chí nghiệm thu cho cả hai nhánh nằm trong [kế hoạch Go Replay và LedgerAI với Jev/RAG](../../02_planning/2026-12-10-ledger-replay-and-ledgerai.md).

## 1. Trước khi nộp · 2–3 giờ

- [x] Tạo transfer qua API với dữ liệu giả, giữ lại callback cuối, đối soát qua Ops và phát lại callback. Ca từ chối từng hoàn hai lần, từ 246.000 lên 254.000. Sau bản sửa, số dư trở về đúng 250.000 và có một bút toán bù. [Kịch bản và lệnh tái hiện](../backend-execution.md)

## 2. Sau demo · job thật

- [x] Đăng ký scan định kỳ bằng pg-boss và gọi lại service đối soát. Ca tích hợp khởi động lại ứng dụng, gửi job qua hàng đợi thật, kiểm lần provider trả chưa có kết quả và để callback báo từ chối đến khi worker đang hỏi. Giao dịch còn mới hoặc thiếu xác nhận của đúng provider tiếp tục pending. [Ca worker](../../../tests/integration/reconciliation-job.spec.ts)

## 3. Sau khi có kết quả đúng · hồ sơ Ops

- [x] Ops, Auditor và Admin đọc hồ sơ đối soát từ API hoặc CLI. Hồ sơ lấy trạng thái đã ghi sổ, provider event, bút toán và audit trong cùng một snapshot. Ca mô phỏng cho thấy callback `SETTLED` đến muộn bên cạnh trạng thái `COMPENSATED` và một journal bù duy nhất. [API đối soát](../../05-api/api-contract.md#interbank-reconciliation-evidence) · [CLI điều tra](../../../scripts/inspect-reconciliation.ts)

## 4. Thử AI chỉ đọc

- [ ] Bản đầu đọc hồ sơ của đúng ca, tra runbook có hiệu lực và thử Jev để chọn bước kiểm tra cho Ops. Dùng mẫu từ snapshot để diễn giải và dẫn nguồn. Nếu còn ca cần nhiều bước tra cứu, thử một agent với tool giới hạn theo case rồi mới đo phương án supervisor và kiểm chứng từng nhận định. Mọi nhánh dùng cùng chính sách quyền. Khi quy trình có hành động cần phê duyệt, bản ghi gắn người, phạm vi, hạn và phiên bản evidence. Service nghiệp vụ kiểm idempotency trước khi thực hiện.

## 5. So sánh rồi quyết định

- [ ] Giữ riêng ca pending, thiếu dữ liệu, callback trùng/muộn, provider mâu thuẫn, restart và truy cập ngoài phạm vi. So luật hiện tại, luật có runbook và Jev có cùng runbook. Ghi bước kiểm tra đúng, thời gian Ops ra quyết định đúng, nhận định thiếu nguồn, phạm vi từ chối, số ghi tài chính, truy cập sai quyền, chi phí và p95. Sai số tiền, lẫn khách hàng hoặc phát sinh ghi tài chính từ AI thì dừng. Chọn phương án đạt tiêu chí trong kế hoạch triển khai.

## 6. Mở rộng có điều kiện

- [ ] Dùng Go CLI để phát lại fixture ẩn danh trên test app và kiểm trạng thái, số dư, journal. Jev được thử trên dữ liệu giả trong lát cắt đầu tiên. Chỉ thử LangGraph.js khi checkpoint, resume và tạm dừng chờ duyệt có lợi ích đo được. Trước khi tách service, đo tải, RAM, độ trễ và phục hồi. Fraud thuộc dự án AML. Credit review lập hồ sơ cho người xét duyệt. Cân nhắc Kafka, Neo4j hoặc MCP khi có ca cụ thể cần chúng.

[Quay lại master plan](../../../plan-strategy-apply-job-momo.md)
