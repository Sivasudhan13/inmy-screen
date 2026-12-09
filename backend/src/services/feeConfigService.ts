import { SystemSetting } from '../models/System';
import { DEFAULT_FEE_CONFIG, FeeConfig } from '../utils/pricing';

const FEE_CONFIG_KEY = 'fee_config';
let cachedConfig: FeeConfig | null = null;
let cacheExpiresAt = 0;

export function normalizeFeeConfig(raw: Partial<FeeConfig> | null | undefined): FeeConfig {
  const num = (v: unknown, fallback: number): number => {
    const parsed = Number(v);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  };
  return {
    transactionFeePercent:  num(raw?.transactionFeePercent,  DEFAULT_FEE_CONFIG.transactionFeePercent),
    platformFeePercent:     num(raw?.platformFeePercent,     DEFAULT_FEE_CONFIG.platformFeePercent),
    platformFeeMinimum:     num(raw?.platformFeeMinimum,     DEFAULT_FEE_CONFIG.platformFeeMinimum),
    infrastructureFeeFixed: num(raw?.infrastructureFeeFixed, DEFAULT_FEE_CONFIG.infrastructureFeeFixed),
    applicationFeePercent:  num(raw?.applicationFeePercent,  DEFAULT_FEE_CONFIG.applicationFeePercent),
    gstPercent:             num(raw?.gstPercent,             DEFAULT_FEE_CONFIG.gstPercent),
  };
}

export async function getFeeConfig(): Promise<FeeConfig> {
  const now = Date.now();
  if (cachedConfig && now < cacheExpiresAt) {
    return cachedConfig;
  }
  try {
    const setting = await SystemSetting.findOne({ key: FEE_CONFIG_KEY }).lean();
    cachedConfig = normalizeFeeConfig((setting?.value as Partial<FeeConfig>) || null);
    cacheExpiresAt = now + 30_000;
    return cachedConfig;
  } catch {
    return DEFAULT_FEE_CONFIG;
  }
}

export async function updateFeeConfig(
  patch: Partial<FeeConfig>,
  updatedBy?: string
): Promise<FeeConfig> {
  const current = await getFeeConfig();
  const next = normalizeFeeConfig({ ...current, ...patch });
  await SystemSetting.findOneAndUpdate(
    { key: FEE_CONFIG_KEY },
    {
      $set: {
        value: next,
        description: 'Configurable dynamic fee structure for Food Orders (Payment Gateway 7%, Platform 1% min ₹2, Infrastructure ₹3.5, GST 18%) and Advertisements',
        ...(updatedBy ? { updatedBy } : {}),
      },
    },
    { upsert: true, new: true }
  );
  cachedConfig = next;
  cacheExpiresAt = Date.now() + 30_000;
  return next;
}

export function invalidateFeeConfigCache(): void {
  cachedConfig = null;
  cacheExpiresAt = 0;
}

