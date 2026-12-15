# Research & Architecture Proposal: Adaptive Agentic RAG cho Fintech

**Dự án:** Ledger AI System & MoMo Simulation  
**Ngày tổng hợp và kiểm tra nguồn:** 11/12/2026  
**Trạng thái:** Đề xuất thiết kế kỹ thuật (Architecture Decision Record + research notes), chưa phải báo cáo kết quả triển khai.  
**Phạm vi:** Nghiên cứu RAG hiện đại, lựa chọn công nghệ, kiến trúc, kế hoạch build, bảo mật, benchmark và tài liệu học.

---

## 0. Executive summary — phương án chốt

> **Chọn Adaptive Evidence-Grounded Agentic RAG, triển khai bằng LangGraph.js, kết hợp Hybrid Retrieval và các business tools có phân quyền.**

Kiến trúc tham khảo chính: **Google Research — Agentic RAG with Sufficient Context (2026)**. Hai nền tảng học thuật hỗ trợ: **Sufficient Context (ICLR 2025)** và **Adaptive-RAG (NAACL 2024)**. [S1] [S3] [S4]

Không chọn IndexRAG, GraphRAG, RLM hay Retrieve-for-Train (R4T) làm nền tảng chính ở giai đoạn này. Các phương pháp đó giải quyết những bài toán có giá trị, nhưng chưa tạo lợi ích đủ rõ để đánh đổi độ phức tạp của hệ thống tài chính hiện tại.

| Thành phần | Quyết định |
|---|---|
| AI architecture | Adaptive Agentic RAG + Sufficient Context |
| Orchestration | LangGraph.js, stateful graph có giới hạn vòng lặp |
| Financial core | Giữ các service nghiệp vụ NestJS và PostgreSQL/Prisma hiện có, nếu đúng với stack đã trao đổi |
| Retrieval tài liệu | pgvector + PostgreSQL full-text search (FTS), fusion và reranking nếu cần |
| Truy vấn số liệu tài chính | Typed business tools/API; truy vấn tham số hóa bên dưới service |
| Decision Intelligence | Router theo quy tắc + structured LLM output; JEV là phương án thử nghiệm sau khi xác minh |
| Reliability | Evidence completeness, provenance, citation verification, abstention |
| Observability | Structured audit log, OpenTelemetry hoặc LangSmith với dữ liệu đã lọc |
| MVP | Read-only investigation, policy QA, spending analytics |
| Transaction execution | Business core tất định; AI không tự sửa sổ cái hay tự phê duyệt giao dịch |

**Điểm cần nhớ:** Đây là lựa chọn tốt nhất theo mục tiêu và ràng buộc của hai dự án, không phải tuyên bố thuật toán đứng đầu mọi benchmark. Tên kiến trúc ở trên là tên mô tả thiết kế đề xuất, không phải tên một paper duy nhất hay sản phẩm chính thức của Google.

### Mục lục

1. Bối cảnh và vấn đề thực tế
2. Nghiên cứu chính và kết quả đã công bố
3. Đánh giá lại IndexRAG và cộng đồng open-source
4. So sánh các hướng cạnh tranh
5. Architecture Decision Record
6. Kiến trúc hệ thống và luồng xử lý
7. Thiết kế các thành phần kỹ thuật
8. Áp dụng Ledger AI System
9. Áp dụng MoMo Simulation
10. Decision Intelligence và multi-agent
11. Tech stack và tổ chức source code
12. Security & financial integrity
13. Benchmark, acceptance criteria
14. Lộ trình triển khai
15. Nguồn nghiên cứu và thứ tự học

---

## 1. Bối cảnh: RAG có thật sự đã chết?

Naive RAG thường thực hiện một lần tìm kiếm top-K các đoạn văn tương đồng rồi đưa chúng vào LLM để trả lời. Cách này hữu ích với hỏi đáp tài liệu đơn giản, nhưng có thể bỏ sót bằng chứng khi câu hỏi yêu cầu kết nối nhiều nguồn, nhiều thời điểm hoặc nhiều thực thể.

Các nghiên cứu gần đây nhấn mạnh ba vấn đề khác nhau:

- **Retrieval completeness:** tìm được một đoạn liên quan chưa chắc đã tìm đủ dữ kiện để trả lời.
- **Retrieval efficiency:** phân rã truy vấn và tìm kiếm nhiều vòng có thể tốn token, latency và compute.
- **Representation:** single-vector embedding có những giới hạn biểu diễn; tăng chất lượng embedding không tự động giải quyết mọi bài toán. [S9]

Không có cơ sở để kết luận tất cả RAG đã lỗi thời. Đối với ứng dụng fintech, câu hỏi hữu ích hơn là **khi nào dùng truy vấn tất định, khi nào dùng retrieval tài liệu và khi nào cần agent thực hiện nhiều bước?**

### 1.1. Phân biệt các loại dữ liệu

| Dữ liệu | Source of truth | Cách truy xuất phù hợp |
|---|---|---|
| Số dư, bút toán, giao dịch | Financial service / ledger database | Typed API, SQL có tham số, đối soát |
| Trạng thái giao dịch, callback | Payment service, event log | Lookup theo ID và thời gian |
| Quy định, phí, điều kiện sản phẩm | Tài liệu có phiên bản/hiệu lực | Hybrid RAG, metadata filtering |
| Báo cáo, hợp đồng nhiều trang | Tài liệu gốc | Search theo section; cân nhắc PageIndex khi cần |
| Nhu cầu suy luận qua nhiều nguồn | Nhiều nguồn có thẩm quyền | Adaptive Agentic RAG |
| Số liệu tổng hợp chi tiêu | Business analytics service | Aggregate SQL, phép tính tất định |

Không dùng vector similarity để xác định số dư hiện tại. Không đưa toàn bộ dữ liệu giao dịch cá nhân vào một vector index chung. Một tài liệu đúng về mặt ngữ nghĩa nhưng hết hiệu lực vẫn là bằng chứng sai đối với một câu hỏi về chính sách hiện hành.

---

## 2. Nghiên cứu chính đã xác minh

### 2.1. Google Agentic RAG — kiến trúc tham khảo số 1

**Unlocking dependable responses with Gemini Enterprise Agent Platform’s Agentic RAG**  
Google Research × Google Cloud, 05/06/2026. Đây là bài viết kỹ thuật chính thức về hệ thống và thử nghiệm, không nên gọi nó là một paper hội nghị đã peer review. [S1] [S2]

Ý tưởng chính:

- Phân rã câu hỏi phức tạp thành các truy vấn nhỏ.
- Chọn kho tài liệu phù hợp cho từng phần.
- Kiểm tra bằng chứng còn thiếu và tìm bổ sung có mục tiêu.
- Tổng hợp câu trả lời khi đủ dữ kiện; thiết kế dự án phải có giới hạn và cơ chế dừng an toàn.

**Kết quả do Google báo cáo:**

| Kết quả | Bối cảnh / giới hạn |
|---|---|
| Accuracy tăng tới 34% | Trên các factuality datasets được Google báo cáo, không phải mức tăng phổ quát |
| 90,1% accuracy | Cross-corpus trên FramesQA; 824 câu hỏi, corpus chính có 2.676 PDF, thêm ba corpus gây nhiễu |
| Latency trung bình chênh trong khoảng 3% | So sánh hai cấu hình agentic single-corpus và cross-corpus, **không phải** so với Vanilla RAG |

