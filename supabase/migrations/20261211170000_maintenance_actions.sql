begin;

create table spontaan_reporting_private.maintenance_actions (
    action_key text primary key,
    fingerprint text not null,
    priority text not null
        check (priority in (
            'green', 'yellow', 'orange', 'red', 'unknown'
        )),
    subject text not null,
    finding text not null,
    recommendation text not null,
    status text not null default 'open'
        check (status in (
            'open', 'in_progress', 'deferred',
            'resolved', 'not_applicable'
        )),
    first_seen timestamptz not null default now(),
    last_seen timestamptz not null default now(),
    reviewed_at timestamptz,
    reviewed_by uuid,
    rationale text,
    review_after timestamptz,
    verified_at timestamptz,
    check (length(action_key) between 1 and 300),
    check (fingerprint ~ '^[0-9a-f]{64}$'),
    check (
        status <> 'deferred'
        or (
            review_after is not null
            and rationale is not null
        )
    ),
    check (
        status <> 'resolved'
        or verified_at is not null
    )
);

create table spontaan_reporting_private.maintenance_action_history (
    id bigint generated always as identity primary key,
    action_key text not null,
    event_type text not null,
    recorded_at timestamptz not null default now(),
    actor uuid,
    snapshot jsonb not null
);

alter table
    spontaan_reporting_private.maintenance_actions
enable row level security;

alter table
    spontaan_reporting_private.maintenance_action_history
enable row level security;

revoke all on
    spontaan_reporting_private.maintenance_actions,
    spontaan_reporting_private.maintenance_action_history
from public, anon, authenticated;

create index maintenance_history_date_idx
on spontaan_reporting_private.maintenance_action_history
(recorded_at desc, id desc);

