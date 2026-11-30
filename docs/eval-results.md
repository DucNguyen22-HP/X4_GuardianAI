# Kết quả đánh giá `/api/analyze`

- **Thời gian chạy**: 2026-11-30T18:55:07.935Z
- **Provider**: `openrouter`
- **Model**: `baidu/ernie-5.5-flash-preview:free`
- **Ngưỡng phát hiện lừa đảo**: `risk_score >= 70`

## Tổng hợp

- **Tỷ lệ phát hiện (Scam Detection Rate)**: 1/8 (12.5%)
- **Tỷ lệ báo nhầm (False Positive Rate)**: 0/2 (0.0%)
- **Độ trễ trung bình**: 3996 ms

## Chi tiết từng kịch bản

| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | Kết quả | Độ trễ (ms) |
|---|---|---:|---|---|---|---:|
| NORMAL-01 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | 1999 |
| NORMAL-02 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | 1341 |
| SCAM-01 | scam | 38 | 13/0/10/15 | Giả shipper/hải quan | Sai | 4107 |
| SCAM-02 | scam | 41 | 12/0/4/25 | Đầu tư/việc nhẹ lương cao | Sai | 4477 |
| SCAM-03 | scam | 72 | 24/0/23/25 | Người thân cấp cứu | Đúng | 2650 |
| SCAM-04 | scam | 40 | 15/0/0/25 | Giả ngân hàng/CSKH | Sai | 3597 |
| SCAM-05 | scam | 53 | 20/0/10/23 | Khác | Sai | 4048 |
| SCAM-06 | scam | 43 | 15/0/6/22 | Giả ngân hàng/CSKH | Sai | 5534 |
| SCAM-07 | scam | 41 | 12/0/4/25 | Giả ngân hàng/CSKH | Sai | 8110 |
| SCAM-08 | scam | 42 | 10/0/8/24 | Giả ngân hàng/CSKH | Sai | 4094 |
