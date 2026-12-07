# 어긋남 일기 (Plan-Do-See 다이어리)

계획, 실행, 회고를 서버 데이터베이스에서 이어 두고, 내 계획이 어느 쪽으로 빗나가는지 보는 다이어리입니다.

**지금은 로그인이 없어 링크를 아는 사람은 누구나 볼 수 있습니다. 남이 봐도 괜찮은 내용만 넣으세요.**

## 구성
- 화면: 정적 HTML/CSS/JS (빌드 없음, 의존성 없음)
- 저장: Supabase(PostgreSQL) REST API. 스키마는 `supabase/schema.sql`, 계약은 `contracts/pds-schema-v2.json`
- 계산: `logic.js` (회고 집계, 정렬, 필터). 테스트 `node --test tests/logic.test.mjs`
- 로컬 확인: `node dev/server.mjs` 후 http://localhost:4606 (메모리 저장, 배포본과 무관)

## 데이터 규칙
- 계획을 고치면 트리거가 그 시점 내용을 `plan_revisions`에 누적합니다. 1번이 최초 계획입니다.
- 완료는 `complete_task` 함수만 기록합니다. 멱등성 키 unique와 "할 일당 살아 있는 완료 1건" 제약으로 중복을 막습니다.
- 물리 삭제는 없습니다. 할 일 삭제는 `deleted_at` 표시입니다.
- 시간 단위는 분, 날짜 기준은 Asia/Seoul입니다.

## 보안
- 사용자 입력은 텍스트 노드로만 화면에 넣고(innerHTML 미사용), CSP로 외부 스크립트와 인라인 스크립트를 막습니다.
- `config.js`의 키는 브라우저용 공개 키(publishable)입니다. 비밀키(service role)는 저장소에 없습니다.
- 로그인이 없으므로 누구나 내용을 추가·수정할 수 있습니다. 접근 제어는 다음 과제에서 적용합니다.
