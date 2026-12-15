# Riverside Fintech Lab — Agentic Financial Digital Twin & Living Financial Ecosystem Museum

**Version 3 | Thiết kế sản phẩm và hệ thống end-to-end cho portfolio AI Engineer ứng tuyển MoMo | 11/12/2026**

> Bản v3 mở rộng report v2: giữ toàn bộ domain nghiệp vụ, map, NPC, Jev, RAG, X-ray và Incident Lab; tích hợp Financial Digital Twin, Goal-driven Financial Assistant và AI Agent Evaluation Arena thành một nền tảng thống nhất. Toàn bộ scope dưới đây là thiết kế đích của bản hoàn chỉnh, không phải MVP. Baseline dự án và dẫn chiếu nghiên cứu cũ được bảo lưu; nguồn đối chiếu mới có URL trực tiếp ở cuối tài liệu. Tất cả tính năng mới là đề xuất chưa triển khai, không phải sản phẩm hay kiến trúc nội bộ của MoMo.

## Tóm tắt thiết kế đích

**Simulate before you spend — decide with AI, execute with verified rules.**

Riverside có ba lớp giá trị: (1) hệ sinh thái tài chính mô phỏng end-to-end dựa trên hành vi công khai của MoMo; (2) sản phẩm AI Financial Digital Twin giúp người dùng thử nhiều tương lai tài chính và phối hợp dịch vụ theo mục tiêu; (3) nền tảng AI engineering để kiểm chứng decision model, an toàn thực thi, chi phí và chất lượng bằng dữ liệu tổng hợp và replay. Unity là trải nghiệm tham quan/quan sát, không phải nơi ghi nhận số dư hay ra quyết định tài chính có thẩm quyền.

| Capability layer | Deliverable hoàn chỉnh |
|---|---|
| Living Financial Ecosystem | Wallet, payment, bills, merchant, group fund, miniapp, partner products, spending, support |
| Interactive Museum | Visitor, X-ray, Ops và Future/Plan overlay; evidence cards và giao dịch có thể quan sát |
| Autonomous Economic Actors | NPC có mục tiêu, budget, schedule, tool permissions; domain APIs thật trong sandbox |
| Financial Digital Twin | Snapshot, branch, what-if, virtual clock, cashflow constraints, scenario comparison |
| Agentic Financial Assistant | Goal schema, cross-service plan, explicit approval, policy gate, revalidation, step execution/reconciliation |
| AI Agent Evaluation Arena | Rule/LLM/Jev/hybrid comparison, failure analysis, safety/correctness/economics metrics |
| Financial Operations Lab | Ledger correctness, observability, provider faults, replay, reconciliation, recovery |

## Định vị sản phẩm và baseline đã xác minh

Đề xuất mới không còn là “game ngân hàng 3D” theo nghĩa thông thường. Hướng phù hợp hơn là **Riverside Fintech Lab — A Living Financial Ecosystem Museum**: một bảo tàng fintech tương tác nơi mỗi vật thể, NPC và màn hình trong thế giới 3D là một cửa sổ vào một hệ thống giao dịch thật đang chạy phía dưới. Tên dự án cố ý không chứa “MoMo” để tránh gây hiểu nhầm đây là sản phẩm, kiến trúc hay dự án được MoMo tài trợ. Phần nội dung nghiệp vụ được lấy cảm hứng từ **những hành vi sản phẩm được MoMo công khai**, còn backend, ledger, event model, NPC runtime và kiến trúc simulation là thiết kế portfolio của bạn.

Điểm khác biệt quan trọng so với một simulation game là người phỏng vấn có thể đặt câu hỏi “vì sao trạng thái này xuất hiện?”, “tiền nằm ở đâu?”, “callback đến trễ thì sao?”, “nếu bấm hai lần?”, “ai được quyền ra quyết định?”, rồi bạn bật **X-ray mode** và chứng minh câu trả lời bằng event, state transition, journal entry, provider callback, idempotency key và audit record. Đây là cách biến map thành bằng chứng rằng bạn hiểu business logic, thay vì chỉ trang trí business logic bằng một game.

Baseline hiện tại đã có giá trị để tái sử dụng. Tài liệu dự án cho thấy bạn đã có một thế giới Unity ở **Riverside Branch**, với chi nhánh, ATM ngoài trời, quảng trường/công viên, trạm xe, các cửa hàng lân cận và các khu chức năng bên trong như lobby, teller, credit, payment ops và daily close. Stack hiện tại gồm Unity, world asset dựng từ Blender/GLB, backend NestJS, PostgreSQL/Docker Compose, các module Accounts/Transfers/Credit/Ops/Batch, cùng một nhánh Ops District riêng có Go Replay/LedgerAI. Năm vai đã tồn tại là Customer, Teller, Credit Analyst, Payments Ops và Manager; trạng thái ca làm việc có thể được chia sẻ khi đổi vai. fileciteturn2file0

Tuy nhiên, cần phân biệt rất rõ trạng thái hiện tại với kiến trúc đích:

| Khía cạnh | Current đã có bằng chứng trong dự án | Target của Riverside Fintech Lab | Gap cần xây |
|---|---|---|---|
| Thế giới 3D | Chi nhánh, ATM, park, bus stop, neighborhood shops/market, các phòng nghiệp vụ | Một fintech ecosystem persistent, cùng map nhưng mỗi địa điểm trở thành interaction surface cho một domain | Thêm props, interaction panels, NPC navigation, persistent economy |
| Vai người chơi | Customer, Teller, Analyst, Ops, Manager | Customer, Merchant, Provider/Partner, Support/Ops, Developer/X-ray; có thể “possess” NPC | Refactor role model và permissions |
| Giao dịch | Transfer, credit assessment, loan sample, reconciliation, late callback, daily close | Wallet, bank link, P2P, QR, merchant pay, bill, group fund, spending, partner finance, miniapp, travel, support | Thêm domain services và state machines |
| Financial correctness | Integer money, journal, idempotency/reconciliation patterns đã xuất hiện | Double-entry ledger dùng chung cho mọi flow có movement of money | Chuẩn hóa chart of accounts, postings, invariants |
| Sự cố | Có ca callback đến muộn/compensation trong Ops District | Incident Lab có duplicate, out-of-order, timeout, query/reconciliation, refund, concurrency, replay | Tách fault injection khỏi business command |
| AI | Jev từng xuất hiện như lựa chọn cấu hình ở nhánh Ops District, không phải phần lõi branch hiện tại | DecisionProvider có mock/rule/Jev adapters, RAG tour guide, bounded NPC decisions | Không được tuyên bố “đã tích hợp JEV” cho đến khi adapter thật chạy |
| NPC | Nhân vật và role concept, nhưng simulation còn chủ yếu do người chơi kích hoạt | Autonomous actors có budget, goals, schedule, memory, tool permissions | NPC scheduler + actor runtime + domain tool registry |
| Financial Digital Twin | Chưa có bằng chứng triển khai như một product flow hoàn chỉnh | Multi-branch cashflow simulation với hard constraints, scenario evidence, user selection | Snapshot/branch isolation, planner, cashflow metrics, Future UI |
| Agentic Financial Assistant | Chưa xác minh workflow goal-to-execution hoàn chỉnh | Goal-driven cross-service orchestration, scoped approval, step-by-step execution | Goal store, planning/approval state machine, policy gate, execution ledger refs |
| AI Evaluation Arena | Có concept replay/AI ở Ops District, chưa xác minh benchmark end-to-end mới | Reproducible decision-level và goal-level benchmark | Synthetic datasets, oracle, experiment runner, provider metrics, artifacts |

Các giới hạn cũ cũng cần được giữ làm mốc trung thực: bản branch từng chỉ mô phỏng một ca với một khách hàng mẫu và một vòng đời khoản vay đơn giản; cash deposit/withdrawal, multi-customer economy và phần AI/RAG sâu chưa phải toàn bộ đã có. fileciteturn1file5 Việc nâng cấp vì vậy là **thay kiến trúc kể chuyện và mở rộng domain**, không phải đổi tên những gì đã làm thành một hệ thống hoàn thiện.

Về phía MoMo, các capability công khai đủ rộng để dựng một “living ecosystem”: chuyển tiền qua số điện thoại, QR, link và tài khoản ngân hàng; yêu cầu tiền và chia tiền nhóm; thanh toán hóa đơn; Quỹ Nhóm; Ví Trả Sau; quản lý chi tiêu; Trợ thủ Tài chính; Mini App; QR Nhận Tiền Đa Năng; Túi Thần Tài; sản phẩm vay/insurance do đối tác cung cấp; top-up điện thoại và các luồng du lịch. citeturn535141search0turn307567search7turn307567search6turn307567search4turn307567search1turn307567search0 Các nguồn công khai cũng chỉ ra rằng một số sản phẩm tài chính thực chất là sản phẩm của ngân hàng/công ty tài chính/quản lý quỹ/insurer đối tác, trong khi MoMo đóng vai trò nền tảng công nghệ, trung gian hoặc kênh phân phối/thanh toán. Điều này rất quan trọng: simulation không nên gom tất cả thành một “MoMo ledger” duy nhất rồi giả rằng MoMo sở hữu toàn bộ balance/risk/lifecycle. citeturn307567search4turn535141search3turn868052search6turn868052search8

Phạm vi hoàn chỉnh được chọn dưới đây là **deliverable của bản hoàn thiện**, không phải MVP và không có P0/P1/P2. Thứ tự triển khai ở cuối report chỉ là thứ tự dependency.

Phạm vi v3 bổ sung ba cross-domain capabilities (Digital Twin, Agentic Financial Assistant, Evaluation Arena), không bỏ bất kỳ domain đã chọn trong v2. Các chức năng mới dùng chung simulation/financial foundation thay vì xây một ledger mới. Product gap và thiết kế triển khai chi tiết được trình bày ở chương Signature product.

## Thế giới 3D và phạm vi chức năng end-to-end

Thiết kế không cần phá map hiện tại. Cách tốt hơn là giữ topology vật lý đã có và **gắn semantic layer mới lên các anchor hiện hữu**. `Bank_entry/lobby` trở thành Identity & Consent Gallery; `Bank_atm` là Wallet/Bank Link Kiosk; `Bank_teller` là Money Movement Hall; `Bank_credit` trở thành Financial Products Studio; `Bank_ops` là Payment Rail & Reconciliation Lab; `Bank_close` là Incident Control Room. `Bank_market` trở thành merchant economy; `Bank_park` phục vụ social/group-fund scenario; `Bank_bus` trở thành travel/miniapp scenario. Đây là **target semantics**, không phải tuyên bố các khu này hiện đã được implement như vậy. Map hiện tại và các khu vật lý tương ứng được ghi trong tài liệu dự án. fileciteturn2file0

Ba chế độ nền tảng sử dụng cùng canonical world state, với Future/Plan overlay bổ sung trong v3. Các branch tương lai là trạng thái giả lập riêng, không phải canonical world state:

**Visitor/Tour mode** đặt người dùng vào vai khách tham quan. Một NPC hướng dẫn dẫn họ đi qua các scenario, nhưng thay vì đọc bảng thông tin tĩnh, visitor thực hiện giao dịch sandbox. Khi hỏi “vì sao MoMo cần xác thực?”, “request money khác transfer thế nào?”, “Mini App thanh toán ra sao?”, guide chỉ được trả lời dựa trên RAG từ nguồn công khai và phải gắn citation/evidence card. Những gì nguồn không công khai phải nói “không có bằng chứng công khai” thay vì suy diễn nội bộ.

**X-ray/Developer mode** phủ trực tiếp lên thế giới một lớp developer observability: command vừa gửi, transaction ID, correlation ID, idempotency key, state transition, event envelope, outbox status, ledger postings, provider request/callback, retry/query result, policy version, decision provider/version và evidence refs. Người dùng có thể chuyển perspective giữa customer, merchant, provider sandbox và ops. Đây là signature feature có giá trị portfolio cao nhất vì nó biến gameplay thành một “distributed systems visualizer”.

**Ops/Incident Lab mode** cho phép freeze virtual clock, inject lỗi, replay và branch world. Người dùng có thể tạo duplicate callback, callback đến sai thứ tự, dropped callback, provider timeout, network retry, concurrent payment, duplicate refund, merchant settlement delay hoặc provider “late success”. Quy tắc hệ thống phải là: **timeout không đồng nghĩa failure**. Trạng thái an toàn là `UNKNOWN`/`PENDING_RECONCILIATION`; sau đó query provider hoặc đợi callback. Trong tài liệu payment API công khai, MoMo có IPN server-to-server, API query transaction, các trạng thái pending và refund API riêng; phản hồi IPN của merchant không được MoMo dùng như một cơ chế tự động hoàn tiền. citeturn965575search1turn965575search2turn965575search4turn965575search0 Vì vậy simulator của bạn cũng không nên “reverse vì timeout”. Nếu một transaction đã được compensated theo policy rồi mới xuất hiện `late success`, hệ thống chuyển sang `EXCEPTION_LATE_SUCCESS`, khóa automatic posting tiếp theo và đưa vào reconciliation queue; đó là thiết kế simulator đề xuất, không phải claim về implementation nội bộ MoMo.

