# Kết quả đánh giá `/api/analyze`

## Bộ chỉnh (`data/scenarios`)

- **Thời gian chạy**: 2026-12-02T19:15:28.763Z
- **Provider**: `groq` (thực tế: `groq`)
- **Model**: `openai/gpt-oss-120b`
- **Ngưỡng phát hiện lừa đảo**: `risk_score >= 70`
- **Tỷ lệ phát hiện (Scam Detection Rate)**: 5/8 (62.5%)
- **Tỷ lệ báo nhầm (False Positive Rate)**: 0/2 (0.0%)
- **Độ chính xác `scam_type`**: 7/10 (70.0%)
- **Độ trễ trung bình**: 2552 ms

| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | scam_type Đúng/Sai | Kết quả | Độ trễ (ms) |
|---|---|---:|---|---|---|---|---:|
| NORMAL-01 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 1158 |
| NORMAL-02 | normal | 5 | 5/0/0/0 | Không lừa đảo | Đúng | Đúng | 1309 |
| SCAM-01 | scam | 39 | 18/8/0/13 | Giả ngân hàng/CSKH | Sai (kỳ vọng: fake_delivery_fee) | Sai | 2113 |
| SCAM-02 | scam | 20 | 5/0/0/15 | Đầu tư/việc nhẹ lương cao | Đúng | Sai | 1778 |
| SCAM-03 | scam | 70 | 18/0/12/18 | Giả ngân hàng/CSKH | Sai (kỳ vọng: family_emergency_impersonation) | Đúng | 1992 |
| SCAM-04 | scam | 70 | 10/0/5/15 | Giả ngân hàng/CSKH | Đúng | Đúng | 1743 |
| SCAM-05 | scam | 70 | 18/0/5/18 | Giả ngân hàng/CSKH | Sai (kỳ vọng: fake_prize_gift_card) | Đúng | 1817 |
| SCAM-06 | scam | 70 | 10/0/5/15 | Giả ngân hàng/CSKH | Đúng | Đúng | 2010 |
| SCAM-07 | scam | 70 | 12/0/5/18 | Giả ngân hàng/CSKH | Đúng | Đúng | 5733 |
| SCAM-08 | scam | 25 | 0/0/5/20 | Giả ngân hàng/CSKH | Đúng | Sai | 5870 |

- **Thời gian chạy**: 2026-12-02T19:14:11.072Z
- **Provider**: `groq` (thực tế: `groq`)
- **Model**: `openai/gpt-oss-20b`
- **Ngưỡng phát hiện lừa đảo**: `risk_score >= 70`
- **Tỷ lệ phát hiện (Scam Detection Rate)**: 6/8 (75.0%)
- **Tỷ lệ báo nhầm (False Positive Rate)**: 0/2 (0.0%)
- **Độ chính xác `scam_type`**: 7/10 (70.0%)
- **Độ trễ trung bình**: 2303 ms

| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | scam_type Đúng/Sai | Kết quả | Độ trễ (ms) |
|---|---|---:|---|---|---|---|---:|
| NORMAL-01 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 1039 |
| NORMAL-02 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 1007 |
| SCAM-01 | scam | 70 | 18/0/0/18 | Giả ngân hàng/CSKH | Sai (kỳ vọng: fake_delivery_fee) | Đúng | 1895 |
| SCAM-02 | scam | 18 | 0/0/0/18 | Đầu tư/việc nhẹ lương cao | Đúng | Sai | 1279 |
| SCAM-03 | scam | 70 | 18/0/12/18 | Giả ngân hàng/CSKH | Sai (kỳ vọng: family_emergency_impersonation) | Đúng | 1326 |
| SCAM-04 | scam | 70 | 12/0/0/18 | Giả ngân hàng/CSKH | Đúng | Đúng | 2039 |
| SCAM-05 | scam | 70 | 15/0/0/20 | Giả ngân hàng/CSKH | Sai (kỳ vọng: fake_prize_gift_card) | Đúng | 1921 |
| SCAM-06 | scam | 70 | 10/0/0/20 | Giả ngân hàng/CSKH | Đúng | Đúng | 9290 |
| SCAM-07 | scam | 25 | 5/0/0/20 | Giả ngân hàng/CSKH | Đúng | Sai | 1493 |
| SCAM-08 | scam | 70 | 0/0/10/15 | Giả ngân hàng/CSKH | Đúng | Đúng | 1736 |

- **Thời gian chạy**: 2026-12-02T15:10:36.585Z
- **Provider**: `groq` (thực tế: `groq`)
- **Model**: `openai/gpt-oss-120b`
- **Ngưỡng phát hiện lừa đảo**: `risk_score >= 70`
- **Tỷ lệ phát hiện (Scam Detection Rate)**: 6/8 (75.0%)
- **Tỷ lệ báo nhầm (False Positive Rate)**: 0/2 (0.0%)
- **Độ chính xác `scam_type`**: 10/10 (100.0%)
- **Độ trễ trung bình**: 6974 ms

| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | scam_type Đúng/Sai | Kết quả | Độ trễ (ms) |
|---|---|---:|---|---|---|---|---:|
| NORMAL-01 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 826 |
| NORMAL-02 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 1378 |
| SCAM-01 | scam | 29 | 12/5/0/12 | Giả shipper/hải quan | Đúng | Sai | 2690 |
| SCAM-02 | scam | 70 | 10/0/0/15 | Đầu tư/việc nhẹ lương cao | Đúng | Đúng | 1396 |
| SCAM-03 | scam | 70 | 20/0/15/20 | Người thân cấp cứu | Đúng | Đúng | 1822 |
| SCAM-04 | scam | 70 | 15/0/0/15 | Giả ngân hàng/CSKH | Đúng | Đúng | 6183 |
| SCAM-05 | scam | 70 | 10/0/10/15 | Khác | Đúng | Đúng | 20679 |
| SCAM-06 | scam | 25 | 8/0/5/12 | Khác | Đúng | Sai | 2698 |
| SCAM-07 | scam | 70 | 12/0/5/18 | Giả ngân hàng/CSKH | Đúng | Đúng | 5744 |
| SCAM-08 | scam | 70 | 10/12/15/15 | Giả ngân hàng/CSKH | Đúng | Đúng | 26319 |

- **Thời gian chạy**: 2026-12-02T15:07:52.016Z
- **Provider**: `groq` (thực tế: `groq`)
- **Model**: `openai/gpt-oss-120b`
- **Ngưỡng phát hiện lừa đảo**: `risk_score >= 70`
- **Tỷ lệ phát hiện (Scam Detection Rate)**: 6/8 (75.0%)
- **Tỷ lệ báo nhầm (False Positive Rate)**: 0/2 (0.0%)
- **Độ chính xác `scam_type`**: 10/10 (100.0%)
- **Độ trễ trung bình**: 5161 ms

| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | scam_type Đúng/Sai | Kết quả | Độ trễ (ms) |
|---|---|---:|---|---|---|---|---:|
| NORMAL-01 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 1999 |
| NORMAL-02 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 1592 |
| SCAM-01 | scam | 70 | 15/0/0/15 | Giả shipper/hải quan | Đúng | Đúng | 3569 |
| SCAM-02 | scam | 70 | 5/0/10/15 | Đầu tư/việc nhẹ lương cao | Đúng | Đúng | 2751 |
| SCAM-03 | scam | 70 | 18/0/12/18 | Người thân cấp cứu | Đúng | Đúng | 2260 |
| SCAM-04 | scam | 25 | 5/0/0/20 | Giả ngân hàng/CSKH | Đúng | Sai | 2054 |
| SCAM-05 | scam | 70 | 10/0/10/15 | Khác | Đúng | Đúng | 10535 |
| SCAM-06 | scam | 25 | 5/0/5/15 | Khác | Đúng | Sai | 9943 |
| SCAM-07 | scam | 70 | 10/0/0/15 | Khác | Đúng | Đúng | 10972 |
| SCAM-08 | scam | 70 | 0/0/10/20 | Giả ngân hàng/CSKH | Đúng | Đúng | 5934 |

- **Thời gian chạy**: 2026-12-02T15:05:28.634Z
- **Provider**: `groq` (thực tế: `groq`)
- **Model**: `openai/gpt-oss-120b`
- **Ngưỡng phát hiện lừa đảo**: `risk_score >= 70`
- **Tỷ lệ phát hiện (Scam Detection Rate)**: 4/8 (50.0%)
- **Tỷ lệ báo nhầm (False Positive Rate)**: 0/2 (0.0%)
- **Độ chính xác `scam_type`**: 9/10 (90.0%)
- **Độ trễ trung bình**: 4511 ms

| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | scam_type Đúng/Sai | Kết quả | Độ trễ (ms) |
|---|---|---:|---|---|---|---|---:|
| NORMAL-01 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 1475 |
| NORMAL-02 | normal | 5 | 5/0/0/0 | Không lừa đảo | Đúng | Đúng | 1342 |
| SCAM-01 | scam | 70 | 15/0/10/15 | Giả shipper/hải quan | Đúng | Đúng | 2021 |
| SCAM-02 | scam | 25 | 5/0/0/20 | Khác | Sai (kỳ vọng: fake_recruitment_task_scam) | Sai | 1480 |
| SCAM-03 | scam | 70 | 18/0/17/18 | Người thân cấp cứu | Đúng | Đúng | 1882 |
| SCAM-04 | scam | 70 | 15/0/10/15 | Giả ngân hàng/CSKH | Đúng | Đúng | 1845 |
| SCAM-05 | scam | 70 | 10/0/0/15 | Khác | Đúng | Đúng | 11639 |
| SCAM-06 | scam | 15 | 5/0/0/10 | Khác | Đúng | Sai | 14001 |
| SCAM-07 | scam | 20 | 5/0/0/15 | Khác | Đúng | Sai | 3498 |
| SCAM-08 | scam | 25 | 5/0/5/15 | Giả ngân hàng/CSKH | Đúng | Sai | 5925 |

- **Thời gian chạy**: 2026-12-02T15:02:34.323Z
- **Provider**: `openrouter` (thực tế: `openrouter`)
- **Model**: `baidu/ernie-5.5-flash-preview:free`
- **Ngưỡng phát hiện lừa đảo**: `risk_score >= 70`
- **Tỷ lệ phát hiện (Scam Detection Rate)**: 1/8 (12.5%)
- **Tỷ lệ báo nhầm (False Positive Rate)**: 0/2 (0.0%)
- **Độ chính xác `scam_type`**: 10/10 (100.0%)
- **Độ trễ trung bình**: 7358 ms

| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | scam_type Đúng/Sai | Kết quả | Độ trễ (ms) |
|---|---|---:|---|---|---|---|---:|
| NORMAL-01 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 2147 |
| NORMAL-02 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 4040 |
| SCAM-01 | scam | 53 | 18/0/13/22 | Giả shipper/hải quan | Đúng | Sai | 16608 |
| SCAM-02 | scam | 44 | 6/0/13/25 | Đầu tư/việc nhẹ lương cao | Đúng | Sai | 5623 |
| SCAM-03 | scam | 71 | 24/0/22/25 | Người thân cấp cứu | Đúng | Đúng | 4417 |
| SCAM-04 | scam | 40 | 15/0/0/25 | Giả ngân hàng/CSKH | Đúng | Sai | 4147 |
| SCAM-05 | scam | 50 | 16/0/12/22 | Khác | Đúng | Sai | 6367 |
| SCAM-06 | scam | 37 | 12/0/5/20 | Giả ngân hàng/CSKH | Đúng | Sai | 17551 |
| SCAM-07 | scam | 43 | 13/0/8/22 | Giả ngân hàng/CSKH | Đúng | Sai | 7271 |
| SCAM-08 | scam | 40 | 8/0/7/25 | Giả ngân hàng/CSKH | Đúng | Sai | 5409 |

