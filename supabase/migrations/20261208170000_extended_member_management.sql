begin;

-- Actieve contentmanagers beheren leden en contentmanagers,
-- maar geen beheerdersaccounts.

drop policy if exists "Contentmanagers can update member profiles"
on public.profiles;

create policy "Contentmanagers can update member profiles"
on public.profiles
for update
to authenticated
using (
    role in ('member', 'contentmanager')
    and public.is_current_user_manager()
)
with check (
    role in ('member', 'contentmanager')
    and status in ('pending', 'active', 'inactive')
    and public.is_current_user_manager()
);

create or replace function public.protect_contentmanager_profile_update()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
    blocked_columns text[];
begin

    if public.is_current_user_manager()
       and not public.is_current_user_admin() then

        if old.role = 'admin' or new.role = 'admin' then
            raise exception 'Beheerdersaccount is beschermd'
                using errcode = '42501';
        end if;

        if old.auth_user_id = auth.uid()
           and (new.role is distinct from old.role
                or new.status is distinct from old.status) then
            raise exception 'Eigen rechten en status zijn beschermd'
                using errcode = '42501';
        end if;

        select array_agg(n.key)
        into blocked_columns
        from jsonb_each(to_jsonb(new)) n
        join jsonb_each(to_jsonb(old)) o using (key)
        where n.value is distinct from o.value
          and n.key <> all (
              array[
                  'full_name',
                  'street',
                  'house_number',
                  'postal_code',
                  'city',
                  'phone',
                  'status',
                  'role',
                  'updated_at'
              ]::text[]
          );

        if blocked_columns is not null then
            raise exception 'Beschermde profielvelden'
                using errcode = '42501';
        end if;
    end if;

    -- Bescherm ook de eigen actieve beheerdersrechten.

    if old.auth_user_id = auth.uid()
       and old.role = 'admin'
       and (
           new.role is distinct from old.role
           or new.status is distinct from old.status
           or new.auth_user_id is distinct from old.auth_user_id
       ) then
        raise exception 'Eigen beheerdersaccount is beschermd'
            using errcode = '42501';
    end if;

    return new;
end;
$function$;

-- Een uitgenodigd lid moet zijn eigen account kunnen activeren,
-- ongeacht de vooraf toegekende toegestane rol.

create or replace function public.activate_current_user_profile()
returns public.profiles
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    updated_profile public.profiles;
begin

    update public.profiles
    set status = 'active',
        updated_at = now()
    where auth_user_id = auth.uid()
      and role in ('member', 'contentmanager', 'admin')
      and status = 'pending'
    returning * into updated_profile;

    if updated_profile.id is not null then
        return updated_profile;
    end if;

    select *
    into updated_profile
    from public.profiles
    where auth_user_id = auth.uid();

    return updated_profile;
end;
$function$;

revoke all on function
    public.activate_current_user_profile()
from public, anon, authenticated;

grant execute on function
    public.activate_current_user_profile()
to authenticated;

commit;