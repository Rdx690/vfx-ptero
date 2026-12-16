import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/index';
import { db } from '../database/connection';
import { processManager } from '../processes/ServerProcessManager';
import { getSettings, setSetting } from './settingsStore';

export interface Plan { id: string; name: string; memory: number; disk: number; cpu: number; cost: number }

export const DEFAULT_PLANS: Plan[] = [
    { id: 'starter', name: 'Starter', memory: 512, disk: 2048, cpu: 50, cost: 300 },
    { id: 'basic', name: 'Basic', memory: 1024, disk: 5120, cpu: 100, cost: 700 },
    { id: 'pro', name: 'Pro', memory: 2048, disk: 10240, cpu: 150, cost: 1500 },
];

export const ECO_KEYS = {
    enabled: 'settings:vfx:economy:enabled',
    signup: 'settings:vfx:economy:signup_bonus',
    daily: 'settings:vfx:economy:daily_reward',
    streak: 'settings:vfx:economy:streak_bonus',
    refReferrer: 'settings:vfx:economy:referral_reward',
    refNew: 'settings:vfx:economy:referral_new_bonus',
    waUrl: 'settings:vfx:economy:whatsapp_url',
    waReward: 'settings:vfx:economy:whatsapp_reward',
    maxServers: 'settings:vfx:economy:max_servers',
    plans: 'settings:vfx:economy:plans',
    googleEnabled: 'settings:vfx:google:enabled',
    googleId: 'settings:vfx:google:client_id',
    googleSecret: 'settings:vfx:google:client_secret',
};

export const ECO_DEFAULTS: Record<string, string> = {
    [ECO_KEYS.enabled]: '1',
    [ECO_KEYS.signup]: '100',
    [ECO_KEYS.daily]: '50',
    [ECO_KEYS.streak]: '10',
    [ECO_KEYS.refReferrer]: '100',
    [ECO_KEYS.refNew]: '50',
    [ECO_KEYS.waUrl]: '',
    [ECO_KEYS.waReward]: '200',
    [ECO_KEYS.maxServers]: '2',
    [ECO_KEYS.plans]: JSON.stringify(DEFAULT_PLANS),
    [ECO_KEYS.googleEnabled]: '0',
    [ECO_KEYS.googleId]: '',
    [ECO_KEYS.googleSecret]: '',
};

export interface EconomySettings {
    enabled: boolean; signup: number; daily: number; streak: number; refReferrer: number; refNew: number;
    waUrl: string; waReward: number; maxServers: number; plans: Plan[];
}

const num = (v: string | undefined, d: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : d;
};

export function parsePlans(raw: string | undefined): Plan[] {
    try {
        const arr = JSON.parse(raw || '[]');
        const plans = (Array.isArray(arr) ? arr : [])
            .map((p: any) => ({
                id: String(p.id || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24),
                name: String(p.name || '').slice(0, 32),
                memory: num(String(p.memory), 512), disk: num(String(p.disk), 2048), cpu: num(String(p.cpu), 0), cost: num(String(p.cost), 0),
            }))
            .filter((p: Plan) => p.id && p.name);
        return plans.length ? plans : DEFAULT_PLANS;
    } catch {
        return DEFAULT_PLANS;
    }
}

export async function getEconomy(): Promise<EconomySettings> {
    const s = { ...ECO_DEFAULTS, ...(await getSettings(Object.values(ECO_KEYS))) };
    return {
        enabled: s[ECO_KEYS.enabled] !== '0',
        signup: num(s[ECO_KEYS.signup], 100), daily: num(s[ECO_KEYS.daily], 50), streak: num(s[ECO_KEYS.streak], 10),
        refReferrer: num(s[ECO_KEYS.refReferrer], 100), refNew: num(s[ECO_KEYS.refNew], 50),
        waUrl: (s[ECO_KEYS.waUrl] || '').trim(), waReward: num(s[ECO_KEYS.waReward], 200),
        maxServers: num(s[ECO_KEYS.maxServers], 2), plans: parsePlans(s[ECO_KEYS.plans]),
    };
}

export interface Wallet {
    user_id: number; coins: number; total_earned: number; referral_code: string; referred_by: number | null;
    referral_count: number; last_daily: string | null; streak: number; whatsapp_started_at: number | null; whatsapp_claimed: number;
}

export async function addCoins(userId: number, amount: number, reason: string): Promise<void> {
    if (!amount) return;
    await db.execute('UPDATE vfx_wallets SET coins = coins + ?, total_earned = total_earned + ? WHERE user_id = ?', [amount, Math.max(0, amount), userId]);
    await db.execute('INSERT INTO vfx_transactions (user_id, amount, reason) VALUES (?, ?, ?)', [userId, amount, reason]);
}

/** Atomic spend. Returns false when the balance is too low. */
export async function spendCoins(userId: number, amount: number, reason: string): Promise<boolean> {
    const res = await db.execute('UPDATE vfx_wallets SET coins = coins - ? WHERE user_id = ? AND coins >= ?', [amount, userId, amount]);
    if (!res.affectedRows) return false;
    await db.execute('INSERT INTO vfx_transactions (user_id, amount, reason) VALUES (?, ?, ?)', [userId, -amount, reason]);
    return true;
}

export async function ensureWallet(userId: number, referralCode?: string): Promise<Wallet> {
    const existing = await db.queryOne<Wallet>('SELECT * FROM vfx_wallets WHERE user_id = ?', [userId]);
    if (existing) return existing;

    let code = '';
    for (let i = 0; i < 8; i++) {
        code = crypto.randomBytes(4).toString('hex').toUpperCase();
        if (!(await db.queryOne('SELECT user_id FROM vfx_wallets WHERE referral_code = ?', [code]))) break;
    }
    const eco = await getEconomy();
    let referrerId: number | null = null;
    if (referralCode) {
        const ref = await db.queryOne<{ user_id: number }>('SELECT user_id FROM vfx_wallets WHERE referral_code = ?', [referralCode.trim().toUpperCase()]);
        if (ref && ref.user_id !== userId) referrerId = ref.user_id;
    }
    await db.execute('INSERT INTO vfx_wallets (user_id, referral_code, referred_by) VALUES (?, ?, ?)', [userId, code, referrerId]);
    await addCoins(userId, eco.signup, 'Welcome bonus');
    if (referrerId) {
        await addCoins(userId, eco.refNew, 'Referral bonus (joined with a code)');
        await addCoins(referrerId, eco.refReferrer, 'Referral reward (friend joined)');
        await db.execute('UPDATE vfx_wallets SET referral_count = referral_count + 1 WHERE user_id = ?', [referrerId]);
    }
    return (await db.queryOne<Wallet>('SELECT * FROM vfx_wallets WHERE user_id = ?', [userId]))!;
}

const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

export async function claimDaily(userId: number): Promise<{ ok: boolean; message: string; reward?: number; streak?: number }> {
    const eco = await getEconomy();
    const w = await ensureWallet(userId);
    const today = dayKey();
    if (w.last_daily === today) return { ok: false, message: 'You already claimed today. Come back after 00:00 UTC.' };
    const yesterday = dayKey(new Date(Date.now() - 86_400_000));
    const streak = w.last_daily === yesterday ? w.streak + 1 : 1;
    const reward = eco.daily + Math.min(streak - 1, 6) * eco.streak;
    // guard against double-click races: only update when last_daily is still the old value
    const res = await db.execute(
        'UPDATE vfx_wallets SET last_daily = ?, streak = ? WHERE user_id = ? AND (last_daily IS NULL OR last_daily <> ?)',
        [today, streak, userId, today]
    );
    if (!res.affectedRows) return { ok: false, message: 'You already claimed today.' };
    await addCoins(userId, reward, `Daily reward (day ${streak} streak)`);
    return { ok: true, message: `+${reward} coins! Streak: ${streak} day${streak > 1 ? 's' : ''}.`, reward, streak };
}

export const WHATSAPP_MIN_SECONDS = 20;

export async function whatsappStart(userId: number): Promise<void> {
    await ensureWallet(userId);
    await db.execute('UPDATE vfx_wallets SET whatsapp_started_at = ? WHERE user_id = ? AND whatsapp_claimed = 0', [Date.now(), userId]);
}

