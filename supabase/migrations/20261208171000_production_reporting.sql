begin;

create table public.website_daily_visits (
    day date primary key,
    visits bigint not null default 0
        check (visits >= 0),
    updated_at timestamptz not null default now()
);

create table public.website_quality_measurements (
    day date primary key,
    performance integer not null
        check (performance between 0 and 100),
    accessibility integer not null
        check (accessibility between 0 and 100),
    best_practices integer not null
        check (best_practices between 0 and 100),
    seo integer not null
        check (seo between 0 and 100),
    measured_at timestamptz not null default now()
);

alter table public.website_daily_visits
    enable row level security;

alter table public.website_quality_measurements
    enable row level security;

revoke all on public.website_daily_visits
    from public, anon, authenticated;

revoke all on public.website_quality_measurements
    from public, anon, authenticated;

grant select on public.website_daily_visits
    to authenticated;

grant select on public.website_quality_measurements
    to authenticated;

grant select, insert, update
    on public.website_daily_visits
    to service_role;

grant select, insert, update
    on public.website_quality_measurements
    to service_role;

create policy "Managers can read visits"
on public.website_daily_visits
for select
to authenticated
using (public.is_current_user_manager());

create policy "Managers can read quality measurements"
on public.website_quality_measurements
for select
to authenticated
using (public.is_current_user_manager());

create function public.record_website_visit()
returns void
language sql
security definer
set search_path = ''
as $function$
    insert into public.website_daily_visits (
        day,
        visits,
        updated_at
    )
    values (
        (now() at time zone 'Europe/Amsterdam')::date,
        1,
        now()
    )
    on conflict (day) do update
    set visits = public.website_daily_visits.visits + 1,
        updated_at = now();
$function$;

revoke all on function public.record_website_visit()
from public, anon, authenticated;

-- Only the server-side visit endpoint may write.
-- Direct anonymous calls to the database are forbidden.

grant execute on function public.record_website_visit()
to service_role;

create function public.get_website_report()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    result jsonb;
begin

    if not public.is_current_user_manager() then
        raise exception 'Onvoldoende rechten'
            using errcode = '42501';
    end if;

    with visits as (
        select
            to_char(day, 'YYYY-MM') as period,
            sum(visits) as visitors
        from public.website_daily_visits
        group by 1
    ),
    quality as (
        select distinct on (to_char(day, 'YYYY-MM'))
            to_char(day, 'YYYY-MM') as period,
            performance,
            accessibility,
            best_practices,
            seo
        from public.website_quality_measurements
        order by
            to_char(day, 'YYYY-MM'),
            day desc
    ),
    periods as (
        select period from visits
        union
        select period from quality
    )
    select jsonb_build_object(
        'source', 'production',
        'updatedAt', now(),
        'measurements',
        coalesce(
            jsonb_agg(
                jsonb_build_object(
                    'period', p.period,
                    'visitors', v.visitors,
                    'performance', q.performance,
                    'accessibility', q.accessibility,
                    'bestPractices', q.best_practices,
                    'seo', q.seo
                )
                order by p.period
            ),
            '[]'::jsonb
        )
    )
    into result
    from periods p
    left join visits v using (period)
    left join quality q using (period);

    return result;

end;
$function$;

revoke all on function public.get_website_report()
from public, anon, authenticated;

grant execute on function public.get_website_report()
to authenticated;


-- Reporting credentials are independent of Auth and service-role keys.
create schema spontaan_reporting_private;

revoke all on schema spontaan_reporting_private
from public, anon, authenticated;

create table spontaan_reporting_private.credentials (
    purpose text primary key
        check (purpose in ('visits', 'lighthouse')),
    token_hash text not null
        check (token_hash ~ '^[0-9a-f]{64}$')
);

alter table spontaan_reporting_private.credentials
enable row level security;

revoke all on spontaan_reporting_private.credentials
from public, anon, authenticated;

create table spontaan_reporting_private.visit_limit (
    minute_bucket timestamptz primary key,
    accepted integer not null check (accepted > 0)
);

alter table spontaan_reporting_private.visit_limit
enable row level security;

revoke all on spontaan_reporting_private.visit_limit
from public, anon, authenticated;

create function spontaan_reporting_private.valid_token(
    p_purpose text,
    p_token text
)
returns boolean
language sql
security definer
set search_path = ''
as $function$
    select case
        when p_token is null or length(p_token) <> 64
            then false
        else exists (
            select 1
            from spontaan_reporting_private.credentials
            where purpose = p_purpose
            and token_hash = encode(
                sha256(convert_to(p_token, 'UTF8')),
                'hex'
            )
        )
    end;
$function$;

revoke all on function
    spontaan_reporting_private.valid_token(text, text)
from public, anon, authenticated;

create function public.submit_website_visit(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_minute timestamptz := date_trunc('minute', now());
    v_accepted integer;
begin
    if not spontaan_reporting_private.valid_token(
        'visits', p_token
    ) then
        raise exception 'Onvoldoende rechten'
            using errcode = '42501';
    end if;

    if (now() at time zone 'Europe/Amsterdam')::date
        < date '2026-12-08' then
        return false;
    end if;

    insert into spontaan_reporting_private.visit_limit (
        minute_bucket, accepted
    )
    values (v_minute, 1)
    on conflict (minute_bucket) do update
    set accepted =
        spontaan_reporting_private.visit_limit.accepted + 1
    where spontaan_reporting_private.visit_limit.accepted < 120
    returning accepted into v_accepted;

    if v_accepted is null then
        return false;
    end if;

    perform public.record_website_visit();

    delete from spontaan_reporting_private.visit_limit
    where minute_bucket < now() - interval '1 day';

    return true;
end;
$function$;

revoke all on function public.submit_website_visit(text)
from public, anon, authenticated;

grant execute on function public.submit_website_visit(text)
to anon;

create function public.submit_website_quality(
    p_token text,
    p_measured_at timestamptz,
    p_performance integer,
    p_accessibility integer,
    p_best_practices integer,
    p_seo integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_day date;
begin
    if not spontaan_reporting_private.valid_token(
        'lighthouse', p_token
    ) then
        raise exception 'Onvoldoende rechten'
            using errcode = '42501';
    end if;

    if p_measured_at is null
        or p_measured_at > now() + interval '5 minutes'
        then
        raise exception 'Ongeldige meetdatum';
    end if;

    v_day :=
        (p_measured_at at time zone 'Europe/Amsterdam')::date;

    if v_day < date '2026-12-08' then
        raise exception 'Meting voor rapportagestart';
    end if;

    insert into public.website_quality_measurements (
        day,
        performance,
        accessibility,
        best_practices,
        seo,
        measured_at
    )
    values (
        v_day,
        p_performance,
        p_accessibility,
        p_best_practices,
        p_seo,
        p_measured_at
    )
    on conflict (day) do update
    set performance = excluded.performance,
        accessibility = excluded.accessibility,
        best_practices = excluded.best_practices,
        seo = excluded.seo,
        measured_at = excluded.measured_at
    where public.website_quality_measurements.measured_at
        <= excluded.measured_at;
end;
$function$;

revoke all on function
    public.submit_website_quality(
        text, timestamptz, integer, integer, integer, integer
    )
from public, anon, authenticated;

grant execute on function
    public.submit_website_quality(
        text, timestamptz, integer, integer, integer, integer
    )
to anon;

commit;