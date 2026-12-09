# Day 14 - Safe File Upload & Storage (Public Transport Companion)

Context: public transport companion app with route search and service disruption notices.

This implementation adds a safe upload flow for disruption notice attachments (PDF/PNG/JPEG) used by operations staff.

## Why files are needed in this context
Operations teams may attach an official disruption notice (for example station closure PDF or incident image) to a service disruption record that riders can review.

## Secure Upload Design

### API endpoints
- `POST /api/disruptions/upload` (ops role only)
  - multipart field: `noticeFile`
- `GET /api/disruptions/files/:id` (ops role only)

### Security controls implemented
1. Type validation
- Allowed MIME types: `application/pdf`, `image/png`, `image/jpeg`
- Unsupported types are rejected with `400 Invalid file type`.

2. Size validation
- Max upload size: `2 MB`
- Oversized files are rejected with `413 File too large`.

3. Non-user-controlled filename
- Original filename is sanitized for metadata only.
- Actual stored filename is generated server-side using date + random bytes.

4. Storage separation
- Private files are stored under `storage/private/disruption-docs/`.
- No direct static hosting is exposed from this folder.

5. Access checks
- Token authentication via `x-auth-token`.
- Role-based authorization (`ops` required) on both upload and download.

6. Failure handling
- Write uses exclusive flag (`wx`) to avoid collisions.
- If write partially fails, cleanup rollback removes file and returns `500 Upload failed`.
- Central multer error mapping handles size-limit failures consistently.

## Flow Diagram
```mermaid
flowchart TD
  A[Ops client uploads noticeFile] --> B[Auth token check]
  B -->|invalid| X1[401 Unauthorized]
  B --> C[Role check: ops]
  C -->|not ops| X2[403 Forbidden]
  C --> D[Multer parses multipart]
  D -->|size > 2MB| X3[413 File too large]
  D --> E[Validate MIME type]
  E -->|invalid type| X4[400 Invalid file type]
  E --> F[Generate server filename]
  F --> G[Write to private storage]
  G -->|write fail| X5[Rollback + 500 Upload failed]
  G --> H[Save metadata]
  H --> I[201 Created + file id]
```

## API Example
Upload request:
```bash
curl -X POST http://localhost:3014/api/disruptions/upload \
  -H "x-auth-token: token-ops" \
  -F "noticeFile=@./sample-notice.pdf;type=application/pdf"
```

Successful response example:
```json
{
  "id": "1",
  "originalName": "sample-notice.pdf",
  "size": 48213,
  "mimeType": "application/pdf",
  "message": "Disruption notice file uploaded safely"
}
```

## Verification Evidence
Run:
```bash
npm install
npm test
```

Tests verify:
- unauthorized upload rejected (`401`)
- non-ops role rejected (`403`)
- unsupported file type rejected (`400`)
- oversize file rejected (`413`)
- generated storage naming + protected retrieval access

(Actual test output is added after execution.)
