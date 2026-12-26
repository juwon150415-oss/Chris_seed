# Chris_seed Cloudflare 백엔드

이 폴더는 Cloudflare Workers 백엔드입니다. API는 Cloudflare에서 실행하고, 공개 첨부파일은 별도 저장소 `juwon150415-oss/Chris_seed-files`에 저장합니다.

## 구성
- Workers: API 실행
- D1: 사용자, 세션, 문서, 문서 역사, ACL 규칙/그룹, 토론
- GitHub Contents API: 공개 첨부파일 저장 (`Chris_seed-files`)

## 배포 준비
1. Cloudflare 계정에서 Workers & Pages와 D1을 엽니다.
2. D1 데이터베이스 이름을 `chris-seed`로 생성합니다.
3. 생성된 database ID를 `wrangler.toml`의 `database_id`에 입력합니다.
5. 터미널에서 이 폴더로 이동해 `npm install`을 실행합니다.
6. `npm run db:init`으로 스키마를 적용합니다.
7. `npx wrangler secret put ADMIN_SETUP_TOKEN`으로 충분히 긴 일회용 초기 설정 토큰을 등록합니다.
8. `npx wrangler secret put GITHUB_TOKEN`으로 `Chris_seed-files` 저장소에 대한 Contents 읽기/쓰기 권한만 가진 Fine-grained PAT를 등록합니다. 토큰은 절대 프런트엔드 코드나 GitHub 저장소에 넣지 마세요.
9. `npm run deploy`로 Worker를 배포합니다.
10. `POST /api/setup/admin`에 `{\"setupToken\":\"초기설정토큰\",\"password\":\"12자이상비밀번호\"}`를 보내 최초 관리자 계정을 생성합니다. 계정 생성 뒤에는 초기 설정 요청이 거부됩니다.
11. 위키의 파일 올리기 버튼을 누르고 Worker 주소를 입력한 뒤 서버 계정으로 로그인하면 업로드할 수 있습니다.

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
현재 파일 업로드 버튼은 Cloudflare API에 연결되어 있습니다. 단, 기존 위키 계정/문서/ACL 전체는 여전히 브라우저 로컬 저장 방식이며 서버 계정과는 별개입니다. 파일 업로드에는 Cloudflare 서버 계정이 필요합니다.

현재 첨부파일 업로드는 GitHub 저장소에 공개 파일로 저장합니다. 허용 형식은 PNG/JPEG/GIF/WebP/AVIF/PDF/TXT/CSV이며 파일당 최대 5MB입니다. 비공개 파일은 업로드하지 마세요.

운영 전 추가 보강:
- ACL 규칙을 서버에서 기본 거부 방식으로 강화하고 관리자 UI를 API에 연결
- Turnstile 검증 및 로그인 속도 제한
- 문서 편집 충돌 방지(If-Match/revision)
- 첨부파일 삭제/교체 API와 고아 파일 정리
- 보안 헤더, 로그/백업/복구 정책
- 기존 IndexedDB 문서/계정 데이터 이전

비밀번호는 PBKDF2-SHA-256으로 해시하고 세션 토큰은 해시 형태로 저장합니다. 실제 운영 전 보안 검토가 필요합니다.
