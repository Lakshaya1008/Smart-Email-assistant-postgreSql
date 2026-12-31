# 📧 Answermark (Smart Email Assistant)

[![Java](https://img.shields.io/badge/Java-25-red?logo=java)](https://www.oracle.com/java/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2-brightgreen?logo=springboot)](https://spring.io/projects/spring-boot)
[![React](https://img.shields.io/badge/React-19-blue?logo=react)](https://react.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-DB-blue?logo=postgresql)](https://www.postgresql.org/)
![License](https://img.shields.io/badge/License-MIT-yellow)

**See what an email asks, tap your answers and get the reply.**

Paste an email you received. Answermark marks each thing it asks, offers a few answers to each, and builds your reply from the ones you tap. It can also write a summary and three ready replies. Built with **Spring Boot**, **React** and **Google Gemini**.

**Live:** https://answermark.lakshayajain.dev (the first request after a quiet spell can take a few minutes while the server wakes up)

![What the email asks](./assets/screenshots/email-asks.png)

---

## ✨ Features

- ✅ **Show what it asks**: each question is marked in the email, with answers to tap; edit the reply, then copy or save it
- 🤖 **Three replies at once**: a summary and three variations, with regenerate
- 🗒️ **Your notes**: say what the reply should say; the AI is told not to invent facts and to leave gaps such as `[date]`
- 🎭 **Six tones** and 🌍 **five reply languages** (English, Spanish, French, German, Hindi)
- 💾 **Saved replies**: search, filter by tone, date or favourites, delete, and export to CSV
- 📊 **Statistics**: totals, favourites, last 30 days, tones used and common subjects
- 🔐 **Accounts**: sign-up, sign-in by username, sign-out that also ends the sign-in on the server, and password reset by email
- 🚦 **Limits**: on sign-in attempts and on AI requests, per user and for the whole app
- 🌗 **Light and dark themes**, on desktop and mobile

---

## 🛠 Tech Stack

### Backend
- Java 25, Spring Boot 4.2 (Web MVC, Security, Data JPA)
- PostgreSQL, with Flyway migrations
- JWT authentication
- Google Gemini (`gemini-3.8-flash`, falling back to `gemini-3.5-flash-lite` when busy)
- Maven

### Frontend
- React 19, built with Vite
- GSAP for animations
- Plain CSS

---

## 🚀 Getting Started

You need Java 25, Node 22.22.2 or newer, PostgreSQL and a Gemini API key.

### Backend Setup

Set the variables listed in `local-secrets.env.example` in your shell, then:

```bash
cd Backend/email-writer-backend
./mvnw spring-boot:run
# Runs on http://localhost:8081 when SPRING_PROFILES_ACTIVE=dev
```

Or run the database and backend with `docker compose up` (port 8080). The website calls 8081 by default,
so with Docker set `REACT_APP_API_URL=http://localhost:8080` before `npm start`.

Password reset mail is sent through [Brevo](https://www.brevo.com/). Leave `BREVO_API_KEY` empty to switch it off.

### Frontend Setup

```bash
cd Frontend/email-writer-frontend
npm install
npm start
# Runs on http://localhost:3000 and calls the backend on 8081
```

### Tests

The backend tests need an empty database `emailwriter_test` with user and password `emailwriter`
(or set `TEST_DB_URL`, `TEST_DB_USERNAME`, `TEST_DB_PASSWORD`).

```bash
cd Backend/email-writer-backend && ./mvnw test
cd Frontend/email-writer-frontend && npm test
```

---

## 🌐 Deployment

- **Frontend**: [Vercel](https://vercel.com/)
- **Backend**: [Render](https://render.com/), built from the Dockerfile; health check at `/actuator/health`
- **Database**: PostgreSQL on [Neon](https://neon.tech/)
- **Backend variables**:
  - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`
  - `JWT_SECRET` (at least 64 characters)
  - `GEMINI_API_URL` = `https://generativelanguage.googleapis.com/v1beta`
  - `GEMINI_API_ENDPOINT` = `/models/gemini-3.8-flash:generateContent`
  - `GEMINI_API_KEY`
  - `CORS_ALLOWED_ORIGINS` = the frontend's address
  - `BREVO_API_KEY`, `MAIL_SENDER`, `WEBSITE_URL` (optional, for password reset mail)
  - `GEMINI_DAILY_LIMIT` (optional, AI requests a day for all users, default 500)
  - `FORWARD_HEADERS_STRATEGY` (optional). Sign-in limits are per client address, so check on your host that the app sees real addresses.
- **Frontend variable**: `REACT_APP_API_URL` = the backend's address

---

## 📸 Screenshots

The screenshots use made-up data, with sample text in place of the AI's replies.

### 🔹 Login & Registration
![Login](./assets/screenshots/login.png)
![Register](./assets/screenshots/register.png)

### 🔹 Answering an Email
![Email form](./assets/screenshots/email-generator.png)
![Email pasted in](./assets/screenshots/email-input.png)

### 🔹 Three Replies
![Generated replies](./assets/screenshots/generated-replies.png)

### 🔹 Saved Replies
![Saved replies](./assets/screenshots/saved-replies.png)

### 🔹 Statistics
![Statistics](./assets/screenshots/statistics.png)

---

## 🤝 Contributing

1. Fork the repo
2. Create a feature branch (`git checkout -b feature-name`)
3. Commit changes (`git commit -m "Add feature"`)
4. Push to branch (`git push origin feature-name`)
5. Open a Pull Request

---

## 👨‍💻 Author

**Lakshaya Jain**  
📌 B.Tech Final Year – CSE

---

## 📄 License

This project is licensed under the MIT License.
