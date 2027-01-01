# 📧 Answermark – Smart Email Assistant

[![Java](https://img.shields.io/badge/Java-25-red?logo=java)](https://www.oracle.com/java/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2-brightgreen?logo=springboot)](https://spring.io/projects/spring-boot)
[![React](https://img.shields.io/badge/React-19-blue?logo=react)](https://react.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-DB-blue?logo=postgresql)](https://www.postgresql.org/)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

**See what an email asks, tap your answers and get the reply.**

**Answermark** is an AI-powered email assistant. Paste an email you received and it marks each thing it asks, offers a few answers to each, and builds your reply from the ones you tap. It can also write a summary and three ready replies. Built with **Spring Boot**, **React** and **Google Gemini**.

🔗 [Live Demo](https://answermark.lakshayajain.dev) (the first request after a quiet spell can take a few minutes while the server wakes up)

![What the email asks](./assets/screenshots/email-asks.png)

---

## ✨ Features

- ✅ **Answer ask by ask**: what the email asks is marked (up to 12 things); tap an answer for each, then edit, copy or save the reply
- 🎟️ **Free trial**: **Try it free** on the sign-in screen gives each browser 2 tries without an account, and nothing is saved (also limited to 5 a day per network and 50 a day for all visitors)
- 🤖 **Three replies at once**: a summary and three variations, with regenerate
- 🗒️ **Your notes**: say what the reply should say; the AI is told not to invent facts and to leave gaps such as `[date]`
- 🎭 **Six tones** and 🌍 **five reply languages** (English, Spanish, French, German, Hindi)
- 💾 **Saved replies**: search, filter by tone, date or favourites, delete, and export to CSV
- 📊 **Statistics**: totals, favourites, last 30 days, tones used and common subjects
- 🔐 **Accounts**: sign-up, sign-in with a username or email, and sign-out that also ends the sign-in on the server
- 🔑 **Forgot password**: a reset link by email that works once, for 30 minutes (needs the mail settings below)
- 🚦 **Limits**: on sign-in attempts and on AI requests, per user and for the whole app
- 🌗 **Light and dark themes**: switch before or after signing in
- 📱 **Responsive**: works on desktop and mobile

---

## 🛠 Tech Stack

### Backend
- Java 25, Spring Boot 4.2 (Web MVC, Security, Data JPA)
- PostgreSQL, with Flyway migrations
- JWT authentication: 15 minute tokens, renewed by a rotating HttpOnly refresh cookie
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

- **Website**: [Vercel](https://vercel.com/), at https://answermark.lakshayajain.dev
- **Backend**: [Render](https://render.com/), built from the Dockerfile, at https://api.answermark.lakshayajain.dev (health check at `/actuator/health`)
- **Database**: PostgreSQL on [Neon](https://neon.com/)
- **Backend variables**:
  - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`
  - `JWT_SECRET` (at least 64 characters)
  - `GEMINI_API_URL` = `https://generativelanguage.googleapis.com/v1beta`
  - `GEMINI_API_ENDPOINT` = `/models/gemini-3.8-flash:generateContent`
  - `GEMINI_API_KEY`
  - `CORS_ALLOWED_ORIGINS` = the frontend's address
  - `GEMINI_DAILY_LIMIT` (optional, AI requests a day for all users, default 500)
  - `GUEST_DAILY_LIMIT` (optional, free tries a day for all visitors together, default 50)
  - `FORWARD_HEADERS_STRATEGY` (optional). Sign-in limits are per client address, so check on your host that the app sees real addresses.
  - `BREVO_API_KEY`, `MAIL_SENDER`, `WEBSITE_URL` (optional, for password reset mail sent through [Brevo](https://www.brevo.com/): the API key, a sender address verified there, and the website's address. Reset mail is off if any of them is empty.)
- **Frontend variable**: `REACT_APP_API_URL` = the backend's address
- **Using your own backend address**: also change `connect-src` in `Frontend/email-writer-frontend/vercel.json`, which only allows the address above.

---

## 📸 Screenshots

The screenshots use made-up data, with sample text in place of the AI's replies.

### 🔹 Login & Registration
![Login](./assets/screenshots/login.png)
![Register](./assets/screenshots/register.png)

### 🔹 Free Trial
![Free trial](./assets/screenshots/free-trial.png)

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
📌 B.Tech CSE, VIT, 2026

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
