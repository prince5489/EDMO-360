import { Router } from 'express';
import {
  CHANNEL_LIST,
  EVENT_TYPES,
  LANDING_PAGE_LIMITS,
  PROHIBITED_CHECKER_LIMITATIONS,
  TIMEZONES,
} from '../config/channelConfig.js';
import { env } from '../config/env.js';

export function createConfigRoutes(): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({
      channels: CHANNEL_LIST,
      landingPageLimits: LANDING_PAGE_LIMITS,
      eventTypes: EVENT_TYPES,
      timezones: TIMEZONES,
      generatorProvider: env.generatorProvider === 'llm' && env.llmApiKey ? 'llm' : 'template',
      prohibitedCheckerLimitations: PROHIBITED_CHECKER_LIMITATIONS,
    });
  });

  return router;
}
