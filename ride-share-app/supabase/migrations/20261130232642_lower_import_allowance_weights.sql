-- Deploy the 80,000-byte cumulative parse ceiling with these lower weights.
-- Capacity, refill, existing balances and screenshot redemption stay unchanged.
update public.ai_admission_features set weight = 3
where feature in ('parse', 'screenshot');
