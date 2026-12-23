# Supabase setup

The POS uses Supabase Auth and Postgres directly. No local database server or PHP API is needed for the POS. The app only needs the project's public URL and anon/publishable key; row-level security isolates each account's orders.

1. Create a Supabase account and a project on the [free plan](https://supabase.com/pricing). A free project includes 500 MB of database storage; free projects may pause after one week of inactivity. Check Supabase's pricing page for current limits.
2. In your project's **SQL Editor**, run [`schema.sql`](./schema.sql). It creates an empty order table and per-user RLS policies; it inserts no sample orders.
3. In **Project Settings → API**, copy the Project URL and the `anon`/publishable key.
4. In the repository root, copy `.env.example` to `.env.local` and fill in both values:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-or-publishable-key
   ```

5. Run `npm run dev`, then choose **Create an account** in the POS. If email confirmation is enabled in Supabase Auth, confirm the message before signing in.

Do not place a Supabase `service_role` or secret key in `.env.local`, frontend code, or any `VITE_*` variable. The public anon key is designed for browser use only because RLS restricts database access to the signed-in user's own rows.

Browser-only orders saved by the earlier version are offered for import after signing in. The Supabase database starts empty.
