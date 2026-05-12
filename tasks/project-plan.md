# Mail Agent 크롬 익스텐션 — 프로젝트 계획

## 개요

Gmail 작성창에 AI 답장 버튼을 주입해 메일 초안을 생성하는 Manifest V3 크롬 익스텐션이다.
프레임워크 없이 Vanilla JS로 구성하고, 사용자가 입력한 Anthropic/OpenAI API 키와 provider 설정은 `chrome.storage.local`에 저장한다.

현재 구현은 별도 서버 없이 동작하는 MVP이며, Anthropic `/v1/messages` 호출은 content script가 아니라 MV3 background service worker에서 수행한다. API 키를 Gmail DOM을 다루는 content script에 직접 넘기지 않기 위해 이 구조를 유지한다.
다음 보강 단계에서는 Anthropic과 OpenAI를 같은 UI에서 선택할 수 있도록 provider adapter 구조를 추가한다.

## 현재 파일 구조

```text
mail_agent/
├── manifest.json
├── README.md
├── src/
│   ├── background.js
│   ├── content.js
│   ├── content.css
│   ├── options.html
│   ├── options.js
│   ├── options.css
│   ├── popup.html
│   ├── popup.js
│   └── popup.css
└── tasks/
    └── project-plan.md
```

## 구현 완료

- [x] Manifest V3 설정
- [x] `storage` permission 설정
- [x] Gmail 및 Anthropic host permission 설정
- [x] Gmail content script와 CSS 등록
- [x] `MutationObserver`로 Gmail 작성창 감지
- [x] `data-mail-agent-injected` 플래그로 중복 주입 방지
- [x] Gmail 작성 툴바에 `AI Reply` 버튼 삽입
- [x] 작성 중인 본문, 선택 텍스트, 제목, 최근 스레드 텍스트 수집
- [x] background service worker에서 Anthropic `/v1/messages` 호출
- [x] `anthropic-version: 2023-06-01` 헤더 사용
- [x] 브라우저 직접 호출용 `anthropic-dangerous-direct-browser-access` 헤더 사용
- [x] API 키, 모델, 답장 톤을 `chrome.storage.local`에 저장
- [x] 옵션 페이지에서 API 키/모델/톤 설정
- [x] 팝업에서 설정 상태 확인 및 옵션 페이지 열기
- [x] 기본 모델을 안정적인 snapshot ID인 `claude-sonnet-4-20250514`로 설정
- [x] 401, 403, 429, 500, 529 상태에 대한 사용자 안내 메시지 처리

## 현재 코드의 알려진 결함

> 아래 항목은 실제 `src/`를 검토한 결과 확인된 문제다. Phase 1 보강의 가장 앞에서 처리한다.

- [ ] **본문 삽입이 파괴적임** — `content.js`의 `insertTextIntoEditable`는 `document.execCommand("selectAll")` 직후 `insertText`로 작성창 전체를 덮어쓴다. 사용자가 직접 입력한 인용문/서명까지 사라지므로, 커서 위치 기반 삽입 또는 결과 미리보기 패널의 `본문에 적용` 흐름으로 교체한다.
- [ ] **`document.execCommand` 의존성 제거** — deprecated API. Selection/Range API 또는 `beforeinput` 이벤트 디스패치로 대체한다.
- [ ] **`COMPOSE_SELECTOR`가 너무 넓음** — `"div[role='dialog'], div[role='main']"`는 받은 편지함 페이지의 `role='main'`까지 매칭한다. 작성창에 한정되는 셀렉터(`.AD`, `.M9` 등 Gmail 내부 클래스 또는 `aria-label='Message Body'` 기준 상향 탐색)로 좁힌다.
- [ ] **`readSubject` fallback이 부적절한 컨텍스트 누설** — `document.title`로 떨어지면 인박스 탭 제목이 프롬프트에 들어간다. fallback 제거 또는 답장 화면에서만 동작하는 별도 경로로 분리한다.
- [ ] **`collectThreadText`의 quoted/draft 중복** — `.a3s, .ii.gt`는 답장창에 펼쳐진 인용문도 포함한다. `composeRoot.contains()` 필터만으로는 부족하므로, blockquote(`.gmail_quote`) 영역 제외 및 서명 제거 규칙을 추가한다.
- [ ] **다중 compose 창 상태 충돌** — 동시에 두 작성창이 열린 경우 `status` 영역을 작성창별로 분리해 라벨/메시지가 섞이지 않게 한다.
- [ ] **`max_tokens: 700` 하드코딩** — 옵션 또는 모델별 기본값으로 분리한다.

