# Kế hoạch triển khai Go Replay và LedgerAI với Jev/RAG

Ngày 10/12/2026 · Kế hoạch triển khai kỹ thuật cho Ledger Credit System

## Kết quả cần bàn giao

Hai tính năng dùng chung một ca giao dịch liên ngân hàng mô phỏng. **Go Replay** phát lại mất callback, đối soát và callback đến muộn trên app test rồi kiểm tra số dư và bút toán. **LedgerAI** đọc hồ sơ của chính ca đó, tìm quy trình vận hành đang áp dụng, dùng Jev để chọn bước kiểm tra và trả về gợi ý có nguồn cho Ops. NestJS sở hữu trạng thái giao dịch và mọi thay đổi tài chính. [Kế hoạch riêng của Ledger](../momo-2027/projects/ledger.md)

Chat “Continue MoMo application plan” đã giao worker đối soát, hồ sơ Ops và bản nháp CV. Phần lớn các lượt tiếp theo theo dõi giấy tờ ứng tuyển. Mốc kỹ thuật kế tiếp là chạy được cả hai nhánh trên một ca. Dùng kết quả đã nghiệm thu cho demo ứng tuyển khi cần. [Chat triển khai trước](codex://threads/01a25bd2-eb4d-7ec2-b31d-68e3923599be)

## Điểm xuất phát đã kiểm tra

| Có trong workspace | Dùng trong kế hoạch |
|---|---|
| Worker `pg-boss` đối soát nếu giao dịch chờ đủ lâu và có ACK của đúng provider | Chạy lại qua hàng đợi thật trong ca restart. Tiếp tục dùng simulator cho callback và kết quả provider. [Worker](../../src/modules/transfers/external-rail-reconciliation.job.ts) · [Integration test](../../tests/integration/reconciliation-job.spec.ts) |
| `GET /api/v1/ops/transfers/{id}/reconciliation-evidence` cho `OPS`, `AUDITOR`, `ADMIN` | Tái sử dụng `readReconciliationEvidence` cho hồ sơ nội bộ. Hàm đọc một snapshot, có `decisionCode` theo luật và cờ `truncated` cho từng nhóm lịch sử. [Controller](../../src/modules/ops/ops-reconciliation.controller.ts) · [Hàm đọc](../../src/modules/transfers/reconciliation-evidence.ts) |
| `scripts/inspect-reconciliation.ts` đọc hồ sơ theo transfer ID | Giữ làm điểm so kết quả từ API. Lệnh mới của Go nhận cả kịch bản và kỳ vọng để thực sự phát lại giao dịch. [CLI hiện có](../../scripts/inspect-reconciliation.ts) |
| Kết quả kiểm thử PostgreSQL được ghi trong lượt trước. Các thay đổi đối soát đang ở working tree của `feat/phase-0-steel-foundation`. | Ghi lại HEAD và bản chụp các file đối soát đã sửa hoặc mới thêm trước khi thực thi. Xác nhận lại trên đúng bản chụp sẽ dùng. [Kết quả lượt trước](../momo-2027/backend-execution.md#kết-quả-kiểm-chứng-ledger) |

## Ranh giới triển khai

```mermaid
flowchart LR
    F[Fixture giả lập] --> G[Go Replay]
    G --> T[NestJS test driver]
    T --> P[PostgreSQL test + pg-boss + simulator]
    P --> E[Snapshot hồ sơ đối soát]
    E --> G
    E --> O[LedgerAI trong OpsModule]
    R[Runbook theo phiên bản] --> O
    O --> J[Jev chọn nhãn tư vấn]
    J --> O
    O --> S[Tóm tắt có nguồn cho Ops]
```

- **Go điều phối test.** Go khởi chạy driver NestJS đã định sẵn, gửi kịch bản JSON qua stdin, đọc kết quả JSON từ stdout và đối chiếu với bản kỳ vọng được duyệt. Driver thực thi qua test app và simulator sẵn có. Chọn driver dùng chung nghiệp vụ hiện tại thay cho phương án chuyển state machine sang một Go service riêng. Go xuất được kết quả kiểm thử mà NestJS vẫn là nơi duy nhất áp dụng sự kiện lên sổ. [Test app](../../tests/support/create-test-app.ts) · [Simulator](../../src/modules/transfers/external-rail-simulator.service.ts)
- **LedgerAI thuộc `OpsModule`.** Authorization chạy trước khi đọc case, lấy đoạn runbook hoặc gọi provider. Service gom dữ kiện, áp dụng luật bắt buộc và chỉ dùng Jev cho câu hỏi giới hạn **“Ops nên kiểm tra gì tiếp theo?”**. Backend dựng câu trả lời theo mẫu và nối ID nguồn từ snapshot. [Module hiện tại](../../src/modules/ops/ops.module.ts) · [TypeSafe mô tả Jev và câu trả lời có kiểu](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- **RAG truy xuất runbook.** Bản đầu dùng tập nhỏ Markdown được duyệt, có `documentId`, `version`, `effectiveFrom`, `effectiveTo`, phạm vi provider và `sectionId`. Lọc phạm vi và hiệu lực trước khi lấy đoạn theo loại sự cố. Snapshot PostgreSQL cung cấp số tiền, trạng thái và postings. Runbook cung cấp quy trình. Dẫn cả hai loại nguồn về đúng bản ghi hoặc mục tài liệu.

## Mốc 0 · Chốt hợp đồng và ca mẫu

1. Dùng PostgreSQL dùng một lần cho replay. Harness hiện tại có `TRUNCATE`. Driver chỉ nhận thông tin kết nối từ launcher test do nó kiểm soát, và dừng trước mọi truy vấn khi kết nối nằm ngoài môi trường test đã tạo. Ghi phiên bản toolchain, HEAD và bản chụp code vào báo cáo. [Reset dữ liệu trong harness](../../tests/support/db.ts)
2. Từ test hiện có, chốt ca `COMPENSATED` với số dư đầu `"250000"`, số tiền `"4000"`, số dư sau gửi `"246000"` và số dư cuối `"250000"`. Nhà cung cấp báo từ chối trong lúc đối soát, sau đó callback `SETTLED` đến muộn. Kết quả kỳ vọng có hai journal, gồm đúng một journal bù, bốn postings và một sự kiện mâu thuẫn. Ghi kỳ vọng riêng từ quy tắc nghiệp vụ và ca hồi quy đã duyệt. [Ca mất callback](../../tests/integration/transfers.spec.ts) · [Ví dụ từ hồ sơ Backend](../momo-2027/backend-execution.md#demo-ledger-trong-ba-phút)
3. Chốt các file dự kiến ở bảng dưới. TypeScript sở hữu hợp đồng snapshot. `schemaVersion` thay đổi khi fixture hoặc kết quả replay đổi cấu trúc. Dùng mã giả trong fixture và `caseId` để nối báo cáo giữa hai nhánh.

| Hợp đồng dự kiến | Trường tối thiểu |
|---|---|
| `tests/fixtures/ledger-replay/` | `schemaVersion`, `caseId`, tiền dưới dạng chuỗi đơn vị nhỏ nhất, `steps`, kỳ vọng sau từng mốc và kết quả cuối. Loại bước giới hạn theo ca test như tạo giao dịch, trả kết quả provider, kích hoạt đối soát, gửi callback, restart. |
| Báo cáo Go | `caseId`, phiên bản fixture, trạng thái từng bước, số dư, journal/postings, sai lệch mong đợi/thực tế và lỗi chạy. Thứ tự bản ghi ổn định, loại bỏ ID ngẫu nhiên khỏi phần so sánh. |
| Kết quả LedgerAI | `caseId`, mốc snapshot, `nextCheckCode`, `sourceRefs`, `summary`, nguồn quyết định như `rules`, `jev` hoặc `fallback`, và lý do cần Ops xem tay khi có. Báo cáo đánh giá ghi phiên bản model, câu hỏi và runbook. |

**Nghiệm thu M0.** Có một fixture và một runbook mẫu cho cùng ca. Chạy lại được test NestJS gốc và lưu snapshot mẫu qua `readReconciliationEvidence`. Hợp đồng ghi rõ cách M1 xuất snapshot dùng chung và cách M2 rút ra dữ kiện tối thiểu để gửi Jev.

## Mốc 1 · Go Replay chạy qua NestJS thật

1. Thêm Go module nhỏ ở `tools/ledger-replay/` và driver dưới `tests/support/`. Viết test trước cho parsing, phiên bản sai, trường thừa hoặc thiếu, số tiền âm hoặc vượt miền cho phép, child process treo và một kỳ vọng cố ý sai. Parse chuỗi tiền theo giới hạn miền hiện tại và dùng số nguyên chính xác. Bổ sung giá trị `"9007199254740993"` để bắt mất chính xác qua JSON.
2. Tách việc dựng các bước từ integration harness hiện tại vừa đủ để test và driver dùng chung. Với đoạn callback và worker tranh cùng giao dịch, dùng điểm đồng bộ có kiểm soát trong test để hai trình tự xảy ra đúng lúc. Chạy tuần tự các ca trong MVP để tránh reset database lẫn nhau. Thêm chạy đồng thời theo ca sau khi mỗi phiên có DB riêng và đã kiểm được hủy, cleanup.
3. Cho Go trả exit `0` khi mọi kỳ vọng đúng, `1` khi trạng thái hoặc số tiền lệch, `2` khi fixture, môi trường hoặc driver lỗi. Thêm ca `SETTLED`, `PENDING_EXTERNAL` khi thiếu kết quả, callback trùng, kết quả mâu thuẫn, ACK sai provider và restart đi qua `pg-boss`. Kiểm riêng số dư, tổng debit/credit theo từng journal và currency, số journal bù và tính bất biến qua replay callback.

**Nghiệm thu M1.** Một lệnh replay chạy kịch bản trên NestJS và PostgreSQL test, sinh JSON dùng lại cho LedgerAI. Chạy hai lần trên DB test mới cho cùng kết luận và số tiền. Sửa một kỳ vọng trong fixture test thì kết quả thất bại đúng trường. Ca lỗi driver có exit khác với ca lệch tiền. `go test ./...` và `go test -race ./...` chạy ở môi trường có Go và toolchain hỗ trợ. [Go race detector](https://go.dev/doc/articles/race_detector)

## Mốc 2 · LedgerAI, RAG và Jev chạy trọn một ca

1. Thêm `InvestigationService` trong `OpsModule`. Đầu tiên chạy bằng CLI/harness nội bộ trên snapshot do M1 sinh, rồi nối vào route đề xuất `POST /api/v1/ops/transfers/{id}/investigation` để demo theo quyền Ops. Phân biệt route hiện có để đọc hồ sơ với route mới tạo kết quả tư vấn. Dùng `no-store`, giới hạn lời gọi theo người dùng và chỉ trả về nguồn Ops được mở. Hoàn tất test 401, 403, scope hợp lệ, snapshot thay đổi và không tìm thấy case trước khi bật route.
2. Dùng `decisionCode` hiện có làm baseline. Thêm truy xuất runbook theo phạm vi và thời điểm kiểm tra. Trả đoạn và phiên bản nguồn có hiệu lực. Coi văn bản truy xuất là dữ liệu. Chọn thủ công khi lịch sử bị cắt tới mức thiếu bằng chứng quyết định, nguồn mâu thuẫn hoặc runbook chưa xác định được phiên bản đúng.
3. Thêm interface `DecisionProvider` với bản giả lập cho CI và adapter Jev riêng cho lượt đo. Gửi một câu hỏi `Choice` trên các nhãn do backend cho phép như `VERIFY_SUBMISSION`, `WAIT_FOR_PROVIDER`, `CHECK_PROVIDER_STATEMENT`, `NEEDS_REVIEW`. Backend xác minh lại nhãn theo trạng thái đã ghi sổ, cờ thiếu bằng chứng và phạm vi cho phép. Câu trả lời dùng câu mẫu dựng từ snapshot. Khi Jev timeout, trả lỗi, trả kết quả sai schema hoặc dưới ngưỡng thử đã khóa, trả kết quả theo luật hoặc `NEEDS_REVIEW` tùy ca. [Tài liệu TypeSafe](https://help.typesafe.ai/articles/1661846963-where-can-i-go-to-get-help-building-with-jev)
4. Bật Jev thật cho fixture và runbook mô phỏng được duyệt trong lượt đánh giá có hạn mức rõ. Adapter chỉ nhận các trường trong allowlist như nhãn sự kiện, trạng thái, mốc tương đối, mã tham chiếu nguồn giả và đoạn runbook mô phỏng. Số tiền cụ thể, nội dung callback thô, tài khoản, thông tin khách hàng và bí mật nằm trong miền nội bộ. Khóa provider/model version, giới hạn số request và timeout. Dùng dữ liệu giả trong mọi lần gọi hosted của phạm vi này. Xác nhận thông tin sử dụng dữ liệu, vùng xử lý và retention trước bất kỳ đề xuất pilot nào có dữ liệu thật. [Chính sách dữ liệu TypeSafe](https://help.typesafe.ai/articles/5974925716) · [Thông tin API trả phí](https://help.typesafe.ai/articles/5187202169-how-much-does-jev-cost)

**Nghiệm thu M2.** Từ đầu ra replay, Ops nhận được ý tương đương *“Sổ đã ghi bù và số dư đã trở lại 250.000. Callback `SETTLED` đến muộn mâu thuẫn với trạng thái `COMPENSATED`. Bước kiểm tra là đối chiếu sao kê nhà cung cấp”* cùng bản ghi journal, event và phiên bản runbook. Có bằng chứng chạy với stub và ghi riêng kết quả một lượt Jev thật trên dữ liệu giả khi đã có quyền truy cập và ngân sách. Mọi lượt gọi AI đều có số ghi tài chính phát sinh bằng 0.

## Mốc 3 · Đo giá trị Jev và chốt demo

| Phương án | Câu hỏi kiểm tra |
|---|---|
| A · `decisionCode` hiện có + mẫu từ snapshot | Hồ sơ hiện có đã hướng dẫn đúng bước nào? |
| B · Luật + cùng runbook truy xuất + mẫu | Đọc đúng phiên bản tài liệu bổ sung được gì? |
| C · Jev + cùng dữ kiện, runbook, luật bắt buộc và mẫu như B | Jev có cải thiện chọn bước kiểm tra trên ca mơ hồ không? |

- **Bộ ca.** Đề xuất 12 ca phát triển và 24 ca giữ riêng cho pilot. Chia theo họ tình huống để các biến thể của cùng một fixture nằm cùng phía. Khóa nhãn đúng, lý do và nguồn trước khi chấm. Có ca `pending`, mất ACK, callback trùng hoặc muộn, provider mâu thuẫn, lịch sử thiếu, restart, runbook hết hiệu lực, quyền sai và nội dung cố kéo AI ra ngoài nhiệm vụ. Tạo ít nhất một nhóm ca có cùng trạng thái `PENDING_EXTERNAL` và cùng ACK, nhưng bước kiểm tra khác nhau theo thời hạn trong runbook mô phỏng. Nhóm này kiểm xem tư vấn có dựa vào tài liệu hay chỉ lặp lại trạng thái.
- **Chỉ số.** Báo số ca chọn đúng, `NEEDS_REVIEW` đúng và sai, nhầm trạng thái đã ghi sổ, kết luận thiếu nguồn, sai phạm vi quyền, số ghi tài chính, p95 và chi phí thực tế. Công bố ma trận ca B đúng/C sai và B sai/C đúng. Nếu có người dùng Ops thử, hoán đổi thứ tự B/C khi đo thời gian đi tới kết luận đúng và ghi số người tham gia.
- **Điều kiện bật Jev trong demo.** Đề xuất C đúng hơn B ít nhất 2 ca trên 24 ca giữ riêng, giữ 0 lỗi về trạng thái hoặc số tiền, 0 sai phạm vi và 0 ghi tài chính, đồng thời đáp ứng timeout và hạn mức đã khóa từ tập phát triển. Đánh giá ca thiếu dữ liệu theo nhãn `NEEDS_REVIEW` đã duyệt. Nếu C hụt tiêu chí hoặc B đạt trần, giữ B làm mặc định và lưu kết quả Jev như một thực nghiệm. Pilot nhỏ chỉ hỗ trợ quyết định cho bộ ca này.
- **Vận hành.** CI chạy fixture replay, kiểm quyền, projection và nhánh fallback bằng stub. Lượt gọi Jev thật tách riêng và ghi phiên bản, số request, độ trễ, chi phí. Có cấu hình chuyển về chế độ `rules` và công tắc tắt route tư vấn. Mỗi cấu hình đều giữ được luồng đọc hồ sơ hiện tại.

**Nghiệm thu M3.** Có hướng dẫn chạy từ checkout mới, fixture, báo cáo Go, kết quả Ops có nguồn, bảng so A/B/C và bằng chứng fallback. Demo chạy theo thứ tự **replay → mở snapshot → xem runbook và gợi ý Jev → đối chiếu baseline**. Chạy `npm run verify:full` trên DB dành riêng cho test sau khi nối NestJS, cùng kiểm thử Go, OpenAPI và các ca phân quyền liên quan. [Script hiện có](../../package.json) · [Hướng dẫn test Ledger hiện tại](../momo-2027/backend-execution.md#demo-ledger-trong-ba-phút)

## Thứ tự bắt đầu và điều kiện để mở rộng

Ưu tiên M0 và một lát cắt M1/M2 trên đúng một ca, sau đó mới mở rộng ma trận. Lát cắt dùng Go phát lại một giao dịch `COMPENSATED` và LedgerAI chọn `CHECK_PROVIDER_STATEMENT` từ một runbook. Khi stub chạy ổn, lượt đối chiếu Jev thật trên fixture là việc tiếp theo khi có quyền truy cập. Chuẩn hóa đủ để ca thứ hai có thể thêm bằng fixture và runbook. Ước lượng sơ bộ **4–6 ngày làm việc**, tùy mức tái sử dụng driver test và thời điểm có quyền gọi Jev. Môi trường hiện có Node và Docker trong `PATH`. Cần cấu hình Go hoặc dùng runner có Go cho M1.

Mở rộng LLM sinh văn bản khi người dùng cần diễn giải vượt khả năng của mẫu. Khi đó so với cùng nguồn, kiểm từng nhận định và có fallback về mẫu. Cân nhắc vector search, GraphRAG, LangGraph hoặc nhiều agent khi ma trận M3 ghi được nhóm ca cụ thể cần chúng. Nhu cầu tác động lên giao dịch sẽ đi qua service nghiệp vụ và quy trình phê duyệt riêng.
