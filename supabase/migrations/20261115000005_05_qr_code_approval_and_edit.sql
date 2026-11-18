-- Add 6-digit approval code column to qr_codes table
ALTER TABLE public.qr_codes ADD COLUMN IF NOT EXISTS code TEXT;
ALTER TABLE public.qr_codes ADD COLUMN IF NOT EXISTS approval_code TEXT;

CREATE INDEX IF NOT EXISTS qr_codes_code_idx ON public.qr_codes(code);
CREATE INDEX IF NOT EXISTS qr_codes_approval_code_idx ON public.qr_codes(approval_code);

-- Backfill code and approval_code for existing records
UPDATE public.qr_codes SET code = short_id WHERE code IS NULL;
UPDATE public.qr_codes SET approval_code = short_id WHERE approval_code IS NULL;