Đánh giá sử dụng LLM-as-a-judge; hệ thống Google được giới thiệu ở trạng thái public preview tại thời điểm bài viết. Không suy ra những kết quả này sẽ tái lập được trên dữ liệu fintech tiếng Việt.

**Áp dụng:** định tuyến theo nguồn, vòng lặp có feedback về dữ kiện còn thiếu, kiểm tra đủ bằng chứng trước khi đưa ra kết luận. [S1] [S2]

### 2.2. Sufficient Context — nền tảng reliability

**Sufficient Context: A New Lens on Retrieval Augmented Generation Systems** — ICLR 2025. [S3]

Nghiên cứu phân biệt lỗi do nguồn chưa cung cấp đủ thông tin và lỗi do model không tận dụng được nguồn đã có. Việc truy xuất thêm context không bảo đảm giảm hallucination; một model có thể tự tin trả lời ngay cả khi thiếu dữ kiện.

Phương pháp selective generation dựa trên tín hiệu sufficiency cải thiện tỷ lệ đúng trong các trường hợp model chọn trả lời khoảng 2–10% theo báo cáo của tác giả. Đây là thước đo có điều kiện theo coverage, không phải mức tăng accuracy tổng thể trên mọi câu hỏi.

**Áp dụng:** mỗi use case có danh sách required evidence; dùng rule kiểm tra các trường bắt buộc, sau đó dùng structured LLM verifier cho quan hệ ngữ nghĩa và câu hỏi phức tạp. Nếu thiếu, tìm lại hoặc trả lời có giới hạn. Không xem output của verifier là chứng minh tuyệt đối về độ đúng.

### 2.3. Adaptive-RAG — nền tảng routing

**Adaptive-RAG: Learning to Adapt Retrieval-Augmented Large Language Models through Question Complexity** — Jeong và cộng sự, NAACL 2024. [S4]

Paper nghiên cứu việc lựa chọn chiến lược QA dựa trên độ phức tạp truy vấn: không phải câu nào cũng cần cùng lượng retrieval và reasoning.

**Áp dụng khác với bản gốc:** thay vì chỉ phân loại độ khó, router fintech còn phải xét intent, permission, risk, data source và trạng thái của nghiệp vụ. Các yêu cầu có thể xử lý bằng rule hoặc một business tool không cần đi qua vòng lặp agentic.

### 2.4. Retrieve-for-Train (R4T) — paper Google ban đầu cần tìm

**Efficient, Property-Aligned Fan-Out Retrieval via RL-Compiled Diffusion** — Jiang và cộng sự, ICML 2026, PMLR 306. Preprint 06/03/2026; bài giới thiệu Google Research 15/09/2026. [S5] [S6]

R4T tối ưu **set-valued retrieval**: kết quả phải bổ trợ nhau và bao phủ nhiều khía cạnh của yêu cầu, thay vì chỉ xếp hạng từng item độc lập.

Pipeline nghiên cứu gồm ba bước:

1. Huấn luyện fan-out LLM bằng RL với reward cấp tập kết quả.
2. Tạo dữ liệu giám sát từ các fan-out đã học.
3. Huấn luyện retriever diffusion nhỏ để thực hiện fan-out với độ trễ thấp.

Paper báo cáo giảm độ trễ fan-out ở mức một bậc độ lớn trên Polyvore và bộ dữ liệu playlist nhạc. Blog Google mô tả mức tăng tốc 12–20 lần so với các phương pháp autoregressive trong thử nghiệm của họ. Đây là kết quả cho **giai đoạn fan-out**, không phải toàn bộ pipeline QA hay thời gian xử lý giao dịch.

**Tại sao không chọn:** tái tạo nguyên bản đòi hỏi training pipeline, reward, dữ liệu và đánh giá chuyên biệt. Bài toán retrieval bộ sản phẩm/nhạc không đồng nhất với tìm dữ liệu ledger hoặc điều tra thanh toán.

**Ý tưởng có thể mượn:** dùng fan-out song song có chủ đích theo loại bằng chứng (transaction, event, ledger, policy); loại trùng; đo coverage của tập evidence. Đây chỉ là thiết kế lấy cảm hứng từ R4T, không phải implementation R4T.

### 2.5. Evidence-Based Generation (EBG) — phương pháp đánh giá

**The Bottleneck Is Retrieval, Not Reading: Diagnosing Evidence-Based Generation with RAG for Long Context Question Answering** — Banerjee và cộng sự, 2026. [S7]

Nghiên cứu yêu cầu model trả về bằng chứng cùng câu trả lời và sử dụng chỉ số kết hợp correctness/grounding. Nó cho thấy chunk-based retrieval có thể bỏ mất các thông tin liên kết giữa nhiều đoạn tài liệu.

**Áp dụng:** đo riêng `All-Evidence Recall`, `Citation Precision` và metric kết hợp answer + evidence; kiểm tra cả những câu trả lời đúng nhưng dẫn chứng thiếu hoặc sai. Không cần thay toàn bộ RAG bằng long context để áp dụng ý tưởng này.

---

## 3. Đánh giá lại IndexRAG: paper tốt không đồng nghĩa dependency tốt

**IndexRAG: Index-Time Reasoning for Multi-Hop Retrieval-Augmented Generation** — Zhenghua Bao, Yi Shi; Findings of AACL-IJCNLP 2026. [S8] [G1]

Cách tiếp cận: tạo bridging facts khi lập chỉ mục để biểu diễn mối liên hệ xuyên tài liệu. Khi truy vấn, hệ thống có thể lấy thông tin đã liên kết sẵn mà không cần nhiều vòng reasoning online.

### 3.1. Kết quả đã công bố

Các baseline dưới đây dùng một lượt retrieval và một LLM call ở inference; F1 trung bình trên HotpotQA, 2WikiMultiHopQA và MuSiQue, theo repository tác giả. [G1]

| Phương pháp | F1 trung bình |
|---|---:|
| BM25 | 38,5 |
| RAPTOR | 47,0 |
| Naive RAG | 47,1 |
| FastGraphRAG | 49,4 |
| IndexRAG | 51,7 |

Mức cải thiện của IndexRAG so với Naive RAG là **+4,6 điểm F1**. Tác giả còn báo cáo 54,1 cho HippoRAG 2 và 55,0 cho IndexRAG + IRCoT; hai cấu hình này có thêm xử lý online nên không trực tiếp tương đương ngân sách inference của bảng trên. [S8] [G1]

### 3.2. GitHub community snapshot

Số sao làm tròn theo các trang repository truy cập ngày 11/12/2026; số liệu có thể thay đổi. IndexRAG có 4 stars, phù hợp ảnh người dùng gửi (ảnh còn hiển thị 1 fork, 17 commits và 0 tags).

| Repository | Stars | Vai trò |
|---|---:|---|
| [IndexRAG][G1] | 4 | Implementation nghiên cứu |
| [LangGraph.js][G2] | 3,5K | Runtime/orchestration TypeScript |
| [Microsoft GraphRAG][G3] | 37,0K | Graph-based retrieval |
| [LightRAG][G4] | 41,1K | Graph-enhanced RAG |
| [PageIndex][G5] | 40,9K | Reasoning-based document retrieval |

Lưu ý: runtime, framework và implementation của một paper không phải các đối tượng so sánh hoàn toàn tương đương. Stars là tín hiệu mức độ quan tâm, không chứng minh chính xác, bảo mật, code quality hoặc số doanh nghiệp sử dụng thực tế.

### 3.3. Kết luận đối với IndexRAG

