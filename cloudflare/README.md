# Chris_seed Cloudflare 백엔드

이 폴더는 Cloudflare Workers 백엔드입니다. API는 Cloudflare에서 실행하고, 공개 첨부파일은 별도 저장소 `juwon150415-oss/Chris_seed-files`에 저장합니다.

## 구성
- Workers: API 실행
- D1: 사용자, 세션, 문서, 문서 역사, ACL 규칙/그룹, 토론
- GitHub Contents API: 공개 첨부파일 저장 (`Chris_seed-files`)

## 배포 준비 (GitHub Actions 방식, 휴대폰에서도 설정 가능)

1. Cloudflare 대시보드에서 계정 ID를 확인합니다.
2. Cloudflare API Token을 만듭니다. 권한은 해당 계정의 **Workers Scripts: Edit**, **D1: Edit**만 부여하고, 계정 범위도 본인 계정으로 제한합니다.
3. GitHub 저장소 `Chris_seed`의 **Settings → Secrets and variables → Actions → New repository secret**에서 아래 4개 Secret을 등록합니다.
   - `CLOUDFLARE_API_TOKEN`: 2번에서 만든 Cloudflare API Token
   - `CLOUDFLARE_ACCOUNT_ID`: Cloudflare 계정 ID
   - `FILES_GH_TOKEN`: `Chris_seed-files` 저장소 하나에만 Contents 읽기/쓰기 권한을 부여한 Fine-grained GitHub token
   - `ADMIN_SETUP_TOKEN`: 길고 임의적인 일회용 초기 설정 문자열 (비밀번호와 다르게 설정)
4. GitHub 저장소의 **Actions → Deploy Chris_seed Cloudflare Worker → Run workflow**를 실행합니다.
5. 실행이 성공하면 Worker 주소는 보통 `https://chris-seed-api.<계정별-subdomain>.workers.dev` 형태입니다. Cloudflare Workers 대시보드에서 실제 주소를 확인합니다.
6. 최초 관리자 계정은 Worker의 `POST /api/setup/admin`에 `{"setupToken":"초기 설정 문자열","password":"12자 이상 관리자 비밀번호"}` JSON을 보내 생성합니다. 사용자명은 `관리자`입니다. 성공 후에는 `ADMIN_SETUP_TOKEN` Secret을 그대로 보관해도 됩니다. 이미 관리자 계정이 생성되면 D1의 사용자 수 검사 때문에 초기 설정 API는 다시 사용할 수 없습니다.
7. 위키의 파일 올리기 버튼을 누르고 Worker 주소를 입력한 뒤 서버 계정으로 로그인합니다.

**보안:** 어떤 토큰도 채팅에 보내지 마세요. GitHub 공개 저장소 파일은 누구나 볼 수 있습니다. 초기 관리자 비밀번호는 안전한 곳에 보관하세요.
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

현재 첨부파일 업로드는 GitHub 저장소에 공개 파일로 저장합니다. 허용 형식은 PNG/JPEG/GIF/WebP/AVIF/PDF/TXT/CSV이며 파일당 최대 5MB, 계정당 하루 10개입니다. 비공개 파일은 업로드하지 마세요.

운영 전 추가 보강:
- ACL 규칙을 서버에서 기본 거부 방식으로 강화하고 관리자 UI를 API에 연결
- Turnstile 검증 및 로그인 속도 제한
- 문서 편집 충돌 방지(If-Match/revision)
- 첨부파일 삭제/교체 API와 고아 파일 정리
- 보안 헤더, 로그/백업/복구 정책
- 기존 IndexedDB 문서/계정 데이터 이전

비밀번호는 PBKDF2-SHA-256으로 해시하고 세션 토큰은 해시 형태로 저장합니다. 실제 운영 전 보안 검토가 필요합니다.
