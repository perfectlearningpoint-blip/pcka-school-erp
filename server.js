const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const path = require('path');

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error('SESSION_SECRET is required and must be at least 32 characters.');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required. Add the Supabase PostgreSQL connection string.');
  process.exit(1);
}
const app = express();
const PORT = Number(process.env.PORT || 3000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5 });

async function initDb() {
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','teacher','accountant')),
    active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY, type TEXT NOT NULL, payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_records_type ON records(type)');
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM users');
  if (!rows[0].n) {
    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_PASSWORD;
    if (!password || password.length < 12) throw new Error('Set ADMIN_PASSWORD (at least 12 characters) before first deployment.');
    const hash = bcrypt.hashSync(password, 12);
    await pool.query('INSERT INTO users(username,password_hash,display_name,role) VALUES($1,$2,$3,$4)', [username, hash, 'School Administrator', 'admin']);
    console.log(`Initial admin created: ${username}`);
  }
}
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '12mb' }));
app.use(session({ secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 8*60*60*1000 } }));
const loginLimiter = rateLimit({ windowMs: 15*60*1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false });
const safeUser = u => ({ id: Number(u.id), username: u.username, displayName: u.display_name, role: u.role });
function auth(req,res,next){ if(!req.session.user) return res.status(401).json({error:'লগইন প্রয়োজন'}); next(); }
function roles(...allowed){ return (req,res,next)=>{ if(!req.session.user) return res.status(401).json({error:'লগইন প্রয়োজন'}); if(!allowed.includes(req.session.user.role)) return res.status(403).json({error:'এই কাজের অনুমতি নেই'}); next(); }; }
const TYPES = ['students','teachers','attendance','marks','fees'];
app.get('/api/health',(req,res)=>res.json({ok:true,version:'3.1.0',database:'postgres'}));
app.post('/api/login',loginLimiter,async(req,res)=>{
 try { const {username,password}=req.body||{}; if(typeof username!=='string'||typeof password!=='string') return res.status(400).json({error:'ইউজারনেম ও পাসওয়ার্ড দিন'});
  const {rows}=await pool.query('SELECT * FROM users WHERE username=$1 AND active=TRUE',[username.trim()]); const user=rows[0];
  if(!user||!bcrypt.compareSync(password,user.password_hash)) return res.status(401).json({error:'ইউজারনেম বা পাসওয়ার্ড সঠিক নয়'});
  req.session.regenerate(err=>{ if(err)return res.status(500).json({error:'সেশন তৈরি করা যায়নি'}); req.session.user=safeUser(user); res.json({user:req.session.user}); });
 } catch(e){ console.error(e); res.status(500).json({error:'লগইন করা যায়নি'}); }
});
app.post('/api/logout',auth,(req,res)=>req.session.destroy(()=>{res.clearCookie('connect.sid');res.json({ok:true});}));
app.get('/api/me',auth,(req,res)=>res.json({user:req.session.user}));
app.get('/api/records/:type',auth,async(req,res)=>{
 const type=req.params.type;if(!TYPES.includes(type))return res.status(404).json({error:'অজানা মডিউল'});
 try { const {rows}=await pool.query('SELECT id,payload FROM records WHERE type=$1 ORDER BY created_at DESC',[type]); res.json(rows.map(x=>({id:x.id,...x.payload}))); }
 catch(e){console.error(e);res.status(500).json({error:'তথ্য আনা যায়নি'});}
});
app.post('/api/records/:type',auth,async(req,res)=>{
 const type=req.params.type;if(!TYPES.includes(type))return res.status(404).json({error:'অজানা মডিউল'});
 const allowed=type==='fees'?['admin','accountant']:type==='teachers'?['admin']:['admin','teacher'];if(!allowed.includes(req.session.user.role))return res.status(403).json({error:'এই মডিউলে তথ্য যোগ করার অনুমতি নেই'});
 const payload=req.body||{};delete payload.id;
 try {
  if(type==='attendance'||type==='marks'){
   const {rows}=await pool.query('SELECT id,payload FROM records WHERE type=$1',[type]);
   const existing=rows.find(row=>type==='attendance'?(row.payload.student===payload.student&&row.payload.date===payload.date):(row.payload.student===payload.student&&row.payload.exam===payload.exam&&row.payload.year===payload.year&&row.payload.subject===payload.subject));
   if(existing){await pool.query('UPDATE records SET payload=$1::jsonb,updated_at=NOW() WHERE id=$2',[JSON.stringify(payload),existing.id]);return res.json({id:existing.id,...payload,updated:true});}
  }
  const id=Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  await pool.query('INSERT INTO records(id,type,payload) VALUES($1,$2,$3::jsonb)',[id,type,JSON.stringify(payload)]);res.status(201).json({id,...payload});
 }catch(e){console.error(e);res.status(409).json({error:'রেকর্ড সংরক্ষণ করা যায়নি'});}
});
app.put('/api/records/:type/:id',auth,async(req,res)=>{
 const type=req.params.type;if(!TYPES.includes(type))return res.status(404).json({error:'অজানা মডিউল'});
 const allowed=type==='fees'?['admin','accountant']:type==='teachers'?['admin']:['admin','teacher'];if(!allowed.includes(req.session.user.role))return res.status(403).json({error:'এই মডিউলে সম্পাদনার অনুমতি নেই'});
 const payload=req.body||{};delete payload.id;try{const r=await pool.query('UPDATE records SET payload=$1::jsonb,updated_at=NOW() WHERE id=$2 AND type=$3',[JSON.stringify(payload),req.params.id,type]);if(!r.rowCount)return res.status(404).json({error:'রেকর্ড পাওয়া যায়নি'});res.json({id:req.params.id,...payload});}catch(e){console.error(e);res.status(500).json({error:'সম্পাদনা করা যায়নি'});}
});
app.delete('/api/records/:type/:id',roles('admin'),async(req,res)=>{const type=req.params.type;if(!TYPES.includes(type))return res.status(404).json({error:'অজানা মডিউল'});try{const r=await pool.query('DELETE FROM records WHERE id=$1 AND type=$2',[req.params.id,type]);if(!r.rowCount)return res.status(404).json({error:'রেকর্ড পাওয়া যায়নি'});res.json({ok:true});}catch(e){console.error(e);res.status(500).json({error:'মুছতে সমস্যা হয়েছে'});}});
app.get('/api/users',roles('admin'),async(req,res)=>{try{const {rows}=await pool.query('SELECT id,username,display_name AS "displayName",role,active FROM users ORDER BY id');res.json(rows);}catch(e){res.status(500).json({error:'ব্যবহারকারীর তালিকা আনা যায়নি'});}});
app.post('/api/users',roles('admin'),async(req,res)=>{const {username,password,displayName,role}=req.body||{};if(!/^[a-zA-Z0-9._-]{3,32}$/.test(username||'')||typeof password!=='string'||password.length<10||!displayName||!['admin','teacher','accountant'].includes(role))return res.status(400).json({error:'সঠিক তথ্য দিন। পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।'});try{const hash=bcrypt.hashSync(password,12);const {rows}=await pool.query('INSERT INTO users(username,password_hash,display_name,role) VALUES($1,$2,$3,$4) RETURNING id',[username,hash,displayName,role]);res.status(201).json({id:Number(rows[0].id),username,displayName,role,active:true});}catch(e){res.status(409).json({error:'এই ইউজারনেম আগে থেকেই আছে'});}});
app.patch('/api/users/:id/active',roles('admin'),async(req,res)=>{if(Number(req.params.id)===req.session.user.id)return res.status(400).json({error:'নিজের অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না'});try{const {rows}=await pool.query('UPDATE users SET active=$1 WHERE id=$2 RETURNING id',[!!req.body.active,req.params.id]);if(!rows.length)return res.status(404).json({error:'ব্যবহারকারী পাওয়া যায়নি'});res.json({ok:true});}catch(e){res.status(500).json({error:'পরিবর্তন করা যায়নি'});}});
// Manual JSON backup. The password hashes are intentionally excluded from the downloadable file.
app.get('/api/backup',roles('admin'),async(req,res)=>{try{const [records,users]=await Promise.all([pool.query('SELECT id,type,payload,created_at,updated_at FROM records ORDER BY created_at'),pool.query('SELECT id,username,display_name,role,active,created_at FROM users ORDER BY id')]);res.setHeader('Content-Disposition',`attachment; filename="pcka-backup-${new Date().toISOString().slice(0,10)}.json"`);res.json({format:'pcka-erp-backup',version:1,createdAt:new Date().toISOString(),records:records.rows,users:users.rows});}catch(e){console.error(e);res.status(500).json({error:'ব্যাকআপ তৈরি করা যায়নি'});}});
app.post('/api/restore',roles('admin'),async(req,res)=>{const b=req.body;if(!b||b.format!=='pcka-erp-backup'||!Array.isArray(b.records))return res.status(400).json({error:'ব্যাকআপ ফাইলটি সঠিক নয়'});const client=await pool.connect();try{await client.query('BEGIN');await client.query('DELETE FROM records');for(const r of b.records){if(!TYPES.includes(r.type)||typeof r.id!=='string'||!r.payload||typeof r.payload!=='object')throw new Error('Invalid backup record');await client.query('INSERT INTO records(id,type,payload) VALUES($1,$2,$3::jsonb)',[r.id,r.type,JSON.stringify(r.payload)]);}await client.query('COMMIT');res.json({ok:true,restored:b.records.length});}catch(e){await client.query('ROLLBACK');console.error(e);res.status(400).json({error:'ব্যাকআপ পুনরুদ্ধার করা যায়নি; আগের ডেটা অপরিবর্তিত আছে'});}finally{client.release();}});
app.use(express.static(path.join(__dirname,'public')));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
initDb().then(()=>app.listen(PORT,()=>console.log(`PCKA School ERP online server listening on ${PORT}`))).catch(e=>{console.error('Database initialization failed:',e.message);process.exit(1);});
