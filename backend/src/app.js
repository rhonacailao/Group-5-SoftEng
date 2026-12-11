import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import rightsRoutes from './routes/rights.routes.js';
import menuRoutes from './routes/menu.routes.js';
import customerRoutes from './routes/customer.routes.js';
import productRoutes from './routes/product.routes.js';
import departmentRoutes from './routes/department.routes.js';
import jobRoutes from './routes/job.routes.js';
import employeeRoutes from './routes/employee.routes.js';
import saleRoutes from './routes/sale.routes.js';
import reportRoutes from './routes/report.routes.js';
import balanceRoutes from './routes/balance.routes.js';
import jobHistoryRoutes from './routes/jobhistory.routes.js';
import auditRoutes from './routes/audit.routes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();

// On Vercel every request arrives through a proxy. Without this the rate limiter would see the
// proxy's address for everyone (so one person could lock out all users) and warn in the logs.
if (process.env.VERCEL || process.env.TRUST_PROXY) app.set('trust proxy', 1);

app.use(helmet()); // safe default security headers
app.use(
  cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173', // only our frontend may call the API
    credentials: true,                                           // lets the browser send the login cookie
  }),
);
app.use(express.json({ limit: '100kb' })); // lets the server read JSON sent by forms
app.use(cookieParser());                   // fills req.cookies

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/rights', rightsRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/products', productRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/employees/:empNo/job-history', jobHistoryRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/sales', saleRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/balances', balanceRoutes);
app.use('/api/audit-log', auditRoutes);

app.use(notFound);     // must stay after all routes
app.use(errorHandler); // must be the very last one

export default app;