export async function whatsappClaim(userId: number): Promise<{ ok: boolean; message: string }> {
    const eco = await getEconomy();
    const w = await ensureWallet(userId);
    if (!eco.waUrl) return { ok: false, message: 'WhatsApp reward is not enabled.' };
    if (w.whatsapp_claimed) return { ok: false, message: 'You already claimed the WhatsApp reward.' };
    if (!w.whatsapp_started_at || Date.now() - Number(w.whatsapp_started_at) < WHATSAPP_MIN_SECONDS * 1000) {
        return { ok: false, message: `Open the channel, follow it, then wait ${WHATSAPP_MIN_SECONDS} seconds before claiming.` };
    }
    const res = await db.execute('UPDATE vfx_wallets SET whatsapp_claimed = 1 WHERE user_id = ? AND whatsapp_claimed = 0', [userId]);
    if (!res.affectedRows) return { ok: false, message: 'You already claimed the WhatsApp reward.' };
    await addCoins(userId, eco.waReward, 'WhatsApp channel follow');
    return { ok: true, message: `+${eco.waReward} coins for following our channel!` };
}

export async function createServerWithCoins(
    user: { id: number; root_admin: number | boolean },
    input: { name: string; planId: string; eggId: number }
): Promise<{ ok: boolean; message: string; identifier?: string }> {
    const eco = await getEconomy();
    if (!eco.enabled) return { ok: false, message: 'Server creation with coins is disabled.' };
    const name = String(input.name || '').trim().slice(0, 40);
    if (name.length < 2) return { ok: false, message: 'Server name must be at least 2 characters.' };
    const plan = eco.plans.find((p) => p.id === input.planId);
    if (!plan) return { ok: false, message: 'Unknown plan.' };
    const egg = await db.queryOne<any>("SELECT * FROM eggs WHERE id = ? AND software_type IN ('nodejs', 'python')", [Number(input.eggId)]);
    if (!egg) return { ok: false, message: 'Choose Node.js or Python.' };

    if (!user.root_admin) {
        const owned = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM servers WHERE owner_id = ?', [user.id]);
        if (Number(owned?.cnt || 0) >= eco.maxServers) return { ok: false, message: `Server limit reached (${eco.maxServers}).` };
    }
    await ensureWallet(user.id);
    const alloc = await db.queryOne<any>('SELECT * FROM allocations WHERE node_id = 1 AND server_id IS NULL ORDER BY port ASC LIMIT 1');
    if (!alloc) return { ok: false, message: 'No free ports available. Ask the admin to add more allocations.' };
    if (!(await spendCoins(user.id, plan.cost, `Server "${name}" (${plan.name})`))) {
        return { ok: false, message: `Not enough coins. ${plan.name} costs ${plan.cost}.` };
    }

    try {
        const uuid = crypto.randomUUID();
        const uuidShort = uuid.split('-')[0];
        const ins = await db.execute(
            `INSERT INTO servers (
                uuid, uuidShort, node_id, name, description, status, skip_scripts, owner_id,
                memory, swap, disk, io, cpu, oom_disabled, allocation_id, nest_id, egg_id,
                startup, image, allocation_limit, database_limit, backup_limit, installed_at
            ) VALUES (?, ?, 1, ?, ?, 'installing', 0, ?, ?, 0, ?, 500, ?, 0, ?, ?, ?, ?, ?, 1, 0, 2, NULL)`,
            [uuid, uuidShort, name, `Created with coins (${plan.name})`, user.id, plan.memory, plan.disk, plan.cpu,
             alloc.id, egg.nest_id, egg.id, egg.startup, egg.software_type === 'python' ? 'python:3.12' : 'node:22']
        );
        const serverId = ins.insertId;
        const claimed = await db.execute('UPDATE allocations SET server_id = ? WHERE id = ? AND server_id IS NULL', [serverId, alloc.id]);
        if (!claimed.affectedRows) throw new Error('Port was taken, please retry.');
        const vars = await db.query<any>('SELECT * FROM egg_variables WHERE egg_id = ?', [egg.id]);
        for (const v of vars) {
            await db.execute('INSERT INTO server_variables (server_id, variable_id, variable_value) VALUES (?, ?, ?)', [serverId, v.id, v.default_value]);
        }
        fs.mkdirSync(path.join(config.paths.serversDir, uuid), { recursive: true });
        processManager.installServer(serverId).catch(() => {});
        return { ok: true, message: `Server "${name}" created!`, identifier: uuidShort };
    } catch (err) {
        await addCoins(user.id, plan.cost, `Refund: server creation failed`);
        await db.execute("UPDATE vfx_wallets SET total_earned = total_earned - ? WHERE user_id = ?", [plan.cost, user.id]);
        return { ok: false, message: `Could not create server: ${(err as Error).message}` };
    }
}

export async function saveEconomySettings(values: Record<string, string>): Promise<void> {
    for (const [k, v] of Object.entries(values)) await setSetting(k, v);
}