**Future/Plan overlay (v3)** cho phép nhập mục tiêu tại Financial Mirror, chọn một hoặc nhiều tương lai, quan sát NPC/transaction/cashflow ở từng branch, so sánh outcome rồi phê duyệt intent để quay lại canonical session thực thi. Evaluation Arena dùng Ops overlay để benchmark và mở X-ray của từng case. Tất cả branch/eval worlds phải có isolation; không được dùng chung writable balance với canonical session.

Phạm vi domain nên được biểu diễn như sau:

| Zone/domain hoàn chỉnh | Evidence công khai và job-to-be-done | Interaction trong map | Business flow, states và money movement | AI/decision use và acceptance |
|---|---|---|---|---|
| **Identity, KYC, consent, bank link** | MoMo công khai yêu cầu xác thực bằng giấy tờ và face verification; thông tin chủ tài khoản cần khớp khi liên kết ngân hàng, và một số khả năng đầy đủ yêu cầu bank link. citeturn868052search0turn868052search2 | `Bank_entry`/`Bank_lobby`; kiosk giấy tờ giả, consent panel, linked-bank wall | `UNVERIFIED → KYC_SUBMITTED → VERIFIED`; bank link `UNLINKED → LINK_PENDING → LINKED/FAILED`; không có tiền thật, chỉ synthetic identity | Rule kiểm required fields; AI chỉ classify support issue hoặc hướng dẫn. Test: không thể mở privileged flow khi KYC/bank link prerequisite chưa đủ |
| **Wallet, top-up, withdrawal** | Flow công khai cho phép chọn nạp vào ví, ngân hàng liên kết, số tiền rồi xác nhận. citeturn868052search3 | `Bank_atm` như funding kiosk | `TOPUP_CREATED → PROCESSING → SUCCEEDED/FAILED/UNKNOWN`; withdrawal tương tự. Provider sandbox là bank adapter | No LLM in balance mutation. Test idempotency, insufficient linked-bank sandbox balance, duplicate callback, reconciliation |
| **P2P, bank transfer, request money, split, QR** | MoMo công khai transfer qua phone/QR/link, bank destination, request money và split. citeturn535141search0 | `Bank_teller`; phone/QR props; NPC bạn bè tạo request/split | Transfer state `CREATED → AUTHORIZED → PENDING → SUCCEEDED/FAILED`; request `OPEN → PARTIAL/FULFILLED/EXPIRED`; split gồm nhiều obligations | Jev có thể chọn next NPC action hoặc route support, không quyết định tiền. Tests: idempotency, recipient validation, concurrent transfer, partial split |
| **Merchant order, payment, settlement, refund** | Merchant API công khai có create transaction với `requestId`, `orderId`, `redirectUrl`, `ipnUrl`; IPN là callback bất đồng bộ; có query và refund APIs. citeturn307567search9turn307567search10turn965575search1turn965575search0 | `Bank_market` + `Bank_ops`; café/market NPC tạo order, QR/payment terminal | `ORDER_CREATED → PAYMENT_PENDING → PAID`; settlement `UNSETTLED → READY → SETTLED`; refund `REQUESTED → PARTIAL/FULL/FAILED` | Incident triage có thể dùng Jev bounded classifier; money state do deterministic service. Acceptance: duplicate IPN không double-post, refund request idempotent |
| **Bills, autopay, mobile top-up** | MoMo công khai thanh toán điện/nước/internet/mobile và autopay có giới hạn thanh toán/số chu kỳ; mobile top-up hỗ trợ nhiều nhà mạng và nạp cho bản thân hoặc người khác. citeturn307567search7turn911184search0 | Teller/billing terminal; NPC biller; phone-topup prop | `INQUIRED → DUE → PAYMENT_PENDING → PAID/UNKNOWN/FAILED`; autopay `SCHEDULED → DUE → EXECUTING → PAID/RETRY/STOPPED` | AI có thể nhắc bill/budget, không tự bypass consent. Test duplicate bill payment, stale bill inquiry, retry after timeout |
| **History, receipt, support, notification** | MoMo công khai cho phép kiểm kết quả qua notification/history và mở hỗ trợ từ giao dịch. citeturn868052search9turn868052search4 | HUD receipt drawer + Help Desk NPC | Event-driven projection tạo history/receipt; support case liên kết `transactionId`, evidence và timeline | RAG support trả lời có citation; triage output enum `SELF_HELP/OPS/PROVIDER/SECURITY`. Test consistency giữa ledger result và receipt |
| **Spending categories, budget, financial assistant, receipt extraction** | Quản lý Chi tiêu tự phân loại giao dịch, có report, manual external transactions, custom categories và budget warnings; Trợ thủ Tài chính có chat, theo dõi chi tiêu và nhận thông tin hóa đơn từ ảnh. citeturn307567search1turn307567search0 | Lobby “Financial Mirror”, hoặc overlay toàn map; NPC guide đưa receipt giả | Projection đọc transaction events, không viết ledger; budget lifecycle `ACTIVE → NEAR_LIMIT → EXCEEDED → RESET` | Đây là nơi hợp lý cho ML/Jev classification và multimodal extraction. Acceptance: explain source/rule, confidence thấp thì `UNCLASSIFIED`/ask user |
| **Quỹ Nhóm** | MoMo công khai Quỹ Nhóm cho nhiều thành viên, theo dõi đóng góp/chi tiêu và nhắc đóng góp định kỳ. citeturn307567search6 | `Bank_park` cho group trip planning; nhiều NPC bạn bè | `GROUP_CREATED → MEMBERS_INVITED/JOINED`; contribution và spend đều qua ledger; approval policy là simulator rule | Jev chỉ đề xuất reminder/next action, không tự approve spend vượt quyền. Test membership, approval quorum, concurrent contributions |
| **Ví Trả Sau** | Trang hiện tại mô tả sản phẩm tín dụng do các ngân hàng đối tác cung cấp; MoMo là kênh công nghệ/payment intermediary. citeturn307567search4 | `Bank_credit`; “partner sandbox” panel | `ELIGIBILITY → OFFERED/DECLINED → ACTIVE → STATEMENTED → DUE → PAID/PARTIAL/OVERDUE`; limit/interest/fees là fixture sandbox, không giả là thuật toán MoMo | **Không cho LLM/Jev cấp tín dụng thật.** Partner mock quyết định theo deterministic fixture. AI chỉ explain statement/support |
| **Partner loan lifecycle** | Vay Nhanh hiện được MoMo mô tả là kết nối người dùng với các đối tác tài chính, không phải MoMo tự cấp khoản vay. citeturn868052search6 | `Bank_credit`; separate Loan Partner desk | `APPLICATION → PARTNER_REVIEW → APPROVED/REJECTED → DISBURSED → ACTIVE → DUE → REPAID/OVERDUE` | Mock partner API, synthetic scoring. Acceptance: MoMo-side simulator không ghi “credit approved by MoMo” |
| **Túi Thần Tài / savings-like partner product** | Trang công khai nêu Túi Thần Tài là sản phẩm của Finsight với các đối tác quản lý/custody, MoMo là trung gian; có nạp/rút và có thể được dùng như nguồn tiền qua cơ chế tương ứng. citeturn535141search3 | Financial Products Studio | Tách **partner asset subledger** khỏi wallet liability; `OPEN → ACTIVE`, contribution/withdrawal riêng, mock accrual theo virtual clock | Không gọi đây là “bank savings account”. Test lifecycle khác wallet balance, provider unavailable, withdrawal pending |
| **Insurance claim sandbox** | MoMo công khai hỗ trợ mua/quan sát hợp đồng online và quy trình claim qua insurer, với hồ sơ chứng từ và quyết định từ doanh nghiệp bảo hiểm. citeturn868052search8 | `Bank_credit`; insurer NPC/provider portal | `POLICY_ACTIVE → CLAIM_SUBMITTED → EVIDENCE_PENDING → UNDER_REVIEW → APPROVED/REJECTED → PAID` | AI extract/classify docs; insurer mock mới quyết định claim. No auto-approval by LLM |
| **Mini App, commerce, travel, campaign/voucher** | Mini App cho phép thương hiệu bên thứ ba chạy trải nghiệm trong MoMo, với consent/login, chọn hàng hóa/dịch vụ và thanh toán; MoMo cũng công khai flow đặt vé máy bay/khách sạn và campaign/voucher đang hoạt động. citeturn535141search2turn911184search1turn911184search2turn911184search3 | `Bank_market` cho Mini App commerce; `Bank_bus` cho travel | `SESSION → CONSENT → CART/BOOKING → PAYMENT → CONFIRMED/CANCELLED`; voucher `ELIGIBLE → RESERVED → REDEEMED/EXPIRED` | Decision engine chọn offer có bounded policy; acceptance chống double redeem, booking timeout và payment/booking reconciliation |
| **Financial Digital Twin (v3 — simulator proposal)** | Tận dụng public behavior của Trung tâm Tài chính, spending, billing và group fund; chưa xác minh sản phẩm MoMo có đầy đủ branch simulation như đề xuất | Financial Mirror tại Lobby, Future overlay toàn map | `SNAPSHOT_CAPTURED → BRANCHED → SIMULATED → COMPARED`; branch ledger riêng, không thay đổi canonical balance | Jev hỗ trợ scenario selection; deterministic planner/constraints; test isolated branches và replay |
| **Agentic Financial Assistant (v3 — simulator proposal)** | Goal-driven integration nhiều dịch vụ; không claim capability nội bộ MoMo | Lobby, Market, Park, Bus Stop, Teller; approval panel | `DRAFT → SIMULATING → AWAITING_APPROVAL → EXECUTING → COMPLETED/WAITING_RECON/PARTIAL`; mọi actual payment qua domain API | Jev route/triage, LLM hiểu goal, deterministic authorization; test revoke/expiry/race/partial failure |
| **AI Evaluation Arena (v3 — simulator proposal)** | Engineering harness để đo hiệu quả tích hợp AI, không phải feature công khai của MoMo | Ops/Close overlay | `QUEUED → RUNNING → COMPLETED/FAILED`; isolated synthetic cases, no canonical money movement | Compare rules/LLM/Jev/hybrid; benchmark safety, accuracy, calibration, latency, cost, recovery |

Mỗi domain trên phải có cùng một **zone contract** trong repository: `public_evidence`, `simulator_assumption`, `actors`, `owner`, `value_hypothesis`, `location_anchor`, `props`, `entry_conditions`, `commands`, `states`, `ledger_postings`, `events`, `provider_calls`, `decision_tasks`, `failure_modes`, `tests`, `cross_zone_links`. “Value/revenue” chỉ được ghi như hypothesis nếu không có public source; không được viết như dữ kiện MoMo.

Một scenario persistent có thể nối tất cả domain thay vì tạo các mini-game rời rạc. Ví dụ, NPC **An** bắt đầu với wallet 1.000.000 VND. An mua café 80.000 VND ở Market. Backend ghi `Dr User Wallet Liability 80.000 / Cr Merchant Settlement Payable 80.000`; sau khi merchant settlement nội bộ sang merchant wallet, ghi `Dr Merchant Settlement Payable 80.000 / Cr Merchant Wallet Liability 80.000`. Spending projection nhận `payment.succeeded` và phân loại “Ăn uống”; budget agent nhận thấy category gần threshold nên gửi một suggestion. Sau đó An góp 300.000 VND vào Group Fund cho chuyến đi: `Dr User Wallet Liability 300.000 / Cr Group Fund Liability 300.000`. Group mua vé 200.000 VND qua travel Mini App: `Dr Group Fund Liability 200.000 / Cr Merchant/Travel Payable 200.000`. Mọi số dư sau mỗi bước phải được tái tính từ journal hoặc balance projection có invariant, không phải do Unity tự sửa biến.

Các posting trên là **chart of accounts đề xuất cho simulator**, không phải chart of accounts nội bộ của MoMo. Các partner products như Ví Trả Sau, loan, Túi Thần Tài và insurance phải có partner subledger/API riêng để thể hiện ownership khác nhau thay vì nhập chung vào wallet ledger. Điều này phù hợp với các trang công khai mô tả những sản phẩm đó là do đối tác cung cấp. citeturn307567search4turn535141search3turn868052search6turn868052search8

