# dev 검증 후 운영 배포

## 환경

- 운영: https://stock-list-extract.vercel.app (Vercel stock-list-extract)
- dev: https://stock-list-extract-dev.vercel.app (별도 Vercel stock-list-extract-dev). 운영과 같은 전체 기능이 동작하고, 베타 기능을 운영에 합치기 전에 먼저 써보는 곳이다.
- dev는 전용 DB(Neon `upswing-dev`)를 쓴다. 운영 DB(Supabase)에는 연결하지 않는다. dev DB에는 운영의 공개 종목 데이터 전체와 운영자 계정만 복사해 둔다. 다른 사용자의 계정·관심종목은 복사하지 않는다.
- dev만 `PRIVATE_SITE=1`이다: 화면은 운영과 똑같이 열리지만(홈·차트는 로그인 없이 공개), 이미 있는 계정만 로그인되며 새 가입은 받지 않는다. 운영에는 설정하지 않는다.
- dev의 `AUTH_SECRET`은 운영과 다른 값이다. 매일 수집은 운영 DB에만 쌓이므로 dev DB는 운영에서 복사해 와야 최신이 된다.
- `/dev/market`은 `DEV_PREVIEW=1`일 때만 열리는 예전 고정 데이터 화면이다. 지금은 dev에도 설정하지 않는다.

## 배포 순서

1. 작업별 변경 파일과 최신 운영 커밋을 확인한다. 관계없는 미완료 파일을 릴리스에 포함하지 않는다.
2. `npm run test:news`, `npm run test:push`, `npm run build`를 실행한다. 같은 검사가 GitHub Actions(`.github/workflows/quality.yml`)에서 모든 PR과 main·dev push마다 자동으로 실행된다. main에는 PR로만 합치고, 검사가 통과한 PR만 합친다.
3. 일별 기사 처리는 `node scripts/enrich-reasons.mjs --date YYYYMMDD --dry --force --report <검증파일>`로 먼저 실행한다. 기사·자료 날짜, 동일 회사, 계획/완료, 테마 제외, DART 날짜를 확인한다.
4. 기능 브랜치를 PR로 dev에 합치면 dev 프로젝트에 자동 배포된다. DB 구조를 바꾸는 변경은 dev DB에 먼저 적용해 확인한다.
5. dev 실제 화면에서 7열, 20종목, 우선순위, 원문 링크, 정렬, 모바일 표시를 확인하고 캡처를 남긴다. DB 변경은 트랜잭션 검증 후 rollback하여 기존 주석 불변을 확인한다.
6. 추가형 migration을 먼저 적용한다. 검토한 일별 데이터는 별도 관련 재료 테이블에 반영하고 상승이유 주석을 덮어쓰지 않는다.
7. 검사를 통과한 PR을 main에 합치면 Vercel이 운영에 자동 배포한다. 운영에 나가면 안 되는 미완성 기능은 관리자 전용 또는 미리보기 스위치 뒤에 둔 채로 합친다. DEV_PREVIEW를 운영에 설정하지 않는다.
8. 인증된 운영 화면과 20종목을 재확인한다. 실패 시 이전 Ready 배포로 rollback하고 additive 테이블은 보존한다.
9. Oracle 수집 모듈은 기존 파일 백업 후 동일 검증본으로 교체한다. timer를 중복 실행하지 않고, 다음 자동수집 결과를 실제 화면까지 점검한다.

main의 Git 자동 배포는 켜져 있다(2026-11-24부터). main에 합쳐진 코드는 곧바로 운영 도메인에 반영되므로, main에 직접 push하지 않고 PR과 자동 검사를 거친다. 문제가 생기면 Vercel에서 이전 Ready 배포로 rollback한다. dev 프로젝트의 production 환경은 dev 도메인을 뜻하며 실제 서비스 운영과는 별도다.

## 표시 규칙

1. 기사에서 당일 상승과 명시적으로 연결된 기업 고유 재료: **상승 배경**.
2. 당일 상승과의 연결은 확인되지 않았으나 당일 기사에 최근 7일 이내 구체적 기업 사건이 있음: **관련 재료**. 자료 기준일과 보도일을 구분하고 연결 미확인 안내를 표시한다.
3. 위 둘이 없으면 리스트 날짜 이전 DART 공시의 **사업 소개**.

테마 동반상승·다른 회사 사건·일반 기대만 있는 글은 제외한다. 같은 날 보도됐다는 이유만으로 상승 배경으로 올리지 않는다. 관련 재료는 stock_related_materials, 사업 소개는 stock_business_profiles에 독립 저장한다.
