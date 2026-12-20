# 국내선 지연 대시보드 (정적 저장본)

Next.js 16 / React 19 / Tailwind 4. 서버 API 없이 정적 파일만 읽도록 바꿔 `site/airport/` 로 내보낸다.

| 화면이 읽던 주소 | 저장본 |
| --- | --- |
| `/api/rotation`, `/api/rotation?d=YYYYMMDD` | `public/snapshot/rotation_days.json`, `rotation_YYYYMMDD.json` |
| `/api/history?target=serving` | `history_serving.json` |
| `/api/portal?kind=history·od·wx_impact` | `portal_*.json` |
| `/api/questions` | `questions.json` |
| `/api/analysis?dep&arr&metric` | `analysis_출발_도착_지표.json` |

주소 → 파일 이름 규칙은 `lib/snap.ts`, 저장은 `scripts/snapshot.mjs`, 받은 시각은 `public/snapshot/meta.json`.

```bash
scripts/build.sh                    # /airport 로 빌드해 ../site/airport 에 복사
SNAPSHOT=1 scripts/build.sh         # 저장본을 새로 받은 뒤 빌드
BASE_PATH=/assac scripts/build.sh   # 다른 경로로 올릴 때
```

12/20 팀 저장소 main(#128 아시아나→대한항공 합병 표시)까지 반영. 12/23 12:00 KST에 `.github/workflows/final-snapshot.yml`이 assac.cloud에서 마지막 저장본을 받아 다시 빌드한다. 실시간 위치·편 알림·ML 예측 서버 호출은 `lib/snap.ts`의 `SNAP`으로 끈다. 그 전 화면(팀 #49 기준, 12/5 저장본)은 `site/airport-v2/` 에 빌드 결과만 남겨 두었다.
