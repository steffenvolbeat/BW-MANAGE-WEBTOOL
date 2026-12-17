-- Add xingUrl to portfolio_profiles
ALTER TABLE "portfolio_profiles" ADD COLUMN IF NOT EXISTS "xingUrl" TEXT;
