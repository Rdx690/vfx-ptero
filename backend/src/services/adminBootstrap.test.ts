import assert from 'node:assert/strict';
import test from 'node:test';
import { readAdminBootstrapConfig } from './adminBootstrap';

test('readAdminBootstrapConfig returns null when no bootstrap credentials are supplied', () => {
    assert.equal(readAdminBootstrapConfig({}), null);
});

test('readAdminBootstrapConfig normalizes a valid Railway admin environment', () => {
    const config = readAdminBootstrapConfig({
        ADMIN_EMAIL: 'Owner@Example.com',
        ADMIN_USERNAME: 'Owner_1',
        ADMIN_PASSWORD: 'a-strong-password-123',
        ADMIN_NAME_FIRST: 'Panel',
        ADMIN_NAME_LAST: 'Owner',
    });
    assert.deepEqual(config, {
        email: 'owner@example.com',
        username: 'owner_1',
        password: 'a-strong-password-123',
        nameFirst: 'Panel',
        nameLast: 'Owner',
    });
});

test('readAdminBootstrapConfig rejects incomplete credentials and weak passwords', () => {
    assert.throws(() => readAdminBootstrapConfig({ ADMIN_EMAIL: 'owner@example.com' }), /Set ADMIN_EMAIL/);
    assert.throws(() => readAdminBootstrapConfig({
        ADMIN_EMAIL: 'owner@example.com',
        ADMIN_USERNAME: 'owner',
        ADMIN_PASSWORD: 'short-pass',
    }), /12–128 characters/);
});
