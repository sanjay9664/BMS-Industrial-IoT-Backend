import { describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { computeCrc32, decryptSecret, encryptSecret } from '../common/crypto';
import { mapThirdPartyPayload } from '../workers/third-party/thirdPartyWorker';
import { createApp } from '../app';
import { env } from '../config/env';

describe('Crypto & Integrity Helpers', () => {
  it('encrypts and decrypts secrets symmetrically with AES-256-GCM', () => {
    const cipher = encryptSecret('SuperSecretWifiPass!99');
    expect(cipher).not.toContain('SuperSecretWifiPass');
    expect(decryptSecret(cipher)).toBe('SuperSecretWifiPass!99');
  });

  it('computes deterministic IEEE CRC32 for SD bulk dumps', () => {
    const payload = JSON.stringify([{ deviceUuid: 'd1', moduleId: 1, raw: { '3,4196': 230 } }]);
    const crc1 = computeCrc32(payload);
    const crc2 = computeCrc32(payload);
    expect(crc1).toBe(crc2);
    expect(crc1).toBeGreaterThan(0);
  });
});

describe('Third-Party Payload Adapter', () => {
  it('maps JSONPath payloads accurately', () => {
    const out = mapThirdPartyPayload(
      JSON.stringify({ telemetry: { v_r: 231.5, current: 12.4 } }),
      'JSON',
      [
        { incomingPath: '$.telemetry.v_r', templateFieldName: 'voltage_r', mappingType: 'JSONPATH' },
        { incomingPath: '$.telemetry.current', templateFieldName: 'current_r', mappingType: 'JSONPATH' },
      ]
    );
    expect(out).toEqual({ voltage_r: 231.5, current_r: 12.4 });
  });

  it('maps CSV and HEX payloads accurately', () => {
    const csvOut = mapThirdPartyPayload('230.1,15.2,50.0', 'CSV', [
      { incomingPath: '0', templateFieldName: 'voltage', mappingType: 'CSV_INDEX' },
      { incomingPath: '2', templateFieldName: 'freq', mappingType: 'CSV_INDEX' },
    ]);
    expect(csvOut).toEqual({ voltage: 230.1, freq: 50.0 });

    const hexOut = mapThirdPartyPayload('09060032', 'HEX', [
      { incomingPath: '0:2', templateFieldName: 'voltage_raw', mappingType: 'HEX_OFFSET' },
      { incomingPath: '2:2', templateFieldName: 'freq_raw', mappingType: 'HEX_OFFSET' },
    ]);
    expect(hexOut).toEqual({ voltage_raw: 0x0906, freq_raw: 0x0032 });
  });
});

describe('Express REST API Security & Expression Validation', () => {
  const app = createApp();
  const token = jwt.sign(
    {
      userId: 'test-user',
      tenantId: '11111111-1111-4111-8111-111111111111',
      email: 'admin@sochiot.com',
      name: 'Test Admin',
      role: 'ADMIN',
    },
    env.JWT_SECRET
  );

  it('GET /healthz returns 200 without auth', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('GET /api/v1/clusters rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/clusters');
    expect(res.status).toBe(401);
  });

  it('POST /api/v1/fields/test-expression evaluates safe math and blocks JS injection', async () => {
    const okRes = await request(app)
      .post('/api/v1/fields/test-expression')
      .set('Authorization', `Bearer ${token}`)
      .send({ customFunction: '(x - 400) * 0.25', testValue: 800 });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.valid).toBe(true);
    expect(okRes.body.data.output).toBe(100);

    const badRes = await request(app)
      .post('/api/v1/fields/test-expression')
      .set('Authorization', `Bearer ${token}`)
      .send({ customFunction: 'process.exit(1)', testValue: 1 });
    expect(badRes.status).toBe(200);
    expect(badRes.body.data.valid).toBe(false);
  });
});