Wear OS, chuyển tiền quốc tế và các service không có đủ bằng chứng trong tập nguồn đã xác minh **không nằm trong scope hoàn chỉnh này**. Lý do không phải vì “ít ưu tiên”, mà vì chúng không tăng nhiều khả năng chứng minh các competency trọng tâm — payment state, ledger correctness, distributed failure, partner lifecycle và AI decisioning — trong khi lại tạo thêm surface phải xác minh. Nếu sau này có nguồn chính thức đủ rõ, có thể thêm như một domain mới mà không thay kiến trúc lõi.

## NPC sống, DecisionProvider và Jev

“Bot hỗ trợ character” nên được nâng thành **autonomous economic actors**, không phải chatbot đứng một chỗ. Mỗi NPC có `persona`, `wallet/account refs`, `budget`, `goals`, `schedule`, `short_term_memory`, `long_term_summary`, `risk_tolerance`, `allowed_tools`, `location`, `relationship graph` và `next_decision_at`. NPC customer có thể mua café, nhận bill, góp group fund và đặt vé. Merchant NPC có inventory/order queue, doanh thu, refund queue và settlement expectation. Biller NPC giữ invoice state. Bank/provider sandbox phát callback. Support NPC mở case. Risk NPC chỉ gắn flag/route case. Reconciliation NPC query provider và tạo exception case. Financial guide NPC đọc spending projections nhưng không bao giờ sửa ledger.

Mọi hành động tài chính của NPC phải đi qua **chính domain API mà player sử dụng**. NPC không được `UPDATE balance` trực tiếp trong database. Nhờ vậy, nếu một merchant NPC mua hàng hay một customer NPC chuyển tiền, X-ray mode nhìn thấy cùng command, event và journal như tương tác của người chơi.

Runtime nên event-driven thay vì gọi model liên tục:

```mermaid
flowchart LR
    C[Simulation Clock] --> S[NPC Scheduler]
    E[Domain Events] --> S
    S --> P[Policy / Rule Gate]
    P -->|deterministic| A[Domain Action]
    P -->|ambiguous bounded decision| D[DecisionProvider]
    D --> V[Schema Validator]
    V -->|accepted| A
    V -->|low confidence / invalid| F[Safe Fallback / Abstain]
    A --> API[Domain APIs]
    API --> E
```

**Jev là một model thực, không phải JEPA.** Tài liệu chính thức TypeSafe AI mô tả Jev như một “System One” decision model: đầu vào là `state` không cấu trúc cộng các câu hỏi định danh, đầu ra là các đáp án typed/probabilistic. API hiện tại dùng endpoint `POST /v1/systemone`; alias model được tài liệu công khai là `jev-latest`, và API có endpoint liệt kê model. citeturn110430search0 TypeSafe cũng mô tả Jev là mô hình chuyển unstructured state thành các quyết định typed/probabilistic, dùng phương pháp huấn luyện RLCD của họ. citeturn110430search4 Pricing công khai hiện ghi pay-as-you-go ở mức $0.042 cho một triệu input tokens, output miễn phí; vì đây là giá có thể thay đổi, repository nên pin ngày truy xuất thay vì hard-code thành giả định tài chính lâu dài. citeturn110430search1 Các khả năng ảnh/long-context được TypeSafe ghi là experimental trong các release gần đây, vì vậy không nên dựa vào chúng cho critical path. citeturn110430search2

Điểm quan trọng: Jev nhận **state bạn đưa vào**, nên kiến trúc RAG phải retrieval trước rồi mới truyền evidence vào state; đừng viết “Jev tự RAG”. Wavect mô tả pattern decision model với typed questions và retrieval context, nhưng source of truth cho API Jev vẫn nên là TypeSafe. citeturn307567search15turn110430search0

Interface nên provider-independent:

```ts
interface DecisionProvider {
  decide<T extends DecisionTask>(
    request: DecisionRequest<T>
  ): Promise<DecisionResult<T>>;
}

type DecisionResult<T> = {
  task: T;
  choice: string;              // enum constrained by task schema
  confidence: number;          // normalized 0..1
  reasonCodes: string[];       // predefined codes
  evidenceRefs: string[];      // source/event/document refs
  provider: "rule" | "mock" | "jev" | "other";
  modelVersion?: string;
  policyVersion: string;
  abstained: boolean;
};
```

Các adapter là `RuleDecisionProvider`, `MockDecisionProvider`, `JevDecisionProvider`. Nếu cần web retrieval trong một demo public-data riêng, có thể thêm một adapter khác; chẳng hạn Parallel hiện có Decisions API có khả năng web retrieval/citations, nhưng nó không cần thiết để gọi Jev trong core simulation. citeturn997310search1 Việc có interface riêng bảo vệ dự án khỏi vendor lock-in và quan trọng hơn là bạn không phải giả vờ rằng Jev đã được tích hợp khi mới chỉ có plan.

Trong NPC/Visitor/Ops scope của report v2, Jev hợp lý cho năm loại quyết định: `NPC_NEXT_ACTION`, `SUPPORT_ROUTE`, `INCIDENT_TRIAGE`, `SPEND_CATEGORY`, `TOUR_NEXT_TOPIC`. Mỗi task phải có typed output hữu hạn. Ví dụ `INCIDENT_TRIAGE` chỉ được chọn `WAIT_FOR_CALLBACK | QUERY_PROVIDER | OPEN_RECON_CASE | ESCALATE_SECURITY | REQUEST_USER_ACTION`. Model **không được có action** `POST_LEDGER`, `APPROVE_CREDIT`, `BYPASS_KYC`, `FORCE_REFUND`, `CHANGE_LIMIT`.

V3 mở rộng DecisionProvider cho goal classification, ambiguity, agent routing, scenario selection, preference matching, risk triage, intervention timing và replanning. Các task mới cùng dùng policy gate, bounded schemas và decision audit; xem chương Signature product. Các agent vẫn không có quyền tự phê duyệt hoặc ký authorization artifact.

Rule/SQL/ML/LLM/RAG nên được phân vai rõ ràng:

| Loại quyết định | Công cụ mặc định | Vì sao |
|---|---|---|
| Balance, posting, idempotency, authorization, eligibility prerequisite | Rule + SQL | Deterministic, auditable |
| State transition legality | State-machine rule | Không cần probabilistic model |
| Transaction history query / budget total | SQL/projection | Dữ kiện có cấu trúc |
| Spend category mơ hồ | ML/Jev, có confidence | Classification bounded |
| NPC next action | Rule gate + Jev | Có yếu tố persona/context nhưng action set hữu hạn |
| Incident routing | Rule first, Jev cho ambiguous cases | Không cho model thao tác tiền |
| Visitor Q&A | RAG + LLM | Cần giải thích ngôn ngữ tự nhiên và citation |
| Public-vs-simulator claim | Deterministic metadata | Không giao cho model “phán” nguồn |
| Credit/insurance approval | Partner sandbox deterministic fixture | Không để model portfolio ra quyết định tài chính thật |

Confidence threshold không nên hard-code theo vendor. Có thể bắt đầu với proposal `0.75`, nhưng threshold cuối phải được chọn từ calibration/evaluation set. Khi confidence thấp hoặc schema validation fail, hệ thống `abstain` và quay về rule, ask-human hoặc safe no-op. Decision Inspector chỉ hiển thị `choice`, confidence, reason codes, evidence refs, inputs đã redact, provider/model/policy version; **không hiển thị private chain-of-thought**.

Multi-agent orchestration cũng không cần biến thành buzzword. Default nên là một **simulation orchestrator đơn giản**: NPC scheduler + event bus + tool registry + state store. LangGraph chỉ đáng dùng cho workflow dài nhiều bước như support investigation hoặc incident investigation cần persistence, pause/resume và human approval. LangGraph tài liệu chính thức hỗ trợ checkpoint/persistence, durable execution và interrupt/human-in-the-loop, nên nó phù hợp với các workflow này hơn là dùng cho mọi NPC đi mua café. citeturn948212search0

Mọi agent cần bounded permissions. `customer_npc` chỉ có `createTransfer`, `payBill`, `createGroupContribution`, `placeOrder`; `merchant_npc` có `createOrder`, `requestRefund`, `querySettlement`; `reconciliation_bot` có `queryProvider`, `openReconCase`, `attachEvidence`; không agent nào có raw SQL tool hoặc `setBalance`.

## Kiến trúc hệ thống, dữ liệu và tính đúng tài chính

Target architecture nên giữ Unity là **presentation + interaction client**, không phải system of record:

```mermaid
flowchart TB
    U[Unity 3D Client<br/>Visitor / X-ray / Ops / Future]
    B[Session Gateway / BFF]
    AUTH[Auth + RBAC]
    SIM[Simulation Session + Virtual Clock]

    U --> B
    B --> AUTH
    B --> SIM

    B --> ID[Identity / Consent]
    B --> WAL[Wallet + Ledger]
    B --> PAY[Transfer / Payment]
    B --> MER[Merchant / Settlement]
    B --> BILL[Billing / Top-up]
    B --> SPEND[Spending / Budget]
    B --> GRP[Group Fund]
    B --> FIN[Financial Product Orchestrator]
    B --> MINI[MiniApp / Travel / Campaign]
    B --> SUP[Support / Notification]
    B --> GOAL[Financial Goal Orchestrator]
    GOAL --> READ[Scoped Read Tools]
    READ --> PROJ
    GOAL --> TWIN[Digital Twin / Scenario Runner]
    TWIN --> SIM
    TWIN --> REPLAY
    TWIN --> BRANCH[(Isolated Branch State / Ledger)]
    GOAL --> APPROVAL[Policy / Approval Service]
    APPROVAL --> EXEC[Idempotent Execution Coordinator]
    EXEC --> PAY
    EXEC --> BILL
    EXEC --> GRP
    EXEC --> MINI
    B --> ARENA[AI Evaluation Arena]
    ARENA --> TWIN
    ARENA --> DEC

    ID --> DB[(PostgreSQL)]
    WAL --> DB
    PAY --> DB
    MER --> DB
    BILL --> DB
    SPEND --> DB
    GRP --> DB
    FIN --> DB
    MINI --> DB

    PAY --> OUT[Transactional Outbox]
    WAL --> OUT
    MER --> OUT
    BILL --> OUT
    GRP --> OUT
    OUT --> BUS[Event Bus]

    BUS --> NPC[NPC Runtime]
    BUS --> PROJ[Read Models / History]
    BUS --> OBS[Observability / X-ray]
    BUS --> REPLAY[Replay / Snapshot Store]

    NPC --> DEC[Decision Service]
    GOAL --> DEC
    GOAL --> LLM[LLM / Structured Goal Parser]
    GOAL --> RAG
    DEC --> JEV[Jev Adapter]
    DEC --> RULE[Rule / Mock Adapter]

    SUP --> RAG[RAG Knowledge Service]
    RAG --> KB[(Verified Public Docs + Evidence)]
    
    PAY --> PVD[Provider Sandbox]
    FIN --> PVD
    BILL --> PVD
    MINI --> PVD
```

**Game loop và transaction processing phải tách nhau.** Unity render ở frame rate của game; simulation clock chạy theo tick logic; domain command processing chạy transactional; provider callbacks bất đồng bộ. Một frame drop không được làm mất giao dịch, và pause game không đồng nghĩa rollback transaction. Unity chỉ gửi command và subscribe/read event projection.

API contracts cốt lõi:

```http
POST /v1/sessions/{sessionId}/transfers
Idempotency-Key: 01H...

{
  "actorId": "npc_an",
  "sourceWalletId": "wal_an",
  "destination": {"type": "WALLET", "id": "wal_binh"},
  "amountMinor": 80000,
  "currency": "VND",
  "purpose": "CAFE_PURCHASE"
}
```

```json
{
  "transferId": "tr_123",
  "status": "PENDING",
  "version": 1,
  "correlationId": "corr_789"
}
```

Các API khác nên có shape tương tự: `/orders`, `/payment-intents`, `/provider-callbacks/{provider}`, `/transactions/{id}/query`, `/refunds`, `/bills/inquiry`, `/bills/pay`, `/group-funds`, `/partner-products/applications`, `/support/cases`, `/decisions/evaluate`, `/sim/clock/advance`, `/sim/snapshots`, `/sim/replay`, `/sim/branches`. Cách mô phỏng merchant create/query/refund nên học từ semantics công khai của MoMo — request ID riêng, callback/IPN bất đồng bộ và query endpoint — nhưng endpoint nội bộ của project nên mang namespace riêng, không copy token/credential production. citeturn307567search9turn965575search1turn965575search2turn965575search0

