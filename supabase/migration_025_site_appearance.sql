-- ============================================================================
-- Migration 025: Site Appearance & Seasonal Studio Config
-- Adds the 'site_appearance' JSON configuration row in public.site_settings
-- powering Seasonal Atmosphere effects, Brand Accent palette, Exam Countdown
-- Ribbon, Homepage & Department branding overrides, and Maintenance Mode.
-- ============================================================================

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS value_json JSONB;

INSERT INTO public.site_settings (key, value_bool, value_json)
VALUES (
  'site_appearance',
  true,
  '{
    "seasonal_effect": "snow",
    "seasonal_density": "balanced",
    "button_cap_style": "auto",
    "brand_accent": "navy",
    "countdown_enabled": false,
    "countdown_label": "",
    "countdown_target_at": null,
    "home_badge_override": "",
    "home_hero_title_override": "",
    "home_hero_lead_override": "",
    "home_poster_url": "",
    "department_subtitle": "",
    "footer_note_override": "",
    "hide_open_tests": false,
    "hide_live_arena": false,
    "footer_links": [],
    "maintenance_enabled": false,
    "maintenance_title": "",
    "maintenance_message": "",
    "maintenance_eta": "",
    "updated_at": null
  }'::jsonb
)
ON CONFLICT (key) DO NOTHING;