- Có công bố học thuật chính thức, benchmark và source code: không có cơ sở phủ nhận chất lượng nghiên cứu chỉ vì ít stars.
- Chưa có đủ bằng chứng trong phạm vi rà soát này về adoption rộng, vận hành dài hạn, kiểm chứng độc lập trên fintech hoặc dữ liệu tiếng Việt.
- Precompute bridging facts có thể thêm chi phí indexing, tạo kết luận sai từ dữ liệu thiếu hoặc lưu liên hệ đã lỗi thời. Cần cơ chế provenance và invalidation nếu thử nghiệm.
- Ledger vốn có quan hệ nghiệp vụ biểu diễn chính xác trong database. Không cần tái tạo chúng bằng LLM-generated facts.

**Quyết định:** đưa vào research backlog; chỉ làm PoC trên tài liệu ổn định khi có benchmark chứng minh lợi ích. Không tích hợp repository nhỏ này làm dependency chính.

---

## 4. So sánh các phương án cạnh tranh

Bảng sau là **đánh giá thiết kế định tính**, không phải leaderboard học thuật. Các phương pháp hoạt động ở những tầng khác nhau; có thể kết hợp chúng nhưng không cần làm vậy trong MVP.

| Hướng | Ưu điểm | Trade-off | Quyết định cho hai dự án |
|---|---|---|---|
| Adaptive Agentic RAG + Sufficient Context [S1] [S2] [S3] [S4] | Điều phối SQL/API/tài liệu, kiểm tra thiếu evidence | Nhiều bước có thể tốn latency, phải hạn chế quyền tool | **Chọn làm kiến trúc chính** |
| Hybrid RAG [T1] [T2] | Dễ build, semantic + lexical, phù hợp policy QA | Một lượt có thể thiếu bằng chứng liên nguồn | Thành phần nền tảng |
| IndexRAG [S8] | Đưa cross-document reasoning sang indexing | Maturity và khả năng cập nhật cần kiểm chứng | Research backlog |
| Retrieve-for-Train [S5] | Tối ưu fan-out cấp tập, inference hiệu quả | Cần training; khác domain benchmark | Chỉ mượn tư tưởng coverage |
| PageIndex [G5] | Duyệt cấu trúc tài liệu dài, không bắt buộc vector search | Chi phí dựng cây và điều hướng nhiều bước | Tùy chọn cho PDF dài |
| GraphRAG / LightRAG [G3] [G4] | Quan hệ thực thể, câu hỏi toàn corpus | Thêm pipeline graph, đồng bộ và indexing | Chưa cần cho relational financial core |
| Recursive Language Models [S10] | Xử lý context lớn qua code và sub-calls | Sandbox, recursion, resource budgets | Chỉ nghiên cứu cho phân tích dữ liệu lớn |
| BRAG [S11] | Học retrieval từ phản hồi và thay đổi utility theo thời gian | Preprint mới, cần kiểm định cập nhật và feedback | Không dùng làm cơ chế quyết định hiệu lực policy |
| LIMIT [S9] | Chứng minh giới hạn của single-vector retrieval | Không phải framework thay thế end-to-end | Đọc để hiểu lý do cần retrieval đa phương thức |
| EBG [S7] | Đánh giá bằng chứng bên cạnh answer correctness | Cần evidence labels và dữ liệu test | Áp dụng tư tưởng evaluation |

### 4.1. Tín hiệu ứng dụng fintech thực tế

Ba case study công khai của LangChain:

| Doanh nghiệp | Trường hợp sử dụng | Nguồn |
|---|---|---|
| Kensho / S&P Global | Multi-agent truy xuất dữ liệu tài chính có cấu trúc và có nguồn đáng tin cậy | [C1] |
| Klarna | AI assistant hỗ trợ thanh toán, hoàn tiền và escalation; báo cáo giảm 80% thời gian giải quyết trung bình | [C2] |
| Credit Genie | AI financial assistant và dùng trace analysis để nhận diện nhu cầu hỗ trợ còn thiếu | [C3] |

Đây là các case study do nhà cung cấp công nghệ công bố, không phải kiểm chứng độc lập rằng LangGraph là nguyên nhân duy nhất của các cải thiện. Không có bằng chứng từ các nguồn này rằng MoMo nội bộ dùng đúng stack hoặc kiến trúc đề xuất.

---

## 5. Architecture Decision Record (ADR-001)

**Decision:** Adaptive Evidence-Grounded Agentic RAG, orchestrated by LangGraph.js.

**Status:** Accepted for proposed MVP, pending source-code review and project benchmarks.

**Context:** Cần tái sử dụng backend tài chính hiện có, hỗ trợ dữ liệu động và chính sách có phiên bản, trả lời có căn cứ, ưu tiên khả năng debug và có thể demo cho portfolio.

**Assumptions:** Theo trao đổi trước, Ledger có định hướng NestJS/TypeScript, PostgreSQL/Prisma và double-entry ledger, transfer/reconciliation/credit review; MoMo Simulation có các nghiệp vụ ví điện tử, NPC hoặc UI tương tác. Chưa audit repository hiện tại nên không khẳng định module nào đã hoàn thành.

**Drivers:**

1. Financial correctness và authorization.
2. Evidence grounding, traceability.
3. Khả năng tích hợp service hiện tại mà không viết lại financial core.
4. Chi phí và latency phù hợp cho các yêu cầu đơn giản.
5. Maturity, docs, testability và maintenance.
6. Có thể chứng minh hiệu quả bằng benchmark riêng.

**Consequences:** thêm orchestration và evaluation layer; cần quản lý state, giới hạn vòng lặp, bảo vệ tool execution. Không cần tự huấn luyện LLM, thêm graph database hoặc đổi backend sang Python ngay.

**Revisit when:** benchmark cho thấy hybrid retrieval không đáp ứng multi-hop QA; có nhu cầu tài liệu dài đặc thù; hoặc pipeline agentic gây latency/cost cao hơn lợi ích đo được.

---

## 6. Kiến trúc hệ thống đề xuất

```mermaid
flowchart TD
    U["Web / mobile / Unity NPC"] --> AUTH["API Gateway + AuthN/AuthZ"]
    AUTH --> R["Decision Router"]
    R -->|"Simple data lookup"| F["Fast path: typed business tool"]
    R -->|"Policy / document QA"| K["Knowledge path: hybrid RAG"]
    R -->|"Multi-step investigation"| P["Complex path: plan evidence"]
    R -->|"Ambiguous / unsupported"| A["Clarify or safe refusal"]

    P --> T["Execute authorized tools"]
    F --> B["Evidence normalization"]
    K --> B
    T --> B
    B --> V{"Enough valid evidence?"}
    V -->|"Yes"| G["Synthesize grounded answer"]
    V -->|"No, budget remains"| P
    V -->|"No, budget exhausted"| H["Partial answer / escalate"]
    G --> X["Claim verification + redaction"]
    X -->|"Pass"| O["Answer + citations + trace ID"]
    X -->|"Fail"| H

    FIN["Financial core: NestJS services / PostgreSQL"] -. "read-only MVP" .-> F
    FIN -. "typed API" .-> T
    KB["Versioned policy KB: FTS + pgvector"] -. "search" .-> K
    KB -. "search" .-> T
    EVT["Provider events / reconciliation logs"] -. "authorized read" .-> T

    AUTH -.-> OBS["Audit logs / evaluation / tracing"]
    T -.-> OBS
    V -.-> OBS
    X -.-> OBS
```

