import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(status: number, message: string) {
  return new Response(
    JSON.stringify({
      success: status === 200,
      message,
    }),
    { status, headers }
  );
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers });
  }

  if (req.method !== "POST") {
    return reply(405, "Alleen POST is toegestaan.");
  }

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!url || !key) {
      return reply(503, "Serverconfiguratie ontbreekt.");
    }

    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return reply(401, "Geen geldige sessie.");
    }

    const client = createClient(url, key);

    const { data: identity, error: identityError } =
      await client.auth.getUser(authorization.slice(7));

    if (identityError || !identity?.user?.id) {
      return reply(401, "Geen geldige sessie.");
    }

    const { data: actor, error: actorError } = await client
      .from("profiles")
      .select("id,auth_user_id,role,status")
      .eq("auth_user_id", identity.user.id)
      .single();

    if (actorError || !actor ||
        actor.status !== "active" ||
        !["admin", "contentmanager"].includes(actor.role)) {
      return reply(403, "Onvoldoende rechten.");
    }

    const payload = await req.json();
    const profileId = payload?.profile_id;

    if (typeof profileId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId)) {
      return reply(400, "Ongeldig ledenprofiel.");
    }

    const { data: target, error: targetError } = await client
      .from("profiles")
      .select("id,auth_user_id,role,status")
      .eq("id", profileId)
      .single();

    if (targetError || !target) {
      return reply(404, "Lid niet gevonden.");
    }

    if (target.auth_user_id === identity.user.id ||
        target.role === "admin" ||
        !["member", "contentmanager"].includes(target.role)) {
      return reply(403, "Dit account is beschermd.");
    }

    // Deactiveer eerst gecontroleerd.
    // Bij een latere fout blijft het account geblokkeerd.
    const { data: locked, error: lockError } = await client
      .from("profiles")
      .update({ status: "inactive" })
      .eq("id", target.id)
      .eq("role", target.role)
      .neq("role", "admin")
      .select("id,role,status");

    if (lockError || locked?.length !== 1) {
      return reply(409, "Account kon niet veilig worden geblokkeerd.");
    }

    const { error: deleteError } =
      await client.auth.admin.deleteUser(target.auth_user_id);

    if (deleteError) {
      return reply(
        409,
        "Account is gedeactiveerd, maar verwijderen is niet gelukt."
      );
    }

    const { error: profileError } = await client
      .from("profiles")
      .delete()
      .eq("id", target.id)
      .neq("role", "admin");

    if (profileError) {
      return reply(
        409,
        "Account verwijderd; profielopschoning vereist controle."
      );
    }

    return reply(200, "Lid is verwijderd.");

  } catch {
    return reply(500, "Lid kon niet worden verwijderd.");
  }
});