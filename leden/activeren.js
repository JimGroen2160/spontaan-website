
(function () {
  "use strict";

  const params = new URLSearchParams(location.hash.slice(1));
  const tokenHash = params.get("token_hash");

  // Verwijder de persoonlijke code uit de adresbalk.
  history.replaceState(null, "", location.pathname);

  const form = document.getElementById("activation-form");
  const password = document.getElementById("activation-password");
  const confirmation =
    document.getElementById("activation-confirmation");
  const message = document.getElementById("activation-message");
  const button = document.getElementById("activate-button");

  let client = null;
  let invitedUserId = null;
  let passwordSaved = false;

  async function getInvitedProfile() {
    const { data, error } = await client
      .from("profiles")
      .select("*")
      .eq("auth_user_id", invitedUserId)
      .single();

    if (error) throw error;

    return data;
  }

  const instruction =
    document.getElementById("instruction");

  function showMessage(text) {
    message.textContent = text;
    message.hidden = !text;
  }

  function showInvalidInvitation(text) {
    form.hidden = true;
    instruction.hidden = true;
    password.value = "";
    confirmation.value = "";
    showMessage(text);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  if (!tokenHash || params.get("type") !== "invite") {
    showInvalidInvitation(
      !location.hash && !params.toString()
        ? "Je hebt een uitnodiging nodig om je account te activeren."
        : "Deze uitnodiging is niet geldig."
    );
    return;
  }

  document.getElementById("activation-email").value =
    params.get("email") || "";

  instruction.hidden = false;
  form.hidden = false;
  showMessage("");

  document.getElementById("show-password")
    .addEventListener("change", event => {
      const type = event.target.checked ? "text" : "password";
      password.type = type;
      confirmation.type = type;
    });

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (button.disabled) return;

    if (password.value.length < 15) {
      showMessage("Kies een wachtwoord van minimaal 15 tekens.");
      return;
    }

    if (password.value !== confirmation.value) {
      showMessage("De twee wachtwoorden zijn niet gelijk.");
      return;
    }

    button.disabled = true;

    try {
      if (!client) {
        await loadScript("../js/runtime-config.js");

        await loadScript(
          "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"
        );

        await loadScript("../js/auth.js");

        client = window.supabase.createClient(
          window.authHelpers.supabaseUrl,
          window.authHelpers.supabaseKey,
          {
            auth: {
              persistSession: false,
              autoRefreshToken: false,
              detectSessionInUrl: false,
              storageKey: "spontaan-invite-isolated"
            }
          }
        );
      }

      if (!invitedUserId) {
        // Verifieer uitsluitend de persoonlijke uitnodiging.
        // Gebruik nooit een bestaande browsersessie als bewijs.
        const { data, error } = await client.auth.verifyOtp({
          token_hash: tokenHash,
          type: "invite"
        });

        if (error) {
          if (
            error.code === "otp_expired" ||
            error.code === "validation_failed" ||
            error.status === 403 ||
            error.message === "expired"
          ) {
            showInvalidInvitation(
              "Deze uitnodiging is ongeldig, verlopen of al gebruikt."
            );
          } else {
            showMessage(
              "De uitnodiging kon niet worden gecontroleerd. " +
              "Probeer het opnieuw."
            );
          }
          return;
        }

        if (!data?.session || !data.user?.id) {
          showInvalidInvitation(
            "Deze uitnodiging is niet geldig."
          );
          return;
        }

        invitedUserId = data.user.id;

        document.getElementById("activation-email").value =
          data.user.email || "";
      }

      const { data: identity, error: identityError } =
        await client.auth.getUser();

      if (identityError ||
          identity.user?.id !== invitedUserId) {
        throw new Error("Ongeldige gebruikerssessie");
      }

      let profile = await getInvitedProfile();

      if (!profile ||
          profile.auth_user_id !== invitedUserId ||
          !["member", "contentmanager", "admin"]
            .includes(profile.role) ||
          (!passwordSaved && profile.status !== "pending")) {
        throw new Error("Ongeldig ledenprofiel");
      }

      if (!passwordSaved) {
        const { error: passwordError } =
          await client.auth.updateUser({
            password: password.value
          });

        if (passwordError) {
          showMessage(
            "Het wachtwoord kon niet worden ingesteld. " +
            "Kies een ander wachtwoord en probeer opnieuw."
          );
          return;
        }

        passwordSaved = true;
      }

      if (profile.status === "pending") {
        const { error: activationError } = await client.rpc(
          "activate_current_user_profile"
        );

        if (activationError) throw activationError;

        profile = await getInvitedProfile();
      }

      if (!profile ||
          profile.auth_user_id !== invitedUserId ||
          profile.status !== "active") {
        throw new Error("Activering niet bevestigd");
      }

      const { data: sessionData, error: sessionError } =
        await client.auth.getSession();

      if (sessionError || !sessionData.session) {
        throw new Error("Activeringssessie ontbreekt");
      }

      const mainClient =
        window.authHelpers.ensureSupabaseClient();

      const { data: signedIn, error: signInError } =
        await mainClient.auth.setSession({
          access_token: sessionData.session.access_token,
          refresh_token: sessionData.session.refresh_token
        });

      if (signInError ||
          signedIn.user?.id !== invitedUserId) {
        throw new Error("Inloggen niet bevestigd");
      }

      password.value = "";
      confirmation.value = "";

      sessionStorage.setItem(
        "spontaan-account-activated",
        invitedUserId
      );

      location.replace("dashboard.html");

    } catch {
      showMessage(
        "Het activeren is nog niet gelukt. " +
        "Probeer het opnieuw."
      );
    } finally {
      button.disabled = false;
    }
  });
})();
