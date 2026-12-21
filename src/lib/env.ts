import 'server-only';

export interface PublicEnv {
  siteUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseProxy: boolean;
  turnstileSiteKey: string;
  googleOAuthEnabled: boolean;
  runtimeEnv: string;
}

export interface ServerEnv {
  supabaseUrl: string;
  supabaseInternalUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  storageMode: 'local-private' | 'supabase';
  localStorageSigningSecret: string;
  localPrivateDir: string;
  rateLimitHashSalt: string;
  aiProvider: 'gemini' | 'openai' | 'anthropic';
  geminiApiKey: string;
  openaiApiKey: string;
  anthropicApiKey: string;
  aiModelOverrides: {
    gemini?: { light: string; deep: string };
    openai?: { light: string; deep: string };
    anthropic?: { light: string; deep: string };
  };
  aiRequestTimeoutMs: number;
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
  resendApiKey: string;
  emailFrom: string;
  cronSecret: string;
  localGatewayUrl: string;
}

const str = (key: string, fallback = ''): string => (process.env[key] ?? '').trim() || fallback;

export function getPublicEnv(): PublicEnv {
  const siteUrl = str('NEXT_PUBLIC_SITE_URL', 'http://localhost:3000').replace(/\/$/, '');
  return {
    siteUrl,
    supabaseUrl: str('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321').replace(/\/$/, ''),
    supabaseAnonKey: str('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
    supabaseProxy: str('NEXT_PUBLIC_SUPABASE_PROXY') === 'true',
    turnstileSiteKey: str('NEXT_PUBLIC_TURNSTILE_SITE_KEY'),
    googleOAuthEnabled: str('GOOGLE_OAUTH_ENABLED') === 'true',
    runtimeEnv: str('APP_RUNTIME_ENV', process.env.NODE_ENV ?? 'development'),
  };
}

export function getServerEnv(): ServerEnv {
  const provider = str('AI_PROVIDER', 'gemini').toLowerCase();
  const validProvider = (['gemini', 'openai', 'anthropic'].includes(provider) ? provider : 'gemini') as ServerEnv['aiProvider'];
  const timeoutRaw = Number(str('AI_REQUEST_TIMEOUT_MS', '25000'));
  const geminiLight = str('AI_MODEL_GEMINI_LIGHT');
  const geminiDeep = str('AI_MODEL_GEMINI_DEEP');
  const openaiLight = str('AI_MODEL_OPENAI_LIGHT');
  const openaiDeep = str('AI_MODEL_OPENAI_DEEP');
  const anthropicLight = str('AI_MODEL_ANTHROPIC_LIGHT');
  const anthropicDeep = str('AI_MODEL_ANTHROPIC_DEEP');

  const supabaseUrl = str('NEXT_PUBLIC_SUPABASE_URL');
  const supabaseInternalUrl = str('SUPABASE_INTERNAL_URL', supabaseUrl).replace(/\/$/, '');

  return {
    supabaseUrl: supabaseUrl.replace(/\/$/, '') || str('SUPABASE_URL').replace(/\/$/, ''),
    supabaseInternalUrl: supabaseInternalUrl || str('SUPABASE_URL').replace(/\/$/, ''),
    supabaseAnonKey: str('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
    supabaseServiceRoleKey: str('SUPABASE_SERVICE_ROLE_KEY'),
    storageMode: str('SUPABASE_STORAGE_MODE', 'local-private') === 'supabase' ? 'supabase' : 'local-private',
    localStorageSigningSecret: str('LOCAL_STORAGE_SIGNING_SECRET', 'local-dev-only-storage-secret-change-me'),
    localPrivateDir: str('LOCAL_PRIVATE_STORAGE_DIR', '.local/private-storage'),
    rateLimitHashSalt: str('RATE_LIMIT_HASH_SALT', 'local-dev-rate-limit-salt'),
    aiProvider: validProvider,
    geminiApiKey: str('GEMINI_API_KEY') || str('GOOGLE_GENERATIVE_AI_API_KEY'),
    openaiApiKey: str('OPENAI_API_KEY'),
    anthropicApiKey: str('ANTHROPIC_API_KEY'),
    aiModelOverrides: {
      gemini: geminiLight || geminiDeep ? { light: geminiLight, deep: geminiDeep } : undefined,
      openai: openaiLight || openaiDeep ? { light: openaiLight, deep: openaiDeep } : undefined,
      anthropic: anthropicLight || anthropicDeep ? { light: anthropicLight, deep: anthropicDeep } : undefined,
    },
    aiRequestTimeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw >= 3000 ? Math.min(timeoutRaw, 120000) : 25000,
    razorpayKeyId: str('RAZORPAY_KEY_ID'),
    razorpayKeySecret: str('RAZORPAY_KEY_SECRET'),
    razorpayWebhookSecret: str('RAZORPAY_WEBHOOK_SECRET'),
    resendApiKey: str('RESEND_API_KEY'),
    emailFrom: str('EMAIL_FROM', 'QueensGuard.tech <no-reply@queensguard.tech>'),
    cronSecret: str('CRON_SECRET'),
    localGatewayUrl: str('LOCAL_SUPABASE_GATEWAY_URL').replace(/\/$/, ''),
  };
}

export function getAiCapability(): { enabled: boolean; providers: Array<'gemini' | 'openai' | 'anthropic'>; defaultProvider: 'gemini' | 'openai' | 'anthropic' } {
  const env = getServerEnv();
  const providers: Array<'gemini' | 'openai' | 'anthropic'> = [];
  if (env.geminiApiKey) providers.push('gemini');
  if (env.openaiApiKey) providers.push('openai');
  if (env.anthropicApiKey) providers.push('anthropic');
  return {
    enabled: providers.length > 0,
    providers,
    defaultProvider: providers.includes(env.aiProvider) ? env.aiProvider : providers[0] ?? env.aiProvider,
  };
}
