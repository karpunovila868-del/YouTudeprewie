# Supabase setup for YouTube Preview Generator

## 1. Create project in Supabase
- Open https://supabase.com
- Create new project
- Copy Project URL and anon key

## 2. Create .env in project root
Copy .env.example to .env and fill values:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

## 3. Add client
Create file src/lib/supabase.js with the client.

## 4. Enable Auth
- Supabase Dashboard -> Authentication -> Providers
- Enable Email sign in

## 5. Create SQL tables
Run SQL from schema.sql in Supabase SQL Editor.

## 6. Storage
Create buckets:
- photos
- generations

## 7. RLS
Enable row level security and policies from rls.sql.

## 8. Secrets for AI
Never store AI keys in frontend.
Use Supabase Edge Functions or backend server.

## 9. YouTube references
Enable **YouTube Data API v3** in Google Cloud, create a restricted API key, then set it only in Supabase:

```powershell
npx supabase secrets set YOUTUBE_API_KEY=your-key
npx supabase secrets set YOUTUBE_REGION_CODE=RU
npx supabase secrets set APP_ORIGINS=https://your-production-domain.example
npx supabase functions deploy youtube-references
```

The frontend calls the protected `youtube-references` function. The YouTube key must never be placed in `.env` or any `VITE_*` variable.