## Provider 확장 계획

목표는 Anthropic API와 OpenAI API를 모두 지원하되, Gmail content script는 provider 세부사항을 모르게 유지하는 것이다.
content script는 동일한 `MAIL_AGENT_GENERATE_REPLY` 메시지를 보내고, background service worker가 저장된 provider 설정에 따라 적절한 API adapter를 선택한다.

### 설정 저장 구조

- [x] `chrome.storage.local`에 `provider` 저장: `anthropic` 또는 `openai`
- [x] Anthropic 설정 저장: `anthropicApiKey`, `anthropicModel`
- [x] OpenAI 설정 저장: `openaiApiKey`, `openaiModel`
- [ ] 공통 설정 저장: `replyTone`, `responseLanguage`, `includeThreadContext`, `maxOutputTokens`
- [x] provider 전환 시 각 provider의 API 키와 모델 설정을 독립적으로 유지

#### 마이그레이션 규칙

- [ ] 기존 사용자의 `anthropicApiKey`, `anthropicModel`, `replyTone`은 그대로 보존
- [x] `provider` 키가 없으면 `"anthropic"`으로 해석 (defaults에 포함)
- [ ] 옵션 페이지 진입 시 누락된 키를 한 번에 default로 채워 저장 (one-shot upsert)
- [ ] 스키마 변경 시 `schemaVersion` 키를 도입해 향후 마이그레이션 분기 가능하도록 둔다

### manifest.json

- [x] `host_permissions`에 `https://api.openai.com/*` 추가
- [x] 기존 `https://api.anthropic.com/*` 권한 유지
- [x] provider별 권한 사용 이유를 README에 명시

### options UI

- [x] provider 선택 컨트롤 추가: Anthropic / OpenAI
- [x] 선택된 provider에 맞는 API 키 입력 필드 표시
- [x] Anthropic 모델 선택 옵션 유지: `claude-sonnet-4-20250514`, `claude-3-7-sonnet-20250219`, `claude-3-5-haiku-20241022`
- [x] OpenAI 모델 선택 옵션 추가: 기본값은 구현 시점의 공식 OpenAI 모델 가이드 기준으로 결정
- [x] OpenAI 모델 목록 최신화: `gpt-5.5`, `gpt-5.4`, `gpt-5.4-mini`, `gpt-5.4-nano`
- [ ] 키 저장 후 전체 키를 다시 노출하지 않는 마스킹 UX 적용

### background.js adapter 구조

- [x] 공통 진입점 `generateReply(payload)`는 유지
- [x] `generateWithAnthropic(payload, settings)`로 현재 Anthropic 호출 분리
- [x] `generateWithOpenAI(payload, settings)` 추가
- [x] 공통 prompt/context builder 분리: subject, selectedText, threadText, draftText, tone, language
- [x] provider별 응답 파싱 함수 분리
- [x] provider별 HTTP 오류 메시지 매핑 분리

### Provider feature parity 매트릭스

