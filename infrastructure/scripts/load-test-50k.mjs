/**
 * SochIoT 10k - 50k Device Load Test & Horizontal Scale Simulator
 * Simulates concurrent virtual gateways publishing telemetry batches into Redis/MQTT
 * to measure throughput and latency against the ingestion pipeline.
 */
import Redis from 'ioredis';
import { v4 as uuidv4 } from 'uuid';

const DEVICE_COUNT = Number(process.env.LOAD_DEVICES || 10000);
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const BATCH_SIZE = 500;

async function main() {
  const redis = new Redis(REDIS_URL);
  console.log(`Starting SochIoT Load Test: ${DEVICE_COUNT} simulated devices -> ${REDIS_URL}`);

  const deviceIds = Array.from({ length: DEVICE_COUNT }, () => uuidv4());
  const parentUuid = uuidv4();
  const start = Date.now();
  let published = 0;

  for (let i = 0; i < deviceIds.length; i += BATCH_SIZE) {
    const pipeline = redis.pipeline();
    const slice = deviceIds.slice(i, i + BATCH_SIZE);
    for (const dUuid of slice) {
      const msg = JSON.stringify({
        parentUuid,
        deviceUuid: dUuid,
        moduleId: 4807,
        source: 'LIVE',
        generatedAt: new Date().toISOString(),
        raw: { '3,4196': 2305, '3,6100': 420, '3,6108': 1000 },
      });
      pipeline.xadd('stream:raw_events', '*', 'payload', msg, 'topic', 'event/logging');
      published++;
    }
    await pipeline.exec();
  }

  const elapsedMs = Date.now() - start;
  const eps = Math.round((published / Math.max(1, elapsedMs)) * 1000);
  console.log(`Enqueued ${published} device events in ${elapsedMs} ms (${eps} events/sec).`);
  redis.disconnect();
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
