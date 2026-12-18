export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          is_active: boolean
          is_qa: boolean
          reactions_enabled: boolean
          work_days: number[]
          work_minutes_per_day: number
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          is_active?: boolean
          is_qa?: boolean
          reactions_enabled?: boolean
          work_days?: number[]
          work_minutes_per_day?: number
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          is_qa?: boolean
          reactions_enabled?: boolean
          work_days?: number[]
          work_minutes_per_day?: number
        }
        Relationships: []
      }
      project_members: {
        Row: {
          created_at: string
          project_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          project_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_user_id_profiles_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_owner_report_runs: {
        Row: {
          content_html: string | null
          content_text: string | null
          created_at: string
          created_by: string | null
          error: string | null
          id: string
          period_key: string
          period_label: string | null
          project_id: string
          recipients: string[]
          status: string
          subject: string | null
          trigger: string
        }
        Insert: {
          content_html?: string | null
          content_text?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          period_key: string
          period_label?: string | null
          project_id: string
          recipients?: string[]
          status: string
          subject?: string | null
          trigger: string
        }
        Update: {
          content_html?: string | null
          content_text?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          period_key?: string
          period_label?: string | null
          project_id?: string
          recipients?: string[]
          status?: string
          subject?: string | null
          trigger?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_owner_report_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_owner_report_settings: {
        Row: {
          enabled: boolean
          id: boolean
          send_hour: number
          updated_at: string
          updated_by: string | null
          weekdays: number[]
        }
        Insert: {
          enabled?: boolean
          id?: boolean
          send_hour?: number
          updated_at?: string
          updated_by?: string | null
          weekdays?: number[]
        }
        Update: {
          enabled?: boolean
          id?: boolean
          send_hour?: number
          updated_at?: string
          updated_by?: string | null
          weekdays?: number[]
        }
        Relationships: []
      }
      project_owner_reports: {
        Row: {
          enabled: boolean
          project_id: string
          recipients: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          enabled?: boolean
          project_id: string
          recipients?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          project_id?: string
          recipients?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_owner_reports_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_pins: {
        Row: {
          created_at: string
          position: number
          project_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          position?: number
          project_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          position?: number
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_pins_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          task_prefix: string | null
          created_at: string
          description: string | null
          id: string
          hide_from_weekly: boolean
          is_shared: boolean
          in_weekly_report: boolean
          mascot: number | null
          name: string
          project_type: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          task_prefix?: string | null
          created_at?: string
          description?: string | null
          id?: string
          hide_from_weekly?: boolean
          is_shared?: boolean
          in_weekly_report?: boolean
          mascot?: number | null
          name: string
          project_type?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          task_prefix?: string | null
          created_at?: string
          description?: string | null
          id?: string
          hide_from_weekly?: boolean
          is_shared?: boolean
          in_weekly_report?: boolean
          mascot?: number | null
          name?: string
          project_type?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      report_runs: {
        Row: {
          channel: string
          content_html: string | null
          content_text: string | null
          created_at: string
          created_by: string | null
          error: string | null
          id: string
          metrics: Json | null
          period_end: string
          period_key: string
          period_start: string
          recipients: string[]
          report_type: string
          status: string
          subject: string | null
          trigger: string
        }
        Insert: {
          channel: string
          content_html?: string | null
          content_text?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          metrics?: Json | null
          period_end: string
          period_key: string
          period_start: string
          recipients?: string[]
          report_type: string
          status: string
          subject?: string | null
          trigger: string
        }
        Update: {
          channel?: string
          content_html?: string | null
          content_text?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          metrics?: Json | null
          period_end?: string
          period_key?: string
          period_start?: string
          recipients?: string[]
          report_type?: string
          status?: string
          subject?: string | null
          trigger?: string
        }
        Relationships: []
      }
      report_settings: {
        Row: {
          enabled: boolean
          message_text: string | null
          weekly_content: Json | null
          recipients: string[]
          report_type: string
          send_hour: number
          updated_at: string
          updated_by: string | null
          webhook_secret: string | null
          webhook_url: string | null
          weekdays: number[]
          whatsapp_target: string | null
        }
        Insert: {
          enabled?: boolean
          message_text?: string | null
          weekly_content?: Json | null
          recipients?: string[]
          report_type: string
          send_hour: number
          updated_at?: string
          updated_by?: string | null
          webhook_secret?: string | null
          webhook_url?: string | null
          weekdays: number[]
          whatsapp_target?: string | null
        }
        Update: {
          enabled?: boolean
          message_text?: string | null
          weekly_content?: Json | null
          recipients?: string[]
          report_type?: string
          send_hour?: number
          updated_at?: string
          updated_by?: string | null
          webhook_secret?: string | null
          webhook_url?: string | null
          weekdays?: number[]
          whatsapp_target?: string | null
        }
        Relationships: []
      }
      roadmap_item_activity: {
        Row: {
          action: string
          created_at: string
          from_value: string | null
          id: string
          roadmap_item_id: string
          to_value: string | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          from_value?: string | null
          id?: string
          roadmap_item_id: string
          to_value?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          from_value?: string | null
          id?: string
          roadmap_item_id?: string
          to_value?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "roadmap_item_activity_roadmap_item_id_fkey"
            columns: ["roadmap_item_id"]
            isOneToOne: false
            referencedRelation: "roadmap_items"
            referencedColumns: ["id"]
          },
        ]
      }
      roadmap_items: {
        Row: {
          manager_ask: string | null
          task_number: number | null
          started_at: string | null
          completed_at: string | null
          status_changed_at: string
          carry_over_count: number
          added_after_sprint_start: boolean
          plan_origin: string | null
          planning_id: string | null
          plan_set_by: string | null
          plan_set_at: string | null
          is_top: boolean
          clock_started_at: string | null
          clock_user_id: string | null
          time_measured: boolean
          actual_hours: number | null
          actual_minutes: number | null
          assignee_id: string | null
          attachment_path: string | null
          created_at: string
          depends_on_task_id: string | null
          description: string | null
          difficulty_level: string | null
          due_date: string | null
          estimated_hours: number | null
          estimated_minutes: number | null
          id: string
          priority: string
          project_id: string | null
          sprint_id: string | null
          start_date: string | null
          status: string
          task_type: string | null
          kind: string
          qa_state: string | null
          qa_entered_at: string | null
          qa_started_at: string | null
          qa_tester_id: string | null
          qa_reject_count: number
          qa_last_reject_reason: string | null
          qa_last_rejected_at: string | null
          qa_last_rejected_by: string | null
          qa_approved_at: string | null
          qa_approved_by: string | null
          qa_brief: Json | null
          test_mode: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          manager_ask?: string | null
          task_number?: number | null
          started_at?: string | null
          completed_at?: string | null
          status_changed_at?: string
          carry_over_count?: number
          added_after_sprint_start?: boolean
          plan_origin?: string | null
          planning_id?: string | null
          plan_set_by?: string | null
          plan_set_at?: string | null
          is_top?: boolean
          clock_started_at?: string | null
          clock_user_id?: string | null
          time_measured?: boolean
          actual_hours?: number | null
          actual_minutes?: number | null
          assignee_id?: string | null
          attachment_path?: string | null
          created_at?: string
          depends_on_task_id?: string | null
          description?: string | null
          difficulty_level?: string | null
          due_date?: string | null
          estimated_hours?: number | null
          estimated_minutes?: number | null
          id?: string
          priority?: string
          project_id?: string | null
          sprint_id?: string | null
          start_date?: string | null
          status?: string
          task_type?: string | null
          kind?: string
          qa_state?: string | null
          qa_entered_at?: string | null
          qa_started_at?: string | null
          qa_tester_id?: string | null
          qa_reject_count?: number
          qa_last_reject_reason?: string | null
          qa_last_rejected_at?: string | null
          qa_last_rejected_by?: string | null
          qa_approved_at?: string | null
          qa_approved_by?: string | null
          qa_brief?: Json | null
          test_mode?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          manager_ask?: string | null
          task_number?: number | null
          started_at?: string | null
          completed_at?: string | null
          status_changed_at?: string
          carry_over_count?: number
          added_after_sprint_start?: boolean
          plan_origin?: string | null
          planning_id?: string | null
          plan_set_by?: string | null
          plan_set_at?: string | null
          is_top?: boolean
          clock_started_at?: string | null
          clock_user_id?: string | null
          time_measured?: boolean
          actual_hours?: number | null
          actual_minutes?: number | null
          assignee_id?: string | null
          attachment_path?: string | null
          created_at?: string
          depends_on_task_id?: string | null
          description?: string | null
          difficulty_level?: string | null
          due_date?: string | null
          estimated_hours?: number | null
          estimated_minutes?: number | null
          id?: string
          priority?: string
          project_id?: string | null
          sprint_id?: string | null
          start_date?: string | null
          status?: string
          task_type?: string | null
          kind?: string
          qa_state?: string | null
          qa_entered_at?: string | null
          qa_started_at?: string | null
          qa_tester_id?: string | null
          qa_reject_count?: number
          qa_last_reject_reason?: string | null
          qa_last_rejected_at?: string | null
          qa_last_rejected_by?: string | null
          qa_approved_at?: string | null
          qa_approved_by?: string | null
          qa_brief?: Json | null
          test_mode?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "roadmap_items_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadmap_items_depends_on_task_id_fkey"
            columns: ["depends_on_task_id"]
            isOneToOne: false
            referencedRelation: "roadmap_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadmap_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadmap_items_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
        ]
      }
      sprint_items: {
        Row: {
          created_at: string
          id: string
          roadmap_item_id: string
          sprint_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          roadmap_item_id: string
          sprint_id: string
        }
        Update: {
          created_at?: string
          id?: string
          roadmap_item_id?: string
          sprint_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sprint_items_roadmap_item_id_fkey"
            columns: ["roadmap_item_id"]
            isOneToOne: false
            referencedRelation: "roadmap_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprint_items_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
        ]
      }
      sprint_projects: {
        Row: {
          created_at: string
          project_id: string
          sprint_id: string
        }
        Insert: {
          created_at?: string
          project_id: string
          sprint_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          sprint_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sprint_projects_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprint_projects_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      sprints: {
        Row: {
          start_snapshot: Json | null
          close_snapshot: Json | null
          created_at: string
          end_date: string
          finished_at: string | null
          goal: string | null
          id: string
          project_id: string | null
          review_kept_at: string | null
          review_kept_by: string | null
          start_date: string
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          start_snapshot?: Json | null
          close_snapshot?: Json | null
          created_at?: string
          end_date: string
          finished_at?: string | null
          goal?: string | null
          id?: string
          project_id?: string | null
          review_kept_at?: string | null
          review_kept_by?: string | null
          start_date: string
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          start_snapshot?: Json | null
          close_snapshot?: Json | null
          created_at?: string
          end_date?: string
          finished_at?: string | null
          goal?: string | null
          id?: string
          project_id?: string | null
          review_kept_at?: string | null
          review_kept_by?: string | null
          start_date?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sprints_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      task_attachments: {
        Row: {
          created_at: string
          file_name: string | null
          id: string
          mime_type: string | null
          roadmap_item_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string
        }
        Insert: {
          created_at?: string
          file_name?: string | null
          id?: string
          mime_type?: string | null
          roadmap_item_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_name?: string | null
          id?: string
          mime_type?: string | null
          roadmap_item_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_attachments_roadmap_item_id_fkey"
            columns: ["roadmap_item_id"]
            isOneToOne: false
            referencedRelation: "roadmap_items"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_plannings: {
        Row: {
          agenda: string[]
          closed_at: string | null
          created_at: string
          created_by: string | null
          days_off: number[]
          days_off_dates: string[]
          finalized_at: string | null
          finalized_by: string | null
          id: string
          notes: string | null
          /** Ausente enquanto o banco não tem a migration 20270113000000. */
          participants?: string[] | null
          previous_planning_id: string | null
          sprint_id: string | null
          sprint_number: number | null
          status: string
          week_end: string
          week_start: string
        }
        Insert: {
          agenda?: string[]
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          days_off?: number[]
          days_off_dates?: string[]
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          notes?: string | null
          participants?: string[] | null
          previous_planning_id?: string | null
          sprint_id?: string | null
          sprint_number?: number | null
          status?: string
          week_end: string
          week_start: string
        }
        Update: {
          agenda?: string[]
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          days_off?: number[]
          days_off_dates?: string[]
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          notes?: string | null
          participants?: string[] | null
          previous_planning_id?: string | null
          sprint_id?: string | null
          sprint_number?: number | null
          status?: string
          week_end?: string
          week_start?: string
        }
        Relationships: []
      }
      inbox_items: {
        Row: {
          manager_ask: string | null
          assignee_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          estimated_minutes: number | null
          id: string
          planning_id: string | null
          planning_week: string | null
          priority: string
          source: string
          task_type: string | null
          title: string
          updated_at: string
        }
        Insert: {
          manager_ask?: string | null
          assignee_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          estimated_minutes?: number | null
          id?: string
          planning_id?: string | null
          planning_week?: string | null
          priority?: string
          source?: string
          task_type?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          manager_ask?: string | null
          assignee_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          estimated_minutes?: number | null
          id?: string
          planning_id?: string | null
          planning_week?: string | null
          priority?: string
          source?: string
          task_type?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      planning_meeting_notes: {
        Row: {
          ai_decisions: string[]
          ai_job_id: string | null
          ai_summary: string | null
          ai_updated_at: string | null
          created_at: string
          decisions: string[] | null
          edited_at: string | null
          edited_by: string | null
          id: string
          planning_id: string
          project_id: string | null
          summary: string | null
          updated_at: string
        }
        Insert: {
          ai_decisions?: string[]
          ai_job_id?: string | null
          ai_summary?: string | null
          ai_updated_at?: string | null
          created_at?: string
          decisions?: string[] | null
          edited_at?: string | null
          edited_by?: string | null
          id?: string
          planning_id: string
          project_id?: string | null
          summary?: string | null
          updated_at?: string
        }
        Update: {
          ai_decisions?: string[]
          ai_job_id?: string | null
          ai_summary?: string | null
          ai_updated_at?: string | null
          created_at?: string
          decisions?: string[] | null
          edited_at?: string | null
          edited_by?: string | null
          id?: string
          planning_id?: string
          project_id?: string | null
          summary?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      planning_drafts: {
        Row: {
          manager_ask: string | null
          ai_evidence: string | null
          ai_job_id: string | null
          ai_note: string | null
          ai_timestamp: string | null
          review_status: string | null
          source: string
          assignee_id: string | null
          created_at: string
          decision: string
          description: string | null
          estimated_minutes: number | null
          id: string
          kind: string
          planning_id: string
          priority: string
          project_id: string | null
          task_id: string | null
          task_type: string | null
          similar_ignored: string[]
          title: string
          updated_at: string
        }
        Insert: {
          manager_ask?: string | null
          ai_evidence?: string | null
          ai_job_id?: string | null
          ai_note?: string | null
          ai_timestamp?: string | null
          review_status?: string | null
          source?: string
          assignee_id?: string | null
          created_at?: string
          decision?: string
          description?: string | null
          estimated_minutes?: number | null
          id?: string
          kind?: string
          planning_id: string
          priority?: string
          project_id?: string | null
          task_id?: string | null
          task_type?: string | null
          similar_ignored?: string[]
          title?: string
          updated_at?: string
        }
        Update: {
          manager_ask?: string | null
          ai_evidence?: string | null
          ai_job_id?: string | null
          ai_note?: string | null
          ai_timestamp?: string | null
          review_status?: string | null
          source?: string
          assignee_id?: string | null
          created_at?: string
          decision?: string
          description?: string | null
          estimated_minutes?: number | null
          id?: string
          kind?: string
          planning_id?: string
          priority?: string
          project_id?: string | null
          task_id?: string | null
          task_type?: string | null
          similar_ignored?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      planning_transcripts: {
        Row: {
          content: string
          created_at: string
          created_by: string | null
          file_name: string | null
          id: string
          planning_id: string
          project_id: string | null
          recording_id: string | null
          source: string
          updated_at: string
        }
        Insert: {
          content: string
          created_at?: string
          created_by?: string | null
          file_name?: string | null
          id?: string
          planning_id: string
          project_id?: string | null
          recording_id?: string | null
          source: string
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string | null
          file_name?: string | null
          id?: string
          planning_id?: string
          project_id?: string | null
          recording_id?: string | null
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      planning_capacity: {
        Row: {
          available_minutes: number
          note: string | null
          planning_id: string
          user_id: string
        }
        Insert: {
          available_minutes: number
          note?: string | null
          planning_id: string
          user_id: string
        }
        Update: {
          available_minutes?: number
          note?: string | null
          planning_id?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_settings: {
        Row: {
          enabled: boolean
          id: boolean
          key_hint: string | null
          plan_base_url: string | null
          plan_key_hint: string | null
          plan_model: string
          plan_provider: string
          transcribe_base_url: string | null
          transcribe_model: string
          transcribe_provider: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          enabled?: boolean
          id?: boolean
          key_hint?: string | null
          plan_base_url?: string | null
          plan_key_hint?: string | null
          plan_model?: string
          plan_provider?: string
          transcribe_base_url?: string | null
          transcribe_model?: string
          transcribe_provider?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          id?: boolean
          key_hint?: string | null
          plan_base_url?: string | null
          plan_key_hint?: string | null
          plan_model?: string
          plan_provider?: string
          transcribe_base_url?: string | null
          transcribe_model?: string
          transcribe_provider?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      planning_recordings: {
        Row: {
          chunk_count: number | null
          created_at: string
          created_by: string | null
          duration_seconds: number | null
          error: string | null
          file_name: string
          file_size: number
          finished_at: string | null
          id: string
          planning_id: string
          project_id: string | null
          source: string
          status: string
        }
        Insert: {
          chunk_count?: number | null
          created_at?: string
          created_by?: string | null
          duration_seconds?: number | null
          error?: string | null
          file_name: string
          file_size?: number
          finished_at?: string | null
          id?: string
          planning_id: string
          project_id?: string | null
          source?: string
          status?: string
        }
        Update: {
          chunk_count?: number | null
          created_at?: string
          created_by?: string | null
          duration_seconds?: number | null
          error?: string | null
          file_name?: string
          file_size?: number
          finished_at?: string | null
          id?: string
          planning_id?: string
          project_id?: string | null
          source?: string
          status?: string
        }
        Relationships: []
      }
      planning_audio_chunks: {
        Row: {
          attempts: number
          duration_seconds: number
          error: string | null
          idx: number
          recording_id: string
          start_seconds: number
          status: string
          storage_path: string
          text: string | null
          updated_at: string
        }
        Insert: {
          attempts?: number
          duration_seconds: number
          error?: string | null
          idx: number
          recording_id: string
          start_seconds: number
          status?: string
          storage_path: string
          text?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          duration_seconds?: number
          error?: string | null
          idx?: number
          recording_id?: string
          start_seconds?: number
          status?: string
          storage_path?: string
          text?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      planning_ai_jobs: {
        Row: {
          attempts: number
          blocks_total: number
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          id: string
          model: string | null
          planning_id: string
          project_id: string | null
          provider: string | null
          replaced: number | null
          status: string
          suggestions: number | null
          updated_at: string
        }
        Insert: {
          attempts?: number
          blocks_total?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          model?: string | null
          planning_id: string
          project_id?: string | null
          provider?: string | null
          replaced?: number | null
          status?: string
          suggestions?: number | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          blocks_total?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          model?: string | null
          planning_id?: string
          project_id?: string | null
          provider?: string | null
          replaced?: number | null
          status?: string
          suggestions?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      planning_ai_blocks: {
        Row: {
          attempts: number
          content: string
          error: string | null
          idx: number
          job_id: string
          result: Json | null
          status: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          content: string
          error?: string | null
          idx: number
          job_id: string
          result?: Json | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          content?: string
          error?: string | null
          idx?: number
          job_id?: string
          result?: Json | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          id: boolean
          stale_sprint_months: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: boolean
          stale_sprint_months?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          stale_sprint_months?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          app_url: string
          email_enabled: boolean
          id: boolean
          updated_at: string
          updated_by: string | null
          webhook_secret: string | null
          webhook_url: string | null
        }
        Insert: {
          app_url?: string
          email_enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          webhook_secret?: string | null
          webhook_url?: string | null
        }
        Update: {
          app_url?: string
          email_enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          webhook_secret?: string | null
          webhook_url?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          actor_id: string | null
          body: string | null
          created_at: string
          email_error: string | null
          email_sent_at: string | null
          email_status: string | null
          id: string
          inbox_item_id: string | null
          read_at: string | null
          roadmap_item_id: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          body?: string | null
          created_at?: string
          email_error?: string | null
          email_sent_at?: string | null
          email_status?: string | null
          id?: string
          inbox_item_id?: string | null
          read_at?: string | null
          roadmap_item_id?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          body?: string | null
          created_at?: string
          email_error?: string | null
          email_sent_at?: string | null
          email_status?: string | null
          id?: string
          inbox_item_id?: string | null
          read_at?: string | null
          roadmap_item_id?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      task_events: {
        Row: {
          created_at: string
          event_type: string
          from_label: string | null
          from_value: string | null
          id: string
          justification: string | null
          project_id: string | null
          roadmap_item_id: string
          source: string
          sprint_id: string | null
          task_number: number | null
          task_title: string | null
          to_label: string | null
          to_value: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          event_type: string
          from_label?: string | null
          from_value?: string | null
          id?: string
          justification?: string | null
          project_id?: string | null
          roadmap_item_id: string
          source?: string
          sprint_id?: string | null
          task_number?: number | null
          task_title?: string | null
          to_label?: string | null
          to_value?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          event_type?: string
          from_label?: string | null
          from_value?: string | null
          id?: string
          justification?: string | null
          project_id?: string | null
          roadmap_item_id?: string
          source?: string
          sprint_id?: string | null
          task_number?: number | null
          task_title?: string | null
          to_label?: string | null
          to_value?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      task_impediments: {
        Row: {
          blocking_user_id: string | null
          category: string
          created_at: string
          created_by: string | null
          demand_task_id: string | null
          id: string
          justification: string
          previous_status: string
          project_id: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          roadmap_item_id: string
        }
        Insert: {
          blocking_user_id?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          demand_task_id?: string | null
          id?: string
          justification: string
          previous_status: string
          project_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          roadmap_item_id: string
        }
        Update: {
          blocking_user_id?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          demand_task_id?: string | null
          id?: string
          justification?: string
          previous_status?: string
          project_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          roadmap_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_impediments_roadmap_item_id_fkey"
            columns: ["roadmap_item_id"]
            isOneToOne: false
            referencedRelation: "roadmap_items"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          roadmap_item_id: string
          updated_at: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          roadmap_item_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          roadmap_item_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_roadmap_item_id_fkey"
            columns: ["roadmap_item_id"]
            isOneToOne: false
            referencedRelation: "roadmap_items"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      block_roadmap_item: {
        Args: {
          _item_id: string
          _category: string
          _justification: string
          _demand_assignee_id?: string
          _demand_title?: string
          _blocking_user_id?: string
          _linked_task_id?: string
        }
        Returns: Database["public"]["Tables"]["task_impediments"]["Row"]
      }
      create_team_sprint: {
        Args: { _title: string; _goal: string | null; _start_date: string; _end_date: string; _project_ids: string[] }
        Returns: string
      }
      set_sprint_projects: {
        Args: { _sprint_id: string; _project_ids: string[]; _justification?: string }
        Returns: number
      }
      delete_sprint: {
        Args: { _sprint_id: string; _justification?: string }
        Returns: number
      }
      set_ai_transcribe_key: {
        Args: { _key: string }
        Returns: string
      }
      set_ai_plan_key: {
        Args: { _key: string }
        Returns: string
      }
      my_week: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      set_project_pins: {
        Args: { _project_ids: string[] }
        Returns: undefined
      }
      project_card_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          project_id: string
          open_count: number
          overdue_count: number
          blocked_count: number
          last_activity: string | null
          sprint_id: string | null
          sprint_title: string | null
          sprint_done: number
          sprint_total: number
          sprint_testing: number
        }[]
      }
      is_qa: {
        Args: { _uid: string }
        Returns: boolean
      }
      set_user_qa: {
        Args: { _user_id: string; _is_qa: boolean }
        Returns: Json
      }
      send_reaction: {
        Args: { _to: string; _reaction: string }
        Returns: Json
      }
      my_unseen_reactions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      mark_reactions_seen: {
        Args: { _ids: string[] }
        Returns: undefined
      }
      team_reactions_summary: {
        Args: { _from: string; _to: string }
        Returns: Json
      }
      list_qa_tasks: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      qa_start_test: {
        Args: { _item_id: string }
        Returns: Json
      }
      qa_approve: {
        Args: { _item_id: string }
        Returns: Json
      }
      qa_reject: {
        Args: { _item_id: string; _reason: string }
        Returns: Json
      }
      qa_reopen: {
        Args: { _item_id: string; _reason: string }
        Returns: Json
      }
      qa_stop_test: {
        Args: { _item_id: string }
        Returns: Json
      }
      my_planned_drafts: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          planning_id: string
          week_start: string
          week_end: string
          kind: string
          task_id: string | null
          title: string
          project_id: string | null
          project_name: string | null
          estimated_minutes: number | null
          priority: string
        }[]
      }
      team_weeks: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          week_start: string
          week_end: string
          status: string
        }[]
      }
      report_bug: {
        Args: {
          _project_id: string
          _title: string
          _description: string | null
          _fixed: boolean
          _actual_minutes?: number | null
          _assignee_id?: string | null
          _priority?: string
          _task_type?: string | null
        }
        Returns: Json
      }
      list_bugs: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      team_week: {
        Args: { _planning_id?: string | null }
        Returns: Json
      }
      closed_week_of_sprint: {
        Args: { _sprint_id: string }
        Returns: string
      }
      admin_adjust_closed_task: {
        Args: { _task_id: string; _status: string | null; _actual_minutes: number | null; _justification: string }
        Returns: undefined
      }
      start_planning: {
        Args: { _week_start: string; _days_off?: number[]; _week_end?: string; _days_off_dates?: string[] }
        Returns: string
      }
      move_planning_week: {
        Args: { _planning_id: string; _week_start: string }
        Returns: undefined
      }
      my_manager_access: {
        Args: Record<PropertyKey, never>
        Returns: string | null
      }
      manager_sprints: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      manager_hours: {
        Args: { _planning_id: string }
        Returns: Json
      }
      manager_sprint: {
        Args: { _planning_id: string }
        Returns: Json
      }
      manager_create_tasks: {
        Args: { _items: Json; _when: string }
        Returns: Json
      }
      manager_request_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      manager_task: {
        Args: { _item_id: string }
        Returns: Json
      }
      set_task_plan_origin: {
        Args: { _item_id: string; _planned: boolean }
        Returns: undefined
      }
      live_clocks: {
        Args: { _everyone?: boolean }
        Returns: Json
      }
      task_clock: {
        Args: { _item_id: string }
        Returns: Json
      }
      my_seen_news: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      mark_news_seen: {
        Args: { _ids: string[] }
        Returns: undefined
      }
      task_clock_minutes: {
        Args: { _item_id: string }
        Returns: number
      }
      set_task_clock: {
        Args: { _item_id: string; _run: boolean }
        Returns: undefined
      }
      set_task_top: {
        Args: { _item_id: string; _top: boolean }
        Returns: undefined
      }
      set_planning_dates: {
        Args: { _planning_id: string; _start: string; _end: string; _adjust_neighbors?: boolean }
        Returns: Database["public"]["Tables"]["weekly_plannings"]["Row"]
      }
      planning_open_work: {
        Args: { _planning_id: string }
        Returns: { user_id: string | null; items: number }[]
      }
      set_planning_participants: {
        Args: { _planning_id: string; _user_ids: string[]; _reassign?: Json }
        Returns: Database["public"]["Tables"]["weekly_plannings"]["Row"]
      }
      planning_week_label: {
        Args: { _start: string; _end?: string }
        Returns: string
      }
      send_drafts_to_inbox: {
        Args: { _draft_ids: string[] }
        Returns: number
      }
      move_inbox_item_to_project: {
        Args: { _item_id: string; _project_id: string }
        Returns: string
      }
      create_project_from_inbox: {
        Args: { _name: string; _description: string; _item_ids: string[] }
        Returns: string
      }
      pull_inbox_to_planning: {
        Args: { _item_ids: string[] }
        Returns: number
      }
      can_use_project: {
        Args: { _project_id: string; _user_id: string }
        Returns: boolean
      }
      sync_planning_carryover: {
        Args: { _planning_id: string }
        Returns: number
      }
      finalize_planning: {
        Args: { _planning_id: string }
        Returns: Json
      }
      review_old_sprints: {
        Args: { _action: string; _sprint_ids: string[]; _justification?: string }
        Returns: Json
      }
      move_task_to_sprint: {
        Args: { _item_id: string; _sprint_id: string | null; _justification?: string }
        Returns: undefined
      }
      create_impediment_demand: {
        Args: { _item_id: string; _assignee_id: string; _title?: string }
        Returns: string
      }
      resolve_roadmap_item_impediment: {
        Args: { _item_id: string; _note?: string; _to_status?: string; _actual_minutes?: number }
        Returns: string
      }
      complete_sprint: {
        Args: { _sprint_id: string; _destination?: string; _target_sprint_id?: string }
        Returns: Json
      }
      can_access_roadmap_item: {
        Args: { _item_id: string; _user_id: string }
        Returns: boolean
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      email_queue_dispatch: { Args: never; Returns: undefined }
      hall_of_fame_data: {
        Args: { _since: string }
        Returns: Json
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      verify_team_reports_cron_secret: {
        Args: { _secret: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_project_member: {
        Args: { _project_id: string; _user_id: string }
        Returns: boolean
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      portfolio_kpis: {
        Args: {
          _from?: string
          _project_ids?: string[]
          _statuses?: string[]
          _to?: string
        }
        Returns: {
          avg_delivery_days: number
          avg_health: number
          projects_completed: number
          tasks_done: number
        }[]
      }
      portfolio_projects: {
        Args: { _from?: string; _to?: string }
        Returns: {
          completed_at: string
          created_at: string
          duration_days: number
          health_score: number
          health_sprints: number
          name: string
          project_id: string
          project_type: string
          sprints_completed: number
          sprints_total: number
          status: string
          tasks_done: number
          tasks_total: number
        }[]
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      set_work_capacity: {
        Args: { _user_id: string; _minutes_per_day: number; _work_days: number[] }
        Returns: undefined
      }
      search_profiles: {
        Args: { _search: string }
        Returns: {
          avatar_url: string | null
          display_name: string | null
          email: string
          id: string
        }[]
      }
      users_share_project: {
        Args: { _a: string; _b: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
