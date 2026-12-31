# 📧 Answermark – Smart Email Assistant  

[![Java](https://img.shields.io/badge/Java-25-red?logo=java)](https://www.oracle.com/java/)  
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2-brightgreen?logo=springboot)](https://spring.io/projects/spring-boot)  
[![React](https://img.shields.io/badge/React-19-blue?logo=react)](https://reactjs.org/)  
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-DB-blue?logo=postgresql)](https://www.postgresql.org/)  
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)  

**Answermark** is an AI-powered email assistant that helps you **write, summarize, and customize email replies** with different tones. Built with **Spring Boot (Backend)** and **React (Frontend)**.  

🔗 [Live Demo](https://answermark.lakshayajain.dev)

---

## ✨ Features  

- ✅ Answer Ask by Ask – Paste an email and Answermark marks what it asks (up to 12 things). Tap an answer for each and your reply is written, ready to edit, copy or save  
- 🤖 AI-Powered Reply Generation – Smart suggestions for professional and casual emails  
- 📝 Email Summarization – Quickly condense long emails into short summaries  
- 🎭 Tone Selection – Six tones, from professional to casual  
- 🌍 Five reply languages  
- 📋 Copy-to-Clipboard – One-click copy for generated responses  
- 💾 Saved Replies – Save, manage, and reuse frequently used email responses  
- ❤️ Favorites – Mark important replies as favorites for quick access  
- 📤 Export Replies – Download saved replies for external use or backup  
- 📊 Statistics Dashboard – Track usage patterns, tone distribution, and activity  
- 📱 Responsive UI – Works across desktop and mobile  
- 🌗 Light and Dark Themes – Switch before or after signing in  
- 🔑 Forgot Password – A reset link by email that works once, for 30 minutes (needs the mail settings below)  


---

## 🛠 Tech Stack  

### Backend  
- Java 25, Spring Boot 4.2 (Web MVC, Security, Data JPA)  
- PostgreSQL, with Flyway migrations  
- JWT Authentication  
- Google Gemini (`gemini-3.8-flash`)  
- Maven  

### Frontend  
- React 19, built with Vite  
- Plain CSS  

---

## 🚀 Getting Started  

You need Java 25, Node 22.22.2 or newer and PostgreSQL.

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
- **Backend**: [Render](https://render.com/), at https://api.answermark.lakshayajain.dev  
- **Database**: PostgreSQL on [Neon](https://neon.com/)  
- **Backend variables**:  
  - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`  
  - `JWT_SECRET` (at least 64 characters)  
  - `GEMINI_API_URL` = `https://generativelanguage.googleapis.com/v1beta`  
  - `GEMINI_API_ENDPOINT` = `/models/gemini-3.8-flash:generateContent`  
  - `GEMINI_API_KEY`  
  - `CORS_ALLOWED_ORIGINS` = the frontend's address  
  - `GEMINI_DAILY_LIMIT` (optional, AI requests a day for all users, default 500)  
  - `FORWARD_HEADERS_STRATEGY` (optional). Sign-in limits are per client address, so check on your host that the app sees real addresses.  
  - `BREVO_API_KEY`, `MAIL_SENDER`, `WEBSITE_URL` (optional, for password reset mail sent through [Brevo](https://www.brevo.com/): the API key, a sender address verified there, and the website's address. Reset mail is off if any of them is empty.)  
- **Frontend variable**: `REACT_APP_API_URL` = the backend's address  
- **Using your own backend address**: also change `connect-src` in `Frontend/email-writer-frontend/vercel.json`, which only allows the address above.  

---

## 📸 Screenshots  

### 🔹 Login & Registration  
![Login](./assets/screenshots/login.png)  
![Register](./assets/screenshots/register.png)  

### 🔹 Email Generator  
![Email Generator Form](./assets/screenshots/email-generator.png)  
![Generated Replies](./assets/screenshots/generated-replies.png)  

### 🔹 Saved Replies  
![Saved Replies](./assets/screenshots/saved-replies.png)  

### 🔹 Statistics Dashboard  
![Statistics](./assets/screenshots/statistics.png)  

### 🔹 Email Input  
![Email Input](./assets/screenshots/email-input.png)  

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
