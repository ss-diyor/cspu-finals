-- ============================================================================
-- Migration 024: Global Button Snow Caps & Icicles Setting
-- Adds the independent 'snow_caps_enabled' toggle to public.site_settings so
-- administrators can enable or disable decorative snow caps on Homepage and
-- Admin Panel buttons independently from falling snowflakes.
-- ============================================================================

INSERT INTO public.site_settings (key, value_bool)
VALUES ('snow_caps_enabled', true)
ON CONFLICT (key) DO NOTHING;
