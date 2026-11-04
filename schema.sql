-- SprintFlow - Database Schema
-- Esquema completo do banco de dados com relacionamentos, RLS, triggers e funções.

-- ============================================================
-- ENUMS
-- ============================================================

CREATE TYPE public.app_role AS ENUM ('admin', 'user');

-- ============================================================
-- TABELAS PRINCIPAIS
-- ============================================================

-- Perfis de usuário (estende auth.users)
CREATE TABLE public.profiles (
    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Projetos
CREATE TABLE public.projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name text NOT NULL,
    description text,
    status text NOT NULL DEFAULT 'active',
    project_type text NOT NULL DEFAULT 'standard' CHECK (project_type IN ('standard', 'log')),
    mascot smallint CHECK (mascot IS NULL OR mascot >= 0),
    -- Entregas deste projeto aparecem no relatório semanal do grupo geral (o resto é interno).
    in_weekly_report boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Membros do projeto (colaboração)
CREATE TABLE public.project_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (project_id, user_id)
);

-- Sprints (ciclos de trabalho)
CREATE TABLE public.sprints (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
    title text NOT NULL,
    goal text,
    start_date date NOT NULL,
    end_date date NOT NULL,
    status text NOT NULL DEFAULT 'planning',
    finished_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Itens do roadmap / backlog / tarefas
CREATE TABLE public.roadmap_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
    sprint_id uuid REFERENCES public.sprints(id) ON DELETE SET NULL,
    assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    depends_on_task_id uuid REFERENCES public.roadmap_items(id) ON DELETE SET NULL,
    title text NOT NULL,
    description text,
    status text NOT NULL DEFAULT 'backlog',
    priority text NOT NULL DEFAULT 'medium',
    difficulty_level text,
    task_type text,
    estimated_hours numeric,
    actual_hours numeric,
    start_date timestamptz,
    due_date timestamptz,
    attachment_path text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ligação muitos-para-muitos entre sprints e tarefas
CREATE TABLE public.sprint_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sprint_id uuid NOT NULL REFERENCES public.sprints(id) ON DELETE CASCADE,
    roadmap_item_id uuid NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (sprint_id, roadmap_item_id)
);

-- Comentários em tarefas
CREATE TABLE public.task_comments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_item_id uuid NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
    author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    body text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Anexos de tarefas
CREATE TABLE public.task_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_item_id uuid NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
    uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    storage_path text NOT NULL,
    file_name text,
    mime_type text,
    size_bytes bigint,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Histórico de atividades das tarefas
CREATE TABLE public.roadmap_item_activity (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    roadmap_item_id uuid NOT NULL REFERENCES public.roadmap_items(id) ON DELETE CASCADE,
    user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    action text NOT NULL,
    from_value text,
    to_value text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Papéis dos usuários (RBAC)
CREATE TABLE public.user_roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role public.app_role NOT NULL,
    UNIQUE (user_id, role)
);

-- ============================================================
-- TABELAS DE E-MAIL (infraestrutura de notificações)
-- ============================================================

CREATE TABLE public.email_send_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id text,
    template_name text NOT NULL,
    recipient_email text NOT NULL,
    status text NOT NULL,
    error_message text,
    metadata jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.email_send_state (
    id integer PRIMARY KEY DEFAULT 1,
    retry_after_until timestamptz,
    batch_size integer NOT NULL DEFAULT 10,
    send_delay_ms integer NOT NULL DEFAULT 1000,
    auth_email_ttl_minutes integer NOT NULL DEFAULT 60,
    transactional_email_ttl_minutes integer NOT NULL DEFAULT 10080,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.email_unsubscribe_tokens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token text NOT NULL UNIQUE,
    email text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    used_at timestamptz
);

