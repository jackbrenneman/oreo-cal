# Oreo Advent Calendar

A tiny site for guessing each day's mystery Oreo flavor (Dec 1–24).

- No sign-in: enter your name once (it's remembered in your browser).
- Each day opens at midnight Eastern. Guess anytime after that, and change your guess whenever.
- After you guess, you see **who** else has guessed. At **8 PM Eastern** you also see **what** they guessed.
- The real flavor shows at 8 PM Eastern, but only to people who have guessed that day.
- The calendar maker sets answers at `/#admin` with a shared password.

The rules are enforced in the database (`supabase/schema.sql`), not just in the browser, so the answer can't be read early from the API.

Stack: React + Vite, Supabase (Postgres), hosted on Vercel.

## Setup

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com) (free tier is fine).
2. Open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
3. In a new query, set the admin password (replace `CHANGE-ME`):

   ```sql
   insert into public.settings (key, value)
   values ('admin_password_hash', extensions.crypt('CHANGE-ME', extensions.gen_salt('bf')))
   on conflict (key) do update set value = excluded.value;
   ```

   Run it again with a new password any time you want to change it.
4. Get your **Project URL** and **anon / publishable key** from **Project Settings → API** (or the **Connect** button).

### 2. Vercel

1. Import this GitHub repo in Vercel. It detects Vite automatically.
2. Add two environment variables before deploying:
   - `VITE_SUPABASE_URL`: your Project URL
   - `VITE_SUPABASE_ANON_KEY`: your anon / publishable key
3. Deploy. If you add or change the variables later, redeploy, since they're baked in at build time.

### Running locally

```bash
cp .env.example .env    # then fill in the two values
npm install
npm run dev
```

## Using it

- **Everyone:** open the site, enter your name, tap today's cookie, and guess.
- **Calendar maker:** go to `https://<your-site>/#admin`, enter the password, and type in each day's flavor. You can fill in all of them ahead of time; nobody sees one before 8 PM on its day.

## Notes

- Names are matched ignoring capitalization and extra spaces, so "Jack" and "jack " count as the same person.
- The year is set in `cal_year()` in `schema.sql` (currently 2026). To reuse the calendar next year, change it there and clear the old data with `delete from guesses; update days set answer = null;`.
