# Chris_seed Cloudflare 백엔드

이 폴더는 GitHub Pages에 종속되지 않는 Cloudflare Workers 백엔드의 첫 기반입니다. GitHub는 소스 코드 보관에만 사용하고, 실제 서비스는 Cloudflare에서 실행할 수 있습니다.

## 구성
- Workers: API 실행
- D1: 사용자, 세션, 문서, 문서 역사, ACL 규칙/그룹, 토론
- R2: 업로드 파일 저장소(버킷 연결만 준비됨)
- Turnstile: 추후 회원가입 폼에 연결할 봇 방지

## 배포 준비
1. Cloudflare 계정에서 Workers & Pages와 D1을 엽니다.
2. D1 데이터베이스 이름을 `chris-seed`로 생성합니다.
3. 생성된 database ID를 `wrangler.toml`의 `database_id`에 입력합니다.
4. R2에서 `chris-seed-files` 버킷을 만듭니다.
5. 터미널에서 이 폴더로 이동해 `npm install`을 실행합니다.
6. `npm run db:init`으로 스키마를 적용합니다.
7. `npx wrangler secret put ADMIN_SETUP_TOKEN`으로 충분히 긴 일회용 초기 설정 토큰을 등록합니다.
8. `npm run deploy`로 Worker를 배포합니다.
9. `POST /api/setup/admin`에 `{\"setupToken\":\"초기설정토큰\",\"password\":\"12자이상비밀번호\"}`를 보내 최초 관리자 계정을 생성합니다. 계정 생성 뒤에는 초기 설정 요청이 거부됩니다.

## API 초안
- `GET /api/health`
- `POST /api/setup/admin` (최초 관리자 1회 생성)
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/documents?q=`
- `GET /api/documents/:title`
- `PUT /api/documents/:title`
- `GET /api/discussions`
- `POST /api/discussions`
- `GET /api/discussions/:id/posts`
- `POST /api/discussions/:id/posts`
- `POST /api/files` (로그인 필요, 5MB 이하 공개 파일, GitHub Contents API로 Chris_seed-files 저장)

로그인 후 받은 토큰은 이후 API 요청의 `Authorization: Bearer <token>` 헤더에 전달합니다.

## 중요한 상태
이것은 백엔드 기반을 만드는 1차 단계입니다. 기존 `index.html`은 아직 브라우저 로컬 저장 방식을 사용하며 이 API에 연결되지 않았습니다. 따라서 지금 배포해도 기존 화면의 로그인/문서/ACL이 자동으로 서버 기반이 되지는 않습니다.

현재 첨부파일 업로드는 GitHub 저장소에 공개 파일로 저장합니다. 허용 형식은 PNG/JPEG/GIF/WebP/AVIF/PDF/TXT/CSV이며 파일당 최대 5MB입니다. 비공개 파일은 업로드하지 마세요.

운영 전 추가 보강:
- ACL 규칙을 서버에서 기본 거부 방식으로 강화하고 관리자 UI를 API에 연결
- Turnstile 검증 및 로그인 속도 제한
- 문서 편집 충돌 방지(If-Match/revision)
- 첨부파일 삭제/교체 API와 고아 파일 정리
- 보안 헤더, 로그/백업/복구 정책
- 기존 IndexedDB 문서/계정 데이터 이전

비밀번호는 PBKDF2-SHA-256으로 해시하고 세션 토큰은 해시 형태로 저장합니다. 실제 운영 전 보안 검토가 필요합니다.