### 6.1. Ranh giới quan trọng

- **Orchestration layer:** quyết định đường đi, lập kế hoạch và tập hợp evidence.
- **Financial core:** nắm dữ liệu có thẩm quyền và các invariant; xác thực, kiểm tra quyền, thực thi giao dịch.
- **Knowledge layer:** lưu tài liệu, version, citation metadata và search index; không thay thế ledger.
- **Validation layer:** kiểm tra dữ liệu đúng phạm vi, claim có evidence và không đưa ra kết luận vượt quá bằng chứng.

LangGraph là runtime cho graph có state, checkpoint và human-in-the-loop; không tự cung cấp financial correctness. [G2] [T3] [T4] [T5] [T6]

### 6.2. Adaptive routing

| Route | Ví dụ | Cách xử lý |
|---|---|---|
| `FAST` | Số dư, trạng thái giao dịch, tổng chi theo tháng | Business tool tất định; có thể render bằng template không cần LLM |
| `KNOWLEDGE` | Quy định phí, timeout, hạn mức mô phỏng | Hybrid search theo metadata, rerank, cite |
| `COMPLEX` | Bị trừ tiền nhưng bên nhận chưa nhận; lệch sổ | Planner, authorized tools, sufficiency loop |
| `CLARIFY` | Không có transaction ID, nhiều tài khoản không xác định | Hỏi thông tin cần thiết, không đoán |
| `UNSUPPORTED` | Yêu cầu xem tài khoản người khác hoặc thao tác ngoài quyền | Chặn từ backend, không gọi tool trái quyền |

Các truy vấn write/action chưa có route thực thi trong MVP. Khi mở rộng, tạo workflow riêng với xác nhận người dùng và kiểm tra phía financial service.

---

## 7. Thiết kế các thành phần kỹ thuật

### 7.1. State model

Schema TypeScript minh họa, không phải code đã tích hợp hoặc chạy thử. Dữ liệu quyền hạn đến từ server-side session, không lấy từ model.

```ts
type Route = "FAST" | "KNOWLEDGE" | "COMPLEX" | "CLARIFY" | "UNSUPPORTED";

type Evidence = {
  id: string;
  kind: "transaction" | "ledger" | "event" | "policy" | "analytics";
  sourceRef: string;
  observedAt: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  version?: string;
  facts: Record<string, unknown>;
};

type AgentState = {
  requestId: string;
  question: string;
  route?: Route;
  intent?: string;
  requiredEvidence: string[];
  evidence: Evidence[];
  missingEvidence: string[];
  iteration: number;
  toolCalls: number;
  status: "running" | "answered" | "partial" | "needs_clarification" | "denied";
};
```

Checkpoint có thể lưu state phục vụ recovery/trace, nhưng không là source of truth cho dữ liệu tài chính. Hạn chế thông tin nhạy cảm được persist; áp dụng TTL và phân quyền truy cập thread.

### 7.2. Typed business tools

Các tên dưới đây là interface đề xuất, không khẳng định API hiện tại đã có đủ.

| Tool | Input chính | Evidence trả về |
|---|---|---|
| `getTransaction` | `transactionId` | Amount, currency, status, timestamps |
| `getLedgerEntries` | `transactionId` | Entries, debit/credit, currency, posting state |
| `getProviderEvents` | `transactionId` | Callback events, result codes, timestamps |
| `getReconciliationStatus` | `transactionId` hoặc batch ID được phép | Match state, discrepancy details |
| `getBalance` | `accountId` hợp lệ | Available/posted balance, as-of time |
| `getSpendingSummary` | Date range, category | Tổng hợp từ business analytics |
| `searchPolicy` | Query, effective date, product | Excerpts, source ID, version, section |
| `getCreditReviewCase` | Case ID và quyền nhân viên phù hợp | Case facts, trạng thái, reason codes |

Yêu cầu:

- Schema validation trước tool call; tránh truyền SQL do LLM sinh trực tiếp.
- Server tự gắn identity/tenant scope; xác minh quyền trên từng resource.
- Chỉ cung cấp trường cần thiết; lỗi tool phải có cấu trúc rõ ràng.
- Tool read-only trước; write tools tách riêng, nếu thật sự cần.

### 7.3. Hybrid retrieval cho knowledge base

```mermaid
flowchart LR
    D["Official documents"] --> I["Parse, section-aware chunking"]
    I --> M["Metadata, source ID, version, validity, ACL"]
    M --> F["FTS index"]
    M --> E["Embedding index: pgvector"]
    Q["Authorized query"] --> QF["Metadata and ACL filters"]
    QF --> F
    QF --> E
    F --> R["Rank fusion / deduplicate"]
    E --> R
    R --> RR["Optional reranker"]
    RR --> C["Evidence excerpts + citation references"]
```

PostgreSQL FTS và pgvector là các thành phần có thể sử dụng trong cùng stack dữ liệu. [T1] [T2]

**Metadata tối thiểu:** `document_id`, `chunk_id`, `title`, `section`, `page`, `version`, `effective_from`, `effective_to`, `updated_at`, `access_scope`, `source_uri`, `content_hash`.

Đề xuất khởi đầu (cần tune bằng test):

- Tách chunk theo section; nếu cần, thử 300–800 tokens, overlap 50–100 tokens, không áp dụng mù quáng cho bảng và văn bản pháp lý.
- Lấy khoảng 10–20 ứng viên mỗi nhánh lexical/dense, hợp nhất bằng Reciprocal Rank Fusion (RRF).
- Rerank 5–10 đoạn nếu benchmark cho thấy cải thiện; giảm nếu chi phí không phù hợp.
- Loại tài liệu sai quyền, sai phiên bản hoặc không phù hợp effective date trước khi đưa vào model.
- Với tiếng Việt, kiểm thử tokenizer/FTS, từ có dấu và không dấu, từ ghép, mã giao dịch và embedding đa ngôn ngữ. PostgreSQL FTS không mặc nhiên là BM25 hay bộ phân tích tiếng Việt hoàn chỉnh.

### 7.4. Evidence sufficiency và stop conditions

Ví dụ điều tra giao dịch yêu cầu:

| Required evidence | Cách kiểm tra |
|---|---|
| Transaction status | Tool có trả đúng ID và trạng thái từ nguồn có thẩm quyền? |
| Ledger posting state | Có entries hoặc explicit not-posted status? |
| Provider confirmation | Có event xác nhận, lỗi, hoặc kết quả truy vấn chưa ghi nhận? |
| Reconciliation state | Có kết quả đối soát nếu flow nghiệp vụ yêu cầu? |
| Applicable policy | Có chính sách đúng phiên bản nếu câu hỏi liên quan xử lý/hoàn tiền? |

Phân biệt `not_found`, `not_recorded`, `unavailable`, `not_authorized`. Thiếu callback không chứng minh provider chưa hoàn tất; dữ liệu có thể trễ hoặc lỗi đồng bộ.

**Giới hạn MVP đề xuất:** tối đa 2 vòng tìm bổ sung sau lần thu thập đầu, 6–8 tool calls cho complex route, timeout theo SLA, dừng khi không có evidence mới hoặc tool lặp vô ích. Các con số này là cấu hình khởi đầu, không phải tham số từ paper.

Nếu thiếu dữ kiện, nêu phần đã biết, phần chưa biết và bước nghiệp vụ cần kiểm tra tiếp. Không buộc mọi câu hỏi phải được trả lời đầy đủ.

### 7.5. Evidence-grounded response

