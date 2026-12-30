import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load server/.env or root .env if present
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const rawJwtSecret = process.env.JWT_SECRET;

if (nodeEnv === 'production' && (!rawJwtSecret || rawJwtSecret.length < 24)) {
  console.warn(
    '[EDMO 360] WARNING: JWT_SECRET should be set to a strong random string (>= 24 chars) in production.'
  );
}

export const env = {
  nodeEnv,
  port: Number(process.env.PORT || 4000),
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  jwtSecret: rawJwtSecret || 'edmo-360-local-dev-secret-change-in-production',
  jwtExpiresIn: '12h',
  cookieName: 'edmo360_token',
  mongoUri: (process.env.MONGODB_URI || '').trim(),
  dataFilePath: path.resolve(
    __dirname,
    '../../',
    process.env.DATA_FILE_PATH || './data/edmo360.json'
  ),
  generatorProvider: (process.env.GENERATOR_PROVIDER || 'template').toLowerCase() as
    | 'template'
    | 'llm',
  llmApiKey: (process.env.LLM_API_KEY || '').trim(),
  llmBaseUrl: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
  llmModel: (process.env.LLM_MODEL || 'gpt-4o-mini').trim(),
};
