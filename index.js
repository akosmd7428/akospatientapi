require('dotenv').config();
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const http = require('http'); // For creating an HTTP server
const { sequelizeDB1 } = require('./config/sequelize');
const authRoutes = require('./routes/authRoutes');
const forgotPasswordRoutes = require('./routes/forgotPasswordRoutes');
const patientProfileRoutes = require('./routes/patientProfileRoutes');
const helpRoutes = require('./routes/helpRoutes');
const assessmentRoutes = require('./routes/assessmentRoutes');
const patientAssessmentRoutes = require('./routes/patientAssessmentRoutes');
const doctorRoutes = require('./routes/doctorRoutes');
const patientCareTeamRoutes = require('./routes/patientCareTeamRoutes');
const appointmentRoutes = require('./routes/appointmentRoutes');
const patientFolderRoutes = require('./routes/patientFolderRoutes');
const dataRoutes = require('./routes/dataRoutes');
const labTestRoutes = require('./routes/labTestRoutes');
const carePlanRoutes = require('./routes/carePlanRoutes');
const opentokRoutes = require('./routes/opentokRoutes');
const careNavigatorRoutes = require('./routes/careNavigatorRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const prescriptionRoutes = require('./routes/prescriptionRoutes');
const chatRoutes = require('./routes/chatRoutes');
const errorHandler = require('./middleware/errorHandler');
const routeLogger = require('./middleware/routeLogger');
const rateLimit = require('express-rate-limit');
const hrRoutes = require('./routes/hrRoutes');
const vitalMonitoringRoutes = require('./routes/vitalMonitoringRoutes');
const migrationRoutes = require('./routes/migrationRoutes');
const ohcSyncRoutes = require('./routes/ohcSyncRoutes');
const connectAccessRoutes = require('./routes/connectAccessRoutes');
const portalModuleRoutes = require('./routes/portalModuleRoutes');
const acrossAssistRoutes = require('./routes/acrossAssistRoutes');
const abdmRoutes = require('./abdm/routes/abdmRoutes');
const abdmCallbackRoutes = require('./abdm/routes/callbackRoutes');
const appAttestRoutes = require('./routes/appAttestRoutes');
const mchemistSyncRoutes = require('./routes/mchemistSyncRoutes');
require('./abdm/models'); // Load ABDM models and associations for Sequelize sync
const initSocket = require('./socket');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3001;
const httpServer = http.createServer(app);

// the api runs behind nginx, trust its X-Forwarded-For so rate limits are per client and not per proxy
app.set('trust proxy', process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) : 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  const id = req.header('X-Request-Id') || crypto.randomUUID();
  res.setHeader('X-Request-Id', id);
  req.requestId = id;
  next();
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

// login, otp and code endpoints never carry files, a small body limit stops large payload abuse before auth
const AUTH_PATHS = [
  '/api/auth/login',
  '/api/patient/details',
  '/api/auth/verify-email-token',
  '/api/auth/sso-client-login',
  '/api/auth/sso-verify-code',
  '/api/auth/sso-deeplink-verify',
  '/api/auth/external-signup',
  '/api/forgot-password',
  '/api/connect-access/verify-code',
  '/api/careNavigator/login',
  '/api/labs/verify-call-coupon',
  '/api/attest/challenge',
];
app.use(AUTH_PATHS, express.json({ limit: '100kb' }));
app.use(AUTH_PATHS, express.urlencoded({ limit: '100kb', extended: true }));

app.use(express.json({ limit: '50mb' })); // base64 uploads go through json bodies
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// allowed browser origins, comma separated in CORS_ORIGINS
// localhost origins are only allowed outside production
const DEFAULT_CORS_ORIGINS = process.env.NODE_ENV === 'production'
  ? 'https://carenavigator.akosmd.in,https://360.akosmd.in,https://360-staging.akosmd.in,https://carenavigator-staging.akosmd.in,https://connect-portal-staging.akosmd.in,https://connect-portal.akosmd.in'
  : 'https://carenavigator.akosmd.in,https://360.akosmd.in,https://360-staging.akosmd.in,https://carenavigator-staging.akosmd.in,https://connect-portal-staging.akosmd.in,https://connect-portal.akosmd.in,http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:3003,http://localhost:3004,http://localhost:3005';
const corsOptions = {
  // a trailing "/" in the list is removed, a browser origin never ends with one
  origin: (process.env.CORS_ORIGINS || DEFAULT_CORS_ORIGINS).split(',').map(origin => origin.trim().replace(/\/+$/, '')).filter(Boolean),
  methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
  allowedHeaders: ['Content-Type', 'Authorization', 'role', 'companyId', 'x-selected-patient-id', 'x-platform', 'x-attest-key-id', 'x-attest-assertion'],
};

app.use(cors(corsOptions));

// Define the rate limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes window
  max: 1000, // Limit each IP to 1000 requests per windowMs
  message: 'Too many requests from this IP, please try again after 15 minutes',
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
});

// login, otp and code endpoints are brute force targets, keep them on a much tighter budget
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many attempts, please try again after 15 minutes',
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply to all API routes
app.use('/api', apiLimiter);
app.use(AUTH_PATHS, authLimiter);

// Apply route logger middleware to log all API route accesses
app.use(routeLogger);

app.use('/api/auth', authRoutes);
app.use('/api/forgot-password', forgotPasswordRoutes);
app.use('/api/patient', patientProfileRoutes);
app.use('/api/help', helpRoutes);
app.use('/api/assessments', assessmentRoutes);
app.use('/api/patient_assessments', patientAssessmentRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/care-team', patientCareTeamRoutes);
app.use('/api/appointment', appointmentRoutes);
app.use('/api/document', patientFolderRoutes);
app.use('/api/data', dataRoutes);
app.use('/api/labs', labTestRoutes);
app.use('/api/care', carePlanRoutes);
app.use('/api/opentok', opentokRoutes);
app.use('/api', prescriptionRoutes);
app.use('/api/notify', notificationRoutes);
app.use('/api/careNavigator', careNavigatorRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/vital-monitoring', vitalMonitoringRoutes);
app.use('/api/migration', migrationRoutes);
app.use('/api/ohc-sync', ohcSyncRoutes);
app.use('/api/connect-access', connectAccessRoutes);
app.use('/api/portal-modules', portalModuleRoutes);
app.use('/api/across-assist', acrossAssistRoutes);

// ABDM integration routes
app.use('/api/abdm', abdmRoutes);
app.use('/api/abdm/callback', abdmCallbackRoutes);

// iOS App Attestation
app.use('/api/attest', appAttestRoutes);

// mChemist purchase sync
app.use('/api/mchemist', mchemistSyncRoutes);

// uploaded files, served as downloads so an uploaded html/svg can never run in the api origin
app.use('/assets', express.static(path.join(__dirname, 'assets'), {
  dotfiles: 'deny',
  index: false,
  setHeaders: (res, filePath) => {
    if (!/\.(png|jpe?g|gif|webp|pdf)$/i.test(filePath)) {
      res.setHeader('Content-Disposition', 'attachment');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    }
  },
}));

// unmatched routes return JSON instead of Express's default HTML 404
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// Error handling middleware (always at the end), logs the error and returns a generic response
app.use(errorHandler);

sequelizeDB1.query('SET FOREIGN_KEY_CHECKS = 0')
  .then(() => sequelizeDB1.sync())
  .then(() => sequelizeDB1.query('SET FOREIGN_KEY_CHECKS = 1'))
  .then(() => {
    console.log('Database synced');
    httpServer.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch(err => console.error('Unable to sync database:', err));

initSocket(httpServer);