| 항목 | Anthropic Messages | OpenAI Responses | adapter 처리 방식 |
|------|--------------------|------------------|-------------------|
| 엔드포인트 | `POST /v1/messages` | `POST /v1/responses` | 각 adapter 내부 상수 |
| 인증 헤더 | `x-api-key` + `anthropic-version` + `anthropic-dangerous-direct-browser-access` | `Authorization: Bearer` | adapter가 헤더 빌더 노출 |
| 시스템 프롬프트 | `system` 최상위 필드 | `instructions` 최상위 필드 | 공통 빌더가 문자열을 반환, adapter가 필드명 매핑 |
| 사용자 입력 | `messages: [{ role, content }]` | `input: string \| array` | 공통 빌더 결과를 adapter가 변환 |
| 토큰 한도 필드 | `max_tokens` | `max_output_tokens` | 공통 설정 `maxOutputTokens` → adapter에서 필드명 변환 |
| 응답 텍스트 추출 | `data.content[].type === "text"` | `data.output[].content[].text` 등 | provider별 helper |
| 오류 상태 매핑 | 401/403/429/500/529 | 401/429/500 등 | provider별 상태→메시지 맵 |

> OpenAI Responses API는 비교적 신규다. 호환성 폭이 더 넓은 `/v1/chat/completions`로의 후퇴 가능성을 adapter 내부 상수로 분리해 두면 추후 전환 비용이 줄어든다.

### OpenAI API 호출 계획

- [x] OpenAI는 신규 구현 기준으로 Responses API 사용: `POST https://api.openai.com/v1/responses`
- [x] 인증 헤더는 `Authorization: Bearer ${openaiApiKey}` 사용 (Anthropic의 `dangerous-direct-browser-access` 같은 헤더 불필요)
- [x] 요청 본문은 `model`, `instructions`, `input`, `max_output_tokens` 중심으로 구성
- [x] 응답은 텍스트 출력 필드를 안정적으로 추출하는 helper를 둔다
- [x] Responses API 응답 구조가 모델/버전에 따라 달라질 수 있으므로 helper에 fallback 경로 추가
- [ ] streaming은 MVP 이후 Phase 3에서 provider 공통 인터페이스로 확장

## MV3 서비스 워커 수명 주기

> 현재 구조는 background SW에서 Anthropic을 호출한다. MV3 SW는 idle 30초면 종료되므로 응답이 늦으면 메시지 채널이 닫혀 결과가 유실될 수 있다.

- [ ] `chrome.runtime.connect` 기반 포트 통신으로 전환해 SW 종료 시 명시적 disconnect 이벤트로 실패 처리
- [ ] 또는 `chrome.alarms` / 더미 메시지로 SW를 keepalive 하되, 호출 시간이 끝나면 즉시 idle로 돌려보냄
- [ ] content script 측 `chrome.runtime.sendMessage` 호출에 타임아웃 가드를 두어 무응답 시 사용자에게 명확히 표시
- [ ] streaming 도입 시 결정 필요: (a) content script가 직접 fetch (키 노출 trade-off) vs (b) SW가 포트로 청크 릴레이. 본 프로젝트는 키 노출 방지를 우선하므로 (b)로 진행 — `Port.postMessage`로 `text_delta`를 전달하고, `AbortController`는 SW 측에 둔다

## 설계 결정

| 항목 | 결정 | 이유 |
|------|------|------|
| API 호출 위치 | `background.js` | Gmail DOM과 상호작용하는 content script에 API 키를 직접 유지하지 않는다. |
| Provider 구조 | background adapter | Anthropic/OpenAI별 인증, payload, 응답 파싱 차이를 UI와 content script에서 분리한다. |
| 설정 UI | `options_page` 중심 + popup 상태 표시 | popup은 빠른 상태 확인과 옵션 진입점으로 두고, 키 입력은 넓은 옵션 화면에서 처리한다. |
| 모델 ID | `claude-sonnet-4-20250514` 기본값 | Anthropic 문서에서 production에는 alias보다 snapshot ID 사용을 권장한다. |
| Gmail 주입 방식 | 툴바 버튼 | Gmail 작성 흐름 안에 자연스럽게 들어가며 MVP 구현 범위가 작다. |
| 중복 주입 방지 | data attribute | class 조회보다 의도가 명확하고 버튼 외 보조 UI가 늘어도 유지하기 쉽다. |