CREATE TABLE public.suppressed_emails (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    reason text NOT NULL,
    metadata jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- RELATÓRIOS AUTOMÁTICOS (no WhatsApp, via n8n: diário no privado dos gestores, semanal no grupo)
-- Agendamento (pg_cron + vault) em supabase/migrations/20261021000000_team_reports.sql
-- ============================================================

CREATE TABLE public.report_settings (
    report_type text PRIMARY KEY CHECK (report_type IN ('daily', 'weekly')),
    enabled boolean NOT NULL DEFAULT false,
    send_hour smallint NOT NULL CHECK (send_hour BETWEEN 0 AND 23),
    weekdays smallint[] NOT NULL,
    recipients text[] NOT NULL DEFAULT '{}',   -- diário: WhatsApp dos gestores (5511999990000)
    whatsapp_target text,                      -- semanal: id do grupo (...@g.us)
    webhook_url text,
    webhook_secret text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE TABLE public.report_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    report_type text NOT NULL CHECK (report_type IN ('daily', 'weekly')),
    period_key text NOT NULL,
    period_start timestamptz NOT NULL,
    period_end timestamptz NOT NULL,
    trigger text NOT NULL CHECK (trigger IN ('cron', 'manual')),
    status text NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
    channel text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
    recipients text[] NOT NULL DEFAULT '{}',
    subject text,
    content_text text,
    content_html text,
    metrics jsonb,
    error text,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- ÍNDICES
-- ============================================================

CREATE INDEX idx_projects_user_id ON public.projects(user_id);
CREATE INDEX idx_projects_status ON public.projects(status);

CREATE INDEX idx_project_members_project_id ON public.project_members(project_id);
CREATE INDEX idx_project_members_user_id ON public.project_members(user_id);

CREATE INDEX idx_sprints_project_id ON public.sprints(project_id);
CREATE INDEX idx_sprints_user_id ON public.sprints(user_id);
CREATE INDEX idx_sprints_status ON public.sprints(status);

CREATE INDEX idx_roadmap_items_project_id ON public.roadmap_items(project_id);
CREATE INDEX idx_roadmap_items_sprint_id ON public.roadmap_items(sprint_id);
CREATE INDEX idx_roadmap_items_user_id ON public.roadmap_items(user_id);
CREATE INDEX idx_roadmap_items_assignee_id ON public.roadmap_items(assignee_id);
CREATE INDEX idx_roadmap_items_status ON public.roadmap_items(status);
CREATE INDEX idx_roadmap_items_depends_on ON public.roadmap_items(depends_on_task_id);

CREATE INDEX idx_sprint_items_sprint_id ON public.sprint_items(sprint_id);
CREATE INDEX idx_sprint_items_roadmap_item_id ON public.sprint_items(roadmap_item_id);

CREATE INDEX idx_task_comments_roadmap_item_id ON public.task_comments(roadmap_item_id);
CREATE INDEX idx_task_attachments_roadmap_item_id ON public.task_attachments(roadmap_item_id);
CREATE INDEX idx_roadmap_item_activity_roadmap_item_id ON public.roadmap_item_activity(roadmap_item_id);

CREATE INDEX idx_user_roles_user_id ON public.user_roles(user_id);

-- ============================================================
-- FUNÇÕES AUXILIARES
-- ============================================================

-- Atualiza automaticamente updated_at
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

-- Verifica se usuário tem papel específico
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = _user_id AND role = _role
    );
$$;

-- Verifica se usuário é membro de um projeto
CREATE OR REPLACE FUNCTION public.is_project_member(_project_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.project_members
        WHERE project_id = _project_id AND user_id = _user_id
    );
$$;

-- Verifica se dois usuários compartilham algum projeto
CREATE OR REPLACE FUNCTION public.users_share_project(_a uuid, _b uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.project_members p1
        JOIN public.project_members p2 ON p1.project_id = p2.project_id
        WHERE p1.user_id = _a AND p2.user_id = _b
    );
$$;

-- Verifica se usuário pode acessar uma tarefa específica
CREATE OR REPLACE FUNCTION public.can_access_roadmap_item(_item_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.roadmap_items ri
        WHERE ri.id = _item_id
          AND (
              (ri.project_id IS NULL AND ri.user_id = _user_id)
              OR (ri.project_id IS NOT NULL AND public.is_project_member(ri.project_id, _user_id))
          )
    ) OR public.has_role(_user_id, 'admin');
$$;

-- Adiciona o dono do projeto como membro automaticamente
CREATE OR REPLACE FUNCTION public.add_owner_as_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.project_members (project_id, user_id)
    VALUES (NEW.id, NEW.user_id)
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$;

-- Cria perfil ao criar usuário auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email)
    VALUES (NEW.id, NEW.email)
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;
    RETURN NEW;
END;
$$;

