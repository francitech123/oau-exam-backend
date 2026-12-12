require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const Admin = require('./models/Admin');
const store = require('./services/store');
const { HiddenQuestion } = require('./models/Social');

for (const k of ['MONGODB_URI', 'JWT_SECRET']) {
  if (!process.env[k]) { console.error(`Missing required env var ${k}`); process.exit(1); }
}

const app = express();
app.set('trust proxy', 1);
app.use(helmet());

const origins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({ origin: (o, cb) => (!o || origins.includes(o)) ? cb(null, true) : cb(new Error('Not allowed by CORS')), credentials: true }));
app.use(express.json({ limit: '1mb' }));

const limiter = (windowMs, max) => rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please slow down.' } });
app.use('/api', limiter(15 * 60 * 1000, 600));
app.use('/api/auth/login', limiter(15 * 60 * 1000, 20));
app.use('/api/auth/register', limiter(60 * 60 * 1000, 20));
app.use('/api/auth/forgot', limiter(60 * 60 * 1000, 10));
app.use('/api/admin/login', limiter(15 * 60 * 1000, 10));
app.use('/api/nox', limiter(60 * 1000, 20));

app.get('/', (req, res) => res.json({ name: 'Xacador API', status: 'ok' }));
app.get('/api/health', (req, res) => res.json({ status: 'ok', db: mongoose.connection.readyState === 1 }));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/catalog', require('./routes/catalog'));
app.use('/api/practice', require('./routes/practice'));
app.use('/api/history', require('./routes/history'));
app.use('/api/nox', require('./routes/nox'));
app.use('/api', require('./routes/engage'));
app.use('/api', require('./routes/social'));
app.use('/api/admin', require('./routes/admin'));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  if (err && err.message === 'Not allowed by CORS') return res.status(403).json({ error: 'Origin not allowed' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

async function bootstrapSuperAdmin() {
  const { SUPER_ADMIN_EMAIL: email, SUPER_ADMIN_PASSWORD: password } = process.env;
  if (!email || !password) return;
  if (!(await Admin.exists({ email: email.toLowerCase() }))) {
    await Admin.create({ name: 'Super Admin', email, password, role: 'super' });
    console.log('Super admin created:', email);
  }
}

const refreshHidden = async () => store.setHidden((await HiddenQuestion.find().select('questionId').lean()).map(h => h.questionId));

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  console.log('MongoDB connected');
  console.log(`Catalog loaded: ${store.load()} courses${store.isDraft() ? ' (DRAFT)' : ''}`);
  await refreshHidden(); setInterval(() => refreshHidden().catch(() => {}), 60000);
  await bootstrapSuperAdmin();
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Xacador API on ${port}`));
}).catch(e => { console.error('MongoDB connection failed:', e.message); process.exit(1); });
