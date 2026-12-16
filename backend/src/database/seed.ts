import crypto from 'node:crypto';
import { config } from '../config/index';
import { ECO_DEFAULTS } from '../services/economy';
import { db } from './connection';

export interface EggSeedDefinition {
    name: string;
    softwareType: string;
    description: string;
    startup: string;
    dockerImages: Record<string, string>;
    configFiles: Record<string, unknown>;
    configStartup: Record<string, unknown>;
    configStop: string;
    variables: Array<{
        name: string;
        description: string;
        env_variable: string;
        default_value: string;
        user_viewable: boolean;
        user_editable: boolean;
        rules: string;
    }>;
}

const GENERIC_EGG_AUTHOR = 'sourajitvfx@example.invalid';

/** Startup commands shipped by earlier builds; rows still using them are upgraded in place. */
const LEGACY_STARTUPS: Record<string, string[]> = {
    nodejs: ['npm start'],
    python: ['python3 main.py'],
};

const GENERIC_EGGS: EggSeedDefinition[] = [
    {
        name: 'Node.js Generic', softwareType: 'nodejs',
        description: 'Run any Node.js application. Uses `npm start` when package.json defines a start script, otherwise `node <Startup File>`.',
        startup: 'npm start', dockerImages: { 'Node.js 22': 'node:22', 'Node.js 24': 'node:24', 'Node.js 20': 'node:20' },
        configFiles: {}, configStartup: {}, configStop: '^C',
        variables: [
            { name: 'Startup File', description: 'Entry file used when package.json has no "start" script (for example index.js, app.js or src/main.js).', env_variable: 'STARTUP_FILE', default_value: 'index.js', user_viewable: true, user_editable: true, rules: 'required|string|max:128' },
            { name: 'Additional Node packages', description: 'Extra npm packages to install before start. Separate with spaces.', env_variable: 'NODE_PACKAGES', default_value: '', user_viewable: true, user_editable: true, rules: 'nullable|string|max:256' },
        ],
    },
    {
        name: 'Python Generic', softwareType: 'python',
        description: 'Run any Python 3 application inside an isolated virtualenv. Installs requirements.txt and extra packages automatically.',
        startup: 'python3 {{STARTUP_FILE}}', dockerImages: { 'Python 3.12': 'python:3.12', 'Python 3.13': 'python:3.13', 'Python 3.11': 'python:3.11' },
        configFiles: {}, configStartup: {}, configStop: '^C',
        variables: [
            { name: 'Startup File', description: 'Python file executed when the server starts (for example main.py, app.py or bot.py).', env_variable: 'STARTUP_FILE', default_value: 'main.py', user_viewable: true, user_editable: true, rules: 'required|string|max:128' },
            { name: 'Additional Python packages', description: 'Extra pip packages to install before start. Separate with spaces.', env_variable: 'PYTHON_PACKAGES', default_value: '', user_viewable: true, user_editable: true, rules: 'nullable|string|max:256' },
        ],
    },
];

