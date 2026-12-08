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
                    'visitors', coalesce(v.visitors, 0),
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

commit;