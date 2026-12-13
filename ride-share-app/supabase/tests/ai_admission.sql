begin;
-- Exercise launch defaults even when the local UI uses accelerated refill.
update public.ai_admission_policies set burst_capacity = 32, burst_refill_seconds = 6300
  where policy_group = 'explicit';
update public.ai_admission_features set weight = case feature
  when 'search' then 1 when 'translate_notes' then 1 when 'interpret' then 2
  when 'parse' then 3 when 'screenshot' then 3 when 'chat_assist' then 3 end
where policy_group = 'explicit';
insert into auth.users(id) values ('95000000-0000-4000-8000-000000000002');
select set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000002',true);
create function pg_temp.assert_true(value boolean, label text) returns void language plpgsql as $$
begin if value is distinct from true then raise exception 'FAIL: %', label; end if; end $$;
set local role authenticated;
do $$ declare first_read jsonb := public.admit_ai_operation('screenshot','95000000-0000-4000-8000-000000000020'); begin
  perform pg_temp.assert_true((first_read->>'admitted')::boolean and not (first_read ?| array['nextActionAt','lowAllowanceFullAt']), 'another full screenshot import fits');
end $$;
select pg_temp.assert_true((public.admit_ai_operation('parse','95000000-0000-4000-8000-000000000010','95000000-0000-4000-8000-000000000020')->>'admitted')::boolean, 'import');
select pg_temp.assert_true(public.admit_ai_operation('search','95000000-0000-4000-8000-000000000010')->>'reason' = 'conflict', 'duplicate across features');
do $$ declare result jsonb; begin
  for i in 2..8 loop
    result := public.admit_ai_operation('parse');
    perform pg_temp.assert_true((result->>'admitted')::boolean and not (result ?| array['nextActionAt','lowAllowanceFullAt']), 'first eight imports stay quiet');
  end loop;
  result := public.admit_ai_operation('screenshot');
  perform pg_temp.assert_true((result->>'admitted')::boolean and result ? 'lowAllowanceFullAt' and not (result ? 'nextActionAt'), 'ninth import warns and leaves five points');
end $$;
do $$ declare low jsonb := public.admit_ai_operation('parse'); begin
  perform pg_temp.assert_true((low->>'admitted')::boolean and (low->>'nextActionAt')::timestamptz between clock_timestamp() + interval '104 minutes' and clock_timestamp() + interval '105 minutes', 'tenth import leaves two points and waits one refill');
end $$;
do $$ declare denial jsonb := public.admit_ai_operation('parse'); begin
  perform pg_temp.assert_true(denial->>'reason' = 'allowance_limit', 'expensive action denied');
  perform pg_temp.assert_true((denial->>'retryAfterSeconds')::int between 6298 and 6300, 'action-specific delay');
end $$;
select pg_temp.assert_true((public.admit_ai_operation('screenshot')->>'retryAfterSeconds')::int between 6298 and 6300, 'both import modes have the same wait');
select pg_temp.assert_true(public.admit_ai_operation('parse',null,'95000000-0000-4000-8000-000000000020')->>'reason' = 'conflict', 'included draft is single use');
reset role;
select pg_temp.assert_true((select permits between 2 and 2.01 from public.ai_admission_buckets where user_id = auth.uid()), 'ten imports debit thirty points; included draft and denials debit nothing');
update public.ai_admission_buckets set permits = 0, refilled_at = clock_timestamp() where user_id = auth.uid();
select pg_temp.assert_true((public.admit_ai_operation('parse')->>'retryAfterSeconds')::int between 18898 and 18900, 'empty import waits five hours fifteen minutes');
update public.ai_admission_buckets set permits = 0.5, refilled_at = now() - interval '52 minutes 30 seconds' where user_id = auth.uid();
select pg_temp.assert_true((public.admit_ai_operation('search')->>'admitted')::boolean, 'fractional refill');
update public.ai_admission_buckets set refilled_at = now() - interval '3 weeks' where user_id = auth.uid();
select public.admit_ai_operation('parse');
select pg_temp.assert_true((select permits = 29 from public.ai_admission_buckets where user_id = auth.uid()), 'idle refill capped');
update public.ai_admission_buckets set permits = 3, refilled_at = clock_timestamp() where user_id = auth.uid();
select pg_temp.assert_true((public.admit_ai_operation('screenshot','95000000-0000-4000-8000-000000000021')->>'admitted')::boolean, 'last affordable screenshot');
select pg_temp.assert_true(public.admit_ai_operation('parse')->>'reason' = 'allowance_limit', 'standalone draft blocked');
select pg_temp.assert_true((public.admit_ai_operation('parse',null,'95000000-0000-4000-8000-000000000021')->>'admitted')::boolean, 'included draft succeeds at zero balance');
-- Old unused attempts expire independently of the 35-day metadata retention.
insert into public.ai_operations(user_id, policy_group, feature, admitted_at, deadline_at, request_id, draft_included)
values
  (auth.uid(), 'explicit', 'screenshot', clock_timestamp() - interval '1 hour', clock_timestamp() - interval '58 minutes', '95000000-0000-4000-8000-000000000030', true),
  (auth.uid(), 'explicit', 'screenshot', clock_timestamp() - interval '59 minutes 55 seconds', clock_timestamp() - interval '57 minutes 55 seconds', '95000000-0000-4000-8000-000000000031', true),
  (auth.uid(), 'explicit', 'screenshot', clock_timestamp() - interval '2 hours', clock_timestamp() - interval '118 minutes', '95000000-0000-4000-8000-000000000032', true);
