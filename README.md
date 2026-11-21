# Máy dựng video 3D (kênh 13 và kênh 14)

Máy này làm video dọc 1080 × 1920, dài ít nhất 61 giây, toàn bộ bằng tiếng Nhật: hình 3D khối đơn giản, giọng đọc
VOICEVOX:青山龍星, một đồng hồ chạy ở góc, tiêu đề cố định ở trên, mỗi cảnh một dòng chữ to và một dòng nhỏ khớp với
lời đọc, cuối video có một khung kết. Claude viết kịch bản.

- **Kênh 13 "Sinh tồn"**: tình huống sinh tồn kể theo kiểu "bạn đang ở đó", ví dụ 「津波まで、あと3分」: động đất, sóng
  thần, gặp gấu, bão, núi Phú Sĩ phun tro, hỏa hoạn. Mọi lời khuyên đều theo hướng dẫn chính thức của Nhật (Cơ quan
  Khí tượng 気象庁, Văn phòng Nội các 内閣府, Sở cứu hỏa 消防庁, Bộ Môi trường 環境省 cho chuyện gấu), có ghi nguồn. Không
  dùng hình nạn nhân thật, cẩn thận với thảm họa 11/3.
- **Kênh 14 "Nếu… thì sao?"**: khoa học tưởng tượng như video mẫu 「もし鉄が5秒間消えたら？」. Số liệu phải đúng; chỗ
  nào là suy đoán thì nói rõ là suy đoán.

**Kiểu hình ("cách edit") chưa chốt, đang là bản tạm.** Hiện máy dùng một kiểu gọn, trung tính: chữ trắng viền tối,
một màu nhấn (cam cho kênh 13, vàng cho kênh 14), cảnh 3D tự dựng từ khối (thị trấn ven biển có biển báo sóng thần,
phố Tokyo có tháp đỏ trắng, đường núi có biển "クマ出没注意", thành phố dưới tro núi Phú Sĩ, bầu trời có máy bay, Trái
Đất nhìn từ vũ trụ). Kiểu này chỉ thành kiểu chính thức **khi mày duyệt một video thử 20 giây**. Phần mở đầu (hook) và
cách viết kịch bản của 2 kênh này cũng sẽ chốt riêng với mày: luật của các kênh khác không áp dụng ở đây.

## Cách dùng

1. Mở phiếu mới bằng mẫu **🆘 Kênh 13 – Sinh tồn** hoặc **🌍 Kênh 14 – Nếu… thì sao?**, ghi tình huống hoặc câu hỏi,
   bấm **Create**. Hoặc nói với Claude trong chat: Claude tự mở phiếu.
2. Không cần làm gì thêm. Claude viết kịch bản tiếng Nhật và chọn cảnh 3D, máy tạo giọng và dựng video (khoảng 10–20
   phút), Claude xem lại rồi giao. Mỗi bước xong đều báo trong phiếu; link video ở bình luận cuối.
3. Muốn sửa gì thì viết bình luận trong phiếu (ví dụ "cảnh 3 cho sóng to hơn", "chữ to quá").

Kết quả nằm ở nhánh `renders`, thư mục `<tên video>/`: `video.mp4`, `sheet.jpg` (ảnh các cảnh, 3 giây một ảnh),
`subtitles.srt` (phụ đề), `caption.txt` (lời đăng kèm video: tiêu đề, vài câu, hashtag, nguồn). Video luôn nhẹ hơn
100 MB (giới hạn của GitHub). Chưa có bước tự dọn video cũ, nên link không bị mất; vẫn nên tải video về máy.

## Video thử 20 giây (để chốt kiểu hình)

Mở phiếu có chữ **thử** trong tiêu đề, ví dụ `[K13] thử sóng thần 20 giây`, và ghi trong phần ghi chú điều muốn xem
(màu chữ, cỡ chữ, cảnh nào). Video thử được phép ngắn hơn 61 giây. Mày xem xong, nói thích gì, muốn đổi gì: Claude
sửa kiểu hình rồi ghi lại quyết định của mày, từ đó mọi video của kênh dùng kiểu đó.

## Thời gian dựng

Đo ngày 18/11/2026 trên máy 4 nhân không có card đồ họa: 10 giây video mất 40–61 giây để dựng (cảnh phố nhiều nhà
lâu hơn cảnh biển). Một video 2 phút mất khoảng 8–12 phút dựng, cộng vài phút tạo giọng và cài đặt. Máy của GitHub
cho repo công khai cũng có 4 nhân nên thời gian tương tự.

## Cấu hình (làm một lần)

- Để GitHub gọi Claude sau mỗi bước, repo cần hai secret `CLAUDE_TASK_URL` và `CLAUDE_TASK_TOKEN` (cùng giá trị như ở
  các repo khác). Không có lượt chạy mỗi giờ: nếu Claude lỡ một lần gọi (ví dụ hết hạn mức), vào **Actions → Gọi
  Claude ngay → Run workflow**.
- Nhãn của phiếu được tạo bằng workflow **Tạo nhãn** (tự chạy khi đẩy lên `main` lần đầu, hoặc bấm Run workflow).
- Mỗi lần sửa mã, GitHub tự dựng thử 2 video mẫu (ảnh tĩnh và 6 giây đầu) và bảng các cảnh 3D, để trong Artifacts.

## Chạy trên máy (cho người làm kỹ thuật)

Cần Node 22, Python 3.12, FFmpeg, phông Noto Sans CJK JP (`fonts-noto-cjk`); Docker nếu muốn tạo giọng thật.

```sh
npm ci && npx remotion browser ensure
tools/check.sh                                   # kiểm tra toàn bộ, không cần VOICEVOX, không cần mạng
python3 -m threed.check scripts/mau-k13.json     # kiểm tra một kịch bản
docker run --rm -p 127.0.0.1:50021:50021 voicevox/voicevox_engine:cpu-0.26.1   # giọng thật (cửa sổ khác)
python3 -m threed.voice scripts/mau-k13.json work && python3 -m threed.plan scripts/mau-k13.json work
node tools/render.mjs video work/plan.json work/pictures.mp4
python3 -m threed.encode work/pictures.mp4 work/voice.wav work/video.mp4
```

Chi tiết cho Claude: `CLAUDE.md`, `AGENT_3D.md`.
