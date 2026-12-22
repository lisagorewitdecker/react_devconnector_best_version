const express = require('express');
const connectDB = require('./config/db');
const path = require('path');
const jwtSecret = require('./config/jwt');
const rateLimit = require('express-rate-limit');
const getTrustedProxies = require('./middleware/trustedProxies');

const app = express();

app.set('trust proxy', getTrustedProxies());
if (process.env.TRUST_PROXY !== undefined) {
  const trustProxyValue = process.env.TRUST_PROXY.trim();
  if (trustProxyValue.toLowerCase() === 'true') {
    throw new Error(
      'TRUST_PROXY must specify a proxy hop count or trusted address/subnet'
    );
  }

  const trustProxy =
    trustProxyValue === '' || trustProxyValue.toLowerCase() === 'false'
      ? false
      : /^\d+$/.test(trustProxyValue)
        ? Number(trustProxyValue)
        : trustProxyValue;

  app.set('trust proxy', trustProxy);
}

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100
});

// Connect Database
connectDB();

// Init Middleware
app.use(express.json({ limit: '10kb' }));
app.use(limiter);

// Define Routes
app.use('/api/users', require('./routes/api/users'));
app.use('/api/auth', require('./routes/api/auth'));
app.use('/api/profile', require('./routes/api/profile'));
app.use('/api/posts', require('./routes/api/posts'));

// Serve static assets in production
if (process.env.NODE_ENV === 'production') {
  // Set static folder
  const clientBuildPath = path.resolve(__dirname, 'client', 'dist');
  app.use(express.static(clientBuildPath));

  app.get('*', (req, res) => {
    res.sendFile(path.join(clientBuildPath, 'index.html'));
  });
}

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => console.log(`Server started on port ${PORT}`));