-- Valida regras de negócio das tarefas
CREATE OR REPLACE FUNCTION public.validate_roadmap_item()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.difficulty_level IS NOT NULL
       AND NEW.difficulty_level NOT IN ('easy', 'medium', 'hard') THEN
        RAISE EXCEPTION 'difficulty_level deve ser easy, medium ou hard';
    END IF;

    IF NEW.task_type IS NOT NULL
       AND NEW.task_type NOT IN ('BE', 'FE', 'DB', 'N8N') THEN
        RAISE EXCEPTION 'task_type deve ser BE, FE, DB ou N8N';
    END IF;

    -- Exige horas gastas ao concluir a tarefa (apenas na transição para "done")
    IF NEW.status = 'done'
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done')
       AND (NEW.actual_hours IS NULL OR NEW.actual_hours <= 0) THEN
        RAISE EXCEPTION 'Informe quantas horas foram gastas para concluir a tarefa.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

-- Valida dependências entre tarefas (integridade referencial e ciclos)
CREATE OR REPLACE FUNCTION public.validate_roadmap_item_dependency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    dep_status text;
    dep_project uuid;
    has_cycle boolean;
BEGIN
    IF NEW.depends_on_task_id IS NOT NULL THEN
        IF NEW.depends_on_task_id = NEW.id THEN
            RAISE EXCEPTION 'Dependência inválida: uma tarefa não pode depender de si mesma.'
                USING ERRCODE = '23514';
        END IF;

        SELECT ri.status, ri.project_id
          INTO dep_status, dep_project
          FROM public.roadmap_items ri
         WHERE ri.id = NEW.depends_on_task_id;

        IF dep_status IS NULL THEN
            RAISE EXCEPTION 'Dependência inválida ou tarefa bloqueadora não encontrada.'
                USING ERRCODE = '23514';
        END IF;

        IF dep_project IS DISTINCT FROM NEW.project_id THEN
            RAISE EXCEPTION 'Dependência inválida: tarefas devem pertencer ao mesmo projeto.'
                USING ERRCODE = '23514';
        END IF;

        -- Detecção de ciclos via CTE recursiva
        WITH RECURSIVE chain AS (
            SELECT NEW.depends_on_task_id AS id, 1 AS depth
            UNION ALL
            SELECT ri.depends_on_task_id, c.depth + 1
              FROM public.roadmap_items ri
              JOIN chain c ON ri.id = c.id
             WHERE ri.depends_on_task_id IS NOT NULL
               AND c.depth < 100
        )
        SELECT EXISTS (SELECT 1 FROM chain WHERE chain.id = NEW.id) INTO has_cycle;

        IF has_cycle THEN
            RAISE EXCEPTION 'Dependência circular detectada entre tarefas.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    -- Bloqueia transição de status se dependência não estiver concluída
    IF TG_OP = 'UPDATE'
       AND NEW.status IS DISTINCT FROM OLD.status
       AND OLD.status = 'backlog'
       AND NEW.status <> 'backlog'
       AND NEW.depends_on_task_id IS NOT NULL THEN

        SELECT ri.status INTO dep_status
          FROM public.roadmap_items ri
         WHERE ri.id = NEW.depends_on_task_id;

        IF dep_status IS DISTINCT FROM 'done' THEN
            RAISE EXCEPTION 'Dependência inválida ou tarefa bloqueadora não concluída.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- Registra mudanças de status no histórico
CREATE OR REPLACE FUNCTION public.log_roadmap_item_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.roadmap_item_activity (roadmap_item_id, user_id, action, from_value, to_value)
        VALUES (NEW.id, auth.uid(), 'created', NULL, NEW.status);
    ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO public.roadmap_item_activity (roadmap_item_id, user_id, action, from_value, to_value)
        VALUES (NEW.id, auth.uid(), 'status_change', OLD.status, NEW.status);
    END IF;
    RETURN NEW;
END;
$$;

