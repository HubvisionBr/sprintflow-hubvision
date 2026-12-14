import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    // Verify caller is admin
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Não autenticado" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const token = authHeader.replace("Bearer ", "");
    const { data: { user: caller } } = await supabaseAdmin.auth.getUser(token);
    if (!caller) {
      return new Response(JSON.stringify({ error: "Não autenticado" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: isAdmin } = await supabaseAdmin.rpc("has_role", {
      _user_id: caller.id,
      _role: "admin",
    });
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "Sem permissão de administrador" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { action, userId, role, email, password } = await req.json();

    if (action === "delete_user") {
      if (!userId || userId === caller.id) {
        return new Response(JSON.stringify({ error: "Você não pode excluir a sua própria conta." }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      // No banco, apagar a conta apaga junto o que ela criou (tarefas, sprints, anexos...).
      // Antes, tudo o que era dela passa para quem está excluindo. Sem a função no banco
      // (migration 20261221 não aplicada), não exclui.
      const { error: moveError } = await supabaseAdmin.rpc("transfer_user_data", { _from: userId, _to: caller.id });
      if (moveError) {
        console.error("transfer_user_data error:", moveError);
        return new Response(
          JSON.stringify({ error: "Não foi possível passar os dados da conta antes de excluir. Nada foi apagado." }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
      if (error) throw error;
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "toggle_active") {
      // Get current status
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("is_active")
        .eq("id", userId)
        .single();
      
      const newStatus = !profile?.is_active;
      const { error } = await supabaseAdmin
        .from("profiles")
        .update({ is_active: newStatus })
        .eq("id", userId);
      if (error) throw error;

      // Also ban/unban in auth
      const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        ban_duration: newStatus ? "none" : "876600h", // ~100 years
      });
      if (authError) throw authError;

      return new Response(JSON.stringify({ success: true, is_active: newStatus }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "set_role") {
      if (role === "admin") {
        const { error } = await supabaseAdmin
          .from("user_roles")
          .upsert({ user_id: userId, role: "admin" }, { onConflict: "user_id,role" });
        if (error) throw error;
      } else {
        // Remove admin role
        const { error } = await supabaseAdmin
          .from("user_roles")
          .delete()
          .eq("user_id", userId)
          .eq("role", "admin");
        if (error) throw error;
      }
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "create_user") {
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });

      // Mesmas regras de src/lib/new-user.ts (Deno não importa de src).
      const newEmail = String(email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail) || /^old_/i.test(newEmail)) {
        return json({ error: "Informe um e-mail válido." }, 400);
      }
      if (typeof password !== "string" || password.length < 6) {
        return json({ error: "A senha precisa ter no mínimo 6 caracteres." }, 400);
      }

      const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: newEmail,
        password,
        email_confirm: true,
      });
      if (createError || !created?.user) {
        const code = (createError as { code?: string } | null)?.code ?? "";
        const msg = createError?.message ?? "";
        if (code === "email_exists" || code === "user_already_exists" || /already (been )?registered|already exists/i.test(msg)) {
          return json({ error: "Já existe uma conta com esse e-mail." }, 409);
        }
        if (code === "weak_password" || /password/i.test(msg)) {
          return json({ error: "Senha fraca demais. Use uma senha mais forte." }, 400);
        }
        if (code === "validation_failed" || /invalid.*email|email.*invalid/i.test(msg)) {
          return json({ error: "Informe um e-mail válido." }, 400);
        }
        throw createError ?? new Error("createUser sem retorno");
      }

      if (role === "admin") {
        const { error: roleError } = await supabaseAdmin
          .from("user_roles")
          .upsert({ user_id: created.user.id, role: "admin" }, { onConflict: "user_id,role" });
        if (roleError) throw roleError;
      }

      return json({ id: created.user.id, email: created.user.email ?? newEmail });
    }

    if (action === "list_users") {
      const { data: { users }, error } = await supabaseAdmin.auth.admin.listUsers();
      if (error) throw error;

      const { data: profiles } = await supabaseAdmin.from("profiles").select("*");
      const { data: roles } = await supabaseAdmin.from("user_roles").select("*");

      const enriched = users.map((u) => {
        const profile = profiles?.find((p) => p.id === u.id);
        const userRoles = roles?.filter((r) => r.user_id === u.id).map((r) => r.role) ?? [];
        return {
          id: u.id,
          email: u.email,
          created_at: u.created_at,
          is_active: profile?.is_active ?? true,
          roles: userRoles,
        };
      });

      return new Response(JSON.stringify(enriched), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Ação inválida" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("admin-users error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
