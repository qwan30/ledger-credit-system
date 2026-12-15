# Kế hoạch ứng tuyển MoMo Talent 2027 · Trần Thanh Quân

**Vị trí ưu tiên:** Trainee – Software Engineering, hướng Backend, TP.HCM. **Mục tiêu cá nhân:** nộp tối 10/12/2026, dành ngày 11/12 làm dự phòng. **Hạn công bố:** 18:00 ngày 15/12/2026, giờ Việt Nam. Người thực hiện các đầu việc dưới đây là Quân. [MoMo Talent](https://momo.careers/momo-talent) · [Thông báo của FPT University](https://daihoc.fpt.edu.vn/hcm/momo-chuong-trinh-tuyen-dung-va-dao-tao-tai-nang-tre-thuong-nien-cua-momo/)

## Bắt đầu từ ngày 10/12/2026

Tiến độ thực hiện, nguồn đối chiếu và kịch bản demo nằm trong [Hồ sơ Backend ngày 10/12](docs/momo-2027/backend-execution.md). [Bài tự luyện Cognitive 42 phút](docs/momo-2027/cognitive-practice.md) có bốn nhóm câu và bảng tự chấm.

**Quyết định hôm nay:** nếu chưa nộp, dành tối đa 30 phút kiểm tra việc còn thiếu từ 09/12, rồi đi theo nhánh Backend. Ưu tiên điều kiện, bản PDF và một bằng chứng mở được cho mỗi dự án. Mục tiêu vẫn là nộp tối 10/12, dự phòng ngày 11/12. Nếu đã có xác nhận nộp, chuyển thẳng sang cognitive và technical. Trạng thái nộp thực tế do Quân cập nhật ở mục 6.

### Chọn một track để thực hiện

| Track và hướng dẫn riêng | Thứ tự bằng chứng | Khi nào kích hoạt |
|---|---|---|
| [Backend Software Engineering](docs/momo-2027/tracks/backend.md) | Flash Sale → Ledger → AI Hospital | Ưu tiên hiện tại, CV (29) |
| [AI Engineering](docs/momo-2027/tracks/ai.md) | AI Hospital → LLM Verification → AML | Khi chọn AI product và có evaluation tái lập, CV (28) |
| [Machine Learning Engineering](docs/momo-2027/tracks/ml.md) | AML → AI Hospital → LLM Verification | Khi muốn đi sâu modeling, evaluation và serving |
| [SDET](docs/momo-2027/tracks/sdet.md) | Hospital Management → Flash Sale → Ledger | Sau khi xác minh điều kiện học tập, CV (30) |
| [Data Engineering](docs/momo-2027/tracks/de.md) | Financial Data Pipeline → AML → Ledger | Khi chứng minh được ingestion, backfill và data quality |

### Kế hoạch theo từng dự án

| Dự án | Đầu ra dùng để quyết định đã làm đủ |
|---|---|
| [Flash Sale Concurrency Engine](docs/momo-2027/projects/flash.md) | Một benchmark có workload tương đương và raw artifact từ đúng repo trong CV |
| [Ledger Credit System / LedgerAI](docs/momo-2027/projects/ledger.md) | Một transfer bị mất callback được đối soát đúng. Sau đó mới thử công cụ điều tra, so mẫu, một agent và nhiều agent |
| [AI Hospital](docs/momo-2027/projects/hospital.md) | Demo hai phạm vi quyền, một câu từ chối và so sánh retrieval trên tập giữ riêng |
| [Financial Crime Intelligence / AML](docs/momo-2027/projects/aml.md) | Một alert truy được nguồn và kết quả so baseline trên đúng thời điểm |
| [LLM Factual Verification](docs/momo-2027/projects/llm.md) | Tái tạo một kết quả từ artifact đóng băng và giải thích giới hạn |
| [Hospital Management System](docs/momo-2027/projects/hms.md) | Một lỗi tranh chấp đặt lịch có bằng chứng API, DB và CI |
| [Mini Digital Banking](docs/momo-2027/projects/bank.md) | Một transfer VND replay được, làm phương án dự phòng |
| [Financial Data Pipeline](docs/momo-2027/projects/data.md) | Một bảng đích được đối chiếu sau backfill và restart |
| [Website và GitHub portfolio](docs/momo-2027/projects/portfolio.md) | Nhà tuyển dụng đi từ PDF đến bằng chứng bằng cửa sổ khách |

**Cách dùng quỹ giờ:** ngân sách 100 giờ ở mục 5 là tổng cho một chiến dịch. Với Backend, chỉ ba dự án đầu có việc trước khi gửi CV. Các hướng nâng cấp sau nộp dùng phần giờ dự án còn lại; nếu sắp có thư mời, ưu tiên mock và ôn nền tảng. Chọn nhiều nhất một thử nghiệm sâu cho mỗi chu kỳ: LedgerAI nếu theo Backend/Fintech, adaptive retrieval nếu theo AI, AML nếu theo ML. Demo không chạy kịp thì giảm claim và vẫn nộp đúng hạn.

**Nhận xét về đề xuất Agentic Fintech:** phần có giá trị nhất là để Ops lần theo bằng chứng khi giao dịch treo. Một mẫu SQL đã có thể trả lời nhiều ca. Chỉ đầu tư supervisor, checkpoint và nhiều agent khi thử trên cùng ca cho thấy chúng giúp người vận hành kết luận đúng nhanh hơn. AI Hospital giữ câu hỏi riêng về quyền truy xuất, độ tin cậy của nguồn và từ chối trả lời. Phạm vi fraud/ML thuộc dự án AML để mỗi repo có một lý do rõ ràng xuất hiện trong hồ sơ.

**Computer use của GPT app (tùy chọn):** Quân có thể giao một lượt kiểm từ PDF đã xuất → portfolio → repo → artifact, hoặc chạy demo UI trên tài khoản thử và chụp màn hình đã che dữ liệu riêng. Ghi URL, bước tái hiện, kết quả mong đợi/thực tế và lỗi cần sửa. Dùng CLI/SQL để xác nhận số dư và test. Khi tới đăng nhập, CAPTCHA, dữ liệu cá nhân hoặc nút nộp hồ sơ thật, chuyển quyền điều khiển cho Quân. Lời mời phỏng vấn quyết định công cụ được phép dùng trong vòng đánh giá.

## 1. Chốt hồ sơ và điều kiện ngay ngày 09/12

Dùng **Jake_s_Resume (29).pdf** làm bản gốc. Kỳ thực tập FPT Software cho thấy kinh nghiệm xử lý lỗi cùng đội ngũ thực tế. Flash Sale cho thấy cách Quân giải quyết tranh chấp tồn kho. Ledger bổ sung bằng chứng về tính đúng đắn của giao dịch tiền. AI Hospital cho thấy cách đưa AI vào một dịch vụ có phân quyền. Đó là bốn nội dung cần kể được xuyên suốt từ CV đến phỏng vấn.

| Bản CV đã đọc | Quyết định |
|---|---|
| (29) Backend & Distributed Systems Engineer | Giữ phần FPT, đưa Ledger lên vị trí dự án thứ hai và AI Hospital xuống thứ ba. Bỏ Hospital Management khỏi bản nộp này. |
| (28) Applied AI & LLM Systems Engineer | Giữ riêng cho hướng AI nếu sau này đổi mục tiêu. AML và nghiên cứu LLM cần đủ chỗ giải thích dữ liệu, phương pháp và kết quả. |
| (30) Software Development Engineer in Test | Dùng để chuẩn bị ví dụ về kiểm thử. Chỉ cân nhắc đổi sang SDET sau khi xác nhận điều kiện hoàn tất nghĩa vụ học tập trong JD. |

**Bốn việc cần xác minh trước khi gửi**

- [ ] Lấy bảng điểm FPT. CV ghi **8.0/10**, chương trình công bố **3.0/4.0**. Dùng điểm do trường cấp. Nếu form bắt buộc hệ 4, xin bảng quy đổi chính thức hoặc hỏi tuyển dụng cách nhập.
- [ ] Đối chiếu lịch học, đồ án và ngày bảo vệ với sáu tháng làm toàn thời gian từ **02/2027**. CV ghi tốt nghiệp **08/2027** và có thể onsite từ tháng 2. Chỉ giữ câu này khi lịch thực tế cho phép. Kiểm tra cả yêu cầu dưới hai năm kinh nghiệm toàn thời gian. [Điều kiện chương trình](https://momo.careers/momo-talent)
- [ ] Kiểm tra minh chứng tiếng Anh. Landing page nêu B2, IELTS 6.0, TOEIC 750 hoặc TOEFL iBT 79. Báo cáo ghi nhận một số JD dùng TOEIC 800. Mở JD Software Engineering từ form đang nhận hồ sơ và lưu yêu cầu áp dụng. Ba CV hiện chỉ ghi khả năng đọc, viết. Nếu chưa có chứng chỉ phù hợp, hỏi MoMo chấp nhận minh chứng nào và khai đúng hiện trạng. [MoMo Talent](https://momo.careers/momo-talent) · [Bản đăng JD Software Engineering](https://passviec.com/jobs/momo-trainee-software-engineering/)
- [ ] Kiểm tra lựa chọn Backend, địa điểm, quy định cập nhật hồ sơ và trường bắt buộc trực tiếp trên form. Báo cáo ghi nhận một phiên bản xét lần nộp gần nhất. Chốt một bản để gửi. Nếu còn vướng điều kiện bắt buộc, hỏi tuyển dụng ngay trong ngày và chỉ tiếp tục khi có thể trả lời trung thực.

## 2. Lịch hai ngày trước khi nộp

| Ngày | Thứ tự thực hiện | Kết quả cuối ngày |
|---|---|---|
| **09/12 · 9 giờ** | 30 phút kiểm tra điều kiện và form → 90 phút sửa CV → 1 giờ đọc test Ledger → 3 giờ chạy lại luồng chuyển tiền và xử lý khoảng trống quan trọng nhất → 2 giờ DSA/SQL → 1 giờ làm đề cognitive đầu vào | CV nháp một trang, danh sách số liệu cần chứng minh, một lần chạy Ledger có ghi kết quả, nhóm câu reasoning yếu nhất. |
| **10/12 · 8,5 giờ** | 3 giờ hoàn tất bằng chứng Ledger → 90 phút chỉnh README, diagram, GitHub và portfolio → 1 giờ đối chiếu số liệu Flash Sale và xuất PDF → 90 phút mock trên CV → 1 giờ cognitive → 30 phút kiểm tra form và nộp | PDF cuối, liên kết mở được ở chế độ khách, bản ghi hồ sơ và xác nhận nộp. |
| **11/12 · dự phòng** | Xử lý lỗi PDF, form hoặc xác nhận còn thiếu. Nếu đã nộp và có vé, tham gia TechDay tại The Adora Premium, TP.HCM. Hỏi kỹ sư cách đội phát hiện giao dịch pending quá lâu và cách trainee nhận phản hồi khi review code. | Lưu trạng thái hồ sơ. Nếu dự sự kiện, ghi hai điều học được và một câu hỏi để dùng trong vòng sau. [MoMo TechDay](https://techday.momo.vn/) · [FPT University](https://daihoc.fpt.edu.vn/hcm/momo-chuong-trinh-tuyen-dung-va-dao-tao-tai-nang-tre-thuong-nien-cua-momo/) |

**Khi thiếu giờ:** ưu tiên điều kiện ứng tuyển, PDF đọc được, đường dẫn đúng và bằng chứng cho từng câu trên CV. Hết ngân sách Ledger thì thu hẹp bullet về ca đã chạy được. Dời việc làm đẹp demo sang sau khi nộp. Điểm 84 và 91 trong báo cáo chỉ phục vụ so sánh theo rubric riêng, không dùng để dự báo kết quả tuyển dụng.

## 3. Biến ba dự án thành bằng chứng phỏng vấn

### Flash Sale · 2–3 giờ, tính trong các khối CV và portfolio

- [ ] Đặt ở đầu README một đoạn đọc được trong 60 giây gồm vấn đề oversell, chiến lược so sánh, kết quả có thể tái lập và link tới dữ liệu chạy. Dùng lại diagram sẵn có nếu đủ rõ. Một hình kiến trúc cho biết Redis, MySQL, Kafka giữ dữ liệu gì. Một sequence diagram theo một đơn qua giữ chỗ, commit, outbox và bù trừ.
- [ ] Kiểm lại câu **833 → 0 lock timeouts**, **5.000 request**, **1.000 sản phẩm**, **5 fault tests** và **phục hồi trong 30 giây**. Ghi commit, cấu hình máy, số thread, tồn kho đầu, lệnh chạy, kết quả hai phương án và phép kiểm cuối. So sánh số đơn thành công với biến động tồn kho. Nếu hai lần chạy khác workload hoặc thiếu artifact, bỏ con số so sánh khỏi CV.
- [ ] Tự trình bày trong ba phút vì sao Lua bảo vệ bước giữ hàng, vì sao vẫn cần transaction trong MySQL và cách nhận biết sự cố giữa hai bước. Gắn kết quả với workload local cụ thể. [Flash Sale Concurrency Engine](https://github.com/qwan30/Flash-Sale-Concurrency-Engine)

### Ledger Credit · tối đa 6–10 giờ, ưu tiên demo một giao dịch

Ca chuyển tiền, phát lại và đối soát đã chạy trên PostgreSQL với rail mô phỏng. Kịch bản phỏng vấn dùng dữ liệu giả, kiểm đúng số dư và postings. [Kết quả và kịch bản demo](docs/momo-2027/backend-execution.md) · [Transfer integration tests](tests/integration/transfers.spec.ts) · [Repo công khai](https://github.com/qwan30/ledger-credit-system)

| Hạng mục | Điều cần quan sát trước khi ghi vào CV hoặc demo |
|---|---|
| [ ] Double-entry | Mỗi journal cân bằng debit/credit. So sánh số dư hai tài khoản trước và sau bằng số tiền nguyên chính xác. |
| [ ] Idempotency | Gửi lại cùng key và payload sau timeout, kể cả hai request đồng thời. Đếm đúng một hiệu ứng lên sổ. Đổi số tiền với cùng key phải bị từ chối. |
| [ ] Trạng thái giao dịch | Vẽ các chuyển tiếp bằng tên enum thật trong source. Chỉ ra lúc ghi sổ, lúc chờ nhà cung cấp và đường bù khi thất bại. |
| [ ] Callback trùng | Phát lại cùng sự kiện qua adapter mô phỏng. Kiểm số posting và số dư sau cả hai lần. |
| [ ] Callback sai thứ tự | Gửi một sự kiện cũ sau kết quả cuối. Kiểm trạng thái cuối và số lần ghi tiền. Lưu ca còn thiếu vào backlog nếu chưa chứng minh được. |
| [ ] Đối soát | Mô phỏng thiếu callback, thực hiện đối soát rồi chạy lại. Xác định ai kích hoạt và kết quả lấy từ đâu. Chỉ ghi “worker tự động” nếu đã chạy đúng worker. |
| [ ] Integration test | Ghi lệnh, revision, môi trường, số test chạy và lỗi nếu có. Phân biệt bằng chứng từ simulator với bằng chứng dùng PostgreSQL. |
| [ ] Audit trail | Từ transfer ID lần ngược request, journal, callback và thao tác phục hồi. Kiểm bút toán bù còn truy được giao dịch gốc. |
| [ ] README và demo | Tái hiện trong ba phút bằng dữ liệu giả lập. Hiển thị số dư ban đầu, transfer ID, replay, kết quả đối soát và số dư cuối. |

Ưu tiên một luồng end-to-end mà người khác chạy lại được. Nếu sáu giờ đầu chỉ đủ chứng minh chuyển tiền và replay, dùng đúng hai kết quả đó. Kiến trúc minh họa trong portfolio thuộc dự án cá nhân.

### AI Hospital · một ví dụ đủ sâu

- [ ] Chọn một truy vấn với dữ liệu giả, chỉ vị trí lọc quyền trước retrieval và kết quả khi citation thiếu hoặc sai. Giải thích vì sao trả lời sai người gây hại, chi phí của việc từ chối nhầm và cách test hai trường hợp.
- [ ] Nếu giữ số **670+ pytest tests**, gắn với revision và cách đếm. Khi trao đổi về Moni, dùng ví dụ này để thảo luận quyền truy cập và căn cứ cho câu trả lời trong tài chính. [AI Hospital Knowledge Assistant](https://github.com/qwan30/chat-hospital-system) · [Trợ thủ tài chính MoMo](https://www.momo.vn/tro-thu-tai-chinh)

## 4. Đóng gói và gửi hồ sơ

- [ ] Giữ CV tiếng Anh một trang. Mỗi bullet gồm phần Quân trực tiếp làm, quyết định kỹ thuật và kết quả quan sát được. Với FPT, chọn một lỗi Nginx/WebSocket hoặc concurrent write và nói rõ phần phối hợp với Solutions Architect. Với claim 300–500 tài liệu, chuẩn bị giải thích phạm vi và nguồn ước tính.
- [ ] Lập một dòng đối chứng cho từng claim định lượng theo mẫu **claim | revision/phạm vi | lệnh hoặc nguồn | kết quả | giới hạn**. Nếu thiếu bằng chứng có thể giải thích, chuyển thành mô tả định tính chính xác. Chỉ dùng thông tin thực tập được phép chia sẻ.
- [ ] Profile GitHub ngày 09/12 đã ghim cả ba repo. Đưa Flash Sale, Ledger và AI Hospital lên ba vị trí đầu. PDF (29) đã trỏ đúng GitHub và portfolio. Đồng bộ thứ tự dự án trên website, rồi mở từng liên kết từ **PDF cuối** bằng cửa sổ ẩn danh và thử trên điện thoại. [GitHub qwan30](https://github.com/qwan30) · [Portfolio Quân](https://quanmariodev.id.vn/)
- [ ] Xuất `Tran-Thanh-Quan_MoMo-Talent-2027_Backend.pdf`. Copy toàn bộ PDF sang plain text để kiểm tên, GPA, ngày, thứ tự bullet và chữ bị dính. Kiểm email, điện thoại, URL repo Ledger sau khi thay dự án. Nhờ một người đọc trong 60 giây và kể lại hai năng lực họ nhớ.
- [ ] Mở cổng chính thức, kiểm track, địa điểm, availability và file đính kèm ở bước preview. Sau khi tự nộp, lưu PDF đã gửi, thời điểm, mã hồ sơ hoặc ảnh xác nhận và lịch kiểm email/spam. Nếu form lỗi, ghi thời điểm và thông báo lỗi, kiểm tra email trước khi gửi lại. [Cổng ứng tuyển](https://momo.careers/momo-talent)

## 5. Sau khi nộp · chuẩn bị theo thư mời

Các cửa sổ sau ngày 15/12 do báo cáo tổng hợp từ nguồn thứ cấp. Dùng để bố trí lịch cá nhân. Khi nhận thư, cập nhật ngay ngày giờ, múi giờ, ngôn ngữ, nền tảng, thời lượng và công cụ được phép. Chưa có căn cứ chốt đề, điểm cắt hoặc số suất Backend.

| Cửa sổ dự kiến | Việc cần làm | Dấu hiệu đã sẵn sàng |
|---|---|---|
| 11–15/12 | Làm cognitive có bấm giờ, xen Java và SQL. Mỗi ngày làm lại câu sai sau 24 giờ. | Có bảng số đúng, bỏ trống, thời gian/câu theo numerical, verbal, abstract và critical reasoning. |
| 16–20/12 · Cognitive | Hoàn thành tổng cộng 5 đề luyện kể từ 09/12. Ưu tiên nhóm sai nhiều. Kiểm thiết bị, mạng, quy định của thư mời trước giờ thi. | Biết khi nào bỏ qua một câu khó. Lưu xác nhận đã hoàn thành bài thật. |
| 21–27/12 · Technical | Ôn Java, DSA và SQL mỗi ngày. Trong buổi mock, vừa viết lời giải vừa giải thích ví dụ biên, độ phức tạp và kiểm thử. | Tự giải lại bài từng sai, viết được truy vấn và giải thích kế hoạch dùng index. |
| 28/12–08/01 · Technical | Mock Flash Sale và Money Transfer. Vẽ mỗi hệ thống từ trang trắng, thêm timeout, retry và một ca phục hồi. Khi có lịch sớm, chuyển buổi mock lên trước vòng thật. | Hoàn thành 3 mock technical tính cả buổi 10/12. Mỗi buổi sửa một điểm yếu rồi trả lời lại trong 48 giờ. |
| 09–22/01 · Leadership, cửa sổ phỏng vấn dự kiến 11–22/01 | Chuẩn bị 7 câu chuyện STAR bằng tiếng Việt và luyện phần giới thiệu bằng tiếng Anh. Chọn một trải nghiệm sản phẩm MoMo, diễn giải vấn đề người dùng và cách đo cải thiện. | Kể mỗi chuyện trong 90 giây, nêu rõ hành động cá nhân, kết quả và điều sẽ làm khác. |
| 25/01–03/02 · Offer dự kiến | Đối chiếu đề nghị bằng văn bản với vị trí, địa điểm, ngày bắt đầu, lịch học, thời lượng và hạn trả lời. Hỏi những điểm còn mở trước khi quyết định. | Lưu quyết định và xác nhận bước onboarding. Nếu quá mốc phản hồi đã hẹn, gửi một email ngắn qua đầu mối tuyển dụng. Nếu dừng ở một vòng, ghi ba điểm cần sửa và tái sử dụng hồ sơ cho đợt phù hợp. |

### Ngân sách ôn và cách đo tiến bộ

Với quỹ **100 giờ** cho toàn chiến dịch, dành 35 giờ cho technical fundamentals, 20 giờ cognitive, 20 giờ đào sâu project và mock, 10 giờ nâng cấp project, 5 giờ CV/GitHub, 5 giờ behavioral và tiếng Anh, 5 giờ tìm hiểu MoMo và fintech. Các giờ ngày 09–10/12 đã nằm trong quỹ này. Nếu thư mời đến sớm, chuyển giờ từ phần đã vững sang điểm yếu của vòng sắp tới.

Trong các phiên **ôn technical**, dùng tỷ lệ định hướng dưới đây. Đây là cách phân bổ buổi học của ứng viên. Các chỉ tiêu số bài là mục tiêu tích lũy, ưu tiên làm lại được bài sai trước khi tăng số lượng.

| Tỷ lệ | Chủ đề | Bài tập tự kiểm |
|---|---|---|
| 25% | DSA | Mục tiêu 60 bài chọn lọc, bao phủ array/string, hashmap, stack/queue, binary search, two pointers, sliding window, tree, heap, BFS/DFS. Với mỗi dạng, tự giải một bài biến thể. |
| 20% | Java Core, OOP, concurrency | Giải thích equals/hashCode, Collections, generics, immutability, JVM, race condition và composition. Viết ví dụ khi hai thread tranh chấp một giá trị. |
| 20% | SQL và database | Mục tiêu 30 bài JOIN, GROUP BY, CTE, window, subquery. Thực hành ACID, MVCC, isolation, lock, deadlock, index với hai transaction cụ thể. |
| 15% | Dự án trong CV | Vẽ luồng, mở đúng artifact, chỉ một lỗi từng gặp và giải thích cách phát hiện. |
| 10% | Distributed systems và fintech | Redis Lua/TTL, Kafka partition/offset, idempotency, outbox, ledger và reconciliation. Vẽ hai bài thiết kế Flash Sale và Money Transfer. |
| 10% | Spring, REST và networking | DI, transaction propagation, self-invocation, JPA N+1, HTTP/TCP, timeout và retry. Mô tả hậu quả quan sát được ở client. |

### 15 câu dùng cho ba buổi mock

| Buổi | Năm câu cần tự trả lời |
|---|---|
| 1 · Flash Sale | Vì sao dùng Redis Lua thay vì chỉ MySQL? Redis đã trừ tồn nhưng DB chưa commit thì sao? Chứng minh không oversell bằng phép kiểm nào? Outbox giải quyết cửa sổ lỗi nào? Consumer xử lý Kafka gửi trùng thế nào? |
| 2 · Nền tảng | DB commit nhưng client timeout thì sao? Khi nào chọn optimistic hoặc pessimistic locking? Repeatable Read và Serializable khác nhau ở tình huống nào? HashMap xử lý hash collision ra sao? Khi nào gọi một method có `@Transactional` mà transaction mong đợi không được mở? |
| 3 · Fintech và ownership | Double-entry cho phép kiểm tra điều gì so với bảng số dư? Hai lần bấm chuyển tiền được nhận diện thế nào? Nhà cung cấp đã chuyển tiền nhưng mất callback thì xác minh ra sao? Benchmark local có giới hạn gì? Quân từng phát hiện lỗi nào trong code do AI đề xuất và đã kiểm lại bằng cách nào? |

Chấm từng câu **0** nếu bí, **1** nếu nêu được khái niệm, **2** nếu giải thích được bằng ví dụ, quyết định và giới hạn. Lặp các câu 0–1. Với bảy chuyện STAR, tìm sự kiện thật về lỗi UAT, bất đồng kỹ thuật, nhận phản hồi, phối hợp nhóm, tự nhận trách nhiệm, kiểm tra đầu ra AI và cân bằng tốc độ với độ tin cậy. Có thể dùng lại một dự án nếu tình huống khác nhau.

**Bài tập “Vì sao MoMo?”** Chọn trải nghiệm chuyển tiền bị pending. Trong 90 giây, mô tả người dùng thấy gì, vì sao họ có thể bấm lại và sản phẩm nên thông báo điều gì. Đề xuất đo thời gian chờ và tỷ lệ người dùng phải liên hệ hỗ trợ. Nối với đúng một ca retry hoặc đối soát trong Ledger và nêu điều cần học thêm khi chuyển từ simulator sang hệ thống thật.

## 6. Nhật ký theo dõi ngay trong file này

| Mốc | Ngày thực tế | Bằng chứng hoặc việc còn vướng | Hành động kế tiếp |
|---|---|---|---|
| Điều kiện, GPA và tiếng Anh | 10/12/2026 | Quân xác nhận vẫn đang chờ giấy tờ | Khi có giấy tờ, đối chiếu GPA và minh chứng tiếng Anh, rồi xác nhận lịch từ 22/02/2027 |
| PDF, portfolio và bằng chứng kỹ thuật | 10/12/2026 | PDF Backend một trang, demo Ledger trên PostgreSQL | Dùng [bản tổng hợp thực hiện](docs/momo-2027/backend-execution.md) để đối chiếu |
| Nộp hồ sơ | — | — | Lưu mã hoặc email xác nhận ở nơi riêng |
| Cognitive / Technical / Leadership | — | — | Điền lịch thật, kết quả và điểm cần sửa sau từng vòng |
| Offer hoặc kết thúc quy trình | — | — | Ghi quyết định, phản hồi và bước tiếp theo |

**Cơ sở lập kế hoạch ngày 09/12/2026:** báo cáo `deep-research-report (8).md`, phần nhận xét bổ sung, nội dung ba CV (28–30), các nguồn tuyển dụng dẫn ở từng mục, profile GitHub và test chuyển tiền trong workspace. Các mục chưa đánh dấu là công việc của đợt ứng tuyển. Số liệu hiệu năng, kết quả test và điều kiện cá nhân cần được xác nhận ở các bước tương ứng.