export async function runSeeders(): Promise<void> {
    await db.init();

    // 1. Ensure default location exists
    let location = await db.queryOne<{ id: number }>('SELECT id FROM locations WHERE id = 1');
    if (!location) {
        await db.execute('INSERT INTO locations (short, `long`) VALUES (?, ?)', [
            'local',
            'Single-Node Local Environment',
        ]);
        location = await db.queryOne<{ id: number }>('SELECT id FROM locations ORDER BY id ASC LIMIT 1');
    }

    // 2. Ensure single local node (id = 1) exists
    const node = await db.queryOne<{ id: number }>('SELECT id FROM nodes WHERE id = 1');
    if (!node && location) {
        await db.execute(
            `INSERT INTO nodes (
                uuid, public, name, description, location_id, fqdn, scheme, behind_proxy,
                maintenance_mode, memory, memory_overallocate, disk, disk_overallocate,
                upload_size, daemon_token_id, daemon_token, daemonListen, daemonSFTP, daemonBase
            ) VALUES (?, 1, ?, ?, ?, ?, 'http', 0, 0, ?, 0, ?, 0, 100, ?, ?, ?, 2022, ?)`,
            [
                crypto.randomUUID(),
                config.localNode.name,
                'Built-in single-node generic application engine',
                location.id,
                config.localNode.fqdn,
                config.localNode.memoryMb,
                config.localNode.diskMb,
                crypto.randomBytes(8).toString('hex'),
                crypto.randomBytes(32).toString('hex'),
                config.port,
                config.paths.serversDir,
            ]
        );
    }

    // 3. Seed a small range of generic application ports if none exist
    const allocCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM allocations');
    if (!allocCount || allocCount.cnt === 0) {
        for (let port = 3000; port <= 3010; port++) {
            await db.execute('INSERT INTO allocations (node_id, ip, port, notes) VALUES (1, ?, ?, ?)', [
                '0.0.0.0',
                port,
                port === 3000 ? 'Default application port' : null,
            ]);
        }
    }

    // 4. Seed Generic Applications Nest & Eggs
    let nest = await db.queryOne<{ id: number }>('SELECT id FROM nests WHERE name = ?', ['Generic Applications']);
    if (!nest) {
        const res = await db.execute('INSERT INTO nests (uuid, author, name, description) VALUES (?, ?, ?, ?)', [
            crypto.randomUUID(),
            'support@pterodactyl.io',
            'Generic Applications',
            'Generic Node.js and Python application servers.',
        ]);
        nest = { id: res.insertId };
    }

    for (const def of GENERIC_EGGS) {
        const existingEgg = await db.queryOne<{ id: number; docker_images: string }>(
            'SELECT id, docker_images FROM eggs WHERE nest_id = ? AND software_type = ?',
            [nest.id, def.softwareType]
        );
        if (existingEgg) {
            try {
                const parsed = JSON.parse(existingEgg.docker_images || '{}') as Record<string, string>;
                let updated = false;
                for (const [label, image] of Object.entries(def.dockerImages)) {
                    if (!(label in parsed)) {
                        parsed[label] = image;
                        updated = true;
                    }
                }
                if (updated) {
                    await db.execute('UPDATE eggs SET docker_images = ? WHERE id = ?', [
                        JSON.stringify(parsed),
                        existingEgg.id,
                    ]);
                }
            } catch {
                // ignore malformed custom docker_images JSON
            }

            // Upgrade untouched legacy startup commands (e.g. "python3 main.py" ignored the Startup File variable)
            const current = await db.queryOne<{ startup: string; config_startup: string; config_stop: string }>(
                'SELECT startup, config_startup, config_stop FROM eggs WHERE id = ?',
                [existingEgg.id]
            );
            if (current && (LEGACY_STARTUPS[def.softwareType] || []).includes(String(current.startup || '').trim())) {
                await db.execute('UPDATE eggs SET startup = ? WHERE id = ?', [def.startup, existingEgg.id]);
                await db.execute(
                    'UPDATE servers SET startup = ? WHERE egg_id = ? AND startup = ?',
                    [def.startup, existingEgg.id, current.startup]
                );
            }
            if (current && current.config_stop === 'stop') {
                await db.execute('UPDATE eggs SET config_stop = ? WHERE id = ?', [def.configStop, existingEgg.id]);
            }

            // Make sure every variable the runtime relies on exists
            for (const v of def.variables) {
                const hasVar = await db.queryOne<{ id: number }>(
                    'SELECT id FROM egg_variables WHERE egg_id = ? AND env_variable = ?',
                    [existingEgg.id, v.env_variable]
                );
                if (!hasVar) {
                    await db.execute(
                        `INSERT INTO egg_variables (
                            egg_id, name, description, env_variable, default_value, user_viewable, user_editable, rules
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                        [existingEgg.id, v.name, v.description, v.env_variable, v.default_value, v.user_viewable ? 1 : 0, v.user_editable ? 1 : 0, v.rules]
                    );
                }
            }
        } else {
            const eggRes = await db.execute(
                `INSERT INTO eggs (
                    uuid, nest_id, author, name, description, features, docker_images,
                    file_denylist, startup, config_files, config_startup, config_logs, config_stop, software_type
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    crypto.randomUUID(),
                    nest.id,
                    GENERIC_EGG_AUTHOR,
                    def.name,
                    def.description,
                    JSON.stringify([]),
                    JSON.stringify(def.dockerImages),
                    JSON.stringify([]),
                    def.startup,
                    JSON.stringify(def.configFiles),
                    JSON.stringify(def.configStartup),
                    JSON.stringify({}),
                    def.configStop,
                    def.softwareType,
                ]
            );
            for (const v of def.variables) {
                await db.execute(
                    `INSERT INTO egg_variables (
                        egg_id, name, description, env_variable, default_value, user_viewable, user_editable, rules
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        eggRes.insertId,
                        v.name,
                        v.description,
                        v.env_variable,
                        v.default_value,
                        v.user_viewable ? 1 : 0,
                        v.user_editable ? 1 : 0,
                        v.rules,
                    ]
                );
            }
        }
    }

    // 5. Seed default settings
    const defaultSettings: Record<string, string> = {
        'settings:auth:registration_enabled': process.env.REGISTRATION_ENABLED === '0' ? '0' : '1',
        'settings:app:name': config.appName,
        'settings:app:locale': 'en',
        'settings:pterodactyl:auth:2fa_required': '0',
        'settings:pterodactyl:mail:mailers:smtp:host': '',
        'settings:pterodactyl:mail:mailers:smtp:port': '587',
        'settings:pterodactyl:mail:from:address': 'no-reply@vfxpanel.local',
        'settings:pterodactyl:mail:from:name': config.appName,
        'settings:java:default_path': config.defaultJavaPath || '',
        'settings:playit:enabled': '0',
        'settings:pterodactyl:mail:mailers:smtp:encryption': 'tls',
        ...ECO_DEFAULTS,
    };
    for (const [k, v] of Object.entries(defaultSettings)) {
        const exists = await db.queryOne<{ id: number }>('SELECT id FROM settings WHERE `key` = ?', [k]);
        if (!exists) {
            await db.execute('INSERT INTO settings (`key`, value) VALUES (?, ?)', [k, v]);
        }
    }

    // 6. Rebrand untouched installs that still carry the stock panel name
    await db.execute("UPDATE settings SET value = ? WHERE `key` = 'settings:app:name' AND value IN ('Pterodactyl', '')", [config.appName]);
    await db.execute("UPDATE settings SET value = ? WHERE `key` = 'settings:pterodactyl:mail:from:name' AND value = 'Pterodactyl'", [config.appName]);
}
