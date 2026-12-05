// Capability names are explicit so clients never infer safety from a version.
export const QUEUE_VERSION = '0.7.0';

export const queueCapabilities = [
    'two-phase-generation-v1',
    'bounded-uncertain-v1',
    'shared-nai-cooldown-v1',
    'in-place-retry-v1',
];

export const queueProtocol = 2;

export const QUEUE_OPERATIONS = [
    'join-queue',
    'my-turn',
    'complete',
    'leave-queue',
    'begin-generation',
    'retry-generation',
    'finish',
];

export const RELAY_ALLOWED_FIELDS = [
    'key_hash',
    'user_id',
    'task_id',
    'release_proof',
    'cancel_hash',
    'cancel_proof',
    'generation_timeout_ms',
    'protocol',
    'outcome',
    'retry_after_ms',
    'retry_protocol',
    'attempt_no',
    'attempt_id',
    'rejection_status',
];

export const QUEUE_ALLOWED_FIELDS = [
    ...RELAY_ALLOWED_FIELDS,
    'greeting',
    'lock_token',
];

// Deployment-controlled only. Requests cannot toggle this setting.
export const queueMaintenance = value => value === true || value === 'true' || value === '1';
