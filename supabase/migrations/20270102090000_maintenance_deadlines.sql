begin;

alter table spontaan_reporting_private.maintenance_actions
    add column assessment_started_at timestamptz,
    add column assessment_due_at timestamptz;

create function spontaan_reporting_private.maintenance_deadline(
    p_priority text,
    p_start timestamptz
)
returns timestamptz
language sql
immutable
set search_path = ''
as $function$
    select case p_priority
        when 'red' then p_start + interval '24 hours'
        when 'orange' then p_start + interval '168 hours'
        when 'yellow' then p_start + interval '720 hours'
        else null
    end;
$function$;

revoke all on function
    spontaan_reporting_private.maintenance_deadline(text,timestamptz)
from public, anon, authenticated;

-- Reconstruct historical assessment deadlines.
do $block$
declare
    a record;
    h record;
    v_started timestamptz;
    v_due timestamptz;
    v_candidate timestamptz;
    v_event_time timestamptz;
    v_previous_status text;
    v_previous_priority text;
    v_status text;
    v_priority text;
begin
    for a in
        select *
        from spontaan_reporting_private.maintenance_actions
    loop
        v_started := a.first_seen;
        v_due := null;
        v_previous_status := null;
        v_previous_priority := null;

        for h in
            select id, event_type, recorded_at, snapshot
            from spontaan_reporting_private.maintenance_action_history
            where action_key = a.action_key
            order by recorded_at, id
        loop
            v_status := h.snapshot->>'status';
            v_priority := h.snapshot->>'priority';

            v_event_time := coalesce(
                nullif(h.snapshot->>'last_seen', '')::timestamptz,
                h.recorded_at
            );

            if v_previous_status = 'resolved'
               and v_status = 'open'
            then
                v_started := v_event_time;
                v_due :=
                    spontaan_reporting_private.maintenance_deadline(
                        v_priority, v_started
                    );

            elsif v_previous_priority is null then
                v_due :=
                    spontaan_reporting_private.maintenance_deadline(
                        v_priority, v_started
                    );

            elsif v_priority is distinct from v_previous_priority then
                v_candidate :=
                    spontaan_reporting_private.maintenance_deadline(
                        v_priority, v_event_time
                    );

                if v_candidate is not null then
                    v_due := least(v_due, v_candidate);
                end if;
            end if;

            v_previous_status := v_status;
            v_previous_priority := v_priority;
        end loop;

        if v_previous_priority is null then
            v_due :=
                spontaan_reporting_private.maintenance_deadline(
                    a.priority, v_started
                );

        elsif a.priority is distinct from v_previous_priority then
            v_candidate :=
                spontaan_reporting_private.maintenance_deadline(
                    a.priority, a.last_seen
                );

            if v_candidate is not null then
                v_due := least(v_due, v_candidate);
            end if;
        end if;

        update spontaan_reporting_private.maintenance_actions
        set assessment_started_at = v_started,
            assessment_due_at = v_due
        where action_key = a.action_key;
    end loop;
end;
$block$;

create function
    spontaan_reporting_private.set_maintenance_deadline()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_candidate timestamptz;
begin
    if tg_op = 'INSERT' then
        new.assessment_started_at := new.first_seen;

        new.assessment_due_at :=
            spontaan_reporting_private.maintenance_deadline(
                new.priority,
                new.assessment_started_at
            );

        return new;
    end if;

    new.assessment_started_at :=
        old.assessment_started_at;

    new.assessment_due_at :=
        old.assessment_due_at;

    if old.status = 'resolved'
       and new.status = 'open'
    then
        new.assessment_started_at := new.last_seen;

        new.assessment_due_at :=
            spontaan_reporting_private.maintenance_deadline(
                new.priority,
                new.assessment_started_at
            );

    elsif new.priority is distinct from old.priority then

        v_candidate :=
            spontaan_reporting_private.maintenance_deadline(
                new.priority,
                new.last_seen
            );

        if v_candidate is not null then
            new.assessment_due_at :=
                least(old.assessment_due_at, v_candidate);
        end if;

    end if;

    return new;
end;
$function$;

revoke all on function
    spontaan_reporting_private.set_maintenance_deadline()
from public, anon, authenticated;

create trigger maintenance_deadline_trigger
before insert or update
on spontaan_reporting_private.maintenance_actions
for each row
execute function
    spontaan_reporting_private.set_maintenance_deadline();

commit;