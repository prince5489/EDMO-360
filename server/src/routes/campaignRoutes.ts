import { Router } from 'express';
import { CampaignService } from '../services/campaignService.js';

export function createCampaignRoutes(campaignService: CampaignService): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const campaigns = await campaignService.listCampaigns();
      res.json({ campaigns });
    } catch (err) {
      next(err);
    }
  });

  // Stretch helper: translate natural-language request into an editable EventBrief draft
  router.post('/parse-brief', async (req, res, next) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
      const draftBrief = await campaignService.parseBriefPrompt(prompt);
      res.json({
        draftBrief,
        disclaimer:
          'Draft fields parsed locally for your review. Edit any field and explicitly save before generating recommendations.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const detail = await campaignService.createCampaign(req.body, req.user!);
      res.status(201).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const detail = await campaignService.getCampaignDetail(req.params.id);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/brief', async (req, res, next) => {
    try {
      const detail = await campaignService.updateBrief(req.params.id, req.body, req.user!);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/recommendations', async (req, res, next) => {
    try {
      const detail = await campaignService.generateRecommendations(req.params.id, req.user!);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/plan', async (req, res, next) => {
    try {
      const detail = await campaignService.updatePlan(req.params.id, req.body, req.user!);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/plan/approve', async (req, res, next) => {
    try {
      const detail = await campaignService.approvePlan(req.params.id, req.user!);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/assets/generate', async (req, res, next) => {
    try {
      const detail = await campaignService.generateAssets(req.params.id, req.user!);
      res.status(201).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/assets/:assetId', async (req, res, next) => {
    try {
      const detail = await campaignService.updateAsset(
        req.params.id,
        req.params.assetId,
        req.body,
        req.user!
      );
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/assets/:assetId/regenerate', async (req, res, next) => {
    try {
      const detail = await campaignService.regenerateAsset(
        req.params.id,
        req.params.assetId,
        req.user!
      );
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/assets/:assetId/approve', async (req, res, next) => {
    try {
      const detail = await campaignService.approveAsset(
        req.params.id,
        req.params.assetId,
        req.user!
      );
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/launch', async (req, res, next) => {
    try {
      const headerKey =
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key']
          : undefined;
      const bodyKey =
        typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;
      const detail = await campaignService.launchCampaign(
        req.params.id,
        {
          confirmed: req.body?.confirmed,
          idempotencyKey: headerKey || bodyKey,
        },
        req.user!
      );
      res.status(201).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/audit', async (req, res, next) => {
    try {
      const logs = await campaignService.getAuditLogs(req.params.id);
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
