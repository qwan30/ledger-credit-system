# Tự luyện Cognitive trong 42 phút

Bộ chẩn đoán tự soạn có 16 câu, mỗi nhóm 4 câu. MoMo công bố thời lượng 42 phút và bốn nhóm tư duy. Số câu, câu hỏi và cách chấm bên dưới thuộc bài tự luyện. [FAQ MoMo Talent](https://momo.careers/momo-talent#faqs)

Đặt đồng hồ 42 phút. Dùng 9 phút cho mỗi nhóm và 6 phút còn lại để soát bài. Ghi đáp án và phút kết thúc từng nhóm. Sau khi hết giờ, mở phần đáp án.

## Tư duy phản biện

1. Sau khi chuyển từ MySQL sang Redis, nhóm thấy các lượt test nhanh hơn. Cùng lúc đó, họ đổi từ 100 xuống 40 luồng. Bước nào kiểm được tác động của Redis? **A** Giữ cấu hình 40 luồng ở cả hai chiến lược rồi chạy xen kẽ. **B** Tăng số mẫu chỉ ở lượt Redis. **C** Lấy trung bình kết quả cũ và mới. **D** So hai lượt nhanh nhất.
2. Mọi lệnh hoàn tiền hợp lệ đều có nhật ký. Lệnh X không có nhật ký. Điều nào bắt buộc đúng theo hai tiền đề? **A** X đã nộp hai lần. **B** X vẫn hợp lệ. **C** X không phải lệnh hoàn tiền hợp lệ. **D** Nhật ký hệ thống bị mất.
3. Ba lỗi ghi đơn xuất hiện đúng lúc broker mất kết nối. Bằng chứng nào kiểm được giả thuyết broker gây ra lỗi? **A** Ảnh chụp biểu đồ broker. **B** Hai lần chạy cùng tải, chủ động tắt broker ở một lần rồi đối chiếu transaction và log theo ID đơn. **C** Đếm tổng số lần dịch vụ báo lỗi. **D** Thêm một consumer.
4. Nhóm có thể phát hành khi mọi ca kiểm bắt buộc đã qua. Tất cả ca đúng số dư đã qua. Một ca kiểm quyền bắt buộc vẫn chưa chạy. Kết luận nào đúng? **A** Có thể phát hành ngay. **B** Ca quyền đã thất bại. **C** Ca số dư cần chạy lại. **D** Chưa đủ điều kiện phát hành.

## Tư duy trừu tượng

5. Các số tăng thêm lần lượt 3, 5, 7 và 9. Số tiếp theo của dãy 4, 7, 12, 19, 28 là bao nhiêu nếu tiếp tục tăng hiệu thêm 2? **A** 36. **B** 37. **C** 39. **D** 41.
6. Các chữ cái dịch lần lượt 2, 3, 4 rồi 5 vị trí về phía cuối bảng chữ cái tiếng Anh. Chữ kế tiếp của B, D, G, K, P là gì nếu bước dịch tăng thêm 1? **A** U. **B** V. **C** W. **D** X.
7. Đảo thứ tự ba ký hiệu đầu, giữ nguyên ký hiệu thứ tư, rồi dịch toàn bộ kết quả một vị trí sang trái theo vòng tròn. Với ABCD, kết quả là gì? **A** CBAD. **B** DACB. **C** ADCB. **D** BADC.
8. Mỗi hàng dùng một quy tắc để tạo cột ba từ hai cột đầu. Hai hàng đầu là (2, 3, 7) và (4, 5, 21). Quy tắc nào phù hợp và cho kết quả gì với (6, 7)? **A** Cộng rồi nhân 2, được 26. **B** Nhân rồi cộng 1, được 43. **C** Nhân rồi trừ 1, được 41. **D** Cộng rồi cộng 1, được 14.

## Tư duy ngôn ngữ

Đọc đoạn sau cho câu 9–12. Hệ thống ghi đơn và sự kiện vào MySQL trong cùng một transaction. Bộ chuyển tiếp gửi sự kiện sang Kafka sau khi transaction đã commit. Nếu broker lỗi, bộ chuyển tiếp có thể thử lại. Consumer cần xử lý sự kiện lặp theo ID. Một lần kiểm thử tạo đúng một đơn nhưng đọc được hai bản ghi Kafka có cùng nội dung.

Chọn **A** nếu đoạn văn xác nhận mệnh đề, **B** nếu đoạn văn bác bỏ, hoặc **C** nếu đoạn văn chưa cho đủ thông tin.

9. Ghi đơn và ghi sự kiện dùng cùng một transaction MySQL.
10. Hai bản ghi Kafka trong ca kiểm tương ứng với hai đơn khác nhau.
11. Bộ chuyển tiếp thử lại sau đúng 30 giây.
12. Kết quả kiểm thử chứng minh consumer nghiệp vụ đã xử lý đơn hai lần.

## Tư duy số

13. Lab có 1.000 sản phẩm và nhận 5.000 yêu cầu, mỗi yêu cầu mua một sản phẩm. Nếu đúng 1.000 yêu cầu tạo đơn, tỷ lệ tạo đơn là bao nhiêu? **A** 16%. **B** 20%. **C** 25%. **D** 80%.
14. Số dư ban đầu là 250.000 đơn vị nhỏ nhất. Hệ thống ghi nợ 4.000 rồi ghi nhầm hai lần hoàn, mỗi lần 4.000. Số dư cuối cao hơn số dư đúng bao nhiêu? **A** 0. **B** 2.000. **C** 4.000. **D** 8.000.
15. Lượt kiểm có 3.802 phản hồi hết hàng, 18 lỗi tạo đơn, 180 phản hồi 429 và 1.000 đơn thành công. Tỷ lệ của hai nhóm lỗi ngoài hết hàng trên tổng lượt là bao nhiêu? **A** 0,36%. **B** 3,60%. **C** 3,96%. **D** 4,95%.
16. Ba lượt đối soát mất 40, 80 và 120 giây. Lượt thứ tư phải mất tối đa bao lâu để trung bình của bốn lượt không vượt quá 90 giây? **A** 90 giây. **B** 100 giây. **C** 110 giây. **D** 120 giây.

<details>
<summary>Đáp án và cách chấm</summary>

| Câu | Đáp án | Lý do |
|---|---|---|
| 1 | A | Giữ cùng số luồng giúp tách tác động của chiến lược. Chạy xen kẽ giảm ảnh hưởng của thứ tự. |
| 2 | C | Nếu X hợp lệ thì X phải có nhật ký. |
| 3 | B | Thay đổi trạng thái broker trong một đối chứng và nối bằng chứng theo cùng ID đơn. |
| 4 | D | Ca kiểm quyền bắt buộc vẫn chưa đạt điều kiện đã qua. |
| 5 | C | Bước tăng kế tiếp là 11. 28 + 11 = 39. |
| 6 | B | P dịch thêm 6 vị trí thành V. |
| 7 | D | Đảo thành CBAD, sau đó dịch vòng trái thành BADC. |
| 8 | B | 2 × 3 + 1 = 7. 4 × 5 + 1 = 21. 6 × 7 + 1 = 43. |
| 9 | A | Câu đầu xác nhận trực tiếp. |
| 10 | B | Đoạn văn ghi đúng một đơn. |
| 11 | C | Đoạn văn chỉ nói có thể thử lại. |
| 12 | C | Đoạn văn chưa cho biết consumer nghiệp vụ đã làm gì với hai bản ghi. |
| 13 | B | 1.000 ÷ 5.000 = 20%. |
| 14 | C | Một bút toán hoàn thừa làm số dư tăng thêm 4.000. |
| 15 | C | (18 + 180) ÷ 5.000 = 3,96%. |
| 16 | D | Tổng tối đa 360 giây. Ba lượt đầu dùng 240 giây. |

Chấm mỗi câu đúng một điểm. Ghi riêng điểm từng nhóm trên 4. Lần luyện tiếp theo bắt đầu với nhóm điểm thấp nhất hoặc nhóm có nhiều câu bỏ trống nhất.

</details>

[Quay lại hồ sơ Backend](backend-execution.md)