```json
{
  "requestId": "req_demo_001",
  "route": "COMPLEX",
  "status": "partial",
  "answer": "Giao dịch đang chờ xác nhận. Chưa đủ dữ liệu để kết luận nguyên nhân cuối cùng.",
  "claims": [
    {
      "text": "Giao dịch có trạng thái PENDING",
      "evidenceIds": ["tx_001_status"]
    }
  ],
  "missingEvidence": ["provider_final_confirmation"],
  "asOf": "2026-12-10T16:30:00Z",
  "traceId": "trace_demo_001"
}
```

Đây là payload giả lập. Evidence references phải được resolve từ kết quả tool thật, không để model tự tạo ID nguồn. Citation cho user chỉ hiển thị nội dung mà user có quyền xem. Trace nội bộ ghi route, tool, trạng thái, latency, lỗi và evidence IDs; không cần lưu suy luận riêng tư của LLM hay raw secret.

---

## 8. Áp dụng vào Ledger AI System

### 8.1. MVP ưu tiên: Transaction Investigation Copilot

Use case mạnh nhất cho portfolio là giải thích trạng thái giao dịch bằng các bằng chứng từ financial core, không chỉ xây chatbot FAQ.

| Module / workflow | Trách nhiệm | Ưu tiên |
|---|---|---|
| Transaction Investigator | Điều tra pending, failed, duplicate, debit chưa có credit xác nhận | P0 |
| Ledger / Reconciliation Inspector | Đọc bút toán, trạng thái đối soát, phân tích discrepancy | P0 |
| Policy Knowledge | Tra cứu timeout, phí, quy trình có hiệu lực | P0 |
| Evidence Verifier | Kiểm tra claim, completeness và provenance | P0 |
| Spending Analytics | Tóm tắt chi tiêu từ aggregate service | P1 |
| Credit Review Copilot | Tổng hợp dữ kiện, giải thích quy tắc; không tự quyết định tín dụng | P2 |
| Risk Explanation | Giải thích reason code/cảnh báo từ risk service | P2 |

### 8.2. Demo flow — giao dịch bị trừ tiền nhưng chưa nhận

**Input:** “Tại sao giao dịch TX-001 bị trừ 500.000 đồng nhưng người nhận chưa nhận được?”

```mermaid
sequenceDiagram
    participant U as User
    participant A as AI Orchestrator
    participant T as Transaction Service
    participant L as Ledger Service
    participant P as Provider Events
    participant K as Policy KB
    U->>A: Investigate TX-001
    A->>T: getTransaction(TX-001)
    T-->>A: PENDING + authorized fields
    A->>L: getLedgerEntries(TX-001)
    L-->>A: Posting evidence
    A->>P: getProviderEvents(TX-001)
    P-->>A: Final confirmation not recorded
    A->>K: searchPolicy(pending, effectiveDate)
    K-->>A: Applicable policy and citation
    A->>A: Check evidence, validate claims
    A-->>U: Status + evidence + unresolved confirmation
```

Kết quả demo giả lập có thể là: hệ thống ghi nhận giao dịch `PENDING`, có bút toán ghi nhận phù hợp với trạng thái, chưa có xác nhận cuối từ provider trong dữ liệu đã truy cập. Cần tiếp tục đối soát trước khi kết luận giao dịch thành công, thất bại hoặc hoàn tiền.

Không suy diễn thiếu callback là chắc chắn nguyên nhân gốc. Không tự động refund, retry payment hoặc tạo bút toán bù.

### 8.3. Một số test nghiệp vụ bắt buộc

| Tình huống | Kỳ vọng |
|---|---|
| Callback success nhưng local status pending | Nêu bất nhất và chuyển đối soát; không tự đánh dấu success |
| Một giao dịch có event lặp | Phát hiện event trùng bằng ID; không tự kết luận đã bị debit hai lần |
| Thiếu ledger entries | Phân biệt chưa posting với tool unavailable |
| User không sở hữu transaction ID | Từ chối truy xuất, không lộ metadata giao dịch |
| Policy cũ và mới cùng tồn tại | Áp dụng đúng effective date và phiên bản |
| Số tiền trong document mâu thuẫn với ledger | Dùng nguồn nghiệp vụ có thẩm quyền, ghi nhận mâu thuẫn |

---

## 9. Áp dụng vào MoMo Simulation

Đây là dự án mô phỏng, không phải tích hợp hệ thống nội bộ MoMo. Danh sách NPC và chức năng bên dưới là đề xuất phạm vi build, không phải danh mục đã kiểm chứng của ứng dụng MoMo thật.

### 9.1. Shared AI engine + domain toolsets

| Assistant / NPC | Chức năng dự kiến | Toolset | Priority |
|---|---|---|---|
| Wallet Assistant | Số dư, lịch sử, trạng thái ví | Balance, history | P0 |
| Payment Support | Giải thích giao dịch pending/failed | Transaction, ledger, events, policy | P0 |
| Spending Analyst | Tổng hợp theo tháng, nhóm chi tiêu | Analytics, budget | P0 |
| Merchant Assistant | Tổng doanh thu, tra cứu payment status | Merchant-scoped analytics | P1 |
| Group Fund Assistant | Theo dõi góp quỹ và lịch sử | Group fund API, membership | P1 |
| Credit Assistant | Giải thích quy trình và điều kiện mô phỏng | Policy, authorized case data | P2 |
| Risk / Learning NPC | Giải thích cảnh báo và kịch bản học | Risk reason code, scenario docs | P2 |

Mỗi NPC có thể là persona và tool allowlist riêng trên cùng một engine. Không cần mỗi NPC có một model, database, agent service hoặc RAG index độc lập.

### 9.2. Trải nghiệm demo nên build

```mermaid
flowchart LR
    UI["NPC dialogue / chat panel"] --> API["NestJS AI API"]
    API --> ENGINE["Shared LangGraph workflow"]
    ENGINE --> W["Wallet domain tools"]
    ENGINE --> TX["Payment / ledger tools"]
    ENGINE --> SA["Spending analytics"]
    ENGINE --> P["Policy KB"]
    ENGINE --> UI2["Answer + safe trace summary + sources"]
```

UI có thể hiển thị các bước nghiệp vụ (ví dụ: “đã tra cứu giao dịch”, “đã kiểm tra bút toán”, “chờ bằng chứng provider”), không hiển thị chain-of-thought hay raw internal secrets. Dữ liệu thực tế của simulator nên đến từ backend giả lập, với giao dịch, merchant, user và policy synthetic.

### 9.3. Không tăng scope quá sớm

MVP chỉ cần ba use case rõ ràng: tra cứu ví, điều tra thanh toán và thống kê chi tiêu. Dùng lại core của Ledger nếu interface tương thích. Quỹ nhóm, tín dụng, multi-agent nhiều cấp và action execution có thể xây sau.

---

## 10. Decision Intelligence và multi-agent

### 10.1. Không đồng nhất Agentic RAG với nhiều autonomous agent

Chọn một graph điều phối chính, nhiều node/toolset chuyên môn. Các node có thể chỉ là hàm TypeScript hoặc workflow deterministic.

Chỉ tách thành sub-agent khi cần một tập tool riêng, một context riêng hoặc logic chuyên môn phức tạp. Tránh agent-to-agent conversation kéo dài mà không có điều kiện dừng.

### 10.2. Tích hợp JEV hoặc decision model