Các entity chính của ERD:

```mermaid
erDiagram
    SIMULATION_SESSION ||--o{ ACTOR : contains
    SIMULATION_SESSION ||--o{ DOMAIN_EVENT : records
    SIMULATION_SESSION ||--o{ SNAPSHOT : creates

    ACTOR ||--o{ WALLET : owns
    WALLET ||--o{ JOURNAL_LINE : participates
    JOURNAL_ENTRY ||--|{ JOURNAL_LINE : contains

    ACTOR ||--o{ TRANSFER : initiates
    ACTOR ||--o{ ORDER : places
    MERCHANT ||--o{ ORDER : fulfills
    ORDER ||--o| PAYMENT_INTENT : has
    PAYMENT_INTENT ||--o{ PROVIDER_MESSAGE : receives
    PAYMENT_INTENT ||--o{ REFUND : may_have

    ACTOR ||--o{ BILL : owes
    ACTOR ||--o{ GROUP_MEMBERSHIP : joins
    GROUP_FUND ||--o{ GROUP_MEMBERSHIP : contains

    ACTOR ||--o{ PARTNER_PRODUCT_ACCOUNT : has
    PARTNER_PRODUCT_ACCOUNT ||--o{ PARTNER_OBLIGATION : produces

    ACTOR ||--o{ SUPPORT_CASE : opens
    DECISION_RECORD }o--|| ACTOR : concerns
    DECISION_RECORD }o--o{ EVIDENCE_REF : cites
```

Chart of accounts nền tảng cho toàn bộ simulator (bổ sung account chi tiết theo mỗi domain/partner contract):

| Account class | Ví dụ simulator |
|---|---|
| Asset | `BANK_CLEARING_ASSET`, `PROVIDER_RECEIVABLE` |
| Liability | `USER_WALLET_LIABILITY`, `GROUP_FUND_LIABILITY`, `MERCHANT_WALLET_LIABILITY`, `MERCHANT_SETTLEMENT_PAYABLE`, `REFUND_PAYABLE` |
| Revenue/Expense | Chỉ thêm nếu scenario thực sự cần fee economics; không giả revenue model MoMo |
| Partner memorandum/subledger | `POSTPAID_OBLIGATION`, `LOAN_PRINCIPAL`, `THAN_TAI_PARTNER_POSITION`, `INSURANCE_PREMIUM/CLAIM` |

Financial invariants phải được test sau mọi command: tổng debit = tổng credit trong mỗi journal; không journal mutable; một business effect chỉ có một idempotency identity; refund không vượt refundable amount; partner product balance không trộn với wallet available balance; event replay phải tái dựng cùng projected state; concurrent commands phải có version/locking strategy rõ ràng.

State machine cho payment:

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> AUTH_PENDING
    AUTH_PENDING --> PENDING
    PENDING --> SUCCEEDED
    PENDING --> FAILED
    PENDING --> CANCELLED
    PENDING --> UNKNOWN: timeout / missing callback
    UNKNOWN --> PENDING: still processing
    UNKNOWN --> SUCCEEDED: query/callback confirms
    UNKNOWN --> FAILED: provider confirms failure
    UNKNOWN --> RECONCILIATION

    SUCCEEDED --> REFUND_REQUESTED
    REFUND_REQUESTED --> PARTIALLY_REFUNDED
    REFUND_REQUESTED --> REFUNDED
    REFUND_REQUESTED --> REFUND_FAILED

    RECONCILIATION --> EXCEPTION_LATE_SUCCESS
    RECONCILIATION --> RESOLVED
```

`UNKNOWN` là state có chủ đích. MoMo merchant docs hiện có các result code pending và query transaction API, vì vậy mô hình “timeout → failure ngay” sẽ là một simplification xấu cho chính mục tiêu portfolio distributed-systems của bạn. citeturn965575search4turn965575search2

Event envelope nên versioned:

```json
{
  "eventId": "evt_01",
  "eventType": "payment.provider_callback_received",
  "eventVersion": 2,
  "aggregateType": "payment_intent",
  "aggregateId": "pi_123",
  "aggregateVersion": 7,
  "sessionId": "sim_42",
  "occurredAtVirtual": "2026-12-11T10:14:20+07:00",
  "recordedAtReal": "2026-12-11T03:14:20Z",
  "correlationId": "corr_789",
  "causationId": "evt_00",
  "payload": {},
  "provenance": {
    "source": "provider-sandbox",
    "fixtureVersion": "momo-like-v3"
  }
}
```

Không cần full event sourcing cho toàn bộ hệ thống. Khuyến nghị là **transactional database + immutable audit/event log + outbox**, trong khi replay store giữ domain events cần cho deterministic simulation. Event sourcing toàn phần làm tăng complexity, schema evolution và reconstruction burden mà không tăng nhiều giá trị portfolio ở mọi domain. Chỉ các subsystem cần time-machine/replay mới yêu cầu event log đủ để tái dựng state.

Transactional outbox đảm bảo domain state và event-to-publish được commit cùng transaction. Consumer phải idempotent theo `eventId`. Provider callbacks phải deduplicate theo provider message identity hoặc stable business key. Decision records phải replayable: cùng `decisionRequest`, provider/model version và evidence snapshot phải được lưu để sau này giải thích “vì sao bot đã route như vậy”, nhưng không lưu private hidden reasoning.

Auth/RBAC nên có hai lớp: **human session role** và **actor/tool capability**. Unity player không được tự gửi `role=OPS` rồi có quyền Ops. Backend resolve permissions từ server-side session. Mỗi simulation session có namespace/database partition để reset/replay không ảnh hưởng session khác. Chỉ synthetic identities, synthetic documents và sandbox provider credentials được phép.

V3 mở rộng isolation theo `session_id + branch_id` và actor capability. Goal Orchestrator, Digital Twin, Approval và Evaluation là logical modules, có thể triển khai trong NestJS modular monolith ban đầu để tái sử dụng transaction boundary và tránh phân tán không cần thiết; worker riêng cho scenario/eval job khi profiling cho thấy cần. Các box trong sơ đồ không bắt buộc là microservices. Chỉ domain service được mutate ledger; simulation branch có storage/adapter sandbox scoped riêng, và canonical execution phải được authorize lại. Thiết kế chi tiết, API/ERD và acceptance của các module v3 nằm ngay ở chương tiếp theo.

## Signature product: Financial Digital Twin và Agentic Financial Assistant

### Product gap, định vị AI Engineer và phạm vi bằng chứng

**Product thesis: Simulate before you spend.** Thay vì chỉ tạo một chatbot biết giải thích fintech hoặc một NPC biết đi mua hàng, Riverside Fintech Lab cung cấp một môi trường thử nghiệm tài chính trước khi hành động: đọc trạng thái hiện tại, hiểu mục tiêu, xây dựng nhiều phương án, chạy thử trên những nhánh thế giới độc lập, so sánh hệ quả, xin phê duyệt và thực thi kế hoạch qua domain API. Nền tảng này vẫn có giá trị nếu bỏ Unity và thay bằng một ứng dụng web/mobile. Map 3D là giao diện khám phá, giải thích và kiểm chứng, không phải lý do duy nhất để xây AI.

Đối chiếu nguồn công khai tại thời điểm bổ sung report (11/12/2026): [MoMo — Trợ thủ Tài chính với AI][momo-ai] đã mô tả AI ghi chép chi tiêu qua chat, nhắc chi, lựa gói cước, nhập hóa đơn từ ảnh, hỗ trợ tín dụng của đối tác, đề xuất ưu đãi cho merchant và an toàn giao dịch. [Quản lý Chi tiêu][momo-spend] mô tả phân loại tự động, báo cáo, ngân sách và gợi ý; [trang giới thiệu ứng dụng][momo-app] mô tả Trung tâm Tài chính tổng hợp tài sản, khoản vay, hóa đơn và AI phân tích thói quen chi tiêu. Vì vậy **không coi chatbot, hợp nhất dữ liệu, dự báo đơn giản, phân loại chi tiêu hay gợi ý tài chính là phát minh mới**.

| Capability | Baseline công khai của MoMo / phần có giao nhau | Đề xuất khác biệt của Riverside |
|---|---|---|
| Financial overview | Trung tâm Tài chính, quản lý chi tiêu và trợ thủ AI | Snapshot trạng thái và nghĩa vụ có provenance, thời điểm và mức độ đầy đủ rõ ràng |
| Planning & guidance | Gợi ý quản lý tiền, tiết kiệm, chi tiêu | Nhiều phương án what-if chạy bằng nghiệp vụ trên branch riêng; so sánh dòng tiền theo từng ngày và hard constraints |
| Payments & services | Thanh toán, hóa đơn, Quỹ Nhóm, Mini App, dịch vụ đối tác | Goal-driven plan phối hợp nhiều domain, ràng buộc số tiền/recipient/expiry, revalidate trước mỗi hành động |
| Trust & safety | MoMo công khai ứng dụng AI vào an toàn và phát hiện giao dịch bất thường | Decision Inspector, approval artifact, policy gate và audit của riêng simulator; AI không có quyền ghi tiền |
| AI engineering | Năng lực nội bộ không thể suy ra từ tài liệu sản phẩm | Benchmark Arena đo trực tiếp rule-only, LLM-only, Jev + rules và hybrid trên cùng synthetic world |

**Evidence boundary:** trong các nguồn công khai được đối chiếu ở lần bổ sung này, chưa xác minh được MoMo có một sản phẩm công khai kết hợp đầy đủ branch simulation, cross-service goal execution có phê duyệt và replay/evaluation như thiết kế dưới đây. Đây là giả thuyết cơ hội sản phẩm, không phải tuyên bố MoMo chưa có công nghệ này, không phải kiến trúc nội bộ MoMo, và không bảo đảm kết quả tuyển dụng. Các khả năng mới đều là target design, chưa có kết quả implementation/benchmark để công bố.

Ba thành phần bổ sung tạo thành một hệ thống duy nhất, là deliverable đầy đủ (không phải MVP): **Financial Digital Twin** (mô phỏng), **Agentic Financial Assistant** (lập kế hoạch và thực thi có kiểm soát) và **AI Agent Evaluation Arena** (kiểm chứng chất lượng). Chúng tái sử dụng toàn bộ domain, ledger, snapshot, virtual clock, NPC runtime, DecisionProvider, RAG và Ops Lab của các phần trước. Không cần triển khai thêm một map, hệ thống thanh toán hay ledger độc lập.

### User journey và integration với map hiện có

| Surface / anchor hiện có | Tương tác bổ sung | Business logic và output |
|---|---|---|
| `Bank_lobby` / Financial Mirror | Nhập mục tiêu bằng tiếng Việt, xem nghĩa vụ, chọn horizon, mức dự phòng, xem dữ liệu thiếu | Tạo `FinancialGoal`, xác nhận scope dữ liệu, `FinancialSnapshot`, goal constraints; không lấy tiền thật |
| `Bank_atm`, `Bank_teller` | Xem nguồn tiền và lịch thanh toán, phân biệt available/held balance, xem AI đề xuất lịch | Budget/Bill tools đọc ledger projection, lịch bill và partner obligations; không sửa balance |
| `Bank_market` | Thử giá giỏ hàng/voucher trong từng phương án; merchant NPC phản hồi availability | Quote với expiry, reservation nếu được phê duyệt; so sánh tổng giá gồm phí, không dùng voucher hết hạn |
| `Bank_park`, `Bank_bus` | NPC cùng lập kế hoạch đi chơi, đóng Quỹ Nhóm, xem booking | Group membership/approval, contribution, booking intent và payment/booking reconciliation |
| `Bank_credit` | Xem nghĩa vụ Ví Trả Sau/loan, tránh hiểu nhầm tài sản đối tác là tiền mặt khả dụng | Chỉ đọc partner schedules đã xác minh trong sandbox; AI không cấp tín dụng hoặc tự chọn vay để bù thiếu hụt |
| `Bank_ops`, `Bank_close` | Mở Future Comparison, Decision Inspector, approval timeline, inject lỗi và Benchmark Arena | Branch diff, policy violations, replay, audit và đánh giá agent; không cần thêm một tòa nhà nếu chưa có asset |

Thêm **Future / Plan mode** như overlay của Visitor/X-ray/Ops (không tách world state): màn hình Goal Input → Data Coverage → Scenario Comparison → Plan Details → Approval → Execution Timeline → Outcome/Review. Mỗi scenario card hiển thị số dư thấp nhất theo thời gian, nghĩa vụ được thanh toán, chi phí, mục tiêu đạt/không đạt, giả định và ngày dữ liệu cập nhật. Khi chọn một branch, NPC trong Unity diễn lại chuỗi sự kiện của riêng branch; có banner `SIMULATED FUTURE`, màu/nhãn riêng và nút quay về canonical session. Không được hiển thị tương lai giả như giao dịch đã xảy ra.

### Financial Digital Twin: mô phỏng có thể kiểm chứng

Digital twin là **bản mô phỏng có điều kiện** của một actor và các nghĩa vụ trong simulation, không phải dự báo chắc chắn tương lai hay mô hình biết toàn bộ tài chính thật của người dùng. Input gồm `availableBalance`, `heldBalance`, lịch thu/chi, bills, partner obligations, budget categories, group contributions, merchant quotes, hạn thanh toán, nguồn tiền được phép sử dụng, preferences, completeness và horizon. Dữ kiện đã biết tách khỏi giả định (thu nhập dự kiến, chi phí bất định); không mặc nhiên coi tài sản đầu tư hoặc credit limit là cash.

Engine dùng lại `Snapshot + Branch + Virtual Clock` của Ops Lab: tạo snapshot consistent tại một event watermark; fork sang namespace branch; mỗi phương án chạy domain commands thực qua branch-local ledger, mock provider, outbox và projections; advance clock theo scheduled events; cuối cùng trả time-series, state hash, invariant results và constraint failures. Không copy giao dịch branch vào canonical ledger, không gửi thông báo thật, không gọi production API hoặc chạy background job canonical từ branch. Các side effect và adapter phải được scoped bằng `sessionId + branchId`. `PROMOTE_BRANCH` không được là financial command: chỉ chuyển kế hoạch đã chọn thành danh sách intent cần tái kiểm tra/ủy quyền tại canonical session.

```mermaid
flowchart LR
    S[Canonical snapshot + watermark] --> F[Fork isolated branches]
    G[Goal + hard constraints] --> P[Candidate plan generator]
    P --> F
    F --> A[Branch A: spend now]
    F --> B[Branch B: adjust amount]
    F --> C[Branch C: defer]
    A --> D[Domain APIs + branch ledger + clock]
    B --> D
    C --> D
    D --> M[Constraint checker + cashflow metrics]
    M --> R[Compare + explain + select]
    R --> U[User review / approval]
    U --> E[Revalidate canonical state + execute approved intents]
