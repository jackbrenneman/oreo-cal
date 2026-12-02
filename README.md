# Oreo Advent Calendar

A tiny site for guessing each day's mystery Oreo flavor (Dec 1–24).

- No sign-in: enter your name once (it's remembered in your browser).
- Each day opens at midnight Eastern. Guess anytime after that, and change your guess whenever.
- After you guess, you see **who** else has guessed. At **8 PM Eastern** you also see **what** they guessed.
- The real flavor shows at 8 PM Eastern, but only to people who have guessed that day.
- The calendar maker sets answers and scores each guess from 0 to 1 at `/#admin` with a shared password.
- Points show next to each guess after 8 PM ET, and a **Standings** table totals everyone's points.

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
4. Run each file in [`supabase/migrations/`](supabase/migrations) in order, the same way (new query → paste → Run). They're safe to run more than once.
5. Get your **Project URL** and **anon / publishable key** from **Project Settings → API** (or the **Connect** button).

### 2. Vercel

1. Import this GitHub repo in Vercel. It detects Vite automatically.
2. Add two environment variables before deploying:
   - `VITE_SUPABASE_URL`: your Project URL, exactly `https://<ref>.supabase.co` with nothing after it
   - `VITE_SUPABASE_ANON_KEY`: your **publishable** key (`sb_publishable_...`), never the secret one

   If Vercel warns about the `VITE_` prefix, set the variables' type to **Config**. Both values are meant to be public.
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
- **Scoring:** on the admin page, click **Score guesses** under a day, then tap 0, 0.5 or 1 for each person, or type another value (e.g. 0.25) and press Enter. Scores can be given any time but only show after that day's 8 PM reveal. If someone changes their guess after being scored, their score is cleared so it can be re-scored.

## Notes

- Names are matched ignoring capitalization and extra spaces, so "Jack" and "jack " count as the same person.
- The year is set in `cal_year()` in `schema.sql` (currently 2026). To reuse the calendar next year, change it there and clear the old data with `delete from guesses; update days set answer = null;`.
- Every migration file is safe to run again.
