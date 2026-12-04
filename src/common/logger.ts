import pino from 'pino';
import { env } from '../config/env';

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      '*.password',
      '*.passwordHash',
      '*.wifiPassword',
      '*.wifiPasswordEncrypted',
      '*.clientKeyEncrypted',
      '*.oneTimePassword',
      '*.apiKey',
      '*.secret',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'sochiot-bms-backend',
    serverMode: env.SERVER_MODE,
  },
});
