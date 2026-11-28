import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { channel, connection } = vi.hoisted(() => {
  const channel = {
    on: vi.fn().mockReturnThis(),
    prefetch: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    assertExchange: vi.fn().mockResolvedValue({}),
    assertQueue: vi.fn().mockResolvedValue({ queue: '' }),
    bindQueue: vi.fn().mockResolvedValue({}),
    consume: vi.fn().mockResolvedValue({ consumerTag: 'consumer' }),
    cancel: vi.fn().mockResolvedValue(undefined),
  };
  const connection = {
    on: vi.fn().mockReturnThis(),
    createConfirmChannel: vi.fn().mockResolvedValue(channel),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return { channel, connection };
});

vi.mock('amqplib', () => ({ default: { connect: vi.fn().mockResolvedValue(connection) } }));

import { RabbitMQClient, silentLogger } from '@linagora/rabbitmq-client';
import { createLiveness } from '../src/liveness.js';

function closeChannel() {
  const [, onClose] = channel.on.mock.calls.findLast(([event]) => event === 'close')!;
  onClose();
}

describe('RabbitMQ reconnection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('consumes again when a queue is missing while subscriptions are restored', async () => {
    const client = new RabbitMQClient({ url: 'amqp://broker', connectionRetryDelay: 10, logger: silentLogger });
    const isAlive = createLiveness(() => client.isConnected(), 60_000);
    await client.init();
    await client.subscribe('auth', 'user.deleted', 'sessions-service.user-deleted', vi.fn());
    channel.consume.mockClear();
    // During a leader change the broker answers NOT_FOUND and closes the channel.
    channel.assertQueue.mockImplementationOnce(() => {
      closeChannel();
      return Promise.reject(new Error("NOT_FOUND - queue 'sessions-service.user-deleted.dlq' not found"));
    });

    closeChannel();
    await vi.advanceTimersByTimeAsync(61_000);

    expect(client.isConnected()).toBe(true);
    expect(channel.consume).toHaveBeenCalledWith('sessions-service.user-deleted', expect.any(Function), {
      noAck: false,
    });
    expect(isAlive()).toBe(true);
    await client.close();
  });
});

describe('createLiveness', () => {
  it('fails once the client has been disconnected for longer than the grace', () => {
    let connected = true;
    let time = 0;
    const isAlive = createLiveness(() => connected, 1000, () => time);

    connected = false;
    time = 1000;
    expect(isAlive()).toBe(true);
    time = 1001;
    expect(isAlive()).toBe(false);

    connected = true;
    expect(isAlive()).toBe(true);
  });
});
