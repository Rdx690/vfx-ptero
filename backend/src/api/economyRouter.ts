import { Request, Response, Router } from 'express';
import { config } from '../config/index';
import { db } from '../database/connection';
import { ensureCsrfCookie, formatApiError } from '../middleware/auth';
import { claimDaily, createServerWithCoins, ensureWallet, getEconomy, whatsappClaim, whatsappStart, WHATSAPP_MIN_SECONDS } from '../services/economy';
import { getSetting } from '../services/settingsStore';

const router = Router();

function needUser(req: Request, res: Response): boolean {
    if (!req.user) {
        res.status(401).json(formatApiError(401, 'AuthenticationException', 'Please sign in first.'));
        return false;
    }
    return true;
}

// Referral short-link: /r/ABCD1234 -> sets cookie, goes to register
router.get('/r/:code', (req: Request, res: Response) => {
    const code = String(req.params.code || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase();
    if (code) res.cookie('vfx_ref', code, { maxAge: 7 * 86_400_000, httpOnly: true, sameSite: 'lax', path: '/' });
    res.redirect('/auth/register');
});

router.get('/earn', async (req: Request, res: Response) => {
    if (!req.user) {
        res.redirect('/auth/login');
        return;
    }
    const csrfToken = ensureCsrfCookie(req, res, true);
    const [eco, wallet, siteName] = await Promise.all([
        getEconomy(),
        ensureWallet(req.user.id),
        getSetting('settings:app:name', config.appName),
    ]);
    const [eggs, servers, tx] = await Promise.all([
        db.query<any>("SELECT id, name, software_type FROM eggs WHERE software_type IN ('nodejs', 'python') ORDER BY id ASC"),
        db.query<any>('SELECT uuidShort, name, memory, disk, status FROM servers WHERE owner_id = ? ORDER BY id DESC', [req.user.id]),
        db.query<any>('SELECT amount, reason, created_at FROM vfx_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 12', [req.user.id]),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    res.setHeader('Cache-Control', 'no-store');
    res.render('earn', {
        csrfToken, siteName, user: req.user, wallet, eco, eggs, servers, tx,
        claimedToday: wallet.last_daily === today,
        referralLink: `${config.appUrl}/r/${wallet.referral_code}`,
        waSeconds: WHATSAPP_MIN_SECONDS,
    });
});

router.get('/api/vfx/me', async (req: Request, res: Response) => {
    if (!needUser(req, res)) return;
    res.json({ data: await ensureWallet(req.user!.id) });
});

router.post('/api/vfx/daily', async (req: Request, res: Response) => {
    if (!needUser(req, res)) return;
    const r = await claimDaily(req.user!.id);
    const w = await ensureWallet(req.user!.id);
    res.status(r.ok ? 200 : 400).json({ ...r, coins: w.coins, streak: w.streak });
});

router.post('/api/vfx/whatsapp/start', async (req: Request, res: Response) => {
    if (!needUser(req, res)) return;
    await whatsappStart(req.user!.id);
    res.json({ ok: true, wait: WHATSAPP_MIN_SECONDS });
});

router.post('/api/vfx/whatsapp/claim', async (req: Request, res: Response) => {
    if (!needUser(req, res)) return;
    const r = await whatsappClaim(req.user!.id);
    const w = await ensureWallet(req.user!.id);
    res.status(r.ok ? 200 : 400).json({ ...r, coins: w.coins });
});

router.post('/api/vfx/servers', async (req: Request, res: Response) => {
    if (!needUser(req, res)) return;
    const r = await createServerWithCoins(req.user as any, {
        name: String(req.body?.name || ''),
        planId: String(req.body?.plan_id || ''),
        eggId: Number(req.body?.egg_id),
    });
    const w = await ensureWallet(req.user!.id);
    res.status(r.ok ? 201 : 400).json({ ...r, coins: w.coins });
});

export default router;
