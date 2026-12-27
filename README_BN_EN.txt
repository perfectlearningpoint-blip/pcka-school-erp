PERFECT CREATIVE KIDS ACADEMY — ONLINE ERP V3.1

এই সংস্করণটি Supabase PostgreSQL ডেটাবেজ + Render Free Web Service-এর জন্য প্রস্তুত করা হয়েছে।
লোকাল SQLite / better-sqlite3 আর প্রয়োজন নেই; ফলে Windows-এ Python বা Visual Studio C++ Build Tools ইনস্টল করতে হবে না।

প্রধান মডিউল: শিক্ষার্থী, শিক্ষক, উপস্থিতি, নম্বর, রেজাল্ট শিট, ফি, ব্যবহারকারী ও ভূমিকা।
অ্যাডমিন ড্যাশবোর্ডে ম্যানুয়াল JSON Backup এবং Restore যুক্ত আছে।

গুরুত্বপূর্ণ ফ্রি-প্ল্যান সীমাবদ্ধতা:
- Render Free web service ১৫ মিনিট নিষ্ক্রিয় থাকলে sleep করে; প্রথম ভিজিটে প্রায় ১ মিনিট লাগতে পারে। এর local filesystem স্থায়ী নয়।
- Supabase Free-তে 500 MB database; কম activity থাকলে ৭ দিন পর project pause হতে পারে।
- Supabase Free-তে স্বয়ংক্রিয় দৈনিক backup নেই। তাই অ্যাডমিন প্যানেল থেকে নিয়মিত JSON backup ডাউনলোড করে Google Drive/কম্পিউটারে রাখুন।
- বাস্তব শিক্ষার্থীর সংবেদনশীল তথ্য ব্যবহারের আগে security ও restore test করুন। ফ্রি হোস্টিং production-grade guarantee নয়।

DEPLOYMENT (প্রথমবার সেটআপ):
1. GitHub-এ একটি private repository খুলে এই project-এর সব ফাইল upload করুন। public repository না করাই ভালো।
2. Supabase-এ Free project তৈরি করুন: https://supabase.com/dashboard
3. Supabase Project Settings > Database থেকে PostgreSQL URI connection string কপি করুন। URI-তে আপনার database password বসান। এটি কাউকে দেবেন না।
4. Render-এ GitHub দিয়ে sign in করে New > Web Service নির্বাচন করুন; repository connect করুন।
5. Build Command: npm install; Start Command: npm start; Plan: Free.
6. Render Environment-এ DATABASE_URL, SESSION_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD, NODE_ENV সেট করুন। ADMIN_PASSWORD কমপক্ষে ১২ অক্ষরের শক্তিশালী password হবে। SESSION_SECRET দীর্ঘ random string হবে।
7. Deploy শেষ হলে Render-এর দেওয়া https://....onrender.com লিংক খুলুন। প্রথম admin account হবে ADMIN_USERNAME / ADMIN_PASSWORD।
8. লগইন করে password গোপন রাখুন। নিয়মিত Backup ডাউনলোড করুন।

BACKUP / RESTORE:
- অ্যাডমিন হিসেবে Dashboard > ডেটা ব্যাকআপ ও পুনরুদ্ধার > ডেটা ব্যাকআপ ডাউনলোড।
- Restore করলে বর্তমান সব business records ব্যাকআপ ফাইলের records দিয়ে replace হবে। Restore-এর আগে বর্তমান backup নিন।
- Backup JSON-এ user password hash রাখা হয় না; user accounts ডেটাবেজে থাকে।

নোট:
- এই ZIP-এ কোনও live website link বা hosted database credentials নেই। GitHub, Supabase ও Render account owner-কে নিজের অ্যাকাউন্টে deploy করতে হবে।
- আগের V3 SQLite database-এর পুরোনো records এই নতুন PostgreSQL database-এ স্বয়ংক্রিয়ভাবে কপি হবে না। পুরোনো local database-এ বাস্তব তথ্য থাকলে deploy করার আগে আলাদা migration দরকার।
- বর্তমান server-side sessions in-memory; server restart হলে ব্যবহারকারীকে আবার login করতে হবে। Business records PostgreSQL-এ থাকে।