create temporary table expiry_balance as select permits, refilled_at from public.ai_admission_buckets where user_id = auth.uid();
set local role authenticated;
select pg_temp.assert_true(public.screenshot_draft_status('95000000-0000-4000-8000-000000000030') = '{"available":false,"expired":true}'::jsonb, 'one hour boundary expired');
select pg_temp.assert_true(public.admit_ai_operation('parse','95000000-0000-4000-8000-000000000033','95000000-0000-4000-8000-000000000030')->>'reason' = 'screenshot_expired', 'expired redemption rejected');
select pg_temp.assert_true(public.admit_ai_operation('parse','95000000-0000-4000-8000-000000000033','95000000-0000-4000-8000-000000000032')->>'reason' = 'screenshot_expired', 'older attempts also expire without recording the rejected request');
select pg_temp.assert_true(public.screenshot_draft_status('95000000-0000-4000-8000-000000000031') = '{"available":true,"expired":false}'::jsonb, 'just before one hour available');
select pg_temp.assert_true((public.admit_ai_operation('parse',null,'95000000-0000-4000-8000-000000000031')->>'admitted')::boolean, 'unexpired included draft succeeds without allowance');
select pg_temp.assert_true(public.screenshot_draft_status('95000000-0000-4000-8000-000000000031') = '{"available":false,"expired":false}'::jsonb, 'used draft unavailable');
select pg_temp.assert_true(public.admit_ai_operation('parse',null,'95000000-0000-4000-8000-000000000031')->>'reason' = 'conflict', 'unexpired draft still single use');
select set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000099',true);
select pg_temp.assert_true(public.screenshot_draft_status('95000000-0000-4000-8000-000000000030') = '{"available":false,"expired":false}'::jsonb, 'status does not expose another user screenshot');
select pg_temp.assert_true(public.admit_ai_operation('parse',null,'95000000-0000-4000-8000-000000000030')->>'reason' = 'conflict', 'cannot redeem another user screenshot');
reset role;
select set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000002',true);
select pg_temp.assert_true(not exists(select 1 from public.ai_operations where request_id = '95000000-0000-4000-8000-000000000033'), 'expired attempts insert no operation');
select pg_temp.assert_true((select b.permits = e.permits and b.refilled_at = e.refilled_at from public.ai_admission_buckets b cross join expiry_balance e where b.user_id = auth.uid()), 'expiry and included redemption do not debit or refund allowance');
-- The accelerated local profile changes only the clock, not import entitlement.
update public.ai_admission_policies set burst_refill_seconds = 30 where policy_group = 'explicit';
update public.ai_admission_buckets set permits = 0, refilled_at = clock_timestamp() where user_id = auth.uid();
select pg_temp.assert_true((public.admit_ai_operation('parse')->>'retryAfterSeconds')::int between 89 and 90, 'accelerated empty import waits ninety seconds');
update public.ai_admission_buckets set permits = 2, refilled_at = clock_timestamp() where user_id = auth.uid();
select pg_temp.assert_true((public.admit_ai_operation('parse')->>'retryAfterSeconds')::int between 29 and 30, 'accelerated remaining two points wait thirty seconds');
update public.ai_admission_buckets set permits = 0, refilled_at = clock_timestamp() - interval '90 seconds' where user_id = auth.uid();
select pg_temp.assert_true((public.admit_ai_operation('parse')->>'admitted')::boolean, 'accelerated refill unlocks import');
rollback;
