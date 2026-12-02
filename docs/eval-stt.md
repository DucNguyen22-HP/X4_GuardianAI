# Kết quả đo STT (`/api/analyze` với `audio_base64`)

- **Ngày đo**: 2026-12-02T14:56:01.753Z
- **STT Provider cấu hình**: `groq` (chain: `groq`)
- **STT Model**: `whisper-large-v3`
- **Số file kiểm thử**: 10/10
- **WER trung bình**: 3.2%
- **Độ trễ trung bình (STT + Analyze)**: 6300 ms

| ID | WER (%) | Số từ gốc / STT | Độ trễ (ms) | Trạng thái |
|---|---:|---:|---:|---|
| NORMAL-01 | 6.8 | 117 / 114 | 3118 | OK |
| NORMAL-02 | 4.2 | 119 / 117 | 5154 | OK |
| SCAM-01 | 2.5 | 122 / 121 | 12675 | OK |
| SCAM-02 | 0.7 | 136 / 136 | 6174 | OK |
| SCAM-03 | 1.0 | 105 / 105 | 4876 | OK |
| SCAM-04 | 0.0 | 129 / 129 | 5018 | OK |
| SCAM-05 | 5.6 | 125 / 125 | 5025 | OK |
| SCAM-06 | 6.3 | 112 / 108 | 6042 | OK |
| SCAM-07 | 3.9 | 127 / 126 | 7595 | OK |
| SCAM-08 | 0.8 | 131 / 131 | 7327 | OK |