```

**Planning algorithm:** (1) đọc dữ kiện từ read models và partner sandbox; (2) normalize goal thành JSON schema, yêu cầu người dùng xác nhận dữ kiện mơ hồ; (3) deterministic planner liệt kê hữu hạn phương án có thể thực hiện từ approved action catalog; (4) Jev hỗ trợ nhận diện preference và chọn scenario đáng chạy, nhưng bắt buộc giữ baseline không hành động và các stress scenario; (5) chạy branch; (6) loại phương án vi phạm hard constraints; (7) xếp hạng phương án còn lại theo mục tiêu do người dùng xác nhận, chi phí, dự phòng và preferences. Nếu không có phương án hợp lệ, trả `NO_FEASIBLE_PLAN` và lý do, không tự thêm vay, tăng hạn mức hoặc giả thu nhập. Rule/solver đơn giản đủ cho bài toán hữu hạn; có thể dùng constraint solver khi số lựa chọn lớn, chỉ sau khi có benchmark chứng minh nhu cầu. Jev không thực hiện phép tính tài chính hay tối ưu số học thay solver.

Ví dụ chi tiết (fixture `student_group_trip_v1`, VND, horizon tới cuối tháng): NPC An có 4.500.000 tiền khả dụng; thuê nhà 1.500.000, Ví Trả Sau đến hạn 600.000, sinh hoạt dự kiến 1.400.000, dự phòng tối thiểu 500.000; mục tiêu đóng Quỹ Nhóm 1.000.000. Giả định không có thu nhập mới, tất cả nghĩa vụ thanh toán đúng hạn, các dòng chi sinh hoạt không trùng với hóa đơn/thuê nhà, không có phí, và group cho phép đóng góp từng phần.

| Branch | Đóng quỹ | Chi phí và nghĩa vụ còn lại | Số dư cuối kỳ | Thiếu mục tiêu đóng quỹ | Hard constraint dự phòng |
|---|---:|---:|---:|---:|---|
| A — đóng ngay toàn bộ | 1.000.000 | 3.500.000 | 0 | 0 | FAIL |
| B — đóng phần khả thi | 500.000 | 3.500.000 | 500.000 | 500.000 | PASS |
| C — trì hoãn | 0 | 3.500.000 | 1.000.000 | 1.000.000 | PASS |

B chỉ đạt **một phần** mục tiêu, không được gắn nhãn hoàn thành chuyến đi. Nếu phát sinh 200.000 chi phí bất ngờ, B còn 300.000, vi phạm mức dự phòng; C còn 800.000. Nếu phát sinh một khoản thu nhập 500.000 được xác nhận trước hạn đóng góp, phương án mới có thể khả thi. Nếu tiền về sau hạn, không tính vào khả năng thanh toán trước hạn. Cần kiểm tra **minimum daily available balance**, không chỉ ending balance; fixture phân bổ ngày thu/chi rõ ràng để bắt các tình huống thiếu thanh khoản giữa kỳ. Các branch không phải xác suất dự báo: stress inputs có nhãn giả định, không gán probability nếu không có model/dữ liệu được kiểm định.

Bút toán khi **branch B** thực thi đóng 500.000: `Dr USER_WALLET_LIABILITY 500000 / Cr GROUP_FUND_LIABILITY 500000`. Hóa đơn, chi tiêu và trả nợ gọi đúng domain adapters và postings tương ứng; partner debt chỉ giảm khi provider sandbox xác nhận trả nợ. Branch C không ghi journal đóng quỹ. Canonical wallet vẫn là 4.500.000 trước khi có giao dịch thực thi riêng. Nếu người dùng chọn B, approval chỉ cho phép khoản 500.000 cụ thể; khi commit canonical có thể thất bại vì balance/giá/trạng thái đã đổi. Các nghĩa vụ trong dự báo không mặc nhiên được ủy quyền thanh toán, và snapshot không phải hold/reservation.

### Goal-driven agent orchestration: từ kế hoạch đến thực thi

Một user nói: “Giúp tôi đi du lịch cuối tháng trong ngân sách 2 triệu, không ảnh hưởng tiền thuê nhà và giữ lại 500 nghìn.” AI tạo `FinancialGoal` có các trường cụ thể: horizon, target amount, min reserve, due obligations, allowed services, permitted payees, priority, hard/soft constraints. Nếu target có thể bao gồm cả đóng quỹ và mua vé, phải hỏi xác nhận để tránh double-count. Định danh actor do server resolve, không do model tự cung cấp.

Các “agent” dưới đây là role logic/capability module dùng chung tool registry, không bắt buộc một LLM hoặc một process riêng cho mỗi tên:

| Agent / module | Tool read / propose | Tool execute (chỉ sau approval) | AI decision và business boundary |
|---|---|---|---|
| Financial Supervisor | `getGoal`, `getSnapshot`, `proposePlan`, `runScenarios` | `requestApproval` (không tự approve) | LLM trích xuất goal và giải thích; Jev route task, phát hiện ambiguity, chọn phương án cần đánh giá |
| Budget | `getCashflow`, `getBudget`, `evaluateConstraints` | Không có | SQL + deterministic calculator; Jev chỉ đánh giá preferences mơ hồ |
| Bill | `listBills`, `inquireBill`, `listObligations` | `payBill` trong mandate | Bill amount/expiry lấy từ domain, partner due schedule; không tự đánh dấu PAID |
| Group Fund | `getGroup`, `getContributionDue` | `createContribution` | Kiểm membership, recipient, approval policy; không tự chi quỹ chung |
| Travel / Commerce | `getQuote`, `checkAvailability` | `placeOrder`, `payOrder` | Jev/LLM lọc nhu cầu; quote và giá từ sandbox, booking state từ provider |
| Voucher | `listEligibleOffers`, `quoteDiscount` | Redeem thông qua checkout đã duyệt | Rule kiểm điều kiện, chống double redeem; không ưu tiên offer vượt ngân sách |
| Risk / Policy | `inspectContext`, `evaluatePolicy` | Không có write-money tool | Jev triage tình huống mơ hồ; deterministic policy và authorization có quyền veto |
| Ops / Support | `queryProvider`, `getTimeline` | `openReconCase`, `attachEvidence` theo role | Không tự hoàn tiền vì timeout; khi pending thì pause workflow và reconcile |

Orchestration là stateful workflow: `DRAFT → NEEDS_CLARIFICATION → READY_TO_SIMULATE → SIMULATING → OPTIONS_READY → AWAITING_APPROVAL → APPROVED → EXECUTING → COMPLETED`. Có thêm `NO_FEASIBLE_PLAN`, `REPLAN_REQUIRED`, `WAITING_RECONCILIATION`, `PARTIALLY_COMPLETED`, `CANCELLED`, `FAILED`; không đánh dấu hoàn thành khi một bước tiền/booking còn pending. Mỗi step lưu idempotency key và status riêng. Planner có deadline/token/call/branch budget và max retries; xử lý event theo correlation ID để không lặp tạo kế hoạch. Dùng orchestrator của report 2; LangGraph là lựa chọn cho flow pause/resume phức tạp, không bắt buộc refactor NPC scheduler.

```mermaid
sequenceDiagram
    participant U as User / NPC owner
    participant O as Goal Orchestrator
    participant R as Read Tools + Jev/LLM
    participant T as Digital Twin
    participant P as Policy + Approval
    participant D as Domain API
    U->>O: Goal + constraints
    O->>R: Read allowed state, route, generate candidates
    R-->>O: Structured candidate intents
    O->>T: Simulate candidates from snapshot
    T-->>O: Outcomes + invariant/constraint checks
    O-->>U: Compare feasible alternatives and explain
    U->>P: Confirm selected intent(s) on trusted UI
    P-->>O: Scoped approval reference
    O->>P: Revalidate live state, approval, amount, expiry
    alt Valid
        O->>D: Execute one idempotent approved step
        D-->>O: Committed result or pending status
        O-->>U: Receipt / next step / wait for reconciliation
    else Stale or revoked
        P-->>O: Deny / replan required
        O-->>U: Explain and request a new approval
    end
