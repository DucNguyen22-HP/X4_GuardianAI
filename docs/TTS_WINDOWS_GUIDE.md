# Guardian AI – Hướng dẫn tạo audio TTS trên Windows

## Bạn cần chuẩn bị

- Windows 10/11.
- Python 3.10 trở lên và lệnh `py` hoạt động trong PowerShell.
- Kết nối Internet để Edge TTS tạo giọng đọc.
- Không cần OpenAI API key, Groq API key hoặc Supabase.

## Bước 1 – Mở đúng repository

Mở PowerShell tại thư mục gốc `X4_GuardianAI`, nơi có `package.json`.

```powershell
cd C:\Users\05092025\Desktop\X4_GuardianAI
```

## Bước 2 – Cài thư viện TTS

```powershell
py -m pip install -r requirements-tts.txt
```

Nếu Windows không nhận lệnh `py`, thử:

```powershell
python -m pip install -r requirements-tts.txt
```

## Bước 3 – Kiểm tra dataset

```powershell
py scripts/validate_scenarios.py
```

Kết quả mong đợi: 10 file hợp lệ, gồm 8 scam và 2 normal.

## Bước 4 – Tạo một file trước để nghe thử

```powershell
py scripts/generate_tts.py --id SCAM-01
```

File được tạo tại:

```text
data/audio/SCAM-01.mp3
```

Mở file MP3 bằng Windows Media Player hoặc VLC. Kiểm tra phát âm, ngắt câu, tên riêng giả lập và độ tự nhiên. Nếu ổn, tiếp tục.

## Bước 5 – Tạo toàn bộ 10 file

```powershell
py scripts/generate_tts.py --all
```

Script dùng giọng được khai báo trong từng JSON. Bộ dữ liệu hiện sử dụng hai giọng tiếng Việt gợi ý:

- `vi-VN-NamMinhNeural`
- `vi-VN-HoaiMyNeural`

Có thể thử giọng khác bằng cách ghi đè cho một lần chạy:

```powershell
py scripts/generate_tts.py --id SCAM-01 --voice vi-VN-HoaiMyNeural --rate=-5%
```

## Bước 6 – Tạo lại một file đã có

Mặc định script không ghi đè file MP3 hiện có. Để tạo lại:

```powershell
py scripts/generate_tts.py --id SCAM-01 --overwrite
```

Hoặc tạo lại toàn bộ:

```powershell
py scripts/generate_tts.py --all --overwrite
```

## Bước 7 – Kiểm tra kết quả

```powershell
Get-ChildItem .\data\audio\*.mp3 | Select-Object Name, Length
```

Nên nghe thử tối thiểu một file scam và một file normal. Đừng chỉ kiểm tra file tồn tại; cần nghe xem có bị cắt câu hoặc phát âm bất thường không.

## Lỗi thường gặp

- `No module named edge_tts`: chạy lại lệnh cài requirements.
- Lỗi kết nối: kiểm tra Internet, proxy/firewall rồi thử lại.
- Voice không tồn tại: thử một trong hai voice ghi trong JSON.
- File đã tồn tại: dùng `--overwrite` nếu muốn tạo lại.
- Một file thất bại: chạy lại riêng ID đó, không cần tạo lại tất cả.

## Bàn giao cho Backend A

Gửi thư mục `data/scenarios/` và `data/audio/` cho A. Nói rõ audio được tổng hợp từ `spoken_script` bằng Edge TTS; đây là dữ liệu giả lập để kiểm tra pipeline STT, không phải bản ghi cuộc gọi thật.
