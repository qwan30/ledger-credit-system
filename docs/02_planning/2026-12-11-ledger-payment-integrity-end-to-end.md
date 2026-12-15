# Ledger Credit System — Từ ghi sổ đến gửi lệnh, đối soát và quyết toán

**Cập nhật ngày 11/12/2026 · Bản phát hành đầy đủ · 9 pha**

## Bài toán trung tâm

**Ledger đã ghi nợ người gửi và ghi Có vào clearing. Tiến trình dừng ngay sau commit, trước khi công việc gửi lệnh được đưa vào hàng đợi.** Sau khi dịch vụ khởi động lại, người dùng gửi lại cùng khóa idempotency và nhận kết quả `PENDING_EXTERNAL` đã lưu. Job tự động tra soát hiện chỉ lấy giao dịch đã có ACK. Nếu chưa có đường phục hồi khác can thiệp, lần gửi đầu tiên có thể vẫn chưa xảy ra. Mã nguồn xác nhận thứ tự thao tác và điều kiện quét. Việc giao dịch có thực sự bị treo trong lịch dừng đó là giả thuyết Phase 0 phải tái hiện. [Ghi sổ, idempotency và enqueue](../../src/modules/transfers/transfers.service.ts) · [Điều kiện quét sau ACK](../../src/modules/transfers/external-rail-reconciliation.job.ts)

