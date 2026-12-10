# SHEIKH AI — Backend API Reference (v4.8)

All endpoints are served from the Express server (`server.ts`) on port `3000`. Protected user endpoints require `Authorization: Bearer <Firebase_ID_Token>`. Google Workspace endpoints also accept `x-google-access-token` in request headers (never persisted to disk).

---

## 1. System Diagnostics, Security & Cross-Device Sync

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Basic health status (`{ status, modelConfigured, liveSupported }`) |
| `GET` | `/api/system/status` | Optional Bearer | Comprehensive subsystem probe across Gemini, Live API, Cloud Firestore, 768-dim Vector Memory, 11 Agents, Gmail/Calendar/Drive OAuth, Browser Engine, FCM Push, Scheduler, Sync, Cache & Rate Limiter |
| `GET` | `/api/security/audit` | Optional Bearer | Verified security controls, rate-limiter metrics, active Live sessions, active synced devices, and audit trail |
| `POST` | `/api/sync/device` | Bearer Required | Register or heartbeat a Web / Desktop / Android device with 30-day session expiration |
| `GET` | `/api/sync/devices` | Bearer Required | List active and revoked user device sessions |
| `DELETE` | `/api/sync/devices/:deviceId` | Bearer Required | Remotely revoke a Web / Desktop / Android device session |
| `GET` | `/api/sync/snapshot` | Bearer Required | Pull latest user preferences, conversations, messages, tasks, and server counts |
| `POST` | `/api/sync/push` | Bearer Required | Push offline/online LWW-merged delta and broadcast `sync_update` SSE to other active devices |
| `GET` | `/api/sync/stream` | Bearer Required | Server-Sent Events stream for real-time cross-device updates |
| `DELETE` | `/api/account` | Bearer Required | Permanently erase Cloud Firestore user profile & all subcollection records (requires `{ "confirm": "DELETE ACCOUNT" }`) and revoke Firebase refresh tokens |

---

## 2. Gemini Chat & Live Voice Core

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/chat/stream` | Optional Bearer | Streaming SSE response using `gemini-3.1-flash-lite` or `gemini-3.8-flash` with memory & doc context |
| `POST` | `/api/chat` | Optional Bearer | Single-turn JSON Gemini completion |
| `POST` | `/api/chat/title` | Public | Auto-generate concise 3–5 word conversation title |
| `GET` | `/api/live/health` | Public | Live WebSocket proxy readiness & active session count |
| `POST` | `/api/live/session` | Optional Bearer | Provision ephemeral Live audio session ticket |
| `DELETE` | `/api/live/session/:id` | Public | Terminate active Live session |
| `WS` | `/api/live` | Optional Token | Duplex 16kHz/24kHz PCM WebSocket bridge to `gemini-3.8-live` |

---

## 3. Multimodal, Documents, Research, Coding & Data Analysis

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/multimodal/capabilities` | Public | Supported file formats, MIME limits, and image generation availability |
| `POST` | `/api/multimodal/analyze` | Public | Multipart analysis (`image/*`, `audio/*`, `video/*`, PDF, DOCX, XLSX, CSV, TXT) — VQA, OCR, transcription, summarization, comparison |
| `POST` | `/api/multimodal/image/generate` | Public | Returns explicit `501` status explaining paid key requirement (free tier uses analysis only) |
| `POST` | `/api/documents/analyze` | Public | Deep parsing (`unpdf`, `mammoth`, `xlsx`, `jszip` PPTX) + structured tables, key findings, translation, comparison |
| `POST` | `/api/research` | Public | Standard executive dossier synthesis |
| `POST` | `/api/research/advanced` | Optional Bearer | Multi-mode research (`deep_research`, `fact_check`, `source_comparison`, `academic`, `url_analysis`) with URL inspection & citations |
| `POST` | `/api/coding/assist` | Public | Code generation, debugging, explanation, refactoring, SQL generation, diff comparison |
| `POST` | `/api/data/analyze` | Optional Bearer | Deterministic server-side statistics (mean, median, stdDev, IQR outliers, trend slope, Recharts series) + Gemini insights |

---

## 4. Persistent Memory Vault & Knowledge Vault (RAG)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `PUT` | `/api/memory/settings` | Bearer Required | Memory retention, consent & auto-extraction preferences |
| `GET` / `POST` | `/api/memory` | Bearer Required | List or manually store AES-256 encrypted memories |
| `PATCH` / `DELETE` | `/api/memory/:id` | Bearer Required | Approve/reject consent candidates, edit, or delete memory |
| `POST` | `/api/memory/search` | Bearer Required | Semantic Cloud Firestore 768-dim cosine similarity search (`gemini-embedding-2`) |
| `POST` | `/api/memory/extract` | Bearer Required | Extract consent-pending memories from conversation turns |
| `POST` | `/api/memory/summarize` | Bearer Required | Store episodic conversation summary & decisions |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/memory/tasks` | Bearer Required | Persistent follow-up task CRUD |
| `GET` / `DELETE` | `/api/memory/export`, `/api/memory/purge` | Bearer Required | Export full vault JSON or purge all vault memories |
| `GET` | `/api/knowledge/overview` | Bearer Required | Collections, indexed documents & storage quota stats |
| `POST` | `/api/knowledge/documents` | Bearer Required | Upload, parse, chunk, and 768-dim vector-index documents into Cloud Firestore |
| `POST` | `/api/knowledge/query` | Bearer Required | Vector-grounded RAG Q&A with page/chunk citations |

---

## 5. Multi-Agent Orchestrator, Computer Control, Google Workspace & Proactive Automation

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/orchestrator/workspace` | Bearer Required | 11 specialist agents, 22 registered tools, recent tasks & approvals |
| `POST` | `/api/orchestrator/tasks` | Bearer Required | Plan & execute multi-step agent mission (`observe`, `approval`, `autonomous`) |
| `POST` | `/api/orchestrator/approvals/:id/decide` | Bearer Required | Approve or reject paused consequential step & resume execution |
| `POST` | `/api/browser/navigate` | Bearer Required | SSRF-guarded Playwright headless Chromium navigation + screenshot & injection check |
| `POST` | `/api/browser/monitors` | Bearer Required | Save webpage URL content-hash monitor |
| `GET` | `/api/workspace/connections` | Bearer Required | Verify real Gmail, Calendar, Drive, Browser & Search status |
| `GET` / `POST` | `/api/workspace/gmail/*`, `/calendar/*`, `/drive/*` | Bearer + Google OAuth | Live Google Workspace operations (never caches OAuth tokens to disk) |
| `GET` | `/api/proactive/dashboard` | Bearer Required | Scheduler health, cron jobs, natural-language reminders, workflows, briefings & push tokens |
| `POST` | `/api/proactive/reminders` | Bearer Required | Parse natural-language schedule into persistent job |
| `GET` | `/api/proactive/notifications/stream` | Bearer Required | Real-time notification SSE stream |