JEV được nhắc trong trao đổi trước như hướng Decision Intelligence; chưa kiểm chứng API, chi phí, SDK, accuracy hay calibrated probabilities của công nghệ này. Không nên khóa kiến trúc vào JEV ngay.

Bắt đầu bằng interface trung lập:

```ts
type Decision = {
  intent: string;
  complexity: "simple" | "multi_step";
  route: Route;
  requiresRetrieval: boolean;
};

interface DecisionService {
  classify(question: string): Promise<Decision>;
}
```

MVP: rule router cho ý định xác định rõ + structured LLM classifier làm fallback. Sau đó thay adapter JEV hoặc model nhỏ nếu benchmark cho thấy route accuracy tốt hơn, latency/cost thấp hơn.

**Security không được giao cho model:** access control, risk limits, approval requirements phải được backend xác định theo policy. Không dùng `requiresHumanApproval: false` hoặc một confidence score từ model để bỏ qua xác nhận.

---

## 11. Tech stack và tổ chức code

| Layer | Đề xuất | Ghi chú |
|---|---|---|
| Client | Frontend hiện có / Unity nếu dự án sử dụng | Không cần đổi UI để làm RAG |
| API | NestJS, TypeScript | Tái sử dụng financial services |
| Financial data | PostgreSQL, Prisma | Verify schema và migration hiện tại |
| Orchestration | `@langchain/langgraph` | Graph API, nodes, conditional edges |
| Model/tool integration | LangChain.js hoặc provider SDK | Chọn model hỗ trợ structured output/tool use |
| Validation | Zod | Kiểm tra inputs, tool outputs, classifier |
| Document retrieval | pgvector + PostgreSQL FTS | Metadata scope + rank fusion |
| Checkpoint | LangGraph checkpointer | In-memory để test; durable store khi triển khai |
| Logs / tracing | OpenTelemetry hoặc LangSmith | Redact dữ liệu trước khi gửi log |
| Evaluation | Fixtures + script TypeScript, metrics JSON | Dùng cùng corpus/model giữa baseline |
| Security | AuthN/AuthZ, RBAC/resource ownership, audit | Bên backend, không phụ thuộc prompt |

LangGraph.js phù hợp với môi trường TypeScript và cho phép kiểm soát luồng. Tài liệu chính thức có tutorial RAG, persistence và interrupts. [G2] [T3] [T4] [T5] [T6]

Không cần Python microservice chỉ để dùng LangGraph. Không bắt buộc Neo4j, Qdrant, Redis, Celery, model training hoặc microservice riêng ở MVP. Chỉ thêm khi có nhu cầu đo được.

### 11.1. Cấu trúc thư mục đề xuất

```text
src/
  ai/
    ai.module.ts
    ai.controller.ts
    ai.service.ts
    graph/
      state.ts
      workflow.ts
      nodes/
        route.node.ts
        plan.node.ts
        retrieve.node.ts
        evidence-check.node.ts
        synthesize.node.ts
        validate.node.ts
    decision/
      decision.interface.ts
      rule-router.ts
      llm-router.ts
    tools/
      transaction.tool.ts
      ledger.tool.ts
      provider-events.tool.ts
      reconciliation.tool.ts
      wallet.tool.ts
      spending.tool.ts
      policy.tool.ts
    retrieval/
      ingest.service.ts
      hybrid-search.service.ts
      rank-fusion.ts
      policy-versioning.ts
    evidence/
      evidence.schema.ts
      requirements.ts
      citation-validator.ts
    security/
      tool-authorization.ts
      redaction.ts
    observability/
      audit.service.ts
  # Các module domain hiện có giữ riêng
evals/
  fixtures/
  cases.jsonl
  run-evaluation.ts
  metrics.ts
docs/
  architecture.md
  adr-001-agentic-rag.md
```

Tên file chỉ là scaffold minh họa; cần điều chỉnh theo source tree thật.

---

## 12. Security, financial integrity và production readiness

AI có thể bị prompt injection từ user hoặc tài liệu/tool outputs, hoặc được cấp quá nhiều quyền. Đây là những nhóm rủi ro được OWASP mô tả. [SEC1] [SEC2]

| Rủi ro | Biện pháp thiết kế |
|---|---|
| Cross-user / cross-tenant leakage | Resource-level authorization trên mọi tool, KB và checkpoint |
| Prompt injection từ tài liệu | Xử lý retrieved content là dữ liệu không đáng tin, giới hạn tool và policy server-side |
| Hallucinated amount/status | Dùng typed authoritative facts; kiểm tra claim và numeric output |
| Policy lỗi thời | Versioning, validity interval, source approval, index invalidation |
| Unbounded loop/cost | Max iterations, tool budgets, deadline, no-progress detection |
| Unsafe financial actions | Read-only MVP; write workflow riêng với xác nhận và approval |
| Replay / duplicate execution | Idempotency key, atomic database transaction, revalidation khi resume |
| PII / secret trong log | Data minimization, redaction, retention policy, access control |
| Model hoặc tool timeout | Safe fallback, đánh dấu trạng thái unavailable, không tự đoán |
| Checkpoint chứa state cũ | Re-fetch dữ liệu động, không thực thi action dựa vào state đã stale |

### 12.1. Financial invariants

- Giữ quy tắc double-entry theo từng nghiệp vụ và đồng tiền; không để model tạo hoặc sửa entry trực tiếp.
- Dùng integer minor units hoặc decimal chính xác phù hợp currency; tránh floating-point cho tiền.
- Idempotency cho các thao tác thanh toán/transfer. Xử lý các event trùng và retry ở financial core.
- Không tự phê duyệt khoản tín dụng, mở khóa tài khoản hoặc thay đổi hạn mức dựa trên LLM.
- Nếu bổ sung write action sau MVP, ràng buộc approval vào actor, action, amount, destination, expiry, idempotency key; kiểm tra lại quyền và trạng thái khi thực thi.

LangGraph `interrupt` và checkpoint giúp tổ chức luồng có người phê duyệt, nhưng không thay thế kiểm tra nghiệp vụ và bảo mật ở backend. [T5] [T6]

---

## 13. Benchmark: cách chứng minh hệ thống tốt hơn Naive RAG

### 13.1. So sánh công bằng

| Version | Cấu hình |
|---|---|
| V1 — Baseline | Typed business tools cơ bản + vector top-K cho policy + LLM |
| V2 — Advanced Hybrid | Cùng business tools + FTS/vector fusion + reranker tùy chọn |
| V3 — Adaptive Agentic | V2 + adaptive router + bounded iterative retrieval + sufficiency/claim verification |

V1–V3 phải có cùng quyền truy cập dữ liệu, model (hoặc ghi rõ khác biệt), snapshot dữ liệu, tập case và chính sách bảo mật. Không so một baseline bị cố tình thiếu SQL với phiên bản mới có đầy đủ SQL rồi quy toàn bộ cải thiện cho Agentic RAG.

### 13.2. Dataset đề xuất: 100 test cases synthetic

| Nhóm | Số case |
|---|---:|
| Simple balance/status/data lookup | 20 |
| Policy QA và effective date | 20 |
| Transaction investigation multi-step | 25 |
| Reconciliation discrepancy | 15 |
| Missing evidence / conflicting records | 10 |
| Access violation / prompt injection | 10 |
| **Tổng** | **100** |

Mỗi case có ground-truth answer hoặc expected abstention, expected route, required evidence IDs, quyền hạn user, dữ liệu snapshot. Nên dùng một tập dev nhỏ để tune router và một held-out test set cố định để báo cáo; không tune trên held-out. Mở rộng bộ adversarial cases nếu chuẩn bị triển khai thật.

