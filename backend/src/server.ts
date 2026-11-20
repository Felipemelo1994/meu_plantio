import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './lib/env';
import { errorHandler } from './lib/errors';
import { pool } from './db';
import { authRouter } from './routes/auth';
import { usersRouter } from './routes/users';
import { plantsRouter } from './routes/plants';
import { bugsRouter, dashboardRouter, nucleosRouter, preferencesRouter, uploadsRouter } from './routes/misc';

export const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));
app.use('/uploads', express.static(env.uploadDir));

app.get('/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});

app.use('/auth', authRouter);
app.use('/nucleos', nucleosRouter);
app.use('/users', usersRouter);
app.use('/plants', plantsRouter);
app.use('/preferences', preferencesRouter);
app.use('/bugs', bugsRouter);
app.use('/dashboard', dashboardRouter);
app.use('/uploads', uploadsRouter);

app.use((_req, res) => res.status(404).json({ message: 'Rota não encontrada' }));
app.use(errorHandler);

if (require.main === module) {
  app.listen(env.port, '0.0.0.0', () => console.log(`🌱 API MeuPlantio em http://0.0.0.0:${env.port}`));
}
