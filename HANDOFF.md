# Tax Snap (UK) Desktop — Handoff Document

<!-- snap-series:manager-block:start -->
- **App:** Tax Snap (UK) Desktop
- **Platform:** macOS + Windows (Tauri 2)
- **Stage:** 1 — functional MVP built 2026-06-05
- **Repo:** [RangeAreaScent/Tax-Snap-UK-Desktop](https://github.com/RangeAreaScent/Tax-Snap-UK-Desktop) (public, source-available — see `LICENSE.md`)
- **Bundle id:** `com.ryan.taxsnapuk.mac`
- **Display name:** Tax Snap (UK)
- **Stack:** Tauri 2 + Rust + React + TypeScript + Vite
- **SQLite:** `src-tauri/resources/taxsnapuk.sqlite` (40.58 MB — same as iOS)
- **Last updated:** 2026-06-23 (GitHub repo public push 완료 + PRIVACY/LICENSE 추가)
<!-- snap-series:manager-block:end -->

---

## 1. 앱 구조

### 6탭 레이아웃
| 탭 | 단축키 | 설명 |
|---|---|---|
| Search | ⌘1 / ⌘F | Acts + HMRC Manuals + Rates FTS5 검색 |
| Rates | ⌘2 | 2017-18~2026-27 세율표 (8개 tax area) |
| Manuals | ⌘3 | 10개 HMRC 매뉴얼 브라우즈 + 페이지 검색 |
| Favorites | ⌘4 | 즐겨찾기 |
| Collections | ⌘5 | 컬렉션 |
| Settings | ⌘6 | 테마/폰트/프리미엄 |

### 데이터 엔티티 + composite-key prefix
| 엔티티 | prefix | 테이블 |
|---|---|---|
| Statute (Act section) | `s:` | `statutes` |
| HMRC Manual page | `m:` | `hmrc_manuals` |
| Tax Rate | `r:` | `tax_rates` |

---

## 2. 디렉토리 구조

```
Tax-Snap-UK_Mac_Win_app/
├── src/
│   ├── App.tsx               ← 6-tab shell + ⌘ keyboard shortcuts
│   ├── api.ts                ← Tauri invoke wrappers (UK commands)
│   ├── types.ts              ← UK entity types (statute/manual/rate)
│   ├── state.tsx             ← favorites/collections/notes (persistent)
│   ├── settings.tsx          ← theme/font/license
│   ├── recents.ts            ← localStorage recent items
│   ├── styles.css            ← design system + .manuals-shell layout
│   └── components/
│       ├── SearchView.tsx    ← search + filter pills + idle hints
│       ├── RatesView.tsx     ← tax year picker + grouped rate rows
│       ├── ManualsView.tsx   ← 2-column: code list | page list + search
│       ├── CodeDetailView.tsx← statute / manual / rate detail pane
│       ├── SettingsView.tsx  ← live entity counts from DB
│       ├── FavoritesView.tsx
│       ├── CollectionsView.tsx
│       └── (OnboardingView, AddCodeModal, …)
└── src-tauri/
    ├── src/
    │   ├── uk.rs             ← DB layer: search + detail + rates + manuals
    │   ├── lib.rs            ← Tauri command wiring
    │   ├── license.rs        ← Lemon Squeezy license validation
    │   ├── store.rs          ← JSON key-value persistence
    │   └── pdf.rs            ← PDF export
    ├── resources/
    │   └── taxsnapuk.sqlite  (40.58 MB)
    ├── Cargo.toml            ← name = "taxsnapuk"
    └── tauri.conf.json       ← identifier = "com.ryan.taxsnapuk.mac"
```

---

## 3. 개발 시작

```bash
cd /Users/ryan/Projects/Tax-Snap-UK_Mac_Win_app

# 의존성 (최초 1회)
npm install

# 개발 모드 (Rust 컴파일 + Vite HMR + 네이티브 창)
npm run tauri dev

# Rust 단위 테스트 (SQLite smoke tests)
cd src-tauri && cargo test
```

---

## 4. Rust 테스트 (15/15 passed 2026-06-05)

```
test uk::tests::test_entity_counts              ... ok
test uk::tests::test_available_tax_years        ... ok
test uk::tests::test_fetch_rates_for_year       ... ok
test uk::tests::test_fetch_statute_detail       ... ok
test uk::tests::test_fetch_manual_page_detail   ... ok
test uk::tests::test_fetch_manual_codes         ... ok
test uk::tests::test_fetch_manual_pages_browse  ... ok
test uk::tests::test_fetch_manual_pages_search  ... ok
test uk::tests::test_search_statute_prefix      ... ok
test uk::tests::test_search_statute_fts5        ... ok
test uk::tests::test_search_manual_prefix       ... ok
test uk::tests::test_search_manual_fts5         ... ok
test uk::tests::test_fetch_rates_for_year       ... ok
test pdf::tests::...                            ... ok (×2)
```

---

## 5. 데이터베이스 출처 (DB 재빌드/업데이트 시 참고)

> SQLite 본체는 항상 `data_pipeline/` (별도 리포)에서 생성됩니다.
> 데스크톱 앱은 산출물 `taxsnapuk.sqlite` 한 파일만 복사해서 씁니다.

### 5.1 위치
```
/Users/ryan/Projects/Tax-Snap-UK/data_pipeline/
├── scripts/
│   ├── extract_statutes_uk.py      ← legislation.gov.uk CLML XML 스크레이퍼
│   ├── extract_hmrc_manuals.py     ← gov.uk/hmrc-internal-manuals 스크레이퍼
│   ├── build_sqlite.py             ← JSON → SQLite (+ FTS5)
│   └── parsers/                    ← 매뉴얼별 파서 10종
├── rates_curated.json              ← 손으로 큐레이션한 세율 데이터
├── popular_names_uk.json
├── related_map_uk.json
├── topics_uk.json
├── data_raw/                       ← HTTP 캐시 (HTML / XML)
│   ├── statutes/
│   └── manuals/
└── data_build/                     ← 모든 JSON 산출물 + 최종 SQLite
    ├── statutes_*.json
    ├── manuals_*.json
    └── taxsnapuk.sqlite            ← 이 파일을 복사
```

### 5.2 3가지 데이터 출처

| 엔티티 | 출처 | 라이선스 | 추출 방법 | 자동/수동 |
|---|---|---|---|---|
| **Statutes (Acts)** | [legislation.gov.uk](https://www.legislation.gov.uk) CLML XML API | OGL v3.0 | `extract_statutes_uk.py` BFS over `/data.xml` | 자동 |
| **HMRC Manuals** | [gov.uk/hmrc-internal-manuals](https://www.gov.uk/hmrc-internal-manuals) HTML | OGL v3.0 | `extract_hmrc_manuals.py` BFS contents → leaf pages, 매뉴얼별 파서 | 자동 |
| **Tax Rates** | [HMRC Rates & Allowances](https://www.gov.uk/government/collections/rates-and-allowances-hm-revenue-and-customs) + Budget docs | OGL v3.0 | `rates_curated.json` 손으로 입력 (각 행 `source_url` 포함) | **수동** |

### 5.3 Statute 매니페스트 (현재 11개)

`extract_statutes_uk.py` 내 `STATUTE_MANIFEST` 에 정의됨:

| Key | Short | Full | Path |
|---|---|---|---|
| `ita2007` | ITA 2007 | Income Tax Act 2007 | `ukpga/2007/3` |
| `ittoia2005` | ITTOIA 2005 | Income Tax (Trading and Other Income) Act 2005 | `ukpga/2005/5` |
| `itepa2003` | ITEPA 2003 | Income Tax (Earnings and Pensions) Act 2003 | `ukpga/2003/1` |
| `cta2009` | CTA 2009 | Corporation Tax Act 2009 | `ukpga/2009/4` |
| `cta2010` | CTA 2010 | Corporation Tax Act 2010 | `ukpga/2010/4` |
| `caa2001` | CAA 2001 | Capital Allowances Act 2001 | `ukpga/2001/2` |
| `tcga1992` | TCGA 1992 | Taxation of Chargeable Gains Act 1992 | `ukpga/1992/12` |
| `vata1994` | VATA 1994 | Value Added Tax Act 1994 | `ukpga/1994/23` |
| `ihta1984` | IHTA 1984 | Inheritance Tax Act 1984 | `ukpga/1984/51` |
| `tma1970` | TMA 1970 | Taxes Management Act 1970 | `ukpga/1970/9` |
| `fa2025` | FA 2025 | Finance Act 2025 | `ukpga/2025/8` |

새 Statute 추가 시: 매니페스트에 행 추가 → `python extract_statutes_uk.py --statute <key>` → `build_sqlite.py` 재실행.

### 5.4 HMRC Manual 코드 (현재 10개)

`extract_hmrc_manuals.py` 내 `PARSERS` 맵에 등록됨. 각 매뉴얼은 별도 파서가 필요 (HTML 구조 다름):

`BIM`, `CFM`, `CG`, `CIS`, `EIM`, `IHTM`, `PAYE`, `PIM`, `SAM`, `VATGPB`

새 매뉴얼 추가 시: `parsers/<code>_parser.py` 작성 → `PARSERS` 맵에 등록.

### 5.5 Tax Rates 큐레이션 (수동)

- 파일: `rates_curated.json`
- 현재: 2017-18 ~ 2026-27 × 8개 tax area (Income Tax / NIC / VAT / CGT / IHT / ISA / Pension / SDLT) ≈ 222 rows
- **각 행은 `source_url` 필수** — HMRC 발표 페이지로 역추적 가능해야 함
- Budget (Autumn/Spring) 후 매년 업데이트
- 검증 도구 없음 — 새 세율 입력 시 두 차례 cross-check 권장

### 5.6 재빌드 절차

```bash
# 1. data_pipeline 리포 이동
cd /Users/ryan/Projects/Tax-Snap-UK/data_pipeline

# 2. (선택) 새 statute / manual 스크레이프
python scripts/extract_statutes_uk.py --statute ita2007
python scripts/extract_hmrc_manuals.py --manual BIM

# 3. (선택) rates_curated.json 편집

# 4. SQLite 재생성
python scripts/build_sqlite.py \
  --statutes data_build/statutes.json \
  --rates    rates_curated.json \
  --topics   topics_uk.json \
  --popular-names popular_names_uk.json \
  --output   data_build/taxsnapuk.sqlite

# 5. 데스크톱 앱으로 복사
cp data_build/taxsnapuk.sqlite \
   /Users/ryan/Projects/Tax-Snap-UK_Mac_Win_app/src-tauri/resources/taxsnapuk.sqlite

# 6. (iOS와 동일 DB라면 iOS 번들로도 복사)
```

### 5.7 출처 추적이 깨지지 않게 지킬 것

1. **`rates_curated.json` `source_url` 비우지 말 것.** 큐레이션 데이터는 출처가 모든 것.
2. **`STATUTE_MANIFEST` 의 `leg_path` 수정 금지** — legislation.gov.uk URL 구조에 종속됨. 새 Act는 행 추가만.
3. **`User-Agent` 헤더 유지** (`Tax Snap (UK) data pipeline (offline reference app)`) — gov.uk에 신원 명시.
4. **스크레이프 시 `REQUEST_DELAY_SEC = 1.0` 유지** — 명시적 rate limit 없지만 예의상.
5. **OGL v3.0 attribution 의무** — About 모달과 Settings → Data 섹션에 출처 명시되어 있음. 제거 금지.

---

## 6. 남은 작업

- [x] 앱 아이콘 교체 (TAX (UK) snap! 네이비/앰버 — 2026-06 완료)
- [x] GitHub repo [RangeAreaScent/Tax-Snap-UK-Desktop](https://github.com/RangeAreaScent/Tax-Snap-UK-Desktop) public + 첫 push (2026-06-23)
- [x] PRIVACY.md + LICENSE.md (source-available, 상용) 작성
- [ ] Lemon Squeezy 제품 등록 (~2026-06-30)
- [ ] macOS `.dmg` 로컬 빌드 + Apple 코드 서명/공증 → GitHub Release v1.0.0 업로드
- [ ] Windows `.msi` — `git tag v1.0.0 && git push --tags` 시 `.github/workflows/build.yml` 자동 빌드
- [ ] SQLite DB 업데이트 시 `cp data_pipeline/data_build/taxsnapuk.sqlite src-tauri/resources/taxsnapuk.sqlite`

---

## 7. 알려진 제약

1. **Tauri invoke는 네이티브 webview 전용** — `npm run tauri dev` 로 실행한 네이티브 창에서만 동작. Playwright/브라우저에서 localhost:1420 접속 시 invoke 에러는 정상.
2. **FTS5 `detail=none` contentless** — phrase query + NOT 미지원. 짧은 토큰(1자)은 자동 필터.
3. **iOS SQLite와 동일 DB** — 재빌드 필요 시 `data_pipeline/scripts/build_sqlite.py` 사용.