MoMo công khai tình huống người gửi đã bị trừ tiền trong khi người nhận chưa nhận được và cho biết đã cải thiện tốc độ, theo dõi trạng thái. Đây là bằng chứng về vấn đề người dùng nhìn thấy. Ca mất lệnh sau commit xuất phát từ đường xử lý trong repo Ledger. Nguyên nhân nội bộ và tỷ lệ sự cố tương ứng ở MoMo còn chưa rõ. [MoMo về giao dịch đã trừ tiền](https://www.momo.vn/hoi-dap/vi-sao-tai-khoan-da-bi-tru-tien-nhung-tai-khoan-ngan-hang-nguoi-nhan-chua-nhan-duoc) · [Cải tiến chuyển tiền của MoMo, tháng 10/2026](https://www.momo.vn/tin-tuc/thong-bao/ban-tin-gop-y-thang-9-kham-pha-nhung-tinh-nang-9100)

Về quy mô, tại hội nghị tháng 11/2026, NAPAS báo cáo hơn 50 triệu giao dịch trong ngày cao điểm. Con số này đặt bài toán tải trong bối cảnh hạ tầng thanh toán Việt Nam. Mức tải của Ledger sẽ được tìm và đo trên môi trường công bố của dự án. [Hội nghị thành viên NAPAS 2026](https://vnba.org.vn/vi/napas-to-chuc-hoi-nghi-to-chuc-thanh-vien-nam-2026--vinh-danh-cac-ngan-hang-tieu-bieu-24263.htm)

## Ledger cải thiện cụ thể điều gì

| Khía cạnh | Hiện trạng có thể kiểm tra | Kết quả bản phát hành cần chứng minh |
| --- | --- | --- |
| Lệnh chưa tới provider | Ghi sổ và enqueue tách bước. Có `redrive` thủ công cho giao dịch pending. [Đường tạo lệnh](../../src/modules/transfers/transfers.service.ts) · [Ops redrive](../../src/modules/ops/ops.controller.ts) | Mọi lệnh đã commit theo luồng mới có công việc gửi bền vững trong cùng transaction. Khi worker phục hồi, lệnh chắc chắn chưa gửi được tiếp tục tự động. Đo tỷ lệ tự phục hồi và số intent cần Ops. |
| Provider có thể đã nhận | `SUBMITTED` đầu tiên được ghi cục bộ. `ACKNOWLEDGED` là bằng chứng khác. Hiện `redrive` đẩy lại công việc gửi cho lệnh còn pending. [Rail service](../../src/modules/transfers/external-rail.service.ts) | Phân biệt chưa gửi, gửi chưa rõ kết quả và đã có ACK. Tra cứu theo reference khi mất phản hồi. Retry cùng reference trong phạm vi cam kết dedup của rail, hoặc chuyển case có lý do. Đếm riêng HTTP attempts, khoản tiền provider chấp nhận và hiệu ứng sổ cái. |
| Xử lý sau gửi | Có khóa, dedup, compensation và evidence đọc. | Tiếp tục từ provider facts tới sao kê, case và chốt kỳ. Mỗi status quan trọng truy được journal, lần dispatch, bằng chứng đối tác và quyết định Ops. |
| Hiệu năng | Benchmark batch đã có đo xử lý lãi. Chưa có số đo tải đường gửi lệnh trong đợt lập kế hoạch. | Dùng cùng tải, cùng fault schedule và dữ liệu để so tỷ lệ phục hồi, thời gian khoản tiền bị treo, p99 ghi sổ và mức tải bền vững. Công bố viện dẫn tới CSV, log và cấu hình từng lượt. [Script hiện có](../../package.json) |

**Giả thuyết chính** — Tại cùng tải, bản có outbox tự phục hồi nhiều lệnh đã commit trước khi enqueue hơn bản hiện hành, vẫn ghi đúng mỗi hiệu ứng tiền và giữ p99 đường ghi trong ngân sách đã chốt. Đây là phép so sánh về Ledger. Cải thiện thời gian đối soát incremental và ca hai dòng sai có tổng bằng nhau thuộc bộ nghiệm thu phần quyết toán.

## Học từ MoMo và kế thừa Riverside

| Nguồn có thể kiểm chứng | Điều dự án sẽ học và cách kiểm chứng |
| --- | --- |
| [Trợ giúp chuyển tiền](https://www.momo.vn/hoi-dap/vi-sao-tai-khoan-da-bi-tru-tien-nhung-tai-khoan-ngan-hang-nguoi-nhan-chua-nhan-duoc) và [khuyến cáo tránh gửi lại khi đang chờ](https://www.momo.vn/hoi-dap/toi-co-the-huy-giao-dich-dang-cho-xu-ly-hoac-thuc-hien-lai-giao-dich-duoc-khong) | Ghi lại trạng thái người dùng quan sát được. Dùng rail mô phỏng để thử pending, mất phản hồi, retry, đối tác đến muộn và sai lệch với sao kê. Hợp đồng nội bộ chuyển tiền qua ngân hàng còn là giả định mô phỏng. |
| [IPN](https://developers.momo.vn/v3/docs/payment/api/result-handling/notification/), [query](https://developers.momo.vn/v3/vi/docs/payment/api/payment-api/query/), [result codes](https://developers.momo.vn/v3/vi/docs/payment/api/result-handling/resultcode/) và [refund](https://developers.momo.vn/v3/docs/payment/api/payment-api/refund/) | Lập bảng mã theo adapter merchant, gồm trạng thái còn chờ, kết quả cuối và hoàn tiền toàn phần/một phần. Viết test theo tài liệu trước, sau đó chạy đối chiếu [sandbox chính thức](https://developers.momo.vn/v3/docs/payment/onboarding/integration-process/) khi có tài khoản được cấp quyền. |
| [Báo cáo và đối soát trên M4B](https://developers.momo.vn/v3/vi/docs/payment/guides/bnpl/vts/) và [quyết toán thẻ All-in-One](https://developers.momo.vn/v3/vi/docs/payment/api/payment-aio-device/) | MoMo đã có báo cáo đối soát cho merchant và công bố luồng quyết toán thẻ riêng. Học cách tách giao dịch thanh toán, nguồn tiền và quyết toán. Hai trang có phạm vi sản phẩm cụ thể. Phép so sánh về hiệu quả vận hành của Ledger dùng baseline nội bộ có thể tái chạy. |
| [REA](https://github.com/morluto/rea) | Mượn cách giữ chuỗi quan sát → giả thuyết → bằng chứng → test. Mỗi kết luận có nguồn và nhãn `public-doc`, `authorized-sandbox`, `synthetic` hoặc `unknown`. Chỉ quan sát hành vi công khai và dùng giao diện được cấp quyền. |

Dùng **reverse engineering hành vi** để đọc sản phẩm hiện hữu kỹ hơn. Ví dụ ghi lại người dùng thấy trạng thái nào, merchant nhận callback/query ra sao và mã nào cần chờ. Những quan sát đó tạo test cho adapter và giả thuyết cho luồng backend của mình. Schema, data flow nội bộ và định dạng sao kê quyết toán MoMo vẫn là các mục `unknown`. Không dùng endpoint riêng, phương thức vượt bảo vệ hay dữ liệu khách hàng. Các file quyết toán thử nghiệm có schema dự án công khai và nguồn tạo riêng.

Giữ ý tưởng X-ray, Incident Lab và Arena của Riverside để xem timeline giao dịch, phát lại sự cố và chạy so sánh A/B. Giữ cách phân tầng bằng chứng, dẫn nguồn và từ chối khi thiếu dữ liệu của bản RAG cho phần giải thích nếu triển khai thêm. Chọn ledger, settlement và reconciliation làm lõi bàn giao. AI và Unity là phần mở rộng theo kết quả, không nằm trên đường chốt sổ hoặc phê duyệt tiền. [Riverside v3](../../Riverside_Fintech_Lab_End_to_End_System_Design_v3.md) · [Kiến trúc RAG](../../fintech-ai-rag-research-architecture.md)

## Điểm xuất phát trong repo

| Đã thấy trong workspace | Việc cần xác nhận hoặc xây tiếp |
| --- | --- |
| `transferRequest`, journal, `SUBMITTED` cục bộ, kết quả idempotency và audit thuộc cùng transaction. Hàng đợi được publish bên ngoài transaction. [Transfer](../../src/modules/transfers/transfers.service.ts) · [JobsService](../../src/common/jobs/jobs.service.ts) | `SUBMITTED` cục bộ thể hiện intent đã được lưu. Bằng chứng provider đã nhận đến từ quan sát của adapter. Giữ đường xử lý tương thích với lệnh lịch sử và làm rõ nghĩa trạng thái trong Ops. |
| Adapter mô phỏng hiện tạo kết quả ngay trong ứng dụng, gồm cả đường query. Test restart hiện hành đợi có ACK rồi mới kiểm quét định kỳ. Chế độ `NODE_ENV=test` của JobsService bỏ qua pg-boss. [Simulator hiện tại](../../src/modules/transfers/external-rail-simulator.service.ts) · [Test restart](../../tests/integration/reconciliation-job.spec.ts) | Dùng pg-boss thật cho baseline và provider simulator chạy tiến trình riêng với sổ tiếp nhận bền vững. Simulator chỉ trả trạng thái đã tiếp nhận khi thực sự có record theo reference. Tách báo cáo pre-ACK khỏi test restart post-ACK đã có. |
| Callback và query dùng chung đường áp kết quả có khóa và dedup. `SETTLED` cập nhật trạng thái, còn từ chối có thể ghi compensation. [Rail service](../../src/modules/transfers/external-rail.service.ts) | Phân biệt sự kiện lặp giống hệt với cùng ID nhưng payload mâu thuẫn. Giữ bằng chứng về trạng thái nguồn riêng với bằng chứng dịch chuyển tiền. |
| Có journal/posting append-only, projection số dư, đường xử lý batch lãi và API Ops xem bằng chứng. [Ledger](../../src/modules/ledger/ledger.service.ts) · [Batch](../../src/modules/batch/batch.service.ts) · [Ops evidence](../../src/modules/transfers/reconciliation-evidence.ts) | Kế thừa lịch sử, kiểm cả đường ghi bulk. Bổ sung sao kê ngoài hệ thống, matching, quản lý case và chốt kỳ. Benchmark batch hiện có đo xử lý lãi. |

Worktree Ops có artifact replay ghi nhận một ca đã bù trừ rồi nhận `SETTLED` muộn. Ca này có thể dùng khi mở rộng bộ test. Ca dừng giữa commit và enqueue cần artifact riêng. Bản cập nhật kế hoạch dựa trên mã nguồn và tài liệu đã kiểm tra. Chưa tái hiện lỗi hoặc đo tải trong lượt này.

## Kiến trúc đích

```text
Client → Transfer / Merchant Payment → One PostgreSQL transaction
                                      ├─ intent + idempotency + audit
                                      ├─ journal + postings + projections
                                      └─ dispatch outbox with stable reference
                                                              ↓
                                         Worker claims lease → Rail adapter
                                                                  ↓
                                            ACK / IPN / status query → Inbox
                                                                         ↓
 Ledger + provider facts + independent statement → Reconciliation → Ops / Close
                                                                         ↓
                                                     Approved action → Owning service
```

- **Ledger** sở hữu bút toán, projection số dư và tính hợp lệ của hiệu ứng tiền. Định nghĩa tài khoản clearing, phí, tiền phải trả merchant và compensation theo từng luồng. Số tiền là số nguyên theo minor unit và currency, API serialize chuỗi số nguyên. Một journal cân vẫn có thể sai số tiền, sai tài khoản hoặc ghi hai lần. Bộ oracle kiểm cả bốn thuộc tính.
- **Dispatch** sở hữu một bản ghi công việc theo mỗi intent và loại lệnh, gồm provider reference, phiên bản/hợp đồng rail, trạng thái, thời điểm đủ điều kiện, số lần thử và lease. Ghi cùng transaction với bút toán khởi tạo. Worker lấy theo hạn và ghi dấu mốc chuẩn bị gửi bền vững, rồi commit trước khi gọi đối tác. Bản ghi chuẩn bị gửi vẫn được coi là chưa rõ nếu tiến trình dừng trước khi lưu kết quả. Worker cũ hết lease không thể ghi đè trạng thái điều phối mới. Bằng chứng hợp lệ đến muộn vẫn đi qua inbox.
- **Rail adapters** giữ nguyên chứng cứ nguồn và chuẩn hóa thành `provider_observation` kèm hash, phiên bản hợp đồng, thời điểm nguồn và thời điểm tiếp nhận. ID sự kiện, tham chiếu giao dịch và ID hiệu ứng tài chính có phạm vi riêng. Trạng thái xử lý nội bộ, báo cáo từ provider, vận động tiền đã đối chiếu và tình trạng case là các trục riêng, hiển thị cạnh nhau.
- **Settlement/Reconciliation** sở hữu `settlement_statement`, `settlement_row`, `recon_run`, `match`, số liệu kiểm soát và `close_report` theo phiên bản. Mỗi quyết định liên kết được tới ID dữ liệu nguồn và phiên bản bộ quy tắc. Hai nguồn báo trạng thái từ cùng provider được tính chung một lớp. Một sao kê do simulator phát sinh từ chính journal đang kiểm không đủ làm bằng chứng độc lập.
- **Ops** sở hữu `exception_case`, hành động đề xuất, phê duyệt và lịch sử. Việc có tác động tiền đi qua dịch vụ sở hữu nghiệp vụ với khóa idempotency riêng. Phần reconciliation được quyền mở case và đề xuất qua một contract xác định, giữ quyền ghi tiền ở dịch vụ nghiệp vụ.

Giữ NestJS và PostgreSQL 17. Worker đọc outbox bền vững theo chu kỳ, lấy việc bằng lease ngắn và khóa hàng. Dùng pg-boss hiện có cho các lịch quét hoặc tín hiệu đánh thức nếu cần giảm độ trễ. Mọi đường đánh thức đều lấy cùng outbox, với quét định kỳ để phục hồi khi tín hiệu mất. Phase 1 xem xét thêm phương án enqueue pg-boss trong chính transaction ghi sổ nếu phiên bản hiện tại hỗ trợ chắc chắn. So hai cách về tính nguyên tử, bảo toàn công việc khi retry hết hạn, lịch sử lần gửi và chi phí vận hành. Chọn outbox riêng làm phương án mặc định vì các trạng thái trước và sau gửi là dữ liệu nghiệp vụ cần tra soát. [Compose của repo](../../docker-compose.yml) · [PostgreSQL 17 về `SKIP LOCKED`](https://www.postgresql.org/docs/17/sql-select.html)

## Pha triển khai và cổng nghiệm thu

### Phase 0 — Tái hiện lệnh bị treo và khóa baseline

**Phụ thuộc** — Workspace hiện hành và tài liệu công khai. Thu thập chứng cứ sandbox khi có quyền, ghi phạm vi còn thiếu vào ma trận ngay từ đầu.

**Đầu ra** — Khóa baseline A bằng revision, hash patch workspace, cấu hình, phiên bản DB/pg-boss và bộ dữ liệu. Chụp profile ghi sổ, hàng đợi và truy vấn quét ở tải bình thường trước khi thay cơ chế. Ghi rõ test harness bổ sung ở biên nào và cách giữ logic sản phẩm A nguyên vẹn. Dùng barrier trong môi trường thử riêng ngay sau khi transaction đã commit và trước khi gọi enqueue. Trình điều phối xác nhận từ kết nối DB độc lập rằng đã có journal, rồi dừng cưỡng bức tiến trình API ngay tại barrier. Sau restart, gửi lại cùng idempotency key, đợi qua khoảng quan sát đã định với worker quét bình thường và kiểm job, sổ tiếp nhận của provider, journal và ACK. Một lần chạy riêng đo Ops `redrive` để có đường so sánh về can thiệp thủ công.

**Nghiệm thu** — Có artifact theo cùng `transferRequestId`, gồm một journal Nợ/Có đúng số tiền, ACK hoặc bằng chứng thiếu ACK, dấu vết hàng đợi, provider acceptance count, kết quả HTTP retry và kết quả sau khi chạy qua cửa sổ phục hồi. Nếu A tự phục hồi, lưu nhánh thực sự đã phục hồi và thu hẹp lại giả thuyết trước khi thiết kế. Khóa fault schedule, mẫu tối thiểu, đồng hồ, ngưỡng và thời hạn quan sát theo thiết kế Phase 7 trước lần benchmark candidate. Mỗi fixture có nhãn nguồn.

### Phase 1 — Đặc tả nghiệp vụ và sổ cái

**Phụ thuộc** — Phase 0.

**Đầu ra** — Đặc tả ba trục riêng: trạng thái lệnh nghiệp vụ, trạng thái gửi lệnh và tình trạng quyết toán. Với mỗi rail, lập ma trận khả năng retry theo reference, độ dài cửa sổ dedup, khả năng tra cứu, ý nghĩa `NOT_FOUND`, thời hạn chờ và điều kiện được phép compensation. Chốt khóa intent theo actor và action, khóa dispatch theo intent và loại lệnh, khóa hiệu ứng tiền trong ledger và khóa sự kiện từ provider. Cùng key/request đã chuẩn hóa trả kết quả đã lưu. Cùng key với nội dung khác là xung đột. Khóa mới có thể là lệnh mới hợp lệ.

Accounting matrix bao phủ transfer, merchant payment, quyết toán gross/net có phí, partial/full refund và reversal. Ghi Nợ/Có, loại tiền, `effectiveAt`, `recordedAt`, ngày nghiệp vụ, lý do và nguồn cho từng hiệu ứng. Chốt cutoff theo nguồn, quy tắc mở lại kỳ và ánh xạ trạng thái dữ liệu cũ, kể cả batch lãi. Timeout và thiếu ACK tự chúng chỉ đưa lệnh sang chờ xác minh. Compensation cần bằng chứng được chính sách cho phép và bút toán đảo có tham chiếu.

Ví dụ cần đưa vào accounting matrix của rail giả lập. Lệnh merchant 100.000 đồng đã capture tạo khoản phải thu từ provider và khoản phải trả merchant mỗi bên 100.000 đồng. Nếu provider giữ lại 2.000 đồng phí do nền tảng chịu, bút toán nhận quyết toán ghi Nợ tiền ngân hàng 98.000 và chi phí 2.000, Có khoản phải thu 100.000. Khoản phải trả merchant vẫn là 100.000 cho đến khi payout. Thay đổi bên chịu phí phải thay đổi bảng kỳ vọng và các kiểm soát tương ứng. Ca này kiểm cả số tiền, tài khoản và thời điểm ghi.

**Nghiệm thu** — Chốt kết quả kỳ vọng cho hai lệnh cùng `PENDING_EXTERNAL`: một chắc chắn chưa bắt đầu gửi và một provider có thể đã nhận. Chốt quyết định riêng cho mỗi trường hợp, với đối tác có và không có cam kết dedup. Mỗi trạng thái kết thúc truy được về journal và nguồn được phép. Bảng đặc tả bao phủ ghi sai số tiền, sai tài khoản, ghi trùng, refund quá hạn mức, compensation gặp bằng chứng muộn và giao dịch sát cutoff.

### Phase 2 — Gửi lệnh bền vững và xử lý kết quả

**Phụ thuộc** — Phase 1.

**Đầu ra** — Ghi outbox cùng transaction với journal, pending, audit và kết quả idempotency. Bản ghi có khóa duy nhất theo intent và loại lệnh. Worker quét việc đến hạn, claim bằng lease hữu hạn và tăng phiên bản lease, xử lý mạng ngoài transaction. Việc đã hết lease được đọc lại dựa theo dấu vết lần gửi. Giới hạn concurrency, batch size và tốc độ theo rail, dùng backoff có jitter, ngưỡng redrive và cảnh báo khi backlog già. Reconciler nội bộ tìm lệnh đã commit theo luồng mới thiếu bản ghi dispatch hoặc chưa chuyển trạng thái đúng hạn.

Đường phục hồi có ba nhánh nghiệp vụ:

1. **Chưa bắt đầu gửi** — Worker lấy công việc và gửi lần đầu sau restart, không phụ thuộc HTTP retry hay ACK. Giữ nguyên transfer ID, số tiền, reference và journal khởi tạo.
2. **Có thể đã gửi** — Tra cứu theo reference. Retry giữ nguyên reference và nội dung. Điều khoản rail phải bảo đảm dedup còn hiệu lực, hoặc phải có bằng chứng rõ rằng yêu cầu trước chưa được nhận và không còn khả năng được nhận muộn. `NOT_FOUND` tạm thời, timeout và hết lease không đủ căn cứ. Nếu chưa thể xác minh trong ngân sách chờ thì mở case, giữ mọi bằng chứng và thời điểm kiểm tra lại. Lease chỉ phân quyền nội bộ, nên rail thiếu dedup phải giữ nguyên ràng buộc này kể cả khi redrive thủ công.
3. **Đã có ACK hoặc kết quả** — Chuyển sang theo dõi kết quả/đối soát. IPN và query dùng cùng inbox, kiểm schema, chữ ký, ID và số tiền. Lưu quan sát bền vững trước khi xác nhận đã nhận theo hợp đồng. Áp hiệu ứng, ghi audit và đánh dấu inbox đã xử lý trong cùng transaction tiếp theo. Cùng event ID với hash khác thành case mâu thuẫn. Stale lease không được thay đổi trạng thái dispatch, còn bằng chứng hợp lệ vẫn được nhập qua inbox.

**Nghiệm thu** — Tái chạy cùng fault schedule của A trên B. Ca trước commit không có journal và không bao giờ được gửi. Với ca sau commit, kiểm độc lập một journal và một outbox đã lưu, chưa có lần nhận nào phía provider, sau restart provider nhận đúng một lần. Chạy cả biến thể có HTTP retry cùng key và biến thể client hoàn toàn im lặng. Ca provider nhận rồi mất ACK chỉ có một hiệu ứng ngoài hệ thống trong contract dedup đã kiểm hoặc chuyển xác minh theo đúng chính sách. Ca crash khi ghi inbox, mất tín hiệu job và lease hết hạn giữa hai worker không sinh thêm bút toán.

### Phase 3 — Hoàn chỉnh hai luồng tiền

**Phụ thuộc** — Phase 1 và Phase 2.

**Đầu ra** — Hoàn thiện chuyển tiền từ clearing tới gửi lệnh, ghi nhận bên nhận, xác minh và bù trừ. Hoàn thiện merchant từ order, callback/query, khoản phải trả, payout có phí tới refund có reference và khóa hiệu ứng riêng. Dùng chung chính sách điều phối theo capability của từng rail. Provider simulator chạy riêng và lưu acceptance ledger bền vững cho cả hai luồng. Điều khiển được biên nhận request, chấp nhận lệnh, mất response, query có nhất quán trễ và phát statement. File statement thử tạo từ trạng thái phía provider và kịch bản sao kê độc lập với ledger đang được kiểm.

**Nghiệm thu** — Chạy được cả hai luồng từ intent tới bằng chứng quyết toán. Cùng một lịch mất ACK phải phân biệt provider chưa nhận với đã nhận nhưng query chưa thấy. Hai refund cạnh tranh không vượt hạn mức. Kiểm số lần provider chấp nhận độc lập với số lần adapter gọi. Báo cáo contract merchant ghi rõ test nào dựa trên tài liệu, test nào đã chạy sandbox có quyền. Luồng chuyển tiền tiêu dùng giữ hợp đồng mô phỏng riêng.

### Phase 4 — Đối soát ba nguồn và chốt sổ

**Phụ thuộc** — Phase 3, có ít nhất hai bộ fixture độc lập theo luồng.

**Đầu ra** — Import statement lần đầu hoặc bản sửa, lưu nguồn, checksum, schema, cutoff và control totals, kiểm trùng và tính đầy đủ. Đối chiếu giao dịch và ledger, thông báo provider và dòng sao kê/cụm quyết toán độc lập. Bắt đầu từ ID bền vững. Ghép nhóm 1:N hoặc N:1 khi hợp đồng có batch key và quy tắc gross/fee/net kiểm được. Đưa trường hợp thiếu ID, nhiều khả năng ghép hoặc lệch currency/số tiền vào case. Lưu watermark và chạy lại theo phiên bản khi file đến muộn. Cùng một matcher chạy theo lịch hoặc cập nhật phần bị ảnh hưởng. Kiểm toàn kỳ độc lập để phát hiện phần incremental bỏ sót.

Incremental xử lý lại khóa giao dịch hoặc batch key bị ảnh hưởng khi journal, inbox hoặc statement thay đổi. Giao dịch thiếu nguồn khi quá hạn vẫn được đưa vào kiểm qua bộ hẹn giờ. Quyết định mới chỉ thay thế phiên bản còn hiện hành và giữ liên kết về phiên bản đã đọc. Chốt kỳ phân biệt đủ dữ liệu đã đối khớp, khoản treo đã được duyệt và kỳ chưa đủ coverage.

**Nghiệm thu** — `SUBMITTED` cục bộ, ACK và settlement có cách hiển thị riêng. Lệnh hồi phục sau crash được match khi có dòng sao kê. Lệnh chưa có bằng chứng được giữ ở trạng thái phù hợp, có case nếu quá hạn. Import lặp không tạo match/case trùng. Bản sửa giữ lịch sử. File thiếu hoặc nhập dở chặn kết luận đã đối soát hết. Giữ ca hai dòng lệch ±10.000 đồng với tổng 300.000 đồng làm regression test cho matcher, kỳ vọng hai case và không có bút toán tự sửa.

### Phase 5 — Vận hành sai lệch đến khi đóng case

**Phụ thuộc** — Phase 4.

**Đầu ra** — Màn hình Ops tìm theo intent, provider reference, dòng sao kê hoặc batch, thấy một timeline từ commit, claim, từng attempt, ACK/query, journal tới statement. Phân loại việc chưa gửi quá hạn, việc có thể đã gửi, có ACK nhưng chưa có kết quả, và đã có kết quả nhưng chưa có quyết toán. Hiển thị bằng chứng cho lần tiếp theo và điều kiện redrive. Redrive qua cùng cơ chế điều phối, có khóa idempotency, kiểm lease/trạng thái hiện hành, phân quyền và audit. Giữ nhóm lỗi, tuổi case, SLA, exposure theo currency, chuyển giao và phê duyệt tách người đề xuất/người duyệt cho hành động tác động tiền. Trạng thái chốt kỳ gắn cutoff, coverage và khoản treo được duyệt.

**Nghiệm thu** — Ops xác định đúng bước tiếp theo từ timeline của hai lệnh pending, gồm một lệnh chưa gửi và một lệnh có thể đã gửi. Đo thời gian xác định bước tiếp theo và số lần phải thao tác thủ công. Người tạo đề xuất không tự duyệt, người đọc không thể đổi case, redrive tranh chấp với worker không tạo thêm lệnh và phê duyệt lặp không tạo thêm hiệu ứng tiền. Case đóng có bằng chứng. Bản sửa muộn có thể mở lại đúng case, giữ lịch sử và số exposure theo currency.

### Phase 6 — Chứng minh độ đúng và giới hạn mô phỏng

**Phụ thuộc** — Đặc tả từ Phase 1, hoàn thiện bộ nghiệm thu toàn hệ thống sau Phase 5. Bộ kiểm thử phát triển song song với từng pha.

**Đầu ra** — Chạy NestJS, PostgreSQL và worker thật. Oracle độc lập đọc journal, dispatch, sổ tiếp nhận của provider, inbox và sao kê, rồi so với kết quả kỳ vọng suy từ bảng nghiệp vụ. Test lịch dừng trước commit, sau commit trước gửi, ngay sau khi đánh dấu đang gửi, sau khi provider đã chấp nhận trước ACK, sau khi ACK bền vững trước khi áp journal, lease hết hạn, retry lặp và redrive concurrent. Runner mở barrier theo intent, lưu log đã tới đúng biên, dừng đúng tiến trình, giữ DB/provider state và chạy lại chỉ phần đã dừng. Dùng fast-check mở rộng tổ hợp và lưu seed, revision, timeline và phiên bản tool để replay.

Mô hình TLA+/TLC bao phủ commit nguyên tử, hai worker cạnh tranh lease, provider có/không có dedup, lost ACK và áp kết quả muộn. Kiểm bất biến mỗi journal khởi tạo có công việc tương ứng, không gửi lệnh chưa commit, lease cũ không ghi đè, mỗi khóa có tối đa một hiệu ứng tiền theo hợp đồng và hết hạn phải có hành động tiếp. Kiểm tính tiến triển dưới giả định DB/worker phục hồi, việc đến hạn được cấp CPU và provider trả lời hoặc hết hạn xác minh. Gắn các bước của mô hình với entry point và transaction thật trong repo.

**Nghiệm thu** — Kết quả oracle khớp từng posting và số dư, provider effect, trạng thái dispatch, match/case và kỳ chốt. Cả bản cấy lỗi bỏ ghi outbox và bản ghi journal trùng nhưng vẫn cân phải bị bắt. Công bố kích thước mô hình, giả định rail, lịch mở được barrier và ca chưa kiểm chứng. TLA+ chứng minh trong phạm vi mô hình hữu hạn. Kết quả sandbox chỉ áp dụng cho hợp đồng quan sát được. [fast-check model-based testing](https://fast-check.dev/docs/advanced/model-based-testing/) · [TLA+ TLC](https://github.com/tlaplus/tlaplus)

### Phase 7 — Đo khả năng phục hồi và chi phí dưới tải

**Phụ thuộc** — Baseline và tiêu chí từ Phase 0, có dispatcher ở Phase 2, simulator độc lập ở Phase 3 và oracle ở Phase 6. Chạy các phép đo nhỏ trong lúc xây và chạy bộ đầy đủ khi có các luồng Phase 4–5.

**Đầu ra** — Benchmark tái lập `A/B` trên cùng fixture, hạ tầng, adapter thử và kịch bản lỗi. A là luồng enqueue sau commit hiện hành, B là luồng có dispatch outbox. Đo riêng A có thao tác Ops với thời điểm can thiệp đã định. Chỉ so A/B trực tiếp trên luồng và hành vi cả hai đã hỗ trợ. Chạy thêm B trong tải hỗn hợp hai luồng, refund, import sao kê và chốt kỳ để đo áp lực cạnh tranh của bản phát hành đầy đủ.

**Cách tạo tải và cấy lỗi**

- Dùng k6 open-arrival để tải tiếp tục đến trong lúc service chậm. Tách intent duy nhất với HTTP retries, callback lặp và request người dùng cố ý gửi mới. Chạy tăng bậc tìm tải bền vững từng bản. Định nghĩa tải bền vững theo tỷ lệ commit đúng, ngân sách p99 và backlog không tăng theo thời gian. Chạy so sánh chính tại cùng offered rate, đề xuất 75% mức bền vững thấp hơn đã đo. Có lượt burst, hot account, rate limit provider, mất mạng/restart và drain backlog khi tải tiếp tục đến. [k6 open vs closed load](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/)
- Chạy tối thiểu năm cặp A/B luân phiên, cùng seed theo cặp, reset snapshot và cố định warmup, CPU/RAM/IO, connection pool, worker count và chính sách rail. Điểm bắt đầu cho mẫu là ít nhất 100.000 intent bình thường qua các lượt và 100 intent bị chặn ở mỗi lớp lỗi trung tâm qua các lượt, điều chỉnh trước chạy chính theo pilot. Chỉ lấy thống kê percentile khi mẫu và tỷ lệ phục hồi cho phép. Lưu từng lượt và khoảng biến thiên. Tách fault window khỏi phép đo p99 bình thường.
- Cấy lỗi vào các intent đã chọn sẵn trong lúc traffic nền chạy. Tách nhóm **đã commit, chưa từng gửi** với nhóm **provider đã nhận, chưa có ACK nội bộ**, và nhóm **provider không bảo đảm dedup**. Harness lưu bằng chứng đã tới đúng điểm dừng. Intent lỡ barrier phải báo riêng. Trong nhóm so khả năng tự phục hồi, không gọi Ops. Lệnh đã commit dù client không nhận HTTP response vẫn nằm trong mẫu.
- Chụp profile riêng ngoài lượt lấy số công bố, gồm lock waits, queue/outbox lag, CPU, WAL/IO, pool waits và kiểm generator có tự bão hòa hay không. Lưu offered rate, iteration bị bỏ, response lỗi, intent đã commit, provider effects và số đã đối soát. Dùng trace ID nghiệp vụ xuyên API, worker và inbox, hạn chế PII và cardinality. [OpenTelemetry messaging](https://opentelemetry.io/docs/specs/semconv/messaging/)

**Chỉ số và ngưỡng đề xuất để chốt ở Phase 0**

| Chỉ số | Cách đo | Điều kiện phát hành đề xuất |
| --- | --- | --- |
| **Tự phục hồi ca commit trước gửi** | Số intent đã commit, chưa từng gửi khi dừng, được provider ghi nhận sau restart mà không có Ops can thiệp, chia cho toàn bộ intent đủ điều kiện trong nhóm. | 100% trong bộ nghiệm thu khi worker/provider đã khỏe và contract cho gửi. Số lần provider chấp nhận đúng một theo mỗi intent. So A → B từ báo cáo, điền số đo thật. |
| **Lệnh bị treo và thời gian phục hồi** | Đếm intent quá hạn thiếu việc bền vững/case có người chịu trách nhiệm, và đếm riêng mọi intent chưa phục hồi. Đo `commit → provider nhận`, `dịch vụ khỏe lại → provider nhận` hoặc `→ case được mở` theo nhánh đã định. Tính nhóm chưa xong ở deadline vào tỷ lệ thất bại, báo riêng với phân phối thời gian của nhóm xong. | 0 lệnh treo không dấu vết. Gợi ý ca dừng đơn điểm ở tải so sánh có p95 restart khỏe → provider nhận ≤30 giây và mọi lệnh đủ điều kiện được nhận trong 120 giây. Ca outage/burst có ngân sách drain riêng theo quy mô backlog và tốc độ phục hồi tối thiểu, khóa trước khi chạy. |
| **Đúng hiệu ứng tiền khi mất ACK** | So provider acceptance theo reference, kết quả query, journal/postings theo khóa hiệu ứng và balance snapshot. Đếm riêng số lần HTTP gửi. | 0 tiền ghi trùng, 0 gửi lại trái policy, 0 compensation thiếu căn cứ và 0 false clear trong bộ nghiệm thu. Rail thiếu dedup phải tạo case đúng hạn khi chưa thể chứng minh lần gửi trước không được nhận. Case được đo riêng với tự phục hồi. |
| **Chi phí trên đường ghi** | p99 `request → commit` từ mốc transaction được xác nhận và p99 HTTP, intent đã commit/giây, tỷ lệ lỗi, WAL/IO và lock waits ở cùng tải và tài nguyên. | Gợi ý p99 đường ghi của B không quá 110% A, tải bền vững của B ít nhất 95% A, kèm ngân sách tuyệt đối chốt ở Phase 0 sau đo baseline. Mẫu thiếu, lỗi generator hoặc biến thiên lấn át mức chênh lệch thì ghi chưa kết luận và chạy lại. |
| **Đi hết vòng đời** | Thời gian từ lúc dữ liệu đối soát đủ tới case/match, độ trễ statement đến, thời gian Ops xử lý, số case bỏ sót và chốt kỳ. | Ca hồi phục truy được tới journal, đúng lần gửi, provider facts và dòng sao kê. Có A/B riêng cho incremental/batch với cùng matcher và cutoff. Mốc 30% giảm p95 phát hiện là mục tiêu phụ, không dùng thay cho gate dispatch. |

Mốc commit lấy từ xác nhận commit/quan sát DB đã thấy record, không dùng `createdAt` của app làm đại diện. Mốc dịch vụ khỏe lại lấy từ readiness của worker, DB và khả năng provider nhận request, theo phép dò độc lập đã chốt trước. Chạy chung đồng hồ đo hoặc ghi offset theo process. Mốc provider nhận lấy từ log bền vững phía provider. Chứng minh công việc đã xảy ra bằng kiểm số record và checksum/số tiền ngoài HTTP.

**Nghiệm thu** — Báo cáo từng cohort và mỗi lần chạy có mẫu số, số bỏ sót, số cần Ops, p95/p99, chế độ tải và giới hạn hợp đồng rail. Kèm JSONL/CSV, timeline có ID nối được, số thực đo, cấu hình và lệnh replay. Chốt kết luận riêng cho phục hồi, độ đúng và hiệu năng. Nếu ngưỡng không đạt, khoanh nút thắt và benchmark lại theo cùng tiêu chí trước khi công bố cải tiến.

### Phase 8 — Migration, phục hồi, vận hành và phát hành

**Phụ thuộc** — Nghiệm thu cho hai luồng, đối soát, Ops và benchmark.

**Đầu ra** — Thêm schema tương thích, chạy shadow đọc và phân loại pending, đối chiếu backlog trước cutover. Kế hoạch cutover gán đúng một đường có quyền gửi cho mỗi intent. Dừng cấp việc cho worker cũ, ghi nhận work in flight, xác nhận đã drain hoặc đánh dấu chưa rõ kết quả rồi mới chuyển quyền. `SUBMITTED` cũ thiếu ACK vẫn là trạng thái chưa rõ. Tra cứu theo reference hiện có, giữ lịch sử và phân luồng theo chính sách rail trước khi tạo việc tự gửi lại. Cả rollback cũng kiểm quyền gửi theo intent và bảo toàn các việc đã commit từ schema mới.

Runbook bao phủ outbox quá hạn, provider outage, thiếu statement, cutover/rollback và restore DB. Sau restore, kiểm phần bằng chứng provider có thể đi trước mốc DB phục hồi. Tạm giữ dispatch trên phạm vi bị ảnh hưởng cho tới khi xác minh reference, tái nhập bằng chứng và phân loại intent có thể đã gửi. Đo RPO/RTO và thời gian drain dưới tải. [PostgreSQL về backup/WAL và PITR](https://www.postgresql.org/docs/17/continuous-archiving.html)

**Nghiệm thu** — Không có lúc hai worker path cùng được quyền phát lệnh cho một intent trong diễn tập. Các journal, projection, match, case và intent đã restore được đối chiếu trong phạm vi RPO. Ca lịch sử thiếu ACK giữ đúng mức độ chắc chắn. Kỳ thiếu dữ liệu giữ trạng thái chưa chốt đầy đủ. Từ môi trường sạch, người khác dựng được hai luồng và replay ca commit trước gửi, ca mất ACK và ca chốt kỳ sau phục hồi. Gói bàn giao có spec, môi trường, kế toán mẫu, dashboard Ops, runbook, timeline trước/sau và báo cáo benchmark.

## Công nghệ nên thử với một câu hỏi cụ thể

| Công nghệ | Câu hỏi và điều kiện chọn |
| --- | --- |
| **PostgreSQL 18/19** | Repo đang dùng PG17. Thử async I/O của PG18 nếu import/chốt sổ bị giới hạn bởi I/O. PG19 phát hành tháng 11/2026 bổ sung `EXPLAIN ANALYZE` với thông tin I/O và `pg_stat_lock`, hữu ích khi cần phân biệt nghẽn đĩa với tranh chấp khóa. Chạy trên môi trường Linux tương đương và chỉ đổi major khi qua migration, restore, độ đúng, tải và có lợi ích đo được. [PG18 release notes](https://www.postgresql.org/docs/18/release-18.html) · [PG19 release](https://www.postgresql.org/about/news/postgresql-19-released-3449/) |
| **fast-check, TLC, mô phỏng của TigerBeetle** | Dùng fast-check sinh chuỗi và TLC kiểm state machine hữu hạn. Bài tháng 8/2026 của TigerBeetle cho thấy cách đưa mã lõi thật vào môi trường điều khiển thời gian, mạng và lưu trữ. Áp dụng nguyên tắc chạy backend thật, điều khiển biên provider và ghi lại lịch, với oracle riêng. PostgreSQL tiếp tục là ledger chính cho bản phát hành. [Protocol-Aware DST](https://tigerbeetle.com/blog/2026-08-20-protocol-aware-dst/) · [fast-check scheduler](https://fast-check.dev/docs/advanced/race-conditions/) |
| **Antithesis** | Bản tháng 11/2026 có các mức thử lỗi và tùy chọn loại trừ container. Đánh giá nếu replay cục bộ bỏ sót lịch điều phối quan trọng và có ngân sách. So số lớp lỗi có thể tái hiện theo cùng oracle. [Antithesis release notes](https://antithesis.com/docs/release_notes/) |
| **Temporal** | Đánh giá cho workflow nhiều ngày có nhắc SLA, chờ người duyệt hoặc phối hợp nhiều dịch vụ nếu pg-boss phải gánh nhiều timer và nhánh khôi phục. Dịch vụ nghiệp vụ vẫn dedup hiệu ứng tiền ở DB. [Temporal Durable Execution](https://docs.temporal.io/durable-execution) |
| **Debezium outbox CDC** | Đánh giá khi đo được poll gây lock/IO đáng kể hoặc có nhiều consumer độc lập cần stream bền vững. Thử recovery và kiểm tra event order theo aggregate, trùng event và lag trước khi chọn. [Debezium Outbox Event Router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html) |

## Cách trình bày trong phỏng vấn

1. **Vì sao em làm?** “Em thích nghiệp vụ ngân hàng vì từng bút toán và từng bước ra quyết định phải đúng. Khi đọc MoMo giải thích tình huống người gửi bị trừ tiền nhưng người nhận chưa thấy tiền, em kiểm tra đường chuyển tiền trong repo của em. Em thấy journal đã commit trước khi job gửi được enqueue. Em chọn kiểm chứng đúng khoảng dừng giữa hai bước đó.” [MoMo giải thích tình huống](https://www.momo.vn/hoi-dap/vi-sao-tai-khoan-da-bi-tru-tien-nhung-tai-khoan-ngan-hang-nguoi-nhan-chua-nhan-duoc)
2. **Simulation có đúng không?** “Em chạy DB, API và worker thật, dừng đúng tiến trình sau khi kết nối DB độc lập đã nhìn thấy journal. Phía đối tác thử có sổ tiếp nhận riêng. Em kiểm hai ca riêng, lệnh chưa từng gửi và lệnh đã được nhận nhưng mất ACK. Sau restart em so từng bút toán, số lần provider chấp nhận và điều kiện mở case.” Dùng thì tương ứng với bằng chứng đã thu được.
3. **Cải thiện cụ thể là gì?** “Em lưu công việc gửi trong cùng transaction với journal. Với lệnh chưa gửi, worker tự tiếp tục sau restart. Với lệnh có thể đã gửi, hệ thống tra cứu hoặc chuyển xác minh theo hợp đồng của rail. Em đo số lệnh tự phục hồi, số phải nhờ Ops và p99 ghi sổ ở cùng tải. Với lệnh đã phục hồi, em còn truy được từ lần gửi tới sao kê và quyết định chốt kỳ.” Chỉ điền `A → B`, thời gian và p99 từ kết quả Phase 7.