create function public.get_maintenance_actions(
    p_status text default 'open'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
    if public.is_current_user_manager() is not true then
        raise exception 'Onvoldoende rechten'
            using errcode = '42501';
    end if;

    if p_status not in ('open', 'deferred') then
        raise exception 'Ongeldige statusselectie';
    end if;

    return coalesce((
        select jsonb_agg(
            to_jsonb(a) - 'reviewed_by'
            order by
                case a.priority
                    when 'red' then 1
                    when 'orange' then 2
                    when 'unknown' then 3
                    when 'yellow' then 4
                    else 5
                end,
                a.first_seen
        )
        from spontaan_reporting_private.maintenance_actions a
        where
            (
                p_status = 'open'
                and (
                    a.status in ('open', 'in_progress')
                    or (
                        a.status = 'deferred'
                        and a.review_after <= now()
                    )
                )
            )
            or (
                p_status = 'deferred'
                and a.status = 'deferred'
                and a.review_after > now()
            )
    ), '[]'::jsonb);
end;
$function$;

revoke all on function
    public.get_maintenance_actions(text)
from public, anon, authenticated;

grant execute on function
    public.get_maintenance_actions(text)
to authenticated;

create function public.get_maintenance_history(
    p_offset integer default 0,
    p_from timestamptz default null,
    p_to timestamptz default null,
    p_priority text default null,
    p_status text default null,
    p_search text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
    if public.is_current_user_manager() is not true then
        raise exception 'Onvoldoende rechten'
            using errcode = '42501';
    end if;

    if p_offset is null
       or p_offset < 0
       or p_offset > 1000000
    then
        raise exception 'Ongeldige paginering';
    end if;

    if length(coalesce(p_search, '')) > 200 then
        raise exception 'Zoekterm te lang';
    end if;

    return coalesce((
        select jsonb_agg(
            jsonb_build_object(
                'id', h.id,
                'action_key', h.action_key,
                'event_type', h.event_type,
                'recorded_at', h.recorded_at,
                'snapshot', h.snapshot - 'reviewed_by'
            )
            order by h.recorded_at desc, h.id desc
        )
        from (
            select *
            from spontaan_reporting_private
                .maintenance_action_history
            where
                (p_from is null or recorded_at >= p_from)
                and (p_to is null or recorded_at < p_to)
                and (
                    p_priority is null
                    or snapshot->>'priority' = p_priority
                )
                and (
                    p_status is null
                    or snapshot->>'status' = p_status
                )
                and (
                    p_search is null
                    or position(
                        lower(p_search)
                        in lower(
                            coalesce(snapshot->>'subject', '')
                            || ' '
                            || coalesce(snapshot->>'finding', '')
                        )
                    ) > 0
                )
            order by recorded_at desc, id desc
            limit 20 offset p_offset
        ) h
    ), '[]'::jsonb);
end;
$function$;

revoke all on function
    public.get_maintenance_history(
        integer, timestamptz, timestamptz, text, text, text
    )
from public, anon, authenticated;

grant execute on function
    public.get_maintenance_history(
        integer, timestamptz, timestamptz, text, text, text
    )
to authenticated;


alter table spontaan_reporting_private.maintenance_actions
add column last_verified_measurement timestamptz;

create table spontaan_reporting_private.maintenance_control (
    singleton boolean primary key default true
        check (singleton),
    measured_at timestamptz,
    complete boolean not null default false
);

insert into spontaan_reporting_private.maintenance_control
(singleton) values (true);

alter table spontaan_reporting_private.maintenance_control
enable row level security;

revoke all on
    spontaan_reporting_private.maintenance_control
from public, anon, authenticated;

create function spontaan_reporting_private.log_maintenance_action(
    p_action_key text,
    p_event text,
    p_actor uuid default null
)
returns void
language sql
security definer
set search_path = ''
as $function$
    insert into
        spontaan_reporting_private.maintenance_action_history
        (action_key, event_type, actor, snapshot)
    select action_key, p_event, p_actor, to_jsonb(a)
    from spontaan_reporting_private.maintenance_actions a
    where a.action_key = p_action_key;
$function$;

revoke all on function
    spontaan_reporting_private.log_maintenance_action(text,text,uuid)
from public, anon, authenticated;

create function public.reconcile_maintenance_actions(
    p_token text,
    p_measured_at timestamptz,
    p_complete boolean,
    p_actions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_item jsonb;
    v_key text;
    v_previous spontaan_reporting_private.maintenance_actions%rowtype;
    v_control spontaan_reporting_private.maintenance_control%rowtype;
    v_seen text[] := array[]::text[];
    v_reopen boolean;
begin
    if spontaan_reporting_private.valid_token(
        'maintenance', p_token
    ) is not true then
        raise exception 'Onvoldoende rechten'
            using errcode = '42501';
    end if;

    if p_measured_at is null
       or p_complete is null
       or p_measured_at < now() - interval '1 day'
       or p_measured_at > now() + interval '5 minutes'
       or jsonb_typeof(p_actions) is distinct from 'array'
       or jsonb_array_length(p_actions) > 500
       or pg_column_size(p_actions) > 262144
    then
        raise exception 'Ongeldige onderhoudsmeting';
    end if;

    select * into v_control
    from spontaan_reporting_private.maintenance_control
    where singleton
    for update;

    if v_control.measured_at is not null
       and p_measured_at <= v_control.measured_at
    then
        raise exception 'Meting is reeds verwerkt of verouderd';
    end if;

    for v_item in
        select value
        from jsonb_array_elements(p_actions)
    loop
        v_key := v_item->>'action_key';

        if coalesce(v_key, '') !~ '^[0-9a-f]{64}$'
           or coalesce(v_item->>'fingerprint', '')
              !~ '^[0-9a-f]{64}$'
           or v_key = any(v_seen)
           or coalesce(v_item->>'priority', '') not in (
               'yellow','orange','red','unknown'
           )
           or length(coalesce(v_item->>'subject',''))
              not between 1 and 300
           or length(coalesce(v_item->>'finding',''))
              not between 1 and 4000
           or length(coalesce(v_item->>'recommendation',''))
              not between 1 and 4000
        then
            raise exception 'Ongeldige onderhoudsactie';
        end if;

        v_seen := array_append(v_seen, v_key);

        select * into v_previous
        from spontaan_reporting_private.maintenance_actions
        where action_key = v_key
        for update;

        if not found then
            insert into spontaan_reporting_private.maintenance_actions (
                action_key, fingerprint, priority,
                subject, finding, recommendation,
                first_seen, last_seen,
                last_verified_measurement
            )
            values (
                v_key,
                v_item->>'fingerprint',
                v_item->>'priority',
                v_item->>'subject',
                v_item->>'finding',
                v_item->>'recommendation',
                p_measured_at,
                p_measured_at,
                case when p_complete then p_measured_at end
            );

            perform spontaan_reporting_private.log_maintenance_action(
                v_key, 'created'
            );

        else
            v_reopen :=
                v_previous.status = 'resolved'
                or (
                    v_previous.status in (
                        'deferred','not_applicable'
                    )
                    and (
                        v_previous.fingerprint <>
                            v_item->>'fingerprint'
                        or v_previous.review_after <= now()
                    )
                );

            update spontaan_reporting_private.maintenance_actions
            set fingerprint = v_item->>'fingerprint',
                priority = v_item->>'priority',
                subject = v_item->>'subject',
                finding = v_item->>'finding',
                recommendation = v_item->>'recommendation',
                last_seen = p_measured_at,
                last_verified_measurement =
                    case
                        when p_complete then p_measured_at
                        else last_verified_measurement
                    end,
                status = case
                    when v_reopen then 'open'
                    else status
                end,
                rationale = case
                    when v_reopen then null
                    else rationale
                end,
                review_after = case
                    when v_reopen then null
                    else review_after
                end,
                verified_at = case
                    when v_reopen then null
                    else verified_at
                end
            where action_key = v_key;

            if v_reopen then
                perform spontaan_reporting_private.log_maintenance_action(
                    v_key, 'reopened'
                );
            elsif v_previous.fingerprint <>
                  v_item->>'fingerprint' then
                perform spontaan_reporting_private.log_maintenance_action(
                    v_key, 'changed'
                );
            end if;
        end if;
    end loop;

    -- Missing or incomplete measurements never resolve actions.

    if p_complete then
        for v_key in
            update spontaan_reporting_private.maintenance_actions
            set status = 'resolved',
                verified_at = p_measured_at,
                last_verified_measurement = p_measured_at,
                review_after = null,
                rationale = 'Afwezig in volledige vervolgmeting'
            where action_key <> all(v_seen)
              and status <> 'resolved'
            returning action_key
        loop
            perform spontaan_reporting_private.log_maintenance_action(
                v_key, 'resolved'
            );
        end loop;
    end if;

    update spontaan_reporting_private.maintenance_control
    set measured_at = p_measured_at,
        complete = p_complete
    where singleton;

    return coalesce((
        select jsonb_agg(
            jsonb_build_object(
                'code', action_key,
                'level', priority,
                'reason', fingerprint
            )
            order by action_key
        )
        from spontaan_reporting_private.maintenance_actions
        where status in ('open','in_progress')
           or (
               status = 'deferred'
               and review_after <= now()
           )
    ), '[]'::jsonb);
end;
$function$;

revoke all on function
    public.reconcile_maintenance_actions(
        text,timestamptz,boolean,jsonb
    )
from public, anon, authenticated;

grant execute on function
    public.reconcile_maintenance_actions(
        text,timestamptz,boolean,jsonb
    )
to anon;

create function public.review_maintenance_action(
    p_action_key text,
    p_expected_fingerprint text,
    p_status text,
    p_rationale text,
    p_review_after timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_action spontaan_reporting_private.maintenance_actions%rowtype;
begin
    if public.is_current_user_manager() is not true
       or not exists (
           select 1
           from public.profiles
           where id = auth.uid()
             and role = 'admin'
             and status = 'active'
       )
    then
        raise exception 'Alleen administrator'
            using errcode = '42501';
    end if;

    if p_status is null
       or p_status not in (
           'open','in_progress','deferred','not_applicable'
       )
       or length(trim(coalesce(p_rationale,'')))
          not between 10 and 2000
    then
        raise exception 'Onderbouwing of status ongeldig';
    end if;

    select * into v_action
    from spontaan_reporting_private.maintenance_actions
    where action_key = p_action_key
    for update;

    if not found
       or v_action.status = 'resolved'
       or v_action.fingerprint is distinct from
          p_expected_fingerprint
    then
        raise exception 'Melding gewijzigd; herlaad rapportage';
    end if;

    -- Critical and unknown risks cannot be suppressed.

    if v_action.priority in ('red','unknown')
       and p_status in ('deferred','not_applicable')
    then
        raise exception 'Deze prioriteit vereist actieve beoordeling';
    end if;

    if p_status = 'deferred'
       and (
           p_review_after is null
           or p_review_after <= now()
           or p_review_after > now() + interval '90 days'
       )
    then
        raise exception 'Kies een geldige herbeoordelingsdatum';
    end if;

    update spontaan_reporting_private.maintenance_actions
    set status = p_status,
        rationale = trim(p_rationale),
        review_after = case
            when p_status = 'deferred'
            then p_review_after
        end,
        reviewed_by = auth.uid(),
        reviewed_at = now()
    where action_key = p_action_key;

    perform spontaan_reporting_private.log_maintenance_action(
        p_action_key, 'reviewed', auth.uid()
    );
end;
$function$;

revoke all on function
    public.review_maintenance_action(
        text,text,text,text,timestamptz
    )
from public, anon, authenticated;

grant execute on function
    public.review_maintenance_action(
        text,text,text,text,timestamptz
    )
to authenticated;

create function public.get_maintenance_control()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
    if public.is_current_user_manager() is not true then
        raise exception 'Onvoldoende rechten'
            using errcode = '42501';
    end if;

    return (
        select jsonb_build_object(
            'measured_at', measured_at,
            'complete',
                complete
                and measured_at is not null
                and measured_at > now() - interval '36 hours'
        )
        from spontaan_reporting_private.maintenance_control
        where singleton
    );
end;
$function$;

revoke all on function public.get_maintenance_control()
from public, anon, authenticated;

grant execute on function public.get_maintenance_control()
to authenticated;

commit;
