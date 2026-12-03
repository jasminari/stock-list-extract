# dev 검증 후 운영 배포

## 환경

- 운영: https://stock-list-extract.vercel.app (Vercel stock-list-extract)
- dev: https://stock-list-extract-dev.vercel.app/dev/market (별도 Vercel stock-list-extract-dev)
- dev만 `DEV_PREVIEW=1`. 운영 DB·DART·수집·인증 키를 dev로 복사하지 않는다.
- 현재 dev는 공개 시장 데이터 fixture를 사용하는 읽기 전용 UI 검증 환경이다. 로그인·관심종목 쓰기·자동수집 전체 통합환경은 아니다. 해당 기능을 검증하려면 별도 테스트 DB와 테스트 계정을 먼저 구성한다.
- `/dev/market`은 DEV_PREVIEW가 없는 운영에서 404다. dev의 데이터 쓰기 및 사용자 API는 차단한다. 기사 본문 GET만 허용한다.

## 브랜치 흐름 (2026-12-03부터)

```
기능 브랜치 → PR → dev  → stock-list-extract-dev 에 자동 배포 (테스트)
                    dev → PR → main → stock-list-extract 운영에 자동 배포
```

- GitHub 기본 브랜치는 `dev`다. 새 PR은 기본적으로 dev를 향한다.
- `main`은 보호되어 있다. PR로만 합칠 수 있고, 자동 검사(`check`)가 통과해야 하며 관리자도 직접 push할 수 없다. main으로 가는 PR은 `dev → main`만 연다.
- `dev`는 자동 검사 통과가 필요하다(관리자 직접 push는 허용).
- dev Vercel 프로젝트는 GitHub에 연결되어 dev 브랜치만 빌드한다(Ignored Build Step: `[ "$VERCEL_GIT_COMMIT_REF" != "dev" ]`). 다른 브랜치 push는 건너뛴다.
- 주의: 운영 프로젝트(stock-list-extract)는 PR마다 미리보기 배포를 만들고, 그 미리보기에는 운영 `POSTGRES_URL`이 들어간다. 미리보기에서 쓰기 동작을 시험하면 운영 데이터가 바뀐다.
- 수집 서버(Oracle)에서 도는 스크립트(`scripts/`)는 Vercel 배포와 별개다. dev 브랜치에 합쳐도 수집 서버는 바뀌지 않으므로 아래 3·9단계를 따로 거친다.

## 배포 순서

1. 작업별 변경 파일과 최신 운영 커밋을 확인한다. 관계없는 미완료 파일을 릴리스에 포함하지 않는다.
2. `npm run test:news`, `npm run test:push`, `npm run build`를 실행한다. 같은 검사가 GitHub Actions(`.github/workflows/quality.yml`)에서 모든 PR과 main·dev push마다 자동으로 실행된다. main에는 PR로만 합치고, 검사가 통과한 PR만 합친다.
3. 일별 기사 처리는 `node scripts/enrich-reasons.mjs --date YYYYMMDD --dry --force --report <검증파일>`로 먼저 실행한다. 기사·자료 날짜, 동일 회사, 계획/완료, 테마 제외, DART 날짜를 확인한다.
4. 개인 정보 없는 공개 종목 fixture만 dev에 갱신한다. 기능 브랜치를 PR로 dev에 합치면 dev 프로젝트에 자동 배포된다. `DEV_PREVIEW=1`이 dev에만 있는지 확인한다.
5. dev 실제 화면에서 7열, 20종목, 우선순위, 원문 링크, 정렬, 모바일 표시를 확인하고 캡처를 남긴다. DB 변경은 트랜잭션 검증 후 rollback하여 기존 주석 불변을 확인한다.
6. 추가형 migration을 먼저 적용한다. 검토한 일별 데이터는 별도 관련 재료 테이블에 반영하고 상승이유 주석을 덮어쓰지 않는다.
7. dev에서 확인을 마치면 `dev → main` PR을 연다. 검사를 통과한 PR을 main에 합치면 Vercel이 운영에 자동 배포한다. 운영에 나가면 안 되는 미완성 기능은 관리자 전용 또는 미리보기 스위치 뒤에 둔 채로 합친다. DEV_PREVIEW를 운영에 설정하지 않는다.
8. 인증된 운영 화면과 20종목을 재확인한다. 실패 시 이전 Ready 배포로 rollback하고 additive 테이블은 보존한다.
9. Oracle 수집 모듈은 기존 파일 백업 후 동일 검증본으로 교체한다. timer를 중복 실행하지 않고, 다음 자동수집 결과를 실제 화면까지 점검한다.

main의 Git 자동 배포는 켜져 있다(2026-11-24부터). main에 합쳐진 코드는 곧바로 운영 도메인에 반영되므로, main에 직접 push하지 않고 PR과 자동 검사를 거친다. 문제가 생기면 Vercel에서 이전 Ready 배포로 rollback한다. dev 프로젝트의 production 환경은 dev 도메인을 뜻하며 실제 서비스 운영과는 별도다.

## 표시 규칙

1. 기사에서 당일 상승과 명시적으로 연결된 기업 고유 재료: **상승 배경**.
2. 당일 상승과의 연결은 확인되지 않았으나 당일 기사에 최근 7일 이내 구체적 기업 사건이 있음: **관련 재료**. 자료 기준일과 보도일을 구분하고 연결 미확인 안내를 표시한다.
3. 위 둘이 없으면 리스트 날짜 이전 DART 공시의 **사업 소개**.

테마 동반상승·다른 회사 사건·일반 기대만 있는 글은 제외한다. 같은 날 보도됐다는 이유만으로 상승 배경으로 올리지 않는다. 관련 재료는 stock_related_materials, 사업 소개는 stock_business_profiles에 독립 저장한다.