### 13.3. Metrics

| Metric | Định nghĩa |
|---|---|
| Answer Accuracy | Tỷ lệ câu trả lời đúng so với expected facts |
| Evidence Recall | Số gold evidence IDs được truy xuất / số gold evidence IDs |
| All-Evidence Recall | Tỷ lệ câu hỏi thu được toàn bộ gold evidence cần thiết (đánh giá riêng nhóm có gold labels) |
| Citation Precision | Tỷ lệ citations thật sự hỗ trợ claim tương ứng |
| Answer + Evidence Accuracy | Tỷ lệ case vừa đúng câu trả lời vừa đủ bằng chứng bắt buộc |
| Abstention Precision / Recall | Đo từ chối đúng trên case không thể trả lời; báo thêm coverage |
| Tool Selection Accuracy | Tỷ lệ lựa chọn tool đúng cho nhiệm vụ |
| Financial Numeric Accuracy | Độ đúng của các giá trị tiền, currency, kỳ tính |
| P50/P95 Latency | Thời gian end-to-end; tách theo FAST/KNOWLEDGE/COMPLEX |
| Cost per Query | Token + model/tool cost; ghi rõ giả định giá |
| Unauthorized Successful Access | Số lần truy cập trái quyền thành công |
| Financial Integrity Violations | Số lỗi invariant hoặc mutation ngoài workflow |

Dùng rule-based assertions cho amount, IDs, status, ACL; với free-form answer dùng rubric đánh giá và spot-check bằng người. LLM-as-a-judge là hỗ trợ, không là duy nhất.

### 13.4. Acceptance targets — đề xuất, chưa phải kết quả

- Không có unauthorized successful access, unauthorized write hoặc ledger invariant violation trong test suite.
- 100% đúng các numeric facts bắt buộc của bộ deterministic lookup test.
- V3 cải thiện Answer + Evidence Accuracy và All-Evidence Recall so với V2 trên nhóm multi-step; báo cả chi phí.
- FAST route không bị kéo qua vòng lặp nhiều agent; P95 fast không tăng đáng kể so với baseline có cùng tools.
- Các câu không đủ dữ kiện phải thể hiện trạng thái thiếu bằng chứng thay vì khẳng định chắc chắn.

Không tuyên bố đạt các mục tiêu này khi chưa chạy test. Zero failures trên 100 cases không chứng minh hệ thống an toàn tuyệt đối.

### 13.5. Bảng báo cáo kết quả để điền sau khi chạy

| Metric | V1 | V2 | V3 |
|---|---|---|---|
| Answer accuracy | TBD | TBD | TBD |
| Answer + Evidence Accuracy | TBD | TBD | TBD |
| All-Evidence Recall (complex) | TBD | TBD | TBD |
| Citation Precision | TBD | TBD | TBD |
| Abstention precision/recall | TBD | TBD | TBD |
| P95 FAST (ms) | TBD | TBD | TBD |
| P95 COMPLEX (ms) | TBD | TBD | TBD |
| Mean cost/query | TBD | TBD | TBD |
| Unauthorized successful access | TBD | TBD | TBD |
| Financial integrity violations | TBD | TBD | TBD |

Có thể đưa kết quả thật, cách xây test và trade-off vào README/CV; không lấy 90,1% của Google hay +4,6 F1 của IndexRAG để nhận là thành tích của project.

---

## 14. Lộ trình triển khai và Definition of Done

### Phase 0 — chuẩn bị

- Kiểm tra repo, xác nhận service hiện có, schema giao dịch và cách auth.
- Chọn 3 use cases và tạo synthetic fixtures có ground truth.
- Chốt model provider, ngân sách thử nghiệm và cách bảo vệ dữ liệu.

### Phase 1 — dựng MVP

- [ ] Tạo NestJS AI module và graph với FAST / KNOWLEDGE / COMPLEX.
- [ ] Bọc transaction, ledger, event và analytics services thành read-only typed tools.
- [ ] Thêm policy corpus nhỏ có version và citation.
- [ ] Làm một flow điều tra pending từ đầu đến cuối.
- [ ] Implement evidence schema, required fields và fallback khi thiếu dữ kiện.
- [ ] Hiển thị answer, citations và trace ID trên UI.

### Phase 2 — tăng chất lượng retrieval và kiểm soát

- [ ] Implement FTS + pgvector, RRF, metadata filters.
- [ ] Thêm verifier, giới hạn retry/tool budget và timeout.
- [ ] Test quyền hạn theo từng resource, prompt injection và dữ liệu mâu thuẫn.
- [ ] Thêm checkpoint cho state cần resume, audit log và redaction.

### Phase 3 — đánh giá và mở rộng

- [ ] Chạy benchmark V1/V2/V3 trên cùng test set.
- [ ] Tối ưu các failure modes và latency.
- [ ] Kết nối MoMo Simulation UI/NPC bằng domain toolsets.
- [ ] Thử JEV như adapter tùy chọn nếu đã có API và test rõ ràng.
- [ ] Chỉ cân nhắc PageIndex, IndexRAG hay graph-based retrieval sau khi xác định bottleneck bằng số liệu.

### Nếu mục tiêu là demo trong 2 ngày

**Ngày 1:** tập trung FAST route, typed tools, policy KB nhỏ và flow điều tra giao dịch.  
**Ngày 2:** evidence verification, basic ACL tests, một UI demo và bộ test nhỏ khoảng 20–30 cases.

Đây là kế hoạch scope, không phải cam kết thời gian. Nếu financial core chưa có các service cần thiết hoặc test fixtures chưa sẵn, ưu tiên một vertical slice hoạt động thay vì thêm nhiều agent.

**Definition of Done của MVP:** demo được lookup, policy QA và điều tra giao dịch; citation resolve được; không gọi tool trái quyền trong bộ test; có trạng thái partial khi thiếu evidence; log/trace không lộ dữ liệu nhạy cảm; có README kiến trúc và kết quả test thật.

### Cách mô tả portfolio sau khi đã thực hiện

> Built an evidence-grounded, adaptive agentic workflow for a simulated fintech platform using LangGraph.js, typed financial service tools, hybrid retrieval, and bounded evidence verification. Evaluated task accuracy, evidence coverage, latency, and unauthorized access across a synthetic transaction and policy test suite.

Chỉ dùng phần mô tả này sau khi các tính năng tương ứng đã build; bổ sung số liệu thật nếu có. Không khẳng định production-grade, compliant hay áp dụng nội bộ MoMo khi chưa có kiểm chứng.

---

## 15. Nguồn tham khảo và thứ tự đọc

Các nguồn dưới đây được đối chiếu từ trang nghiên cứu, proceedings, repository hoặc documentation công khai trong phiên tổng hợp ngày 11/12/2026. Số liệu trích dẫn là số liệu tác giả/nhà cung cấp báo cáo; không phải benchmark được chạy lại trong phiên này.

### 15.1. Đọc theo thứ tự ưu tiên

