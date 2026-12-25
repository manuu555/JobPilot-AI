# Connect MongoDB Atlas + Google Gemini API + Gmail Direct Send

Create `backend/.env` (copy from `backend/.env.example`) and add your credentials:

```env
# 1. MongoDB Atlas (replaces local JSON dev store with real MongoDB)
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/jobpilot_ai?retryWrites=true&w=majority
MONGODB_DB_NAME=jobpilot_ai

# 2. Google Gemini API (powers real automatic cover letters & answers — NO Python needed!)
GEMINI_API_KEY=AIzaSy...your-google-ai-studio-key
GEMINI_MODEL=gemini-2.0-flash

# 3. Gmail SMTP Direct Send (sends REAL application emails with your resume PDF/DOCX attached)
# Use a 16-character Google App Password (Google Account → Security → 2-Step Verification → App passwords)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=youremail@gmail.com
SMTP_PASS=abcd efgh ijkl mnop
SMTP_FROM="Your Name <youremail@gmail.com>"

# 4. Optional: Official Employer Greenhouse Submission Key
GREENHOUSE_API_KEY=
```

Restart `npm run dev` after saving `backend/.env`. Check live green status badges inside **Auto-Apply**.