-- Busca perfis por e-mail (apenas usuários autenticados)
CREATE OR REPLACE FUNCTION public.search_profiles(_search text)
RETURNS TABLE(id uuid, email text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT p.id, p.email
    FROM public.profiles p
    WHERE auth.uid() IS NOT NULL
      AND char_length(coalesce(_search, '')) >= 2
      AND p.email ILIKE '%' || _search || '%'
      AND p.id <> auth.uid()
    ORDER BY p.email
    LIMIT 20;
$$;

-- ============================================================
-- TRIGGERS
-- ============================================================

-- Cria perfil automaticamente ao criar usuário no auth
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- Adiciona dono como membro do projeto
CREATE TRIGGER projects_add_owner_member
    AFTER INSERT ON public.projects
    FOR EACH ROW
    EXECUTE FUNCTION public.add_owner_as_member();

-- Atualiza updated_at
CREATE TRIGGER update_projects_updated_at
    BEFORE UPDATE ON public.projects
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_sprints_updated_at
    BEFORE UPDATE ON public.sprints
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_roadmap_items_updated_at
    BEFORE UPDATE ON public.roadmap_items
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_task_comments_updated_at
    BEFORE UPDATE ON public.task_comments
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- Valida regras de negócio
CREATE TRIGGER validate_roadmap_item_trigger
    BEFORE INSERT OR UPDATE ON public.roadmap_items
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_roadmap_item();

CREATE TRIGGER validate_roadmap_item_dependency_trg
    BEFORE INSERT OR UPDATE ON public.roadmap_items
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_roadmap_item_dependency();

-- Registra atividades
CREATE TRIGGER roadmap_item_activity_trigger
    AFTER INSERT OR UPDATE ON public.roadmap_items
    FOR EACH ROW
    EXECUTE FUNCTION public.log_roadmap_item_status_change();

-- ============================================================
-- ROW LEVEL SECURITY (RLS) - POLÍTICAS BÁSICAS
-- ============================================================

-- Habilita RLS em todas as tabelas
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmap_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sprint_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmap_item_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_send_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_send_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_unsubscribe_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppressed_emails ENABLE ROW LEVEL SECURITY;

-- GRANTS básicos
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sprints TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.roadmap_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sprint_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_comments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_attachments TO authenticated;
GRANT SELECT, INSERT ON public.roadmap_item_activity TO authenticated;
GRANT SELECT ON public.user_roles TO authenticated;

GRANT ALL ON public.profiles TO service_role;
GRANT ALL ON public.projects TO service_role;
GRANT ALL ON public.project_members TO service_role;
GRANT ALL ON public.sprints TO service_role;
GRANT ALL ON public.roadmap_items TO service_role;
GRANT ALL ON public.sprint_items TO service_role;
GRANT ALL ON public.task_comments TO service_role;
GRANT ALL ON public.task_attachments TO service_role;
GRANT ALL ON public.roadmap_item_activity TO service_role;
GRANT ALL ON public.user_roles TO service_role;
GRANT ALL ON public.email_send_log TO service_role;
GRANT ALL ON public.email_send_state TO service_role;
GRANT ALL ON public.email_unsubscribe_tokens TO service_role;
GRANT ALL ON public.suppressed_emails TO service_role;

-- Políticas de exemplo (ajustar conforme regras de negócio específicas)
CREATE POLICY "Admins podem gerenciar tudo em projetos"
    ON public.projects
    FOR ALL
    TO authenticated
    USING (public.has_role(auth.uid(), 'admin'))
    WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Usuários veem projetos onde são membros"
    ON public.projects
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR public.is_project_member(id, auth.uid())
        OR public.has_role(auth.uid(), 'admin')
    );

CREATE POLICY "Usuários veem sprints dos seus projetos"
    ON public.sprints
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR public.is_project_member(project_id, auth.uid())
        OR public.has_role(auth.uid(), 'admin')
    );

CREATE POLICY "Usuários veem tarefas dos seus projetos"
    ON public.roadmap_items
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR public.is_project_member(project_id, auth.uid())
        OR public.has_role(auth.uid(), 'admin')
    );

CREATE POLICY "Usuários veem membros dos seus projetos"
    ON public.project_members
    FOR SELECT
    TO authenticated
    USING (
        public.is_project_member(project_id, auth.uid())
        OR public.has_role(auth.uid(), 'admin')
    );

CREATE POLICY "Members can view activity"
    ON public.roadmap_item_activity
    FOR SELECT
    TO authenticated
    USING (public.can_access_roadmap_item(roadmap_item_id, auth.uid()));

CREATE POLICY "Members can insert activity"
    ON public.roadmap_item_activity
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.can_access_roadmap_item(roadmap_item_id, auth.uid())
        AND (user_id IS NULL OR user_id = auth.uid())
    );

ALTER TABLE public.report_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins veem configuração dos relatórios"
    ON public.report_settings FOR SELECT TO authenticated
    USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins alteram configuração dos relatórios"
    ON public.report_settings FOR UPDATE TO authenticated
    USING (public.has_role(auth.uid(), 'admin'))
    WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins veem histórico dos relatórios"
    ON public.report_runs FOR SELECT TO authenticated
    USING (public.has_role(auth.uid(), 'admin'));