## 다음 작업 후보

### Phase 1 보강

- [ ] **(우선)** 위 `현재 코드의 알려진 결함` 섹션 7개 항목 해결
- [ ] **(우선)** 로딩/오류 상태를 인라인 패널로 표시 (현재 `<span>` + `text-overflow: ellipsis`는 401·429 같은 긴 메시지가 잘림)
- [ ] **(우선)** `AbortController` 기반 취소 버튼 — streaming 없이도 5초 이상 응답 대기 시 사용자가 중단할 수 있도록
- [x] Anthropic/OpenAI provider 선택 지원
- [x] OpenAI Responses API adapter 추가
- [ ] Gmail 실제 세션에서 작성창/답장창/새 메일창/전달창/인라인 답장창을 각각 별도 시나리오로 검증 (DOM 구조가 다름)
- [ ] reply/forward/new compose 구분 후 시나리오별 프롬프트 분기 (예: 새 메일은 thread context 미포함)
- [ ] Gmail 다크모드 스타일 보정 (`html[data-theme='dark']` 또는 `prefers-color-scheme` 감지)
- [ ] API 키 저장 시 전체 키를 다시 보여주지 않는 마스킹 UX 적용 — 저장 후에는 `sk-ant-…(마지막 4자리)` 형태로 표시하고, 편집은 명시적 `Edit key` 버튼으로 진입
- [ ] Chrome extension icon 16/48/128px 추가 및 manifest의 `icons` + `action.default_icon` 둘 다 등록

### Phase 2 기능 확장

- [ ] 인라인 패널 추가 (Phase 1 보강의 인라인 오류 패널을 확장)
- [ ] 기능 칩 추가: 초안 완성, 격식체, 짧게, 답장, 영어로
- [ ] 선택 텍스트 의도 라우팅 — `selectedText`가 있을 때 "선택 영역 다듬기"인지 "선택 영역을 컨텍스트로 답장 생성"인지 칩으로 분기
- [ ] 생성 결과 미리보기 후 `본문에 적용` 버튼으로 삽입 (커서 위치 기반, 기존 본문 보존)
- [ ] 재생성 버튼 추가 — 이전 결과를 히스토리 스택에 보관해 ← 되돌리기 지원
- [ ] 응답 언어 설정: 한국어, 영어, 자동 감지
- [ ] 답장 컨텍스트 포함 여부 체크박스 추가
- [ ] 긴 스레드 요약 기능 추가

### Phase 3 고도화

- [ ] Anthropic Messages API streaming 지원 (SW에서 `Port.postMessage`로 청크 릴레이)
- [ ] OpenAI Responses API streaming 지원
- [ ] 스트리밍 중단 버튼과 `AbortController` 처리 (Phase 1의 비-스트리밍 취소 구조 확장)
- [ ] 생성 히스토리 저장 및 재사용
- [ ] Outlook Web 등 메일 클라이언트 adapter 구조 분리
- [ ] Chrome Web Store 배포용 개인정보처리방침과 스크린샷 준비

## Web Store 배포 준비물

- [ ] **Permission justification 문구** — 심사 제출 시 각 권한별 사용 이유를 한 문장으로 작성
  - `storage`: API 키와 사용자 설정을 로컬에 저장하기 위함
  - `host_permissions: mail.google.com`: Gmail 작성창 DOM에 버튼/패널을 주입하기 위함
  - `host_permissions: api.anthropic.com`: 사용자의 키로 Anthropic Messages API를 직접 호출하기 위함
  - `host_permissions: api.openai.com`: 사용자의 키로 OpenAI Responses API를 직접 호출하기 위함