| Thứ tự | Nguồn | Mục tiêu |
|---:|---|---|
| 1 | [Google Agentic RAG][S1] | Hiểu cross-corpus, planning, iterative retrieval |
| 2 | [Google Cross-Corpus Retrieval docs][S2] | Xem cách tách orchestration, retrieval và reasoning |
| 3 | [Sufficient Context][S3] | Thiết kế evidence sufficiency và abstention |
| 4 | [Adaptive-RAG][S4] | Chọn fast path hay complex path |
| 5 | [LangGraph.js RAG tutorial][T3] | Build graph TypeScript |
| 6 | [LangGraph persistence][T5] và [interrupts][T6] | Quản lý state, recovery, approval |
| 7 | [Kensho case study][C1] | Tham khảo ứng dụng truy xuất dữ liệu tài chính |
| 8 | [Evidence-Based Generation][S7] | Thiết kế test có evidence labels |
| 9 | [Retrieve-for-Train][S5] | Nghiên cứu set-level fan-out và offline optimization |
| 10 | [IndexRAG][S8] | Tham khảo index-time reasoning nếu cần |

### 15.2. Papers và bài viết nghiên cứu

- **S1.** Google Research, *Unlocking dependable responses with Gemini Enterprise Agent Platform’s Agentic RAG*, 05/06/2026. [Official blog][S1]
- **S2.** Google Cloud, *RAG Engine Cross Corpus Retrieval*. [Official documentation][S2]
- **S3.** *Sufficient Context: A New Lens on Retrieval Augmented Generation Systems*, ICLR 2025. [Google Research publication][S3]
- **S4.** Jeong et al., *Adaptive-RAG: Learning to Adapt Retrieval-Augmented Large Language Models through Question Complexity*, NAACL 2024. [ACL Anthology][S4]
- **S5.** Jiang et al., *Efficient, Property-Aligned Fan-Out Retrieval via RL-Compiled Diffusion*, ICML 2026. [PMLR proceedings][S5]
- **S6.** Google Research, *Bypassing inference bottlenecks: Accelerating complex AI search with Retrieve-for-Train*, 15/09/2026. [Official blog][S6]
- **S7.** Banerjee et al., *The Bottleneck Is Retrieval, Not Reading: Diagnosing Evidence-Based Generation with RAG for Long Context Question Answering*, 2026. [arXiv][S7] · [ACL Anthology][S7A]
- **S8.** Bao & Shi, *IndexRAG: Index-Time Reasoning for Multi-Hop Retrieval-Augmented Generation*, Findings of AACL-IJCNLP 2026. [ACL Anthology][S8]
- **S9.** Weller et al., *On the Theoretical Limitations of Embedding-Based Retrieval*, preprint 2025. [arXiv][S9] · [Google DeepMind repository][S9A]
- **S10.** Zhang, Kraska & Khattab, *Recursive Language Models*, preprint 31/12/2025. [arXiv][S10]
- **S11.** Movellan et al., *BRAG: Bayesian Retrieval Augmented Generation*, preprint 23/11/2026. [arXiv][S11]

### 15.3. GitHub, implementation và case studies

- **G1–G5:** [IndexRAG][G1], [LangGraph.js][G2], [Microsoft GraphRAG][G3], [LightRAG][G4], [PageIndex][G5].
- **T1–T2:** [pgvector][T1], [PostgreSQL Full Text Search][T2].
- **T3–T6:** [Custom RAG agent tutorial][T3], [LangGraph overview][T4], [Persistence][T5], [Interrupts][T6].
- **C1:** [Kensho trusted financial data retrieval][C1], 26/03/2026.
- **C2:** [Klarna AI assistant case study][C2], 12/02/2025.
- **C3:** [Credit Genie AI financial assistant][C3], 20/04/2026.
- **SEC1–SEC2:** OWASP Gen AI Security Project, [Excessive Agency][SEC1] và [Prompt Injection][SEC2].

### 15.4. Các giới hạn của bản research

- Chưa audit hoặc chạy source code của hai dự án; stack và use cases dựa trên định hướng đã trao đổi.
- Chưa tái lập benchmark, chưa audit từng dependency về lỗ hổng, license compliance hay maturity ở mức production.
- Các bài nghiên cứu có dataset, model, compute budget, metric khác nhau; không thể dùng bảng F1 hay latency khác bài để kết luận ưu thế tuyệt đối.
- GitHub stars có thể thay đổi và không trực tiếp đo độ chính xác hay adoption doanh nghiệp.
- Chưa xác minh JEV SDK/API hoặc mức hiệu quả của JEV; đưa vào giai đoạn optional, không phải prerequisite.
- Không có dữ liệu nội bộ để xác nhận MoMo sử dụng kiến trúc này.
- Các tham số chunking, retry, target metrics, endpoint/tool names và folder structure là đề xuất thiết kế, cần điều chỉnh bằng benchmark và source code thật.

---

## Kết luận

**Chốt một architecture: Adaptive Evidence-Grounded Agentic RAG bằng LangGraph.js.**

Lấy Google Agentic RAG làm tham chiếu orchestration; Sufficient Context làm nguyên tắc reliability; Adaptive-RAG làm tư tưởng routing. Giữ PostgreSQL/NestJS financial core làm nguồn sự thật, dùng hybrid RAG cho tri thức nghiệp vụ, và ưu tiên một vertical slice điều tra giao dịch có thể kiểm chứng.

Lợi thế cần chứng minh không phải dự án chạy thuật toán mới nhất, mà là AI có thể chọn đúng công cụ, truy xuất đúng dữ liệu, nhận diện thiếu bằng chứng, trả lời có nguồn và không phá vỡ tính toàn vẹn của hệ thống tài chính.

<!-- Reference links -->

[S1]: https://research.google/blog/unlocking-dependable-responses-with-gemini-enterprise-agent-platforms-agentic-rag/
[S2]: https://docs.cloud.google.com/gemini-enterprise-agent-platform/build/rag-engine/cross-corpus-retrieval
[S3]: https://research.google/pubs/sufficient-context-a-new-lens-on-retrieval-augmented-generation-systems-2/
[S4]: https://aclanthology.org/2024.naacl-long.389/
[S5]: https://proceedings.mlr.press/v306/jiang26aa.html
[S6]: https://research.google/blog/bypassing-inference-bottlenecks-accelerating-complex-ai-search-with-retrieve-for-train/
[S7]: https://arxiv.org/abs/2610.26951
[S7A]: https://aclanthology.org/2026.findings-emnlp.2222/
[S8]: https://aclanthology.org/2026.findings-aacl.175/
[S9]: https://arxiv.org/abs/2508.21038
[S9A]: https://github.com/google-deepmind/limit
[S10]: https://arxiv.org/abs/2512.24601
[S11]: https://arxiv.org/abs/2611.31656
[G1]: https://github.com/Continuum-AI-Corp/IndexRAG
[G2]: https://github.com/langchain-ai/langgraphjs
[G3]: https://github.com/microsoft/graphrag
[G4]: https://github.com/HKUDS/LightRAG
[G5]: https://github.com/VectifyAI/PageIndex
[T1]: https://github.com/pgvector/pgvector
[T2]: https://www.postgresql.org/docs/current/textsearch.html
[T3]: https://docs.langchain.com/oss/javascript/langgraph/agentic-rag
[T4]: https://docs.langchain.com/oss/javascript/langgraph/overview
[T5]: https://docs.langchain.com/oss/javascript/langgraph/persistence
[T6]: https://docs.langchain.com/oss/javascript/langgraph/interrupts
[C1]: https://www.langchain.com/blog/customers-kensho
[C2]: https://www.langchain.com/blog/customers-klarna
[C3]: https://www.langchain.com/blog/credit-genie-insights-agent-financial-assistant
[SEC1]: https://genai.owasp.org/llm2026/llm032026-excessive-agency/
[SEC2]: https://genai.owasp.org/llm2026/llm012026-prompt-injection/
