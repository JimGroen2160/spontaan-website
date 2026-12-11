begin;

alter table spontaan_reporting_private.credentials
drop constraint credentials_purpose_check;

alter table spontaan_reporting_private.credentials
add constraint credentials_purpose_check
check (purpose in ('visits', 'lighthouse', 'maintenance'));

create table spontaan_reporting_private.maintenance_reports (
    day date primary key,
    measured_at timestamptz not null,
    report jsonb not null
);

alter table spontaan_reporting_private.maintenance_reports
enable row level security;

revoke all on
    spontaan_reporting_private.maintenance_reports
from public, anon, authenticated;

create function public.submit_software_maintenance(
    p_token text,
    p_report jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_measured_at timestamptz;
    v_day date;
begin
    if not spontaan_reporting_private.valid_token(
        'maintenance', p_token
    ) then
        raise exception 'Onvoldoende rechten'
            using errcode = '42501';
    end if;

    if p_report is null
       or jsonb_typeof(p_report) is distinct from 'object'
       or pg_column_size(p_report) > 262144
       or p_report->>'schemaVersion' is distinct from '1'
       or jsonb_typeof(p_report->'packages')
          is distinct from 'array'
       or jsonb_typeof(p_report->'audits')
          is distinct from 'array'
       or jsonb_typeof(p_report->'commit')
          is distinct from 'string'
       or coalesce(p_report->>'commit', '')
          !~ '^[0-9a-f]{40}$'
    then
        raise exception 'Ongeldige rapportage';
    end if;

    v_measured_at := (p_report->>'checkedAt')::timestamptz;

    if v_measured_at is null
       or v_measured_at > now() + interval '5 minutes'
       or v_measured_at < now() - interval '1 day'
    then
        raise exception 'Ongeldige meetdatum';
    end if;

    v_day :=
        (v_measured_at at time zone 'Europe/Amsterdam')::date;

    insert into
        spontaan_reporting_private.maintenance_reports (
            day, measured_at, report
        )
    values (
        v_day, v_measured_at, p_report
    )
    on conflict (day) do update
    set measured_at = excluded.measured_at,
        report = excluded.report
    where
        spontaan_reporting_private.maintenance_reports.measured_at
        <= excluded.measured_at;
end;
$function$;

revoke all on function
    public.submit_software_maintenance(text, jsonb)
from public, anon, authenticated;

grant execute on function
    public.submit_software_maintenance(text, jsonb)
to anon;

create function public.get_software_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    result jsonb;
begin
    if public.is_current_user_manager() is not true then
        raise exception 'Onvoldoende rechten'
            using errcode = '42501';
    end if;

    select jsonb_build_object(
        'latest', (
            select report
            from spontaan_reporting_private.maintenance_reports
            order by measured_at desc
            limit 1
        ),
        'history', coalesce((
            select jsonb_agg(
                jsonb_build_object(
                    'day', h.day,
                    'checkedAt', h.measured_at,
                    'commit', h.report->>'commit',
                    'packages', h.report->'packages',
                    'audits', h.report->'audits'
                )
                order by h.day desc
            )
            from (
                select day, measured_at, report
                from spontaan_reporting_private.maintenance_reports
                order by day desc
                limit 30
            ) h
        ), '[]'::jsonb)
    ) into result;

    return result;
end;
$function$;

revoke all on function public.get_software_maintenance()
from public, anon, authenticated;

grant execute on function public.get_software_maintenance()
to authenticated;

commit;
