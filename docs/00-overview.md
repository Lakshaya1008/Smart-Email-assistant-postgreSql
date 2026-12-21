# Smart Email Assistant: overview

Source of truth for this codebase. Documents commit `3b6b7a6` on `main` (2026-04-07).

**Version check.** This is the newest of the four Smart Email repositories on the account. GitHub holds no deployment records for it and there is no Vercel config. The README and Dockerfile point to Render, but nothing in the repo shows which commit is live there.

**Labels used in all docs**

- **Broken**: the code, as written, does not do what it is supposed to do.
- **Risk**: works, but unsafe or fragile.
- **[inferred]**: a conclusion not read directly in code, such as framework behaviour or hosting. The app was read, not run.

## What the app does

A user registers and logs in, pastes an email they received, picks a tone and language, and gets a summary and suggested replies written by Google Gemini. They can copy or save replies, search and filter saved ones, mark favourites, export them as CSV, and see usage statistics.

The app does **not** connect to a mailbox. It never reads or sends email.

## Stack

| Layer | Actually used | README says |
|---|---|---|
| Backend | Java 17, Spring Boot 3.2.3, Spring MVC, Security, Data JPA, jjwt 0.11.5 | Java 24, Spring Boot 3.5.5, WebFlux (wrong) |
| Frontend | React 18 with Create React App, browser `fetch`, plain CSS | Axios (wrong) |
| Database | PostgreSQL | PostgreSQL |
| AI | Google Gemini REST API, called with `RestTemplate` | not described |
| Hosting | Render, Docker [inferred] | Render |

## How the parts connect

```
Browser (React SPA)
  |  fetch, "Authorization: Bearer <JWT>"
  v
Spring Boot API, /api/v1
  CORS -> JwtAuthenticationFilter -> Controller -> Service
                                                    |-> Repository -> PostgreSQL (users, saved replies)
                                                    |-> RestTemplate -> Gemini API
```

1. `index.js` wraps `App` in the notification and auth providers.
2. `App.js` shows Login/Register when there is no user. Otherwise it switches between `generator`, `saved` and `statistics` with React state. There is no router, so views have no URLs.
3. `services/api.js` adds the token to each request. On a 401 it deletes the token and reloads the page at `/`.
4. The backend filter validates the token and loads the user; services limit saved replies to that user.

## Repository layout

```
README.md, docker-compose.yml, local-secrets.env.example, assets/ (screenshots)
Backend/email-writer-backend/
  pom.xml, Dockerfile, Procfile, API_ENDPOINTS.md
  src/main/java/com/email/writer/
    config/ security/                 security, CORS, JWT, HTTP client
    controller/ service/              HTTP layer, business logic
    repository/ entity/ dto/          persistence and payloads
    exception/                        error responses
  src/test/                           5 test classes
Frontend/email-writer-frontend/src/
  components/ (Auth, EmailGenerator, SavedReplies, Layout, Common)
  context/ hooks/                     auth and notification state
  services/ utils/                    API client and helpers
```

## Sections

| Doc | Covers |
|---|---|
| [01-security-auth.md](01-security-auth.md) | Spring Security, JWT, register, login, health, error handling |
| [02-email-generation.md](02-email-generation.md) | Gemini calls and rate limiting |
| [03-saved-replies.md](03-saved-replies.md) | Save, search, favourites, statistics, export |
| [04-database.md](04-database.md) | Entities and queries |
| [05-frontend.md](05-frontend.md) | React app |
| [06-tests.md](06-tests.md) | Automated tests and gaps |
| [07-config-dependencies.md](07-config-dependencies.md) | Build, environment variables, deployment |
| [08-findings.md](08-findings.md) | What to fix, in order |
| [09-interview-guide.md](09-interview-guide.md) | Questions, answers, follow-ups |
