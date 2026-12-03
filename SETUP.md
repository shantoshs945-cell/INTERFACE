# Maa Chef Amma — Private Dashboard Setup Guide

Follow these 4 quick steps to launch your private dashboard.

---

## Step 1: Create a NEW Supabase Project
1. Go to [supabase.com](https://supabase.com) and sign in.
2. Click **New project** (create a dedicated project separate from your public website).
3. Name it e.g. `maa-chef-amma-dashboard`, choose the **Mumbai (`ap-south-1`)** region for fastest speed in India, set a strong database password, and click **Create new project**.

---

## Step 2: Run the Database SQL
1. In your new Supabase project, open **SQL Editor** from the left sidebar.
2. Click **New query**, copy the entire contents of `supabase.sql`, paste it in, and click **Run**.
3. You should see `Success. No rows returned` — all 6 tables (`categories`, `products`, `variants`, `platforms`, `orders`, `order_items`) and Row Level Security policies are now active.

---

## Step 3: Lock Down Auth & Create Your Single Owner User
1. Go to **Authentication -> Sign In / Providers** (or **Authentication -> Settings**).
2. Turn **OFF** **"Allow new users to sign up"** (disable public sign-ups) and save.
3. Go to **Authentication -> Users**.
4. Click **Add user -> Create new user**.
5. Enter your owner email and a strong password, check **Auto Confirm User**, and click **Create user**.

---

## Step 4: Add Your Keys to `config.js` & Deploy on Vercel
1. In Supabase, go to **Project Settings -> API**.
2. Copy your **Project URL** and **anon / public key**.
3. Open `config.js` in this folder and paste them in:
   ```js
   window.MAA_CHEF_CONFIG = {
     SUPABASE_URL: "https://your-project-id.supabase.co",
     SUPABASE_ANON_KEY: "your-anon-key-here"
   };
   ```
4. Deploy as a static site on **Vercel**:
   - Push this folder to a private GitHub repository and import it in [vercel.com](https://vercel.com), **OR** run `npx vercel --prod` from this folder.
   - Framework Preset: **Other** (no build command, output directory `.`).
5. Open your Vercel URL on your phone (you can **Add to Home Screen** on iOS/Android for an app-like experience!) and laptop, sign in once with your owner email & password, and you'll stay logged in.

---

## First-Time In-App Setup
Because the app starts 100% empty:
1. Go to **Settings -> Platforms** and add your platforms (`Website`, `Instagram DM`, `Local WhatsApp`, and `Meesho` with **Bank-settled payout mode** turned ON).
2. Go to **Products** and add your categories, products, and variants.
3. Tap the gold **+ Add Order** button anytime to log orders!