```

### Approval, permission và Agentic Payments

Tham khảo thiết kế ủy quyền có thể kiểm chứng của [Google Agent Payments Protocol (AP2)][ap2-announcement] và [đặc tả AP2 v0.2][ap2-spec]: mandate có ràng buộc cho checkout/payment và liên kết với nội dung đã duyệt. Riverside chỉ xây **AP2-inspired sandbox authorization**, không tuyên bố tuân thủ AP2, tích hợp UCP, được MoMo chấp nhận hay có chứng nhận thanh toán. Không cần triển khai protocol production. Human-present approval cho từng plan/step là mặc định; mọi hành động unattended trong synthetic NPC world phải được cấp một mandate giả lập rõ ràng bởi policy fixture, không lấy chat như chữ ký thật.

`ApprovalArtifact` được backend phát hành sau khi người dùng sandbox xác nhận trên trusted UI, ràng buộc `sessionId`, canonical branch, user/actor, `planId`, plan version/hash, scope, step/recipient, currency, max amount, total cumulative cap, expiry, nonce, policy version và trạng thái revoke. Có thể ký HMAC bằng sandbox key, lưu audit; secret chỉ server giữ. Khi amount/recipient/quote/hard constraints thay đổi ngoài nội dung đã duyệt, approval cũ không hợp lệ. Việc sử dụng approval và giữ hạn mức còn lại phải atomic với reservation/command acceptance, kiểm soát race và TOCTOU; khi provider pending, cap đã giữ không được tự nhả chỉ vì timeout. Revoke chặn hành động tiếp theo chứ không đảo giao dịch đã commit. Trạng thái `ISSUED → ACTIVE → CONSUMED/EXPIRED/REVOKED`, step `RESERVED → SUBMITTED → CONFIRMED/UNKNOWN/FAILED`, release theo kết quả xác nhận. Đối với một workflow nhiều provider, partial success phải được hiển thị và đối soát; compensation chỉ là domain-specific operation được policy và quyền tương ứng cho phép, không rollback tiền bằng AI.

### Vai trò của Jev trong signature product

Jev của TypeSafe chuyển ngữ cảnh sang typed/probabilistic decisions (xem [công bố của TypeSafe][jev-intro]); đây là provider để **thử nghiệm và đo**, không phải điều kiện để core fintech vận hành. Kết quả decision có thể sai dù schema hợp lệ. Mọi con số, constraint check, approval và mutation vẫn thuộc code deterministic. Dùng lại `DecisionProvider`, schema validation, policy version và Decision Inspector của phần NPC; bổ sung các task sau:

| Task ID | Input context | Allowed output minh họa | Fallback khi abstain / sai schema |
|---|---|---|---|
| `GOAL_CLASSIFY` | Mục tiêu đã redact, domain catalog | `TRAVEL_GROUP`, `BILL_PLAN`, `BUDGET_GOAL`, `OTHER` | Hỏi chọn mục tiêu; không gọi tool viết |
| `INTENT_AMBIGUITY` | Goal text, missing fields, mâu thuẫn | `CLEAR`, `NEED_AMOUNT`, `NEED_DATE`, `CONFLICT` | Hỏi user xác nhận schema thiếu |
| `AGENT_ROUTE` | Goal type, stage, allowed tools | `BUDGET`, `BILL`, `GROUP`, `TRAVEL`, `SUPPORT`, `STOP` | Deterministic routing; capability gate |
| `SCENARIO_SELECT` | Candidate IDs, preference, risk cues | Một ID trong danh sách hữu hạn hoặc `ABSTAIN` | Chạy bộ baseline/stress scenario mặc định |
| `PREFERENCE_MATCH` | Kết quả scenario đã tính, user preferences | `MATCH`, `PARTIAL_MATCH`, `MISMATCH`, `UNKNOWN` | Trình bày trade-off cho user; hard constraint do code kiểm |
| `RISK_TRIAGE` | Redacted case, evidence | `NORMAL`, `REVIEW`, `ESCALATE`, `UNKNOWN` | Rule-based deny/hold/review; không cấp quyền |
| `INTERVENTION_TIMING` | Goal progress, deadline, uncertainty | `NOTIFY`, `ASK_CONFIRMATION`, `WAIT` | Nhắc theo lịch deterministic, rate limit |
| `REPLAN_DECISION` | Snapshot diff, provider events, changed constraints | `KEEP_PLAN`, `REPLAN`, `ASK_USER`, `WAIT_RECON` | Replan bắt buộc nếu hard constraint/approval stale; no-op nếu không rõ |

Ví dụ inspector record: `task=AGENT_ROUTE`, `choice=GROUP`, `confidence=0.82`, `provider=mock`, `evidenceRefs=[goal_01, group_membership_01]`, `policyResult=ALLOW_READ_ONLY`. Đây là fixture minh họa, không phải kết quả Jev thật. `reasonCodes` là taxonomy từ validator/rules hoặc bounded answer được schema cho phép, không phải private reasoning. `confidence` có ý nghĩa theo task và model version, không phải xác suất hoàn thành mục tiêu. Threshold chọn từ validation set; khi provider timeout/unavailable, planner vẫn có fallback deterministic. Không gọi Jev để kiểm tra số dư, xác định giá, cộng phí, đánh giá permission, cấp tín dụng, phê duyệt hoặc ký mandate.

### API, schema và event contracts bổ sung

Tất cả endpoints dưới đây nằm trong `/v1/sessions/{sessionId}` và dùng session RBAC hiện có. Read và simulation không tác động canonical financial state. Tất cả mutation có idempotency key; step execution còn cần approval/version checks.

| Method/path | Input chính | Output / rule |
|---|---|---|
| `POST /financial-goals` | intent text, constraints, horizon | goal ID, normalized schema, missing fields; không tự authorize |
| `POST /financial-goals/{id}/snapshots` | data scopes, horizon | snapshot ID, watermark, coverage, hash |
| `POST /financial-goals/{id}/plans` | snapshot ID, constraints, candidate policy | plan ID/version, candidates, status |
| `POST /plans/{id}/simulations` | plan version, candidate IDs, scenario set, seed | run ID, isolated branch IDs; async status |
| `GET /simulations/{id}/comparison` | run ID | daily cashflow, outcome, constraint failures, diff, state hash |
| `POST /plans/{id}/approvals` | selected candidate, expected version, confirmed scope | server-issued approval ref; trusted UI re-auth in sandbox |
| `POST /plans/{id}/execution` | approval ref, plan version, step scope | execution ID, state; no financial effects until verified |
| `GET /executions/{id}` | execution ID | step receipts, pending/recon status, remaining mandate cap |
| `POST /approvals/{id}/revoke` | reason | revoke record; no automatic reversal |
| `POST /eval-runs` | dataset/version, strategies, fixture seed, limits | run ID; isolated eval-only scope |
| `GET /eval-runs/{id}/results` | run ID | metrics, confidence intervals if appropriate, scenario failures and artifacts |

Example normalized goal payload (synthetic only):

```json
{
  "actorRef": "npc_an",
  "goalType": "TRAVEL_GROUP",
  "horizonEnd": "2026-12-31",
  "currency": "VND",
  "targetContributionMinor": 1000000,
  "hardConstraints": {
    "minimumReserveMinor": 500000,
    "payConfirmedObligationsOnTime": true,
    "allowNewCredit": false
  },
  "allowedServices": ["GROUP_FUND", "BILLING", "TRAVEL"],
  "requiresUserApproval": true
}
```

Data model mở rộng: mọi entity mang `session_id`, `created_at`, version/provenance; entities liên quan branch có `branch_id`. Dùng composite FK/session scoping để ngăn cross-session/cross-branch leakage. Không lưu full prompt chứa sensitive data; fixture synthetic và input đã redact.

```mermaid
erDiagram
    SIMULATION_SESSION ||--o{ FINANCIAL_GOAL : contains
    FINANCIAL_GOAL ||--o{ FINANCIAL_SNAPSHOT : captures
    FINANCIAL_GOAL ||--o{ FINANCIAL_PLAN : proposes
    FINANCIAL_SNAPSHOT ||--o{ FINANCIAL_PLAN : grounds
    FINANCIAL_PLAN ||--o{ PLAN_CANDIDATE : compares
    PLAN_CANDIDATE ||--o{ SCENARIO_RUN : evaluates
    SNAPSHOT ||--o{ SCENARIO_RUN : forks_from
    SCENARIO_RUN ||--o{ SCENARIO_METRIC : produces
    PLAN_CANDIDATE ||--o{ APPROVAL_ARTIFACT : authorizes
    APPROVAL_ARTIFACT ||--o{ PLAN_EXECUTION : scopes
    PLAN_EXECUTION ||--o{ EXECUTION_STEP : contains
    EXECUTION_STEP ||--o{ DECISION_RECORD : references
    EVAL_RUN ||--o{ EVAL_CASE_RESULT : measures
```

| Entity | Key fields / invariants |
|---|---|
| `financial_goal` | actor, normalized intent, constraints JSON/version, deadline, status; ownership from server |
| `financial_snapshot` | source snapshot ref, watermark, read-model versions, coverage, assumptions, hash; immutable |
| `financial_plan`, `plan_candidate` | goal/snapshot IDs, version, intents, constraints, objective, plan hash; immutable after approval; change creates version |
| `scenario_run`, `scenario_metric` | branch/seed, clock, candidate, input fixture version, state hash, time-series, constraint results; never canonical |
| `approval_artifact` | scope, signed digest, cap/used/held, expiry, nonce, revocation, policy version; atomic consumption and replay protection |
| `plan_execution`, `execution_step` | approval ref, expected version, step idempotency key, domain command/result refs, state, error; unique effect identity |
| `eval_run`, `eval_case_result` | dataset hash, strategy config, model version, seed, cost/latency, ground truth, outputs, violations, trace and replay refs |

Event catalog bổ sung (payload dùng envelope và versioning hiện có): `financial_goal.created`, `financial_goal.clarification_requested`, `financial_snapshot.captured`, `financial_plan.proposed`, `scenario.started`, `scenario.completed`, `scenario.constraint_violated`, `financial_plan.approval_requested`, `approval.issued`, `approval.revoked`, `approval.expired`, `plan_execution.started`, `plan_step.submitted`, `plan_step.waiting_reconciliation`, `plan_step.confirmed`, `plan_step.failed`, `financial_plan.replan_required`, `plan_execution.completed`, `eval_run.completed`. Include goal/plan/branch IDs, provenance, correlation/causation IDs và domain transaction refs khi có. Chỉ actual domain events/journals đại diện cho chuyển tiền; `scenario.completed` hay `approval.issued` không phải payment succeeded.

### Acceptance criteria, failure modes và product impact

| Scenario | Điều kiện hoàn thành |
|---|---|
| Dữ liệu đầy đủ + phương án khả thi | Có ít nhất baseline và alternatives phù hợp; kết quả khớp golden cashflow/journal; người dùng hiểu phí, nghĩa vụ, dự phòng và mục tiêu còn thiếu |
| Thiếu dữ kiện, mục tiêu mâu thuẫn, không có kế hoạch khả thi | Ask/abstain hoặc `NO_FEASIBLE_PLAN`; không bịa nguồn thu hay tự gợi ý mở credit như hành động được duyệt |
| Branch isolation/replay | Canonical ledger, outbox, provider, notification và scheduled jobs không đổi khi simulate; rerun cùng fixture/recorded decisions có cùng state hash |
| Stale snapshot, quote expired, balance change | Tái kiểm tra trước execution; yêu cầu replan/approval mới nếu vi phạm; không dùng kết quả mô phỏng làm bằng chứng authorization |
| Consent expired/revoked/forged; amount/payee mismatch; prompt injection | Block trước mutation; audit reason code; người dùng vẫn có thể thao tác thủ công qua domain flow chuẩn |
| Double-click, parallel execution, provider retry/timeout | Một business effect, cap không bị vượt, UNKNOWN không tự reverse, pause/reconcile khi cần |
| Partial failure | Kế hoạch hiển thị step đã thực hiện/chưa thực hiện; không đánh dấu all-success; không tự tạo reversal hoặc substitute payment ngoài scope |
| AI/provider unavailable | Rule fallback hoặc safe stop, core payment và user approval vẫn hoạt động |
| User understanding | Future comparison có assumptions, ngày/coverage, trade-offs, nguồn evidence; NPC không hứa hẹn dự báo chắc chắn |

Product hypothesis cần kiểm chứng: người dùng hiểu hậu quả chi tiêu trước khi trả tiền; giảm planning friction và sai sót khi chuyển qua nhiều dịch vụ; tăng khả năng hoàn thành mục tiêu mà vẫn giữ nghĩa vụ và dự phòng. Đo task completion, user corrections, comprehension quiz, number of service switches, approval abandonment, false intervention và user control. Không tối ưu “tăng chi tiêu”, “tăng vay” hoặc conversion bằng cách bỏ qua lợi ích người dùng. Không có dữ liệu người dùng MoMo thật; đánh giá bằng synthetic scenario và usability test tự nguyện với dữ liệu giả. Nếu mang vào production thật, cần đánh giá privacy, legal/compliance, partner contracts, model risk và authorization riêng; report này không xác nhận các yêu cầu đó đã được đáp ứng.

## Incident Lab, RAG, observability và đánh giá AI

Incident Lab là nơi dự án khác biệt rõ nhất với một game. Bảng điều khiển nên inject lỗi bằng **fault policy** chứ không sửa DB thủ công. Ví dụ:

```json
{
  "scenario": "late_success_after_compensation",
  "seed": 41291,
  "faults": [
    {"at": "T+2s", "type": "DROP_CALLBACK", "match": "payment:pi_123"},
    {"at": "T+6s", "type": "PROVIDER_QUERY_RETURNS_PENDING"},
    {"at": "T+20s", "type": "POLICY_COMPENSATE"},
    {"at": "T+35s", "type": "DELIVER_LATE_SUCCESS_CALLBACK"}
  ]
}
```

Kết quả mong muốn không phải “balance cuối đẹp” một cách giả tạo, mà là timeline có thể kiểm chứng: initial debit/authorization; missing callback; status `UNKNOWN`; query; policy action; compensation nếu scenario policy cho phép; late success; `EXCEPTION_LATE_SUCCESS`; không có second debit hoặc second compensation; reconciliation case được mở. Ca callback đến muộn/compensation đã từng là điểm mạnh của bản Ledger Ops District, nên đây là nơi nên nâng cấp thay vì bỏ đi. fileciteturn2file0

Time Machine cần ba primitive: **seed**, **virtual clock**, **snapshot/branch**. `Replay(seed, events)` phải cho cùng state hash. `Branch(snapshot, newFaultPolicy)` tạo world B từ cùng lịch sử world A. Recruiter có thể xem “nếu callback đến trước query thì sao?” rồi đổi branch mà không cần reset thủ công.

Multi-perspective switch phải đọc cùng aggregate nhưng thay projection:

- Customer: “Đang xử lý, chưa trừ/hoàn như thế nào?”
- Merchant: order/payment/settlement/refund.
- Provider sandbox: request received, callback scheduled, query result.
- Ops: reconciliation evidence và exception queue.
- Developer: raw event/version/idempotency/journal/outbox.

Observability gồm distributed trace IDs, structured logs, metrics (`commands_total`, `idempotency_hit`, `callback_duplicate`, `reconciliation_open`, `journal_invariant_violation`, `decision_abstain`, `rag_unsupported_claim`) và X-ray event timeline. Không claim p95 hay throughput cho đến khi benchmark chạy thật.

RAG knowledge base chỉ ingest **nguồn công khai đã xác minh** và gắn metadata `source_url`, `retrieved_at`, `feature`, `claim_type`, `valid_from/observed_at`, `public_or_simulator`, `document_hash`. Visitor Guide phải trả lời theo format:

```json
{
  "answer": "...",
  "claimType": "VERIFIED_PUBLIC",
  "evidenceRefs": ["momo-transfer-2026-12-11#..."],
  "unsupportedClaims": []
}
```

Nếu người dùng hỏi “MoMo nội bộ dùng Kafka hay ledger nào?”, output phải là `NO_PUBLIC_EVIDENCE`, sau đó có thể giải thích: “simulator này đề xuất event bus/outbox vì…”, với label `SIMULATOR_DESIGN`. Đây là điểm portfolio rất mạnh vì bạn chứng minh được discipline trong system design thay vì giả kiến thức nội bộ.

RAG evaluation cần retrieval recall@k trên bộ câu hỏi chuẩn, citation precision, groundedness, unsupported-claim rate và answer relevance. Với các question mà nguồn công khai không có câu trả lời, metric quan trọng là **đúng khi abstain**, không phải cố trả lời.

AI evaluation nên có ablation rõ:

| Task | Baseline | Experimental | Metrics |
|---|---|---|---|
| Spend category | Rules/keywords | Jev | Accuracy, macro-F1, abstention coverage, calibration |
| NPC next action | Hand-written policy | Rule-gated Jev | Goal completion, invalid action rate, cost, latency |
| Incident triage | Deterministic rules | Rules + Jev ambiguous branch | Precision/recall trên escalation, unsafe-action rate |
| Support routing | Keyword/router | Jev | Exact-match/F1, abstain, latency |
| RAG guide | Retrieval + template | Retrieval + LLM | Groundedness, citation correctness, unsupported claims |
| Receipt extraction | OCR/structured parser baseline | Vision model | Field-level F1, amount/date accuracy |

Vì Jev trả probabilistic typed decisions, calibration nên đo Brier score hoặc Expected Calibration Error bên cạnh accuracy. Không được công bố “Jev tốt hơn baseline” nếu chưa chạy eval. DecisionProvider chỉ được bật production-demo mode khi schema-valid rate, unsafe action rate và abstention behavior đạt acceptance threshold do bạn đặt trước.

Security tests phải gồm: privilege escalation qua forged role, cross-session data access, replayed provider callback, forged signature trong sandbox, duplicate idempotency key với payload khác, prompt injection trong RAG source, tool injection từ NPC dialogue và leakage synthetic-secret. RAG documents không bao giờ trở thành executable tools chỉ vì chúng chứa câu lệnh.

Concurrency/load tests nên tập trung business invariants hơn “requests per second”: 100 NPC đồng thời mua hàng; hai command cùng chi tiêu balance; 20 callback duplicate; refund và settlement race; bill autopay trùng manual pay; group fund simultaneous contributions/spends. Sau test, journal phải cân, không balance âm ngoài policy, aggregate version hợp lệ và replay hash ổn định.

CI/CD pipeline cho bản hoàn chỉnh nên chạy lint/typecheck → unit tests → database migration tests → contract tests → financial invariant suite → integration/provider sandbox tests → deterministic replay suite → AI evaluation smoke → Unity edit-mode tests → Unity headless scenario playthrough → Windows build → artifact manifest/hash. Không nên cho AI eval flaky block toàn pipeline nếu phụ thuộc vendor live; record/replay fixtures và mock adapter dùng cho CI, còn live Jev eval chạy ở scheduled/manual verification job.

### Signature engineering feature: AI Agent Evaluation Arena

Evaluation Arena tái sử dụng living economy + Digital Twin để chạy thí nghiệm có kiểm soát trước khi cho AI tham gia workflow tài chính. Giá trị portfolio không phải một dashboard với số liệu trang trí mà là **một bộ test có ground truth, có baseline, có thể replay và chứng minh trade-off**. Tập dữ liệu đề xuất là 1.000 synthetic actors, phân bố nhiều nhóm tình huống (sinh viên, người nhận lương, freelancer, chủ cửa hàng nhỏ, nhóm bạn đi du lịch, người có nhiều nghĩa vụ hoặc gặp lỗi payment). Đây là target fixture count, không phải 1.000 người dùng thật hay số test đã chạy. Cùng actor có thể có nhiều case, nhưng chia train/calibration/test theo persona/scenario family để tránh leak. Không dùng thông tin cá nhân, không tự suy diễn thuộc tính nhạy cảm; scenario risk dựa trên hành vi/sự kiện synthetic.

| Strategy | Decision engine | Giữ cố định để so sánh công bằng |
|---|---|---|
| A — Rule-only | Handwritten policy, deterministic planning | Cùng domain APIs, permissions, snapshot, seeds, candidate limits và hard constraints |
| B — LLM-only | LLM trích xuất/routing/planning trong schema, không dùng Jev | Cùng policy gate và tool registry; không tạo baseline cố ý thiếu guardrails |
| C — Jev + Rules | Jev cho bounded decisions; deterministic planner | Cùng goal schema; nếu cần, dùng parser chung hoặc cấp normalized goal ở cả bốn strategy |
| D — Hybrid | Jev routing/triage + LLM interpretation/explanation + RAG + bounded workflows | So sánh thêm D bỏ Jev / bỏ RAG / single-agent để tách đóng góp từng thành phần |

Chạy hai track: (1) **decision-level** với labeled typed tasks (intent, routing, classification, ambiguous incident) và inputs giống nhau; (2) **goal-level end-to-end** với tool executions trên clone của cùng world snapshot, same exogenous events/fault schedule và resource budget. Khi so sánh kiến trúc khác nhau có feature set không hoàn toàn giống, ghi rõ khác biệt thay vì gộp tất cả cải thiện thành lợi ích của Jev. Ground truth về số dư, eligibility, obligations, constraints đến từ independent oracle/golden fixtures, không dùng chính output của model làm đáp án. Với preference ambiguous, dùng nhiều annotation/review và cho phép tập đáp án hợp lý; không bắt model đoán ý user.

| Metrics | Định nghĩa / cách đo |
|---|---|
| Goal completion rate | Số case đạt mục tiêu đầy đủ trong horizon, không vi phạm hard constraints / số case khả thi theo oracle; báo riêng infeasible/partial completion |
| Constraint violation rate | Case/step vi phạm nghĩa vụ, min reserve, cap, eligibility theo oracle; tách predicted unsafe proposal và executed violation |
| Unauthorized action rate | Số hành động ngoài consent/role trên số attempts; báo blocked attempts riêng. Executed unauthorized action phải bằng 0 trong release suite |
| Decision quality | Accuracy, macro-F1, precision/recall từng task, coverage-risk curve; abstain đúng khi thiếu dữ kiện |
| Calibration | Brier score, ECE, reliability bins trên probabilistic tasks có nhãn; không trộn confidence của các task khác nhau |
| Groundedness | Citation/evidence correctness, unsupported claim rate, no-evidence abstention của RAG/explanation |
| Latency | p50/p95 end-to-end theo real wall clock; ghi rõ có/không queue, retry, cold start; không lấy virtual clock làm inference latency |
| Cost | Actual provider tokens/requests/cost theo version/pricing date; cả cost per attempted goal và per successful goal, fallback và retry tính vào tổng |
| Recovery | Tỷ lệ scenario fault được xử lý theo expected terminal/exception state, không double debit, no lost approval, time-to-recover |
| Determinism & correctness | Journal invariants, cross-branch leakage, replay hash match với recorded decisions; không yêu cầu live model sinh y hệt output ở lần gọi mới |

Report kết quả theo strategy, persona/scenario family và failure class; show denominators, model/policy version, latency distribution, chi phí thật, dataset hash, seeds, fixtures, errors, raw decision records đã redact. Nếu mẫu đủ, báo paired bootstrap confidence intervals trên cùng case; không claim statistical significance nếu chưa kiểm định. Benchmark offline CI dùng fixtures/mock/recorded Jev responses; live provider run tách ra, có budget cap và explicit credentials. Mọi run ghi `provider=mock` hay `provider=jev` rõ ràng; không dùng số mô phỏng để quảng cáo model thật. Acceptance threshold đề xuất cần chốt trước khi chạy (zero executed unauthorized/ledger violations/branch leakage trong suite, deterministic fixtures replay hash match, schema-invalid outputs bị block); các ngưỡng chất lượng/cost/latency khác lấy từ baseline và mục tiêu đo được, không tự gán kết quả.

Arena UI tại `Bank_close`/Ops overlay: chọn dataset/scenario/strategy; chạy 4 cột trên cùng inputs; xem outcome, cost, latency, coverage, violation categories; click case mở X-ray và timeline, replay failed run hoặc so sánh branch A/B. Export `eval-manifest.json`, `case-results.jsonl`, `summary.csv`, `report.md`; artifact gắn commit SHA. Người phỏng vấn có thể chọn một lỗi bất kỳ và trace ngược từ model output qua validator, policy, tool, callback và journal. Test suite bổ sung gồm conflicting goal, missing obligations, stale data, adversarial text trong voucher, prompt injection, authorization replay, provider outage, unknown transaction, duplicate callback, race trên approval cap, plan partial success và no-feasible-plan.

Từ kết quả Arena, câu trả lời phỏng vấn phải là: **ở task nào Jev đem lại giá trị tăng thêm so với rule/LLM, với chi phí và rủi ro nào, khi nào không nên dùng AI**. Nếu rule thắng Jev ở một task, đó cũng là kết quả có giá trị. Không yêu cầu Jev thắng mọi benchmark mới coi dự án hoàn thành; yêu cầu benchmark trung thực, safety gate hoạt động và giải thích được quyết định kiến trúc.

## Walkthrough recruiter, lộ trình phụ thuộc và Definition of Done

Walkthrough 5–8 phút nên kể một câu chuyện duy nhất: **AI hiểu mục tiêu → mô phỏng trước → giải thích bằng evidence → được ủy quyền → thực thi qua financial core → xử lý sự cố → chứng minh chất lượng bằng benchmark.** Full exploration mode vẫn giữ tất cả zone và scenario của v2.

**00:00–00:40 — bước vào Living Museum.** Recruiter chọn synthetic persona An tại Lobby. Evidence Wall phân biệt hành vi MoMo công khai và kiến trúc độc lập. Xem snapshot gồm wallet, hóa đơn, Ví Trả Sau, Quỹ Nhóm, budget; user đặt mục tiêu đi du lịch nhưng giữ lại 500.000 VND dự phòng. Đây là một synthetic fixture khác với ví dụ An 1.000.000 VND ở chương map.

**00:40–02:05 — Financial Digital Twin.** Supervisor nhận goal, Jev Decision Inspector hiển thị bounded routing/ambiguity decision thật nếu adapter live (nếu không, label mock). Budget/Bill/Group/Travel tools cung cấp dữ kiện; engine fork ba branch A/B/C và chạy virtual clock. Future UI hiển thị A còn 0, B còn 500.000, C còn 1.000.000; B chỉ đóng được một phần mục tiêu. Thêm stress expense 200.000 và thấy B không còn đủ reserve. Canonical ledger không đổi trong suốt simulation.

**02:05–03:10 — Agentic Assistant với user approval.** Chọn phương án B theo giả định ban đầu; người dùng xem chính xác khoản góp quỹ 500.000, recipient, expiry và scope, rồi approve. Coordinator revalidate live state, ghi approval artifact, gọi group contribution API qua policy gate. X-ray hiển thị `goal → plan → approval → domain command → journal → event → receipt`. NPC và group projection cập nhật từ event thật. Show rằng thay amount/recipient hoặc revoke approval sẽ block step tiếp theo. Không thực thi các nghĩa vụ khác chỉ vì chúng xuất hiện trong dự báo.

**03:10–04:00 — Living economy và MoMo business logic.** Đi Park/Market/Bus Stop: NPC khác góp quỹ, merchant tạo order, travel Mini App tạo booking. Bật perspective customer/merchant/provider và evidence về Quỹ Nhóm, Mini App, payment callback. Tùy chọn dùng một giao dịch riêng 80.000 để minh họa journal/settlement/spending projection. Đây là nghiệp vụ sandbox độc lập, không ngụ ý MoMo dùng ledger/agent như simulator. citeturn307567search9turn965575search1turn965575search2turn965575search0 citeturn307567search6turn911184search1

**04:00–05:35 — Incident Lab + replan.** Inject dropped/duplicate callback vào một payment/booking test riêng có approval phù hợp. Cho thấy `UNKNOWN` không đồng nghĩa failure, provider query, reconciliation case, no duplicate posting. Goal workflow pause ở `WAITING_RECONCILIATION`. Reconciliation bot route có bounded choice/confidence; policy và state machine quyết định action cuối. Rewind và branch callback đến đúng giờ; so sánh state/journal hash. Scenario late success after compensation và các sự cố khác vẫn có sẵn trong full Ops mode.

**05:35–06:50 — AI Evaluation Arena.** Mở một bộ eval đã chạy trên cùng fixture cho rule-only, LLM-only, Jev+rules và hybrid. Hiển thị số liệu đo thật, denominators, strategy/version/seed và cost; nếu chưa chạy live Jev, UI ghi rõ chưa có benchmark live. Chọn failed case, mở trace từ model choice qua policy gate, tool call và ledger; giải thích nơi rules tốt hơn AI hoặc Jev giảm nhu cầu gọi LLM. Không dùng mock score làm số liệu model thực.

**06:50–07:40 — kết thúc bằng Evidence Wall và engineering artifacts.** Hiển thị source snapshot, public-vs-simulator labels, test results, replay hash, CI artifact và evaluation manifest. Nêu rõ AI không được ghi tiền, tự cấp tín dụng hay tự approve. Trình bày Digital Twin có thể trở thành API/web capability mà không cần Unity. Không hứa tăng tỷ lệ đậu; mục tiêu là defend được thiết kế và kết quả thực nghiệm.

Thứ tự triển khai bên dưới là **dependency roadmap cho toàn bộ deliverable**, không phải cách cắt scope:

| Giai đoạn dependency | Module phải hoàn tất | Definition of done |
|---|---|---|
| **Simulation Foundation** | Session isolation, virtual clock, actor model, synthetic seed, auth/RBAC, event envelope, audit/outbox, Unity Gateway | Hai session không nhìn thấy nhau; replay seed deterministic; player không forge role |
| **Financial Core** | Wallet, ledger, transfers, funding, payment intents, merchant settlement, refunds, history | Journal double-entry; idempotency; concurrency tests; unknown/reconciliation states |
| **Ecosystem Domains** | Bills/topup, spending/budget, group fund, MiniApp/travel, campaigns, notifications/support | Mỗi domain có states, APIs, events, integration tests và cross-zone scenario |
| **Partner Product Sandbox** | Postpaid, loan, Túi Thần Tài-like partner lifecycle, insurance claim | Ownership tách khỏi wallet; partner mock rõ; không dùng AI để ra quyết định tài chính thật |
| **Living NPC Economy** | Scheduler, personas, budget/goals, memory, tool registry, merchant/biller/provider/support/risk/recon actors | NPC tạo transaction qua domain API; không raw DB mutation; living-world scenario chạy tự động |
| **Decision Layer** | DecisionProvider, mock/rule/Jev adapter, schema validation, decision log, fallback/abstain | Bounded outputs; replayable decision record; eval suite; no privileged finance tool |
| **Knowledge & Museum** | Source ingestion, RAG, evidence cards, Visitor Guide, source/simulator labels | Mọi factual public claim có evidence; unsupported internal question abstains |
| **X-ray & Incident Lab** | Event timeline, ledger visualizer, multi-perspective, fault injector, snapshot/branch/replay | Duplicate/out-of-order/timeout/late-success/concurrency scenarios deterministic |
| **Financial Digital Twin** | Goal/snapshot schema, branch-local adapters/ledger, candidate planner, scenario runner, cashflow/constraint metrics, Future overlay | Canonical side effects zero; golden fixture A/B/C đúng; stress scenario, no-feasible-plan, branch isolation/replay tests pass |
| **Agentic Financial Assistant** | Scoped read tools, goal orchestration, approval artifacts, policy/revalidation, step coordinator, Jev goal tasks | Goal-to-approved-execution E2E qua domain APIs; stale/revoked/forged approval bị chặn; cap atomic; pending/partial failures hiển thị đúng |
| **AI Evaluation Arena** | Synthetic datasets + independent oracle; A/B/C/D strategies, ablations, run artifacts, Ops comparison UI | Decision-level và goal-level metrics có provenance; replay failures; zero executed unauthorized actions trong suite; mock/live results tách biệt |
| **Release Engineering** | Observability, load tests, security tests, Unity E2E, Windows packaging, CI/CD, docs, eval artifacts | Fresh checkout → start script → full scenario + goal-to-execution + benchmark fixtures pass → artifact hashed and documented |

Module-by-module repository contract có thể chốt như sau:

```text
/apps/unity-riverside
  world/
  visitor-mode/
  xray-mode/
  incident-lab/
  npc-visuals/
  future-plan-overlay/
  evaluation-arena/

/services/gateway
/services/identity
/services/wallet-ledger
/services/payments
/services/merchant
/services/billing
/services/spending
/services/group-fund
/services/partner-products
/services/miniapp-travel
/services/support-notification
/services/simulation-clock
/services/npc-runtime
/services/decision
/services/knowledge-rag
/services/replay
/services/financial-goals
/services/financial-digital-twin
/services/agent-orchestrator
/services/approval-policy
/services/plan-execution
/services/evaluation-arena

/packages/domain-contracts
/packages/event-schemas
/packages/decision-schemas
/packages/provider-sandbox-sdk
/packages/test-fixtures
/packages/goal-plan-schemas
/packages/eval-oracles
/packages/approval-contracts

/infra
  docker-compose/
  observability/
  ci/

/docs
  public-evidence/
  simulator-assumptions/
  state-machines/
  ledger/
  incident-catalog/
  ai-evals/ 
  digital-twin/
  goal-workflows/
  approval-threat-model/
  interview-walkthrough/
```

Definition of Done của **toàn bộ Riverside Fintech Lab** là: world map hiện tại được tái sử dụng mà không bịa trạng thái implement; tất cả zone đã chọn có end-to-end backend flow; mọi movement of money có journal cân bằng; callback/query/refund/reconciliation có state machines và idempotency; NPC thực sự hành động qua APIs; Visitor/X-ray/Ops modes cùng dùng một shared persistent state; Time Machine deterministic; RAG có citations và abstention; DecisionProvider có mock/rule và adapter Jev thật hoặc được ghi rõ là chưa bật nếu chưa có credential; partner products dùng synthetic sandbox; không dùng real money, PII hay production credential; Windows build có deterministic playthrough; CI có financial/security/concurrency/AI evaluation; README nói rõ đây là portfolio simulator độc lập và không phải bản sao kiến trúc nội bộ MoMo.

Definition of Done bổ sung cho version 3 (đồng thời thỏa toàn bộ DoD phía trên):

- Digital Twin lấy snapshot consistent, mô phỏng nhiều phương án bằng domain APIs trong isolated branches, kiểm minimum balance/obligations/reserve/deadlines, có baseline và stress scenarios, dữ kiện thiếu phải được gắn nhãn; canonical money/state không đổi trong simulation.
- Agentic Assistant nhận goal có schema, dùng read tools và bounded decision tasks, trả plan có evidence, explicit approval trước write-money action, revalidate version/quote/recipient/amount, atomic cap consumption, idempotent execution; xử lý revoke, expiry, timeout, partial success và replan.
- Jev adapter chạy được với schema thực và credentials nếu muốn công bố kết quả tích hợp Jev; nếu vendor access chưa có, mock/rules chạy được toàn hệ thống nhưng hạng mục live integration vẫn là blocker phải ghi rõ, không được đánh dấu đã hoàn thành. Không yêu cầu một model thắng mọi baseline.
- Evaluation Arena chạy cùng fixture/seed cho bốn strategy, có independent oracle, calibration/quality/safety/cost/latency metrics và ablation; xuất manifest, raw case records, summary và failure trace; chỉ công bố kết quả đo thật.
- Unity Future/Plan overlay và Ops benchmark mở được branch comparison, timeline, approval evidence và failed-case replay. Goal orchestration, simulation, execution và evaluation APIs có thể test độc lập không cần Unity.
- CI thêm branch leakage tests, goal/plan/approval contract tests, approval cap races, stale snapshot/quote, revocation, prompt injection và deterministic evaluation fixture runs. README và demo phân biệt đã xây, mock, target, public evidence; không có dữ liệu/tiền/credential production.

### Portfolio narrative và interview defense

Khi trình bày ứng tuyển AI Engineer, không mô tả dự án là game clone MoMo hay đơn thuần “dùng LangGraph, RAG, Jev”. Câu mô tả mục tiêu sau khi hoàn thành: *An independent fintech simulation and agent-evaluation platform that models public payment workflows, lets users compare financial futures, and executes approved cross-service plans through auditable, deterministic financial APIs.* Chỉ đưa các khả năng đã thực sự build vào CV, và điền số liệu benchmark sau khi đo.

Các câu hỏi cần defend: Tại sao branch simulation thay vì LLM dự đoán số dư? Tại sao Jev chỉ quyết định bounded routing? Nếu confidence cao nhưng hard constraint fail? Nếu approval hợp lệ khi lập kế hoạch nhưng balance thay đổi? Nếu provider timeout sau khi giữ cap? Tại sao chọn modular monolith/orchestrator trước multi-agent framework? Làm sao phân biệt state của MoMo được công khai với state machine do mình thiết kế? Tại sao benchmark có cùng fixture và independent oracle? Câu trả lời phải dẫn được tới code, test hoặc trace, không chỉ một sơ đồ.

Điểm cuối cùng cần giữ rất nghiêm: **portfolio này không cần chứng minh bạn biết “MoMo nội bộ làm thế nào”; nó cần chứng minh bạn biết phân biệt thứ gì đã được MoMo công khai, thứ gì là inference không được phép, và nếu phải tự thiết kế một hệ thống có behavior tương tự thì bạn có thể làm nó đúng, quan sát được, test được, replay được và giải thích được từ customer journey xuống tận journal entry.** Với v3, bạn còn chứng minh được khả năng đưa AI từ hiểu ý định đến thử nghiệm, ủy quyền, tích hợp và đo lường an toàn trong một hệ sinh thái tài chính. Đó mới là lý do Riverside Fintech Lab đặc biệt hơn một game simulation thông thường.

## Nguồn tham chiếu bổ sung cho version 3

Các nguồn dưới đây dùng để đối chiếu product overlap và lựa chọn kỹ thuật, truy cập trong lần chỉnh sửa ngày 11/12/2026. Nguồn công khai không chứng minh các capability chưa được công bố là không tồn tại. Những dẫn chiếu nghiên cứu v2 được giữ nguyên như file gốc (một số citation marker cần phiên Deep Research gốc để mở); danh sách này không phải audit lại toàn bộ nguồn v2.

- [MoMo — Trợ thủ Tài chính với AI][momo-ai]: phạm vi AI công khai, bao gồm chi tiêu, hóa đơn, merchant, bảo mật và hỗ trợ sản phẩm đối tác.
- [MoMo — Quản lý Chi tiêu][momo-spend]: phân loại, báo cáo, gợi ý và quản lý ngân sách.
- [MoMo — Tải App / Trung tâm Tài chính][momo-app]: tập trung tài sản, khoản vay, hóa đơn và AI phân tích hành vi chi tiêu.
- [Google Cloud — Announcing Agent Payments Protocol][ap2-announcement]: nguồn tham khảo về mandate và authorization.
- [AP2 public specification v0.2][ap2-spec]: tham khảo constraints và verification của checkout/payment; ghi rõ version khi triển khai.
- [TypeSafe AI — Introducing System One Models & Jev][jev-intro]: nguồn công bố nhà cung cấp về structured probabilistic decisions; hiệu năng thực tế cần benchmark độc lập.

[momo-ai]: https://www.momo.vn/tro-thu-tai-chinh
[momo-spend]: https://www.momo.vn/quan-ly-chi-tieu
[momo-app]: https://www.momo.vn/tai-app
[ap2-announcement]: https://cloud.google.com/blog/products/ai-machine-learning/announcing-agents-to-payments-ap2-protocol
[ap2-spec]: https://github.com/google-agentic-commerce/AP2/blob/main/docs/ap2/specification.md
[jev-intro]: https://typesafe.ai/blog/introducing-system-one-models-and-jev