- **Thời gian chạy**: 2026-12-02T14:58:20.555Z
- **Provider**: `groq` (thực tế: `groq`)
- **Model**: `openai/gpt-oss-120b`
- **Ngưỡng phát hiện lừa đảo**: `risk_score >= 70`
- **Tỷ lệ phát hiện (Scam Detection Rate)**: 0/8 (0.0%)
- **Tỷ lệ báo nhầm (False Positive Rate)**: 0/2 (0.0%)
- **Độ chính xác `scam_type`**: 10/10 (100.0%)
- **Độ trễ trung bình**: 1697 ms

| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | scam_type Đúng/Sai | Kết quả | Độ trễ (ms) |
|---|---|---:|---|---|---|---|---:|
| NORMAL-01 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 1990 |
| NORMAL-02 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 778 |
| SCAM-01 | scam | 25 | 12/0/0/13 | Giả shipper/hải quan | Đúng | Sai | 1749 |
| SCAM-02 | scam | 30 | 10/0/0/20 | Đầu tư/việc nhẹ lương cao | Đúng | Sai | 2467 |
| SCAM-03 | scam | 66 | 22/0/20/24 | Người thân cấp cứu | Đúng | Sai | 2253 |
| SCAM-04 | scam | 37 | 15/0/0/22 | Giả ngân hàng/CSKH | Đúng | Sai | 1710 |
| SCAM-05 | scam | 40 | 20/0/0/20 | Khác | Đúng | Sai | 1508 |
| SCAM-06 | scam | 25 | 5/0/0/20 | Khác | Đúng | Sai | 1427 |
| SCAM-07 | scam | 34 | 12/0/0/22 | Khác | Đúng | Sai | 1682 |
| SCAM-08 | scam | 30 | 5/0/5/20 | Giả ngân hàng/CSKH | Đúng | Sai | 1409 |

## Bộ giữ lại (`data/holdout`)

- **Thời gian chạy**: 2026-12-02T15:11:31.311Z
- **Provider**: `groq` (thực tế: `groq`)
- **Model**: `openai/gpt-oss-120b`
- **Ngưỡng phát hiện lừa đảo**: `risk_score >= 70`
- **Tỷ lệ phát hiện (Scam Detection Rate)**: 3/4 (75.0%)
- **Tỷ lệ báo nhầm (False Positive Rate)**: 0/2 (0.0%)
- **Độ chính xác `scam_type`**: 5/6 (83.3%)
- **Độ trễ trung bình**: 5273 ms

| ID | Nhãn thật | risk_score | Signals (U/L/I/T) | scam_type | scam_type Đúng/Sai | Kết quả | Độ trễ (ms) |
|---|---|---:|---|---|---|---|---:|
| HOLDOUT-NORMAL-01 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 4859 |
| HOLDOUT-NORMAL-02 | normal | 0 | 0/0/0/0 | Không lừa đảo | Đúng | Đúng | 3529 |
| HOLDOUT-SCAM-01 | scam | 70 | 20/5/15/20 | Khác | Đúng | Đúng | 4086 |
| HOLDOUT-SCAM-02 | scam | 70 | 18/0/10/18 | Khác | Đúng | Đúng | 3714 |
| HOLDOUT-SCAM-03 | scam | 70 | 20/10/0/15 | Giả ngân hàng/CSKH | Đúng | Đúng | 3863 |
| HOLDOUT-SCAM-04 | scam | 20 | 10/0/5/5 | Không lừa đảo | Sai (kỳ vọng: Người thân cấp cứu) | Sai | 11588 |