- [ ] **개인정보처리방침 페이지** — 다음 골자를 포함
  - 사용자 메일 본문/스레드 텍스트는 사용자가 입력한 API 키로 직접 provider에게 전송될 뿐, 본 익스텐션의 어떤 서버도 경유하지 않음
  - API 키와 설정은 `chrome.storage.local`에만 저장되며 외부로 전송되지 않음
  - 텔레메트리/분석 수집 없음
- [ ] 스토어 스크린샷 1280×800 또는 640×400, 최소 1장
- [ ] `manifest.json` 버전 룰 정의 (예: SemVer, 변경마다 patch bump)
- [ ] 릴리스 zip 패키징 절차 정리 (`icons/`, `src/`, `manifest.json`, `README.md` 포함, 그 외 제외)
- [ ] 변경 로그 위치 결정 (`CHANGELOG.md` vs README 섹션)

## 수동 QA 체크리스트

> 자동화 테스트는 두지 않는다. 릴리스 전 다음 시나리오를 수동으로 통과시켜야 한다.

- [ ] API 키 미설정 상태에서 버튼 클릭 → 안내 메시지 표시, 옵션 페이지 진입 동선 확인
- [ ] 새 메일 작성창에서 생성 → 본문에 텍스트 삽입, 기존 입력 보존
- [ ] 답장 작성창에서 생성 → 스레드 컨텍스트 반영
- [ ] 전달 작성창에서 생성 → 인용문이 컨텍스트에 중복 포함되지 않는지 확인
- [ ] 인라인 답장창에서 생성
- [ ] 동시 다중 compose 창에서 각각 버튼 클릭 → 상태/결과가 작성창별로 독립적인지
- [ ] 한국어 / 영어 메일 각각에서 응답 언어 옵션 동작 확인
- [ ] 401 (잘못된 키), 429 (rate limit), 네트워크 오류 시 인라인 패널 메시지 가시성
- [ ] 5초 이상 지연 시 취소 버튼으로 중단 가능
- [ ] Gmail 다크모드에서 버튼/패널 가독성
- [ ] provider를 Anthropic ↔ OpenAI 전환 후 각 키/모델이 독립적으로 보존되는지

## 기술 주의사항

| 항목 | 내용 |
|------|------|
| Gmail DOM | Gmail은 동적 렌더링이므로 `MutationObserver`가 필요하다. 셀렉터는 실제 Gmail 화면에서 지속 검증해야 한다. |
| Anthropic API | `/v1/messages`를 사용하고 `anthropic-version`을 명시한다. 브라우저 직접 호출이므로 현재는 `anthropic-dangerous-direct-browser-access` 헤더가 필요하다. |
| OpenAI API | 신규 구현은 Responses API(`/v1/responses`)를 우선 사용한다. API 키는 `Authorization: Bearer` 헤더로 전달한다. |
| API 키 보안 | `chrome.storage.local`은 로컬 저장일 뿐 완전한 비밀 저장소가 아니다. production에서는 백엔드 프록시를 고려한다. |
| MV3 SW 수명 주기 | SW는 idle 30초면 종료된다. 장시간 응답을 다룰 때는 포트 통신 또는 명시적 keepalive가 필요하다. |
| 자동 전송 방지 | 사용자가 확인하지 않은 메일 자동 발송 기능은 구현하지 않는다. |
| CSP 제약 | MV3에서 `eval`과 인라인 스크립트를 사용하지 않는다. |
| i18n | 현재 `popup.html`, `options.html`은 `lang="ko"`인데 UI 텍스트는 영어다. 한 언어로 통일하거나 `_locales/` 기반 i18n을 도입한다. |

## 기술 스택

- Manifest V3
- Vanilla JS
- Anthropic API `/v1/messages`
- OpenAI API `/v1/responses`
- `chrome.storage.local`
- `MutationObserver`

## 참고 문서

- Anthropic Models: `https://docs.anthropic.com/en/docs/about-claude/models`
- OpenAI API Reference: `https://platform.openai.com/docs/api-reference`
- OpenAI Responses API: `https://platform.openai.com/docs/api-reference/responses`
