export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      absences: {
        Row: {
          business_id: string;
          changed_at: string | null;
          changed_by: string | null;
          from_day: string;
          id: string;
          kind: string;
          note: string | null;
          recorded_at: string;
          recorded_by: string | null;
          removed_at: string | null;
          removed_by: string | null;
          to_day: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          changed_at?: string | null;
          changed_by?: string | null;
          from_day: string;
          id?: string;
          kind: string;
          note?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          removed_at?: string | null;
          removed_by?: string | null;
          to_day: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          changed_at?: string | null;
          changed_by?: string | null;
          from_day?: string;
          id?: string;
          kind?: string;
          note?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          removed_at?: string | null;
          removed_by?: string | null;
          to_day?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "absences_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "absences_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "absences_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "absences_removed_by_fkey";
            columns: ["removed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      assistant_actions: {
        Row: {
          business_id: string;
          conversation_id: string | null;
          created_at: string;
          decided_at: string | null;
          expires_at: string;
          finished_at: string | null;
          id: string;
          kind: string;
          payload: NonNullable<Json>;
          result: Json | null;
          status: string;
          summary: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          conversation_id?: string | null;
          created_at?: string;
          decided_at?: string | null;
          expires_at?: string;
          finished_at?: string | null;
          id?: string;
          kind: string;
          payload: NonNullable<Json>;
          result?: Json | null;
          status?: string;
          summary: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          conversation_id?: string | null;
          created_at?: string;
          decided_at?: string | null;
          expires_at?: string;
          finished_at?: string | null;
          id?: string;
          kind?: string;
          payload?: NonNullable<Json>;
          result?: Json | null;
          status?: string;
          summary?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_actions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "assistant_actions_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "assistant_conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "assistant_actions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      assistant_conversations: {
        Row: {
          business_id: string;
          created_at: string;
          id: string;
          title: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          id?: string;
          title?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          id?: string;
          title?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_conversations_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "assistant_conversations_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      assistant_memories: {
        Row: {
          business_id: string;
          created_at: string;
          created_by: string | null;
          fact: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          fact: string;
          id?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          fact?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_memories_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "assistant_memories_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      assistant_messages: {
        Row: {
          content: NonNullable<Json>;
          conversation_id: string;
          created_at: string;
          id: number;
          role: string;
        };
        ComputedFields: never;
        Insert: {
          content: NonNullable<Json>;
          conversation_id: string;
          created_at?: string;
          id?: never;
          role: string;
        };
        Update: {
          content?: NonNullable<Json>;
          conversation_id?: string;
          created_at?: string;
          id?: never;
          role?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "assistant_conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      assistant_usage: {
        Row: {
          business_id: string;
          cache_read_tokens: number;
          cost_micros: number;
          input_tokens: number;
          month: string;
          output_tokens: number;
          requests: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          cache_read_tokens?: number;
          cost_micros?: number;
          input_tokens?: number;
          month: string;
          output_tokens?: number;
          requests?: number;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          cache_read_tokens?: number;
          cost_micros?: number;
          input_tokens?: number;
          month?: string;
          output_tokens?: number;
          requests?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_usage_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          business_id: string | null;
          created_at: string;
          details: NonNullable<Json>;
          id: number;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          business_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          id?: never;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          business_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          id?: never;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_log_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      availability_ranges: {
        Row: {
          day: string;
          ends_at: string;
          id: string;
          starts_at: string;
          submission_id: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          ends_at: string;
          id?: string;
          starts_at: string;
          submission_id: string;
        };
        Update: {
          day?: string;
          ends_at?: string;
          id?: string;
          starts_at?: string;
          submission_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "availability_ranges_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "availability_submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      availability_submissions: {
        Row: {
          business_id: string;
          id: string;
          note: string | null;
          submitted_at: string;
          updated_at: string;
          user_id: string;
          week_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          id?: string;
          note?: string | null;
          submitted_at?: string;
          updated_at?: string;
          user_id: string;
          week_id: string;
        };
        Update: {
          business_id?: string;
          id?: string;
          note?: string | null;
          submitted_at?: string;
          updated_at?: string;
          user_id?: string;
          week_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "availability_submissions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "availability_submissions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "availability_submissions_week_id_fkey";
            columns: ["week_id"];
            isOneToOne: false;
            referencedRelation: "schedule_weeks";
            referencedColumns: ["id"];
          },
        ];
      };
      business_modules: {
        Row: {
          business_id: string;
          enabled: boolean;
          module_key: Database["public"]["Enums"]["module_key"];
          settings: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          enabled?: boolean;
          module_key: Database["public"]["Enums"]["module_key"];
          settings?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          enabled?: boolean;
          module_key?: Database["public"]["Enums"]["module_key"];
          settings?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_modules_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      business_roles: {
        Row: {
          archived_at: string | null;
          base: Database["public"]["Enums"]["member_role"];
          business_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          name_en: string | null;
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          base: Database["public"]["Enums"]["member_role"];
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          name_en?: string | null;
          sort?: number;
        };
        Update: {
          archived_at?: string | null;
          base?: Database["public"]["Enums"]["member_role"];
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          name_en?: string | null;
          sort?: number;
        };
        Relationships: [
          {
            foreignKeyName: "business_roles_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_roles_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      business_wording: {
        Row: {
          base_sentence: string;
          business_id: string;
          key: string;
          sentence: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          base_sentence: string;
          business_id: string;
          key: string;
          sentence: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          base_sentence?: string;
          business_id?: string;
          key?: string;
          sentence?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "business_wording_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_wording_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      businesses: {
        Row: {
          accent: string;
          address: string | null;
          created_at: string;
          id: string;
          latitude: number | null;
          longitude: number | null;
          name: string;
          opening_hours: NonNullable<Json>;
          shabbat_city: string | null;
          slug: string;
          template_key: string | null;
          template_version: number | null;
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accent?: string;
          address?: string | null;
          created_at?: string;
          id?: string;
          latitude?: number | null;
          longitude?: number | null;
          name: string;
          opening_hours?: NonNullable<Json>;
          shabbat_city?: string | null;
          slug: string;
          template_key?: string | null;
          template_version?: number | null;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          accent?: string;
          address?: string | null;
          created_at?: string;
          id?: string;
          latitude?: number | null;
          longitude?: number | null;
          name?: string;
          opening_hours?: NonNullable<Json>;
          shabbat_city?: string | null;
          slug?: string;
          template_key?: string | null;
          template_version?: number | null;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "businesses_template_key_fkey";
            columns: ["template_key"];
            isOneToOne: false;
            referencedRelation: "templates";
            referencedColumns: ["key"];
          },
        ];
      };
      chat_acks: {
        Row: {
          acked_at: string;
          business_id: string;
          message_id: string;
          recorded_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          acked_at?: string;
          business_id: string;
          message_id: string;
          recorded_at?: string;
          user_id: string;
        };
        Update: {
          acked_at?: string;
          business_id?: string;
          message_id?: string;
          recorded_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_acks_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "chat_acks_message_id_business_id_fkey";
            columns: ["message_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "chat_messages";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      chat_conversations: {
        Row: {
          business_id: string;
          changed_at: string;
          closed_at: string | null;
          created_at: string;
          department_id: string | null;
          id: string;
          kind: string;
          last_message_at: string | null;
          person_a: string | null;
          person_b: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          changed_at?: string;
          closed_at?: string | null;
          created_at?: string;
          department_id?: string | null;
          id?: string;
          kind: string;
          last_message_at?: string | null;
          person_a?: string | null;
          person_b?: string | null;
        };
        Update: {
          business_id?: string;
          changed_at?: string;
          closed_at?: string | null;
          created_at?: string;
          department_id?: string | null;
          id?: string;
          kind?: string;
          last_message_at?: string | null;
          person_a?: string | null;
          person_b?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "chat_conversations_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_conversations_business_id_person_a_fkey";
            columns: ["business_id", "person_a"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "chat_conversations_business_id_person_b_fkey";
            columns: ["business_id", "person_b"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "chat_conversations_department_id_business_id_fkey";
            columns: ["department_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      chat_messages: {
        Row: {
          author_id: string | null;
          body: string | null;
          business_id: string;
          conversation_id: string;
          created_at: string;
          draft_id: string;
          file_kind: string | null;
          file_name: string | null;
          file_path: string | null;
          file_removed_at: string | null;
          file_size: number | null;
          id: string;
          kind: string;
          pinned: boolean;
          removed_at: string | null;
          removed_by: string | null;
          seeded: boolean;
          thumb_path: string | null;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body?: string | null;
          business_id: string;
          conversation_id: string;
          created_at?: string;
          draft_id: string;
          file_kind?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          file_removed_at?: string | null;
          file_size?: number | null;
          id?: string;
          kind?: string;
          pinned?: boolean;
          removed_at?: string | null;
          removed_by?: string | null;
          seeded?: boolean;
          thumb_path?: string | null;
        };
        Update: {
          author_id?: string | null;
          body?: string | null;
          business_id?: string;
          conversation_id?: string;
          created_at?: string;
          draft_id?: string;
          file_kind?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          file_removed_at?: string | null;
          file_size?: number | null;
          id?: string;
          kind?: string;
          pinned?: boolean;
          removed_at?: string | null;
          removed_by?: string | null;
          seeded?: boolean;
          thumb_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "chat_messages_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_messages_conversation_id_business_id_fkey";
            columns: ["conversation_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "chat_conversations";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "chat_messages_removed_by_fkey";
            columns: ["removed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_notices: {
        Row: {
          business_id: string;
          seen_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          seen_at?: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          seen_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_notices_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: true;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
        ];
      };
      chat_reads: {
        Row: {
          business_id: string;
          conversation_id: string;
          muted: boolean;
          read_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          conversation_id: string;
          muted?: boolean;
          read_at?: string | null;
          user_id: string;
        };
        Update: {
          business_id?: string;
          conversation_id?: string;
          muted?: boolean;
          read_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_reads_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "chat_reads_conversation_id_business_id_fkey";
            columns: ["conversation_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "chat_conversations";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      clock_stations: {
        Row: {
          business_id: string;
          created_at: string;
          created_by: string | null;
          department_id: string | null;
          id: string;
          last_action: string | null;
          last_action_at: string | null;
          last_seen_at: string | null;
          name: string;
          shows: string;
          stopped_at: string | null;
          stopped_by: string | null;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          department_id?: string | null;
          id?: string;
          last_action?: string | null;
          last_action_at?: string | null;
          last_seen_at?: string | null;
          name: string;
          shows?: string;
          stopped_at?: string | null;
          stopped_by?: string | null;
          token_hash: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          department_id?: string | null;
          id?: string;
          last_action?: string | null;
          last_action_at?: string | null;
          last_seen_at?: string | null;
          name?: string;
          shows?: string;
          stopped_at?: string | null;
          stopped_by?: string | null;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clock_stations_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clock_stations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clock_stations_department_id_business_id_fkey";
            columns: ["department_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "clock_stations_stopped_by_fkey";
            columns: ["stopped_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      department_members: {
        Row: {
          added_at: string;
          business_id: string;
          department_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          business_id: string;
          department_id: string;
          user_id: string;
        };
        Update: {
          added_at?: string;
          business_id?: string;
          department_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "department_members_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "department_members_department_id_business_id_fkey";
            columns: ["department_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      departments: {
        Row: {
          archived_at: string | null;
          business_id: string;
          created_at: string;
          id: string;
          key: string;
          name: string;
          position: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          business_id: string;
          created_at?: string;
          id?: string;
          key: string;
          name: string;
          position?: number;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          business_id?: string;
          created_at?: string;
          id?: string;
          key?: string;
          name?: string;
          position?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "departments_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      document_notices: {
        Row: {
          business_id: string;
          seen_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          seen_at?: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          seen_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_notices_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: true;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
        ];
      };
      document_recipients: {
        Row: {
          business_id: string;
          confirmed_at: string | null;
          document_id: string;
          opened_at: string | null;
          person_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          confirmed_at?: string | null;
          document_id: string;
          opened_at?: string | null;
          person_id: string;
        };
        Update: {
          business_id?: string;
          confirmed_at?: string | null;
          document_id?: string;
          opened_at?: string | null;
          person_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_recipients_business_id_person_id_fkey";
            columns: ["business_id", "person_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "document_recipients_document_id_business_id_fkey";
            columns: ["document_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "document_recipients_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      documents: {
        Row: {
          asks_confirmation: boolean;
          author_id: string | null;
          business_id: string;
          category: string;
          direction: string;
          file_gone_after: string | null;
          file_kind: string | null;
          file_name: string | null;
          file_path: string | null;
          file_size: number | null;
          id: string;
          note: string | null;
          opened_at: string | null;
          opened_by: string | null;
          person_id: string | null;
          removed_at: string | null;
          removed_by: string | null;
          removed_reason: string | null;
          sample: string | null;
          sent_at: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          asks_confirmation?: boolean;
          author_id?: string | null;
          business_id: string;
          category: string;
          direction: string;
          file_gone_after?: string | null;
          file_kind?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          file_size?: number | null;
          id?: string;
          note?: string | null;
          opened_at?: string | null;
          opened_by?: string | null;
          person_id?: string | null;
          removed_at?: string | null;
          removed_by?: string | null;
          removed_reason?: string | null;
          sample?: string | null;
          sent_at?: string;
          title: string;
        };
        Update: {
          asks_confirmation?: boolean;
          author_id?: string | null;
          business_id?: string;
          category?: string;
          direction?: string;
          file_gone_after?: string | null;
          file_kind?: string | null;
          file_name?: string | null;
          file_path?: string | null;
          file_size?: number | null;
          id?: string;
          note?: string | null;
          opened_at?: string | null;
          opened_by?: string | null;
          person_id?: string | null;
          removed_at?: string | null;
          removed_by?: string | null;
          removed_reason?: string | null;
          sample?: string | null;
          sent_at?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "documents_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "documents_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "documents_business_id_person_id_fkey";
            columns: ["business_id", "person_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "documents_opened_by_fkey";
            columns: ["opened_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "documents_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "documents_removed_by_fkey";
            columns: ["removed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      employee_details: {
        Row: {
          address_enc: string | null;
          bank_account_enc: string | null;
          bank_account_hint: string | null;
          bank_branch: number | null;
          bank_changed_at: string | null;
          bank_code: number | null;
          bank_holder_enc: string | null;
          bank_holder_kind: string | null;
          bank_instruction_at: string | null;
          bank_instruction_version: string | null;
          bank_review: string | null;
          birth_date: string | null;
          business_id: string;
          city_code: number | null;
          direct_groups: string[];
          email_enc: string | null;
          id_country: string | null;
          id_enc: string | null;
          id_expires_on: string | null;
          id_hint: string | null;
          id_kind: string | null;
          id_name_enc: string | null;
          legal_first_name: string | null;
          legal_last_name: string | null;
          pension_answer: string | null;
          pension_answered_at: string | null;
          pension_fund: string | null;
          submitted_at: string | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string;
          work_language_enc: string | null;
        };
        ComputedFields: never;
        Insert: {
          address_enc?: string | null;
          bank_account_enc?: string | null;
          bank_account_hint?: string | null;
          bank_branch?: number | null;
          bank_changed_at?: string | null;
          bank_code?: number | null;
          bank_holder_enc?: string | null;
          bank_holder_kind?: string | null;
          bank_instruction_at?: string | null;
          bank_instruction_version?: string | null;
          bank_review?: string | null;
          birth_date?: string | null;
          business_id: string;
          city_code?: number | null;
          direct_groups?: string[];
          email_enc?: string | null;
          id_country?: string | null;
          id_enc?: string | null;
          id_expires_on?: string | null;
          id_hint?: string | null;
          id_kind?: string | null;
          id_name_enc?: string | null;
          legal_first_name?: string | null;
          legal_last_name?: string | null;
          pension_answer?: string | null;
          pension_answered_at?: string | null;
          pension_fund?: string | null;
          submitted_at?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
          work_language_enc?: string | null;
        };
        Update: {
          address_enc?: string | null;
          bank_account_enc?: string | null;
          bank_account_hint?: string | null;
          bank_branch?: number | null;
          bank_changed_at?: string | null;
          bank_code?: number | null;
          bank_holder_enc?: string | null;
          bank_holder_kind?: string | null;
          bank_instruction_at?: string | null;
          bank_instruction_version?: string | null;
          bank_review?: string | null;
          birth_date?: string | null;
          business_id?: string;
          city_code?: number | null;
          direct_groups?: string[];
          email_enc?: string | null;
          id_country?: string | null;
          id_enc?: string | null;
          id_expires_on?: string | null;
          id_hint?: string | null;
          id_kind?: string | null;
          id_name_enc?: string | null;
          legal_first_name?: string | null;
          legal_last_name?: string | null;
          pension_answer?: string | null;
          pension_answered_at?: string | null;
          pension_fund?: string | null;
          submitted_at?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
          work_language_enc?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "employee_details_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: true;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "employee_details_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      employee_pay_terms: {
        Row: {
          business_id: string;
          draws_pension: boolean | null;
          from_month: string;
          insurance_benefit: string | null;
          leave_on: string | null;
          pension_by: string | null;
          pension_employee_bp: number | null;
          pension_employer_bp: number | null;
          pension_past_average: boolean | null;
          pension_severance_bp: number | null;
          pension_wait_months: number | null;
          sex: string | null;
          sick_left: number | null;
          travel_agorot: number | null;
          travel_by: string | null;
          travel_most_agorot: number | null;
          updated_at: string;
          updated_by: string | null;
          user_id: string;
          vacation_a_year: number | null;
          vacation_left: number | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          draws_pension?: boolean | null;
          from_month: string;
          insurance_benefit?: string | null;
          leave_on?: string | null;
          pension_by?: string | null;
          pension_employee_bp?: number | null;
          pension_employer_bp?: number | null;
          pension_past_average?: boolean | null;
          pension_severance_bp?: number | null;
          pension_wait_months?: number | null;
          sex?: string | null;
          sick_left?: number | null;
          travel_agorot?: number | null;
          travel_by?: string | null;
          travel_most_agorot?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
          vacation_a_year?: number | null;
          vacation_left?: number | null;
        };
        Update: {
          business_id?: string;
          draws_pension?: boolean | null;
          from_month?: string;
          insurance_benefit?: string | null;
          leave_on?: string | null;
          pension_by?: string | null;
          pension_employee_bp?: number | null;
          pension_employer_bp?: number | null;
          pension_past_average?: boolean | null;
          pension_severance_bp?: number | null;
          pension_wait_months?: number | null;
          sex?: string | null;
          sick_left?: number | null;
          travel_agorot?: number | null;
          travel_by?: string | null;
          travel_most_agorot?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
          vacation_a_year?: number | null;
          vacation_left?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "employee_pay_terms_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "employee_pay_terms_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      employee_tax_forms: {
        Row: {
          business_id: string;
          certificate_bp: number | null;
          certificate_to: number | null;
          certificate_up_to: number | null;
          credit_points: number | null;
          from_month: string;
          insured_elsewhere: boolean;
          main_job: boolean;
          updated_at: string;
          updated_by: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          certificate_bp?: number | null;
          certificate_to?: number | null;
          certificate_up_to?: number | null;
          credit_points?: number | null;
          from_month: string;
          insured_elsewhere?: boolean;
          main_job: boolean;
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
        };
        Update: {
          business_id?: string;
          certificate_bp?: number | null;
          certificate_to?: number | null;
          certificate_up_to?: number | null;
          credit_points?: number | null;
          from_month?: string;
          insured_elsewhere?: boolean;
          main_job?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employee_tax_forms_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "employee_tax_forms_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      employee_tax_years: {
        Row: {
          business_id: string;
          change_due_by: string | null;
          returned_reason: string | null;
          route: string | null;
          status: string;
          tax_year: number;
          updated_at: string;
          updated_by: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          change_due_by?: string | null;
          returned_reason?: string | null;
          route?: string | null;
          status: string;
          tax_year: number;
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
        };
        Update: {
          business_id?: string;
          change_due_by?: string | null;
          returned_reason?: string | null;
          route?: string | null;
          status?: string;
          tax_year?: number;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employee_tax_years_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "employee_tax_years_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      employment_periods: {
        Row: {
          business_id: string;
          ended_on: string | null;
          id: string;
          last_paid_on: string | null;
          source: string;
          started_on: string;
          updated_at: string;
          updated_by: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          ended_on?: string | null;
          id?: string;
          last_paid_on?: string | null;
          source?: string;
          started_on: string;
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
        };
        Update: {
          business_id?: string;
          ended_on?: string | null;
          id?: string;
          last_paid_on?: string | null;
          source?: string;
          started_on?: string;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employment_periods_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "employment_periods_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      first_steps_hides: {
        Row: {
          business_id: string;
          hidden_at: string;
          shown_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          hidden_at?: string;
          shown_at?: string | null;
          user_id: string;
        };
        Update: {
          business_id?: string;
          hidden_at?: string;
          shown_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "first_steps_hides_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "first_steps_hides_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      invites: {
        Row: {
          business_id: string;
          cancelled_at: string | null;
          claimed_at: string | null;
          claimed_by: string | null;
          created_at: string;
          expires_at: string;
          full_name: string | null;
          id: string;
          import_id: string | null;
          invited_by: string | null;
          link_pending: boolean;
          named_role: string | null;
          phone: string;
          role: Database["public"]["Enums"]["member_role"];
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          cancelled_at?: string | null;
          claimed_at?: string | null;
          claimed_by?: string | null;
          created_at?: string;
          expires_at?: string;
          full_name?: string | null;
          id?: string;
          import_id?: string | null;
          invited_by?: string | null;
          link_pending?: boolean;
          named_role?: string | null;
          phone: string;
          role?: Database["public"]["Enums"]["member_role"];
          token_hash: string;
        };
        Update: {
          business_id?: string;
          cancelled_at?: string | null;
          claimed_at?: string | null;
          claimed_by?: string | null;
          created_at?: string;
          expires_at?: string;
          full_name?: string | null;
          id?: string;
          import_id?: string | null;
          invited_by?: string | null;
          link_pending?: boolean;
          named_role?: string | null;
          phone?: string;
          role?: Database["public"]["Enums"]["member_role"];
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invites_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invites_claimed_by_fkey";
            columns: ["claimed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invites_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invites_named_role_fkey";
            columns: ["business_id", "named_role", "role"];
            isOneToOne: false;
            referencedRelation: "business_roles";
            referencedColumns: ["business_id", "id", "base"];
          },
        ];
      };
      list_item_changes: {
        Row: {
          answer: string | null;
          business_id: string;
          changed: string[];
          changed_at: string;
          changed_by: string | null;
          checked: boolean | null;
          comment: string | null;
          done: boolean;
          fixed: boolean;
          given: number | null;
          id: number;
          item_id: string;
          list_id: string;
          photo: boolean;
          reading: number | null;
        };
        ComputedFields: never;
        Insert: {
          answer?: string | null;
          business_id: string;
          changed: string[];
          changed_at: string;
          changed_by?: string | null;
          checked?: boolean | null;
          comment?: string | null;
          done: boolean;
          fixed?: boolean;
          given?: number | null;
          id?: never;
          item_id: string;
          list_id: string;
          photo: boolean;
          reading?: number | null;
        };
        Update: {
          answer?: string | null;
          business_id?: string;
          changed?: string[];
          changed_at?: string;
          changed_by?: string | null;
          checked?: boolean | null;
          comment?: string | null;
          done?: boolean;
          fixed?: boolean;
          given?: number | null;
          id?: never;
          item_id?: string;
          list_id?: string;
          photo?: boolean;
          reading?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "list_item_changes_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "list_item_changes_item_id_list_id_business_id_fkey";
            columns: ["item_id", "list_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "list_items";
            referencedColumns: ["id", "list_id", "business_id"];
          },
        ];
      };
      list_items: {
        Row: {
          answer: string | null;
          business_id: string;
          checked: boolean | null;
          comment: string | null;
          done: boolean;
          done_at: string | null;
          done_by: string | null;
          fixed_at: string | null;
          given: number | null;
          hint: string | null;
          id: string;
          kind: string;
          label: string;
          list_id: string;
          max_value: number | null;
          min_value: number | null;
          photo_path: string | null;
          photo_removed_at: string | null;
          position: number;
          reading: number | null;
          received: number | null;
          requested: number | null;
          required: boolean;
          template_item_id: string | null;
          unit: string | null;
        };
        ComputedFields: never;
        Insert: {
          answer?: string | null;
          business_id: string;
          checked?: boolean | null;
          comment?: string | null;
          done?: boolean;
          done_at?: string | null;
          done_by?: string | null;
          fixed_at?: string | null;
          given?: number | null;
          hint?: string | null;
          id?: string;
          kind: string;
          label: string;
          list_id: string;
          max_value?: number | null;
          min_value?: number | null;
          photo_path?: string | null;
          photo_removed_at?: string | null;
          position: number;
          reading?: number | null;
          received?: number | null;
          requested?: number | null;
          required?: boolean;
          template_item_id?: string | null;
          unit?: string | null;
        };
        Update: {
          answer?: string | null;
          business_id?: string;
          checked?: boolean | null;
          comment?: string | null;
          done?: boolean;
          done_at?: string | null;
          done_by?: string | null;
          fixed_at?: string | null;
          given?: number | null;
          hint?: string | null;
          id?: string;
          kind?: string;
          label?: string;
          list_id?: string;
          max_value?: number | null;
          min_value?: number | null;
          photo_path?: string | null;
          photo_removed_at?: string | null;
          position?: number;
          reading?: number | null;
          received?: number | null;
          requested?: number | null;
          required?: boolean;
          template_item_id?: string | null;
          unit?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "list_items_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "list_items_list_id_business_id_fkey";
            columns: ["list_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "lists";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "list_items_template_item_id_business_id_fkey";
            columns: ["template_item_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "list_template_items";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      list_passes: {
        Row: {
          business_id: string;
          from_department: string | null;
          id: string;
          list_id: string;
          note: string | null;
          passed_at: string;
          passed_by: string | null;
          to_department: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          from_department?: string | null;
          id?: string;
          list_id: string;
          note?: string | null;
          passed_at?: string;
          passed_by?: string | null;
          to_department: string;
        };
        Update: {
          business_id?: string;
          from_department?: string | null;
          id?: string;
          list_id?: string;
          note?: string | null;
          passed_at?: string;
          passed_by?: string | null;
          to_department?: string;
        };
        Relationships: [
          {
            foreignKeyName: "list_passes_from_department_business_id_fkey";
            columns: ["from_department", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "list_passes_list_id_business_id_fkey";
            columns: ["list_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "lists";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "list_passes_passed_by_fkey";
            columns: ["passed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "list_passes_to_department_business_id_fkey";
            columns: ["to_department", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      list_people: {
        Row: {
          business_id: string;
          list_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          list_id: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          list_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "list_people_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "list_people_list_id_business_id_fkey";
            columns: ["list_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "lists";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      list_reopens: {
        Row: {
          business_id: string;
          id: string;
          list_id: string;
          reopened_at: string;
          reopened_by: string | null;
          was: string;
          was_at: string;
          was_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          id?: string;
          list_id: string;
          reopened_at: string;
          reopened_by?: string | null;
          was: string;
          was_at: string;
          was_by?: string | null;
        };
        Update: {
          business_id?: string;
          id?: string;
          list_id?: string;
          reopened_at?: string;
          reopened_by?: string | null;
          was?: string;
          was_at?: string;
          was_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "list_reopens_list_id_business_id_fkey";
            columns: ["list_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "lists";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "list_reopens_reopened_by_fkey";
            columns: ["reopened_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "list_reopens_was_by_fkey";
            columns: ["was_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      list_schedules: {
        Row: {
          active: boolean;
          anchor: string;
          business_id: string;
          created_at: string;
          days: number[];
          due_offset: number;
          id: string;
          opens_from: string;
          opens_offset: number;
          position: number;
          recipient_department: string | null;
          recipient_kind: string;
          recipient_named_role: string | null;
          recipient_role: Database["public"]["Enums"]["member_role"] | null;
          recipient_shift: string | null;
          recipient_user: string | null;
          shift_key: string | null;
          starts_on: string;
          template_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          anchor?: string;
          business_id: string;
          created_at?: string;
          days: number[];
          due_offset: number;
          id?: string;
          opens_from?: string;
          opens_offset: number;
          position?: number;
          recipient_department?: string | null;
          recipient_kind: string;
          recipient_named_role?: string | null;
          recipient_role?: Database["public"]["Enums"]["member_role"] | null;
          recipient_shift?: string | null;
          recipient_user?: string | null;
          shift_key?: string | null;
          starts_on: string;
          template_id: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          anchor?: string;
          business_id?: string;
          created_at?: string;
          days?: number[];
          due_offset?: number;
          id?: string;
          opens_from?: string;
          opens_offset?: number;
          position?: number;
          recipient_department?: string | null;
          recipient_kind?: string;
          recipient_named_role?: string | null;
          recipient_role?: Database["public"]["Enums"]["member_role"] | null;
          recipient_shift?: string | null;
          recipient_user?: string | null;
          shift_key?: string | null;
          starts_on?: string;
          template_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "list_schedules_business_id_recipient_user_fkey";
            columns: ["business_id", "recipient_user"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "list_schedules_recipient_department_business_id_fkey";
            columns: ["recipient_department", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "list_schedules_recipient_named_role_fkey";
            columns: ["business_id", "recipient_named_role", "recipient_role"];
            isOneToOne: false;
            referencedRelation: "business_roles";
            referencedColumns: ["business_id", "id", "base"];
          },
          {
            foreignKeyName: "list_schedules_template_id_business_id_fkey";
            columns: ["template_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "list_templates";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      list_template_items: {
        Row: {
          business_id: string;
          default_quantity: number | null;
          hint: string | null;
          id: string;
          kind: string;
          label: string;
          max_value: number | null;
          min_value: number | null;
          position: number;
          required: boolean;
          template_id: string;
          unit: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          default_quantity?: number | null;
          hint?: string | null;
          id?: string;
          kind: string;
          label: string;
          max_value?: number | null;
          min_value?: number | null;
          position: number;
          required?: boolean;
          template_id: string;
          unit?: string | null;
        };
        Update: {
          business_id?: string;
          default_quantity?: number | null;
          hint?: string | null;
          id?: string;
          kind?: string;
          label?: string;
          max_value?: number | null;
          min_value?: number | null;
          position?: number;
          required?: boolean;
          template_id?: string;
          unit?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "list_template_items_template_id_business_id_fkey";
            columns: ["template_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "list_templates";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      list_templates: {
        Row: {
          archived_at: string | null;
          asks_quantities: boolean;
          business_id: string;
          confirm_receipt: boolean;
          created_at: string;
          created_by: string | null;
          from_department: string | null;
          id: string;
          key: string | null;
          name: string;
          note: string | null;
          position: number;
          recipient_department: string | null;
          recipient_kind: string | null;
          recipient_named_role: string | null;
          recipient_role: Database["public"]["Enums"]["member_role"] | null;
          recipient_shift: string | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          asks_quantities?: boolean;
          business_id: string;
          confirm_receipt?: boolean;
          created_at?: string;
          created_by?: string | null;
          from_department?: string | null;
          id?: string;
          key?: string | null;
          name: string;
          note?: string | null;
          position?: number;
          recipient_department?: string | null;
          recipient_kind?: string | null;
          recipient_named_role?: string | null;
          recipient_role?: Database["public"]["Enums"]["member_role"] | null;
          recipient_shift?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          archived_at?: string | null;
          asks_quantities?: boolean;
          business_id?: string;
          confirm_receipt?: boolean;
          created_at?: string;
          created_by?: string | null;
          from_department?: string | null;
          id?: string;
          key?: string | null;
          name?: string;
          note?: string | null;
          position?: number;
          recipient_department?: string | null;
          recipient_kind?: string | null;
          recipient_named_role?: string | null;
          recipient_role?: Database["public"]["Enums"]["member_role"] | null;
          recipient_shift?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "list_templates_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "list_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "list_templates_from_department_business_id_fkey";
            columns: ["from_department", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "list_templates_recipient_department_business_id_fkey";
            columns: ["recipient_department", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "list_templates_recipient_named_role_fkey";
            columns: ["business_id", "recipient_named_role", "recipient_role"];
            isOneToOne: false;
            referencedRelation: "business_roles";
            referencedColumns: ["business_id", "id", "base"];
          },
          {
            foreignKeyName: "list_templates_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      lists: {
        Row: {
          asks_quantities: boolean;
          business_id: string;
          closed_at: string | null;
          closed_by: string | null;
          confirms_receipt: boolean;
          created_at: string;
          due_at: string | null;
          finished_at: string | null;
          finished_by: string | null;
          fixed_at: string | null;
          from_department: string | null;
          id: string;
          late_at: string | null;
          name: string;
          note: string | null;
          occurs_on: string | null;
          opens_at: string;
          origin: string;
          owners_told_at: string | null;
          received_at: string | null;
          received_by: string | null;
          recipient_department: string | null;
          recipient_kind: string;
          recipient_named_role: string | null;
          recipient_role: Database["public"]["Enums"]["member_role"] | null;
          reminded_at: string | null;
          reopened_at: string | null;
          schedule_id: string | null;
          sent_by: string | null;
          shift: Json | null;
          shift_id: string | null;
          status: string;
          template_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          asks_quantities?: boolean;
          business_id: string;
          closed_at?: string | null;
          closed_by?: string | null;
          confirms_receipt?: boolean;
          created_at?: string;
          due_at?: string | null;
          finished_at?: string | null;
          finished_by?: string | null;
          fixed_at?: string | null;
          from_department?: string | null;
          id?: string;
          late_at?: string | null;
          name: string;
          note?: string | null;
          occurs_on?: string | null;
          opens_at: string;
          origin: string;
          owners_told_at?: string | null;
          received_at?: string | null;
          received_by?: string | null;
          recipient_department?: string | null;
          recipient_kind: string;
          recipient_named_role?: string | null;
          recipient_role?: Database["public"]["Enums"]["member_role"] | null;
          reminded_at?: string | null;
          reopened_at?: string | null;
          schedule_id?: string | null;
          sent_by?: string | null;
          shift?: Json | null;
          shift_id?: string | null;
          status?: string;
          template_id?: string | null;
          updated_at?: string;
        };
        Update: {
          asks_quantities?: boolean;
          business_id?: string;
          closed_at?: string | null;
          closed_by?: string | null;
          confirms_receipt?: boolean;
          created_at?: string;
          due_at?: string | null;
          finished_at?: string | null;
          finished_by?: string | null;
          fixed_at?: string | null;
          from_department?: string | null;
          id?: string;
          late_at?: string | null;
          name?: string;
          note?: string | null;
          occurs_on?: string | null;
          opens_at?: string;
          origin?: string;
          owners_told_at?: string | null;
          received_at?: string | null;
          received_by?: string | null;
          recipient_department?: string | null;
          recipient_kind?: string;
          recipient_named_role?: string | null;
          recipient_role?: Database["public"]["Enums"]["member_role"] | null;
          reminded_at?: string | null;
          reopened_at?: string | null;
          schedule_id?: string | null;
          sent_by?: string | null;
          shift?: Json | null;
          shift_id?: string | null;
          status?: string;
          template_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lists_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lists_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lists_finished_by_fkey";
            columns: ["finished_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lists_from_department_business_id_fkey";
            columns: ["from_department", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "lists_received_by_fkey";
            columns: ["received_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lists_recipient_department_business_id_fkey";
            columns: ["recipient_department", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "lists_recipient_named_role_fkey";
            columns: ["business_id", "recipient_named_role", "recipient_role"];
            isOneToOne: false;
            referencedRelation: "business_roles";
            referencedColumns: ["business_id", "id", "base"];
          },
          {
            foreignKeyName: "lists_schedule_id_business_id_fkey";
            columns: ["schedule_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "list_schedules";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "lists_sent_by_fkey";
            columns: ["sent_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lists_shift_id_fkey";
            columns: ["shift_id"];
            isOneToOne: false;
            referencedRelation: "schedule_shifts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lists_template_id_business_id_fkey";
            columns: ["template_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "list_templates";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      member_emergency_contacts: {
        Row: {
          business_id: string;
          contact_enc: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          contact_enc: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          contact_enc?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_emergency_contacts_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: true;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
        ];
      };
      member_names: {
        Row: {
          business_id: string;
          name: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          name: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_names_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: true;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
        ];
      };
      member_payroll_details: {
        Row: {
          business_id: string;
          compulsory_education: boolean;
          hours_law: string;
          payroll_number: string | null;
          rest_day: number;
          updated_at: string;
          updated_by: string | null;
          user_id: string;
          youth_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          compulsory_education?: boolean;
          hours_law?: string;
          payroll_number?: string | null;
          rest_day?: number;
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
          youth_until?: string | null;
        };
        Update: {
          business_id?: string;
          compulsory_education?: boolean;
          hours_law?: string;
          payroll_number?: string | null;
          rest_day?: number;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
          youth_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "member_payroll_details_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: true;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "member_payroll_details_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      member_wages: {
        Row: {
          business_id: string;
          effective_from: string;
          hourly_agorot: number;
          id: string;
          note: string | null;
          set_at: string;
          set_by: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          effective_from: string;
          hourly_agorot: number;
          id?: string;
          note?: string | null;
          set_at?: string;
          set_by?: string | null;
          user_id: string;
        };
        Update: {
          business_id?: string;
          effective_from?: string;
          hourly_agorot?: number;
          id?: string;
          note?: string | null;
          set_at?: string;
          set_by?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_wages_business_id_user_id_fkey";
            columns: ["business_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["business_id", "user_id"];
          },
          {
            foreignKeyName: "member_wages_set_by_fkey";
            columns: ["set_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      memberships: {
        Row: {
          active: boolean;
          business_id: string;
          created_at: string;
          id: string;
          left_at: string | null;
          named_role: string | null;
          perms: string[];
          role: Database["public"]["Enums"]["member_role"];
          staff_since: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          business_id: string;
          created_at?: string;
          id?: string;
          left_at?: string | null;
          named_role?: string | null;
          perms?: string[];
          role?: Database["public"]["Enums"]["member_role"];
          staff_since?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          active?: boolean;
          business_id?: string;
          created_at?: string;
          id?: string;
          left_at?: string | null;
          named_role?: string | null;
          perms?: string[];
          role?: Database["public"]["Enums"]["member_role"];
          staff_since?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "memberships_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "memberships_named_role_fkey";
            columns: ["business_id", "named_role", "role"];
            isOneToOne: false;
            referencedRelation: "business_roles";
            referencedColumns: ["business_id", "id", "base"];
          },
          {
            foreignKeyName: "memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_categories: {
        Row: {
          archived_at: string | null;
          business_id: string;
          created_at: string;
          department_id: string;
          id: string;
          name: string;
          position: number;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          business_id: string;
          created_at?: string;
          department_id: string;
          id?: string;
          name: string;
          position?: number;
        };
        Update: {
          archived_at?: string | null;
          business_id?: string;
          created_at?: string;
          department_id?: string;
          id?: string;
          name?: string;
          position?: number;
        };
        Relationships: [
          {
            foreignKeyName: "menu_categories_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "menu_categories_department_id_business_id_fkey";
            columns: ["department_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      menu_items: {
        Row: {
          archived_at: string | null;
          available: boolean;
          available_by: string | null;
          available_changed_at: string | null;
          available_station: string | null;
          business_id: string;
          category_id: string;
          created_at: string;
          created_by: string | null;
          department_id: string | null;
          description: string | null;
          id: string;
          name: string;
          option_groups: NonNullable<Json>;
          position: number;
          price_agorot: number;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          available?: boolean;
          available_by?: string | null;
          available_changed_at?: string | null;
          available_station?: string | null;
          business_id: string;
          category_id: string;
          created_at?: string;
          created_by?: string | null;
          department_id?: string | null;
          description?: string | null;
          id?: string;
          name: string;
          option_groups?: NonNullable<Json>;
          position?: number;
          price_agorot: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          archived_at?: string | null;
          available?: boolean;
          available_by?: string | null;
          available_changed_at?: string | null;
          available_station?: string | null;
          business_id?: string;
          category_id?: string;
          created_at?: string;
          created_by?: string | null;
          department_id?: string | null;
          description?: string | null;
          id?: string;
          name?: string;
          option_groups?: NonNullable<Json>;
          position?: number;
          price_agorot?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "menu_items_available_by_fkey";
            columns: ["available_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "menu_items_available_station_fkey";
            columns: ["available_station"];
            isOneToOne: false;
            referencedRelation: "clock_stations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "menu_items_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "menu_items_category_id_business_id_fkey";
            columns: ["category_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "menu_categories";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "menu_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "menu_items_department_id_business_id_fkey";
            columns: ["department_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "menu_items_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      minimum_wages: {
        Row: {
          age16_hourly_agorot: number;
          age17_hourly_agorot: number;
          apprentice_hourly_agorot: number;
          effective_from: string;
          hourly_agorot: number;
          monthly_agorot: number;
          source: string;
          statute_hourly_agorot: number;
          under16_hourly_agorot: number;
          youth_published: boolean;
        };
        ComputedFields: never;
        Insert: {
          age16_hourly_agorot: number;
          age17_hourly_agorot: number;
          apprentice_hourly_agorot: number;
          effective_from: string;
          hourly_agorot: number;
          monthly_agorot: number;
          source: string;
          statute_hourly_agorot: number;
          under16_hourly_agorot: number;
          youth_published: boolean;
        };
        Update: {
          age16_hourly_agorot?: number;
          age17_hourly_agorot?: number;
          apprentice_hourly_agorot?: number;
          effective_from?: string;
          hourly_agorot?: number;
          monthly_agorot?: number;
          source?: string;
          statute_hourly_agorot?: number;
          under16_hourly_agorot?: number;
          youth_published?: boolean;
        };
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          previews: boolean;
          push_asked_at: string | null;
          push_off: string[];
          quiet_from: string | null;
          quiet_to: string | null;
          time_zone: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          previews?: boolean;
          push_asked_at?: string | null;
          push_off?: string[];
          quiet_from?: string | null;
          quiet_to?: string | null;
          time_zone?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          previews?: boolean;
          push_asked_at?: string | null;
          push_off?: string[];
          quiet_from?: string | null;
          quiet_to?: string | null;
          time_zone?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          actor_id: string | null;
          audience_perm: string | null;
          audience_role: Database["public"]["Enums"]["member_role"];
          business_id: string;
          created_at: string;
          dedupe_key: string | null;
          id: string;
          kind: string;
          params: NonNullable<Json>;
          push_after: string | null;
          push_attempts: number;
          push_before: string | null;
          push_state: string;
          pushed_at: string | null;
          read_at: string | null;
          resolved_at: string | null;
          source_module: Database["public"]["Enums"]["module_key"] | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          audience_perm?: string | null;
          audience_role?: Database["public"]["Enums"]["member_role"];
          business_id: string;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          kind: string;
          params?: NonNullable<Json>;
          push_after?: string | null;
          push_attempts?: number;
          push_before?: string | null;
          push_state?: string;
          pushed_at?: string | null;
          read_at?: string | null;
          resolved_at?: string | null;
          source_module?: Database["public"]["Enums"]["module_key"] | null;
          user_id: string;
        };
        Update: {
          actor_id?: string | null;
          audience_perm?: string | null;
          audience_role?: Database["public"]["Enums"]["member_role"];
          business_id?: string;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          kind?: string;
          params?: NonNullable<Json>;
          push_after?: string | null;
          push_attempts?: number;
          push_before?: string | null;
          push_state?: string;
          pushed_at?: string | null;
          read_at?: string | null;
          resolved_at?: string | null;
          source_module?: Database["public"]["Enums"]["module_key"] | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_audience_perm_fkey";
            columns: ["audience_perm"];
            isOneToOne: false;
            referencedRelation: "permission_keys";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "notifications_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      order_lines: {
        Row: {
          allergy: boolean;
          business_id: string;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          choices: NonNullable<Json>;
          comp_reason: string | null;
          comped_at: string | null;
          comped_by: string | null;
          id: string;
          item_id: string;
          name: string;
          note: string | null;
          note_erased_at: string | null;
          position: number;
          quantity: number;
          taken_back_at: string | null;
          taken_back_by: string | null;
          ticket_id: string;
          unit_agorot: number;
        };
        ComputedFields: never;
        Insert: {
          allergy?: boolean;
          business_id: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          choices?: NonNullable<Json>;
          comp_reason?: string | null;
          comped_at?: string | null;
          comped_by?: string | null;
          id?: string;
          item_id: string;
          name: string;
          note?: string | null;
          note_erased_at?: string | null;
          position?: number;
          quantity: number;
          taken_back_at?: string | null;
          taken_back_by?: string | null;
          ticket_id: string;
          unit_agorot: number;
        };
        Update: {
          allergy?: boolean;
          business_id?: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          choices?: NonNullable<Json>;
          comp_reason?: string | null;
          comped_at?: string | null;
          comped_by?: string | null;
          id?: string;
          item_id?: string;
          name?: string;
          note?: string | null;
          note_erased_at?: string | null;
          position?: number;
          quantity?: number;
          taken_back_at?: string | null;
          taken_back_by?: string | null;
          ticket_id?: string;
          unit_agorot?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_lines_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_lines_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_lines_comped_by_fkey";
            columns: ["comped_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_lines_item_id_business_id_fkey";
            columns: ["item_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "menu_items";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "order_lines_taken_back_by_fkey";
            columns: ["taken_back_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_lines_ticket_id_business_id_fkey";
            columns: ["ticket_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "order_tickets";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      order_places: {
        Row: {
          archived_at: string | null;
          business_id: string;
          created_at: string;
          id: string;
          name: string;
          position: number;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          business_id: string;
          created_at?: string;
          id?: string;
          name: string;
          position?: number;
        };
        Update: {
          archived_at?: string | null;
          business_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          position?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_places_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      order_rounds: {
        Row: {
          body_hash: string;
          business_id: string;
          id: string;
          order_id: string;
          sent_at: string;
          sent_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          body_hash: string;
          business_id: string;
          id: string;
          order_id: string;
          sent_at: string;
          sent_by?: string | null;
        };
        Update: {
          body_hash?: string;
          business_id?: string;
          id?: string;
          order_id?: string;
          sent_at?: string;
          sent_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_rounds_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_rounds_order_id_business_id_fkey";
            columns: ["order_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "order_rounds_sent_by_fkey";
            columns: ["sent_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      order_tickets: {
        Row: {
          business_id: string;
          department_id: string;
          fired_at: string | null;
          fired_by: string | null;
          held: boolean;
          id: string;
          kitchen_seen_at: string | null;
          order_id: string;
          position: number;
          prepared_at: string | null;
          ready_at: string | null;
          ready_by: string | null;
          ready_station: string | null;
          round_id: string;
          served_at: string | null;
          served_by: string | null;
          served_new: boolean;
          served_station: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          department_id: string;
          fired_at?: string | null;
          fired_by?: string | null;
          held?: boolean;
          id?: string;
          kitchen_seen_at?: string | null;
          order_id: string;
          position?: number;
          prepared_at?: string | null;
          ready_at?: string | null;
          ready_by?: string | null;
          ready_station?: string | null;
          round_id: string;
          served_at?: string | null;
          served_by?: string | null;
          served_new?: boolean;
          served_station?: string | null;
          status: string;
        };
        Update: {
          business_id?: string;
          department_id?: string;
          fired_at?: string | null;
          fired_by?: string | null;
          held?: boolean;
          id?: string;
          kitchen_seen_at?: string | null;
          order_id?: string;
          position?: number;
          prepared_at?: string | null;
          ready_at?: string | null;
          ready_by?: string | null;
          ready_station?: string | null;
          round_id?: string;
          served_at?: string | null;
          served_by?: string | null;
          served_new?: boolean;
          served_station?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_tickets_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_tickets_department_id_business_id_fkey";
            columns: ["department_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "order_tickets_fired_by_fkey";
            columns: ["fired_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_tickets_order_id_business_id_fkey";
            columns: ["order_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "order_tickets_ready_by_fkey";
            columns: ["ready_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_tickets_ready_station_fkey";
            columns: ["ready_station"];
            isOneToOne: false;
            referencedRelation: "clock_stations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_tickets_round_id_business_id_fkey";
            columns: ["round_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "order_rounds";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "order_tickets_served_by_fkey";
            columns: ["served_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_tickets_served_station_fkey";
            columns: ["served_station"];
            isOneToOne: false;
            referencedRelation: "clock_stations";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          business_id: string;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          closed_at: string | null;
          closed_by: string | null;
          closed_station: string | null;
          day: string;
          id: string;
          moved_at: string | null;
          moved_by: string | null;
          moved_from: string | null;
          notes_erased_at: string | null;
          opened_at: string;
          opened_by: string | null;
          place_id: string | null;
          reopened_at: string | null;
          reopened_by: string | null;
          reopened_station: string | null;
          status: string;
          takeaway_label: string | null;
          takeaway_no: number | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          closed_station?: string | null;
          day: string;
          id?: string;
          moved_at?: string | null;
          moved_by?: string | null;
          moved_from?: string | null;
          notes_erased_at?: string | null;
          opened_at: string;
          opened_by?: string | null;
          place_id?: string | null;
          reopened_at?: string | null;
          reopened_by?: string | null;
          reopened_station?: string | null;
          status?: string;
          takeaway_label?: string | null;
          takeaway_no?: number | null;
        };
        Update: {
          business_id?: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          closed_station?: string | null;
          day?: string;
          id?: string;
          moved_at?: string | null;
          moved_by?: string | null;
          moved_from?: string | null;
          notes_erased_at?: string | null;
          opened_at?: string;
          opened_by?: string | null;
          place_id?: string | null;
          reopened_at?: string | null;
          reopened_by?: string | null;
          reopened_station?: string | null;
          status?: string;
          takeaway_label?: string | null;
          takeaway_no?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "orders_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_closed_station_fkey";
            columns: ["closed_station"];
            isOneToOne: false;
            referencedRelation: "clock_stations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_moved_by_fkey";
            columns: ["moved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_moved_from_business_id_fkey";
            columns: ["moved_from", "business_id"];
            isOneToOne: false;
            referencedRelation: "order_places";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "orders_opened_by_fkey";
            columns: ["opened_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_place_id_business_id_fkey";
            columns: ["place_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "order_places";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "orders_reopened_by_fkey";
            columns: ["reopened_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_reopened_station_fkey";
            columns: ["reopened_station"];
            isOneToOne: false;
            referencedRelation: "clock_stations";
            referencedColumns: ["id"];
          },
        ];
      };
      payroll_months: {
        Row: {
          business_id: string;
          closed_at: string;
          closed_by: string | null;
          engine_version: string;
          month: string;
          reopen_reason: string | null;
          reopened_at: string | null;
          reopened_by: string | null;
          snapshot: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          closed_at: string;
          closed_by?: string | null;
          engine_version: string;
          month: string;
          reopen_reason?: string | null;
          reopened_at?: string | null;
          reopened_by?: string | null;
          snapshot: NonNullable<Json>;
        };
        Update: {
          business_id?: string;
          closed_at?: string;
          closed_by?: string | null;
          engine_version?: string;
          month?: string;
          reopen_reason?: string | null;
          reopened_at?: string | null;
          reopened_by?: string | null;
          snapshot?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "payroll_months_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payroll_months_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payroll_months_reopened_by_fkey";
            columns: ["reopened_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      permission_keys: {
        Row: {
          area: string;
          by_owner: boolean;
          default_roles: Database["public"]["Enums"]["member_role"][];
          key: string;
          module_key: Database["public"]["Enums"]["module_key"] | null;
          requires: string | null;
          settable: boolean;
        };
        ComputedFields: never;
        Insert: {
          area: string;
          by_owner?: boolean;
          default_roles?: Database["public"]["Enums"]["member_role"][];
          key: string;
          module_key?: Database["public"]["Enums"]["module_key"] | null;
          requires?: string | null;
          settable?: boolean;
        };
        Update: {
          area?: string;
          by_owner?: boolean;
          default_roles?: Database["public"]["Enums"]["member_role"][];
          key?: string;
          module_key?: Database["public"]["Enums"]["module_key"] | null;
          requires?: string | null;
          settable?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "permission_keys_requires_fkey";
            columns: ["requires"];
            isOneToOne: false;
            referencedRelation: "permission_keys";
            referencedColumns: ["key"];
          },
        ];
      };
      platform_staff: {
        Row: {
          created_at: string;
          role: Database["public"]["Enums"]["platform_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          role: Database["public"]["Enums"]["platform_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          role?: Database["public"]["Enums"]["platform_role"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "platform_staff_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          address_form: string | null;
          avatar_path: string | null;
          bio: string | null;
          cover: string | null;
          created_at: string;
          full_name: string | null;
          id: string;
          locale: string;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address_form?: string | null;
          avatar_path?: string | null;
          bio?: string | null;
          cover?: string | null;
          created_at?: string;
          full_name?: string | null;
          id: string;
          locale?: string;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          address_form?: string | null;
          avatar_path?: string | null;
          bio?: string | null;
          cover?: string | null;
          created_at?: string;
          full_name?: string | null;
          id?: string;
          locale?: string;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      punch_codes: {
        Row: {
          business_id: string;
          code_hash: string;
          created_at: string;
          expires_at: string;
          issued_by: string | null;
          short_hash: string | null;
          station_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          code_hash: string;
          created_at?: string;
          expires_at: string;
          issued_by?: string | null;
          short_hash?: string | null;
          station_id?: string | null;
        };
        Update: {
          business_id?: string;
          code_hash?: string;
          created_at?: string;
          expires_at?: string;
          issued_by?: string | null;
          short_hash?: string | null;
          station_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "punch_codes_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "punch_codes_issued_by_fkey";
            columns: ["issued_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "punch_codes_station_id_fkey";
            columns: ["station_id"];
            isOneToOne: false;
            referencedRelation: "clock_stations";
            referencedColumns: ["id"];
          },
        ];
      };
      push_deliveries: {
        Row: {
          attempts: number;
          claimed_at: string | null;
          created_at: string;
          device_id: string;
          id: string;
          next_at: string;
          notification_id: string;
          sent_at: string | null;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          claimed_at?: string | null;
          created_at?: string;
          device_id: string;
          id?: string;
          next_at: string;
          notification_id: string;
          sent_at?: string | null;
          state?: string;
        };
        Update: {
          attempts?: number;
          claimed_at?: string | null;
          created_at?: string;
          device_id?: string;
          id?: string;
          next_at?: string;
          notification_id?: string;
          sent_at?: string | null;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "push_deliveries_device_id_fkey";
            columns: ["device_id"];
            isOneToOne: false;
            referencedRelation: "push_subscriptions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "push_deliveries_notification_id_fkey";
            columns: ["notification_id"];
            isOneToOne: false;
            referencedRelation: "notifications";
            referencedColumns: ["id"];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          auth_secret: string;
          created_at: string;
          endpoint: string;
          endpoint_hash: string;
          failing_since: string | null;
          failures: number;
          id: string;
          label: string | null;
          last_fetched_at: string | null;
          last_seen_at: string;
          last_success_at: string | null;
          p256dh: string;
          signed_out: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          auth_secret: string;
          created_at?: string;
          endpoint: string;
          endpoint_hash: string;
          failing_since?: string | null;
          failures?: number;
          id?: string;
          label?: string | null;
          last_fetched_at?: string | null;
          last_seen_at?: string;
          last_success_at?: string | null;
          p256dh: string;
          signed_out?: number;
          user_id: string;
        };
        Update: {
          auth_secret?: string;
          created_at?: string;
          endpoint?: string;
          endpoint_hash?: string;
          failing_since?: string | null;
          failures?: number;
          id?: string;
          label?: string | null;
          last_fetched_at?: string | null;
          last_seen_at?: string;
          last_success_at?: string | null;
          p256dh?: string;
          signed_out?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      register_days: {
        Row: {
          business_id: string;
          closed_at: string | null;
          closed_by: string | null;
          counted_agorot: number | null;
          day: string;
          ends_at: string;
          expected_agorot: number | null;
          last_number: number;
          opening_agorot: number;
          opening_set_at: string | null;
          opening_set_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          closed_at?: string | null;
          closed_by?: string | null;
          counted_agorot?: number | null;
          day: string;
          ends_at: string;
          expected_agorot?: number | null;
          last_number?: number;
          opening_agorot: number;
          opening_set_at?: string | null;
          opening_set_by?: string | null;
        };
        Update: {
          business_id?: string;
          closed_at?: string | null;
          closed_by?: string | null;
          counted_agorot?: number | null;
          day?: string;
          ends_at?: string;
          expected_agorot?: number | null;
          last_number?: number;
          opening_agorot?: number;
          opening_set_at?: string | null;
          opening_set_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "register_days_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "register_days_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "register_days_opening_set_by_fkey";
            columns: ["opening_set_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      register_lines: {
        Row: {
          business_id: string;
          choices: NonNullable<Json>;
          id: string;
          item_id: string | null;
          name: string;
          position: number;
          quantity: number;
          sale_id: string;
          unit_agorot: number;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          choices?: NonNullable<Json>;
          id?: string;
          item_id?: string | null;
          name: string;
          position: number;
          quantity: number;
          sale_id: string;
          unit_agorot: number;
        };
        Update: {
          business_id?: string;
          choices?: NonNullable<Json>;
          id?: string;
          item_id?: string | null;
          name?: string;
          position?: number;
          quantity?: number;
          sale_id?: string;
          unit_agorot?: number;
        };
        Relationships: [
          {
            foreignKeyName: "register_lines_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "register_lines_item_id_business_id_fkey";
            columns: ["item_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "menu_items";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "register_lines_sale_id_business_id_fkey";
            columns: ["sale_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "register_sales";
            referencedColumns: ["id", "business_id"];
          },
        ];
      };
      register_payments: {
        Row: {
          amount_agorot: number;
          at: string;
          business_id: string;
          day: string;
          id: string;
          kind: string;
          method: string;
          received_agorot: number | null;
          reverses: string | null;
          sale_id: string;
          taken_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_agorot: number;
          at: string;
          business_id: string;
          day: string;
          id?: string;
          kind?: string;
          method: string;
          received_agorot?: number | null;
          reverses?: string | null;
          sale_id: string;
          taken_by?: string | null;
        };
        Update: {
          amount_agorot?: number;
          at?: string;
          business_id?: string;
          day?: string;
          id?: string;
          kind?: string;
          method?: string;
          received_agorot?: number | null;
          reverses?: string | null;
          sale_id?: string;
          taken_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "register_payments_business_id_day_fkey";
            columns: ["business_id", "day"];
            isOneToOne: false;
            referencedRelation: "register_days";
            referencedColumns: ["business_id", "day"];
          },
          {
            foreignKeyName: "register_payments_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "register_payments_reverses_sale_id_fkey";
            columns: ["reverses", "sale_id"];
            isOneToOne: false;
            referencedRelation: "register_payments";
            referencedColumns: ["id", "sale_id"];
          },
          {
            foreignKeyName: "register_payments_sale_id_business_id_fkey";
            columns: ["sale_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "register_sales";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "register_payments_taken_by_fkey";
            columns: ["taken_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      register_sales: {
        Row: {
          body_hash: string;
          business_id: string;
          cancelled_at: string | null;
          cancelled_by: string | null;
          customer: string | null;
          day: string | null;
          discount_percent: number;
          erased_at: string | null;
          guests: number;
          id: string;
          kind: string;
          note: string | null;
          number: number | null;
          opened_at: string;
          opened_by: string | null;
          paid_at: string | null;
          refund_reason: string | null;
          refunded_at: string | null;
          refunded_by: string | null;
          revision: number;
          status: string;
          total_agorot: number;
          vat_agorot: number | null;
          vat_percent: number | null;
        };
        ComputedFields: never;
        Insert: {
          body_hash: string;
          business_id: string;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          customer?: string | null;
          day?: string | null;
          discount_percent?: number;
          erased_at?: string | null;
          guests?: number;
          id: string;
          kind: string;
          note?: string | null;
          number?: number | null;
          opened_at: string;
          opened_by?: string | null;
          paid_at?: string | null;
          refund_reason?: string | null;
          refunded_at?: string | null;
          refunded_by?: string | null;
          revision?: number;
          status?: string;
          total_agorot: number;
          vat_agorot?: number | null;
          vat_percent?: number | null;
        };
        Update: {
          body_hash?: string;
          business_id?: string;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          customer?: string | null;
          day?: string | null;
          discount_percent?: number;
          erased_at?: string | null;
          guests?: number;
          id?: string;
          kind?: string;
          note?: string | null;
          number?: number | null;
          opened_at?: string;
          opened_by?: string | null;
          paid_at?: string | null;
          refund_reason?: string | null;
          refunded_at?: string | null;
          refunded_by?: string | null;
          revision?: number;
          status?: string;
          total_agorot?: number;
          vat_agorot?: number | null;
          vat_percent?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "register_sales_business_id_day_fkey";
            columns: ["business_id", "day"];
            isOneToOne: false;
            referencedRelation: "register_days";
            referencedColumns: ["business_id", "day"];
          },
          {
            foreignKeyName: "register_sales_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "register_sales_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "register_sales_opened_by_fkey";
            columns: ["opened_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "register_sales_refunded_by_fkey";
            columns: ["refunded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      role_permissions: {
        Row: {
          allowed: boolean;
          business_id: string;
          granted_at: string;
          granted_by: string | null;
          named_role: string | null;
          perm: string;
          role: Database["public"]["Enums"]["member_role"];
        };
        ComputedFields: never;
        Insert: {
          allowed?: boolean;
          business_id: string;
          granted_at?: string;
          granted_by?: string | null;
          named_role?: string | null;
          perm: string;
          role: Database["public"]["Enums"]["member_role"];
        };
        Update: {
          allowed?: boolean;
          business_id?: string;
          granted_at?: string;
          granted_by?: string | null;
          named_role?: string | null;
          perm?: string;
          role?: Database["public"]["Enums"]["member_role"];
        };
        Relationships: [
          {
            foreignKeyName: "role_permissions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "role_permissions_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "role_permissions_named_role_fkey";
            columns: ["business_id", "named_role", "role"];
            isOneToOne: false;
            referencedRelation: "business_roles";
            referencedColumns: ["business_id", "id", "base"];
          },
          {
            foreignKeyName: "role_permissions_perm_fkey";
            columns: ["perm"];
            isOneToOne: false;
            referencedRelation: "permission_keys";
            referencedColumns: ["key"];
          },
        ];
      };
      schedule_shifts: {
        Row: {
          business_id: string;
          day: string;
          ends_at: string;
          id: string;
          name: string;
          needed: number;
          opens_lists_from: string | null;
          pattern_key: string | null;
          starts_at: string;
          week_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          day: string;
          ends_at: string;
          id?: string;
          name: string;
          needed: number;
          opens_lists_from?: string | null;
          pattern_key?: string | null;
          starts_at: string;
          week_id: string;
        };
        Update: {
          business_id?: string;
          day?: string;
          ends_at?: string;
          id?: string;
          name?: string;
          needed?: number;
          opens_lists_from?: string | null;
          pattern_key?: string | null;
          starts_at?: string;
          week_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "schedule_shifts_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "schedule_shifts_week_id_fkey";
            columns: ["week_id"];
            isOneToOne: false;
            referencedRelation: "schedule_weeks";
            referencedColumns: ["id"];
          },
        ];
      };
      schedule_weeks: {
        Row: {
          availability_due_at: string;
          business_id: string;
          created_at: string;
          id: string;
          schedule_published_at: string | null;
          schedule_saved_at: string | null;
          starts_on: string;
        };
        ComputedFields: never;
        Insert: {
          availability_due_at: string;
          business_id: string;
          created_at?: string;
          id?: string;
          schedule_published_at?: string | null;
          schedule_saved_at?: string | null;
          starts_on: string;
        };
        Update: {
          availability_due_at?: string;
          business_id?: string;
          created_at?: string;
          id?: string;
          schedule_published_at?: string | null;
          schedule_saved_at?: string | null;
          starts_on?: string;
        };
        Relationships: [
          {
            foreignKeyName: "schedule_weeks_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      shift_assignments: {
        Row: {
          business_id: string;
          department_id: string | null;
          position_key: string | null;
          shift_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          department_id?: string | null;
          position_key?: string | null;
          shift_id: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          department_id?: string | null;
          position_key?: string | null;
          shift_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shift_assignments_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shift_assignments_department_id_business_id_fkey";
            columns: ["department_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "shift_assignments_shift_id_fkey";
            columns: ["shift_id"];
            isOneToOne: false;
            referencedRelation: "schedule_shifts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shift_assignments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      shift_swaps: {
        Row: {
          business_id: string;
          cancelled_because: string | null;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          id: string;
          note: string | null;
          requested_by: string;
          shift: NonNullable<Json>;
          shift_id: string | null;
          status: Database["public"]["Enums"]["swap_status"];
          taken_at: string | null;
          taken_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          cancelled_because?: string | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          note?: string | null;
          requested_by: string;
          shift: NonNullable<Json>;
          shift_id?: string | null;
          status?: Database["public"]["Enums"]["swap_status"];
          taken_at?: string | null;
          taken_by?: string | null;
        };
        Update: {
          business_id?: string;
          cancelled_because?: string | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          note?: string | null;
          requested_by?: string;
          shift?: NonNullable<Json>;
          shift_id?: string | null;
          status?: Database["public"]["Enums"]["swap_status"];
          taken_at?: string | null;
          taken_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "shift_swaps_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shift_swaps_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shift_swaps_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shift_swaps_shift_id_fkey";
            columns: ["shift_id"];
            isOneToOne: false;
            referencedRelation: "schedule_shifts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shift_swaps_taken_by_fkey";
            columns: ["taken_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      template_wording: {
        Row: {
          base_sentence: string;
          key: string;
          sentence: string;
          template_key: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          base_sentence: string;
          key: string;
          sentence: string;
          template_key: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          base_sentence?: string;
          key?: string;
          sentence?: string;
          template_key?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "template_wording_template_key_fkey";
            columns: ["template_key"];
            isOneToOne: false;
            referencedRelation: "templates";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "template_wording_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      templates: {
        Row: {
          created_at: string;
          definition: NonNullable<Json>;
          key: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          definition?: NonNullable<Json>;
          key: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          created_at?: string;
          definition?: NonNullable<Json>;
          key?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      time_breaks: {
        Row: {
          business_id: string;
          created_at: string;
          ended_at: string | null;
          entry_id: string;
          id: string;
          removed_at: string | null;
          removed_by: string | null;
          started_at: string;
          unpaid: boolean;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          ended_at?: string | null;
          entry_id: string;
          id?: string;
          removed_at?: string | null;
          removed_by?: string | null;
          started_at: string;
          unpaid: boolean;
          user_id: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          ended_at?: string | null;
          entry_id?: string;
          id?: string;
          removed_at?: string | null;
          removed_by?: string | null;
          started_at?: string;
          unpaid?: boolean;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "time_breaks_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_breaks_entry_id_fkey";
            columns: ["entry_id"];
            isOneToOne: false;
            referencedRelation: "time_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_breaks_removed_by_fkey";
            columns: ["removed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_breaks_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      time_entries: {
        Row: {
          business_id: string;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          cancelled_open: boolean;
          clock_in: string;
          clock_out: string | null;
          confirmed_at: string | null;
          confirmed_by: string | null;
          created_at: string;
          department_id: string | null;
          edited_at: string | null;
          edited_by: string | null;
          id: string;
          in_proof: string | null;
          in_station: string | null;
          note: string | null;
          out_proof: string | null;
          out_station: string | null;
          restored_at: string | null;
          source: Database["public"]["Enums"]["time_entry_source"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_open?: boolean;
          clock_in: string;
          clock_out?: string | null;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          department_id?: string | null;
          edited_at?: string | null;
          edited_by?: string | null;
          id?: string;
          in_proof?: string | null;
          in_station?: string | null;
          note?: string | null;
          out_proof?: string | null;
          out_station?: string | null;
          restored_at?: string | null;
          source?: Database["public"]["Enums"]["time_entry_source"];
          user_id: string;
        };
        Update: {
          business_id?: string;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_open?: boolean;
          clock_in?: string;
          clock_out?: string | null;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          department_id?: string | null;
          edited_at?: string | null;
          edited_by?: string | null;
          id?: string;
          in_proof?: string | null;
          in_station?: string | null;
          note?: string | null;
          out_proof?: string | null;
          out_station?: string | null;
          restored_at?: string | null;
          source?: Database["public"]["Enums"]["time_entry_source"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "time_entries_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_entries_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_entries_confirmed_by_fkey";
            columns: ["confirmed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_entries_department_id_business_id_fkey";
            columns: ["department_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "business_id"];
          },
          {
            foreignKeyName: "time_entries_edited_by_fkey";
            columns: ["edited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_entries_in_station_fkey";
            columns: ["in_station"];
            isOneToOne: false;
            referencedRelation: "clock_stations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_entries_out_station_fkey";
            columns: ["out_station"];
            isOneToOne: false;
            referencedRelation: "clock_stations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "time_entries_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      view_sessions: {
        Row: {
          business_id: string;
          ended_at: string | null;
          expires_at: string;
          id: string;
          named_role: string | null;
          role: Database["public"]["Enums"]["member_role"];
          staff_id: string;
          started_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          ended_at?: string | null;
          expires_at?: string;
          id?: string;
          named_role?: string | null;
          role: Database["public"]["Enums"]["member_role"];
          staff_id: string;
          started_at?: string;
        };
        Update: {
          business_id?: string;
          ended_at?: string | null;
          expires_at?: string;
          id?: string;
          named_role?: string | null;
          role?: Database["public"]["Enums"]["member_role"];
          staff_id?: string;
          started_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "view_sessions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "view_sessions_named_role_fkey";
            columns: ["business_id", "named_role", "role"];
            isOneToOne: false;
            referencedRelation: "business_roles";
            referencedColumns: ["business_id", "id", "base"];
          },
          {
            foreignKeyName: "view_sessions_staff_id_fkey";
            columns: ["staff_id"];
            isOneToOne: false;
            referencedRelation: "platform_staff";
            referencedColumns: ["user_id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      acknowledge_bank: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          person: string;
          seen_changed_at: string;
        };
        Returns: undefined;
      };
      acknowledge_file_duties: {
        Args: { business: string; duties_version: string };
        Returns: boolean;
      };
      add_time_break: {
        Args: {
          actor: string;
          at_time?: string;
          entry: string;
          new_end: string;
          new_start: string;
          note: string;
        };
        Returns: string;
      };
      add_time_entry: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          new_clock_in: string;
          new_clock_out: string;
          note?: string;
          person: string;
        };
        Returns: string;
      };
      admin_business: { Args: { business_slug: string }; Returns: Json };
      admin_businesses: {
        Args: Record<PropertyKey, never>;
        Returns: {
          accent: string;
          created_at: string;
          expired_invites: number;
          id: string;
          members: number;
          name: string;
          open_invites: number;
          slug: string;
          template_key: string;
        }[];
      };
      admin_health: { Args: { at_time?: string }; Returns: Json };
      admin_import_people: {
        Args: { actor: string; business: string; people: Json };
        Returns: Json;
      };
      admin_import_undo: {
        Args: { actor: string; batch: string; business: string };
        Returns: Json;
      };
      admin_invite: {
        Args: {
          actor: string;
          business: string;
          invite_name: string;
          invite_phone: string;
          invite_role: Database["public"]["Enums"]["member_role"];
          new_token_hash: string;
        };
        Returns: string;
      };
      admin_staff_elsewhere: {
        Args: { actor: string; except_business?: string; phones: string[] };
        Returns: string[];
      };
      admin_storage: { Args: Record<PropertyKey, never>; Returns: Json };
      announcement_readers: {
        Args: { message: string };
        Returns: {
          acked_at: string;
          person: string;
        }[];
      };
      apply_template: {
        Args: { business: string; template: string };
        Returns: undefined;
      };
      approve_station_pairing: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          name: string;
          pairing_hash?: string;
          short_hash?: string;
        };
        Returns: string;
      };
      archive_business_role: {
        Args: { actor: string; role_id: string };
        Returns: undefined;
      };
      archive_list_template: {
        Args: { actor: string; template: string };
        Returns: undefined;
      };
      archive_menu_item: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          item: string;
        };
        Returns: undefined;
      };
      assistant_add_message: {
        Args: { content: Json; conversation: string };
        Returns: number;
      };
      assistant_add_reply: {
        Args: { actor: string; content: Json; conversation: string };
        Returns: number;
      };
      assistant_begin: {
        Args: { actor: string; business: string; cap: number };
        Returns: {
          ask: number;
          outcome: string;
        }[];
      };
      assistant_claim: {
        Args: { action: string; actor: string };
        Returns: {
          kind: string;
          payload: Json;
        }[];
      };
      assistant_decide: {
        Args: { action: string; approve: boolean };
        Returns: string;
      };
      assistant_delete_conversation: {
        Args: { conversation: string };
        Returns: undefined;
      };
      assistant_end: {
        Args: { actor: string; ask: number };
        Returns: undefined;
      };
      assistant_finish: {
        Args: { action: string; actor: string; ok: boolean; result?: Json };
        Returns: undefined;
      };
      assistant_forget: { Args: { memory: string }; Returns: undefined };
      assistant_propose: {
        Args: {
          actor: string;
          conversation: string;
          kind: string;
          payload: Json;
          summary: string;
        };
        Returns: string;
      };
      assistant_record_usage: {
        Args: {
          business: string;
          cache_read_tokens: number;
          cost_micros: number;
          input_tokens: number;
          output_tokens: number;
        };
        Returns: undefined;
      };
      assistant_remember: {
        Args: { business: string; fact: string };
        Returns: string;
      };
      assistant_start: {
        Args: { business: string; title?: string };
        Returns: string;
      };
      audit_guard_status: { Args: Record<PropertyKey, never>; Returns: Json };
      bank_change_hold: {
        Args: { at_time?: string; business: string; person: string };
        Returns: Json;
      };
      cancel_list: {
        Args: { actor: string; at_time?: string; list: string };
        Returns: undefined;
      };
      cancel_order: {
        Args: {
          actor: string;
          at_time?: string;
          order_ref: string;
          reason: string;
        };
        Returns: undefined;
      };
      cancel_order_line: {
        Args: {
          actor: string;
          at_time?: string;
          cancelled?: boolean;
          line: string;
          reason?: string;
        };
        Returns: undefined;
      };
      cancel_register_payment: {
        Args: { actor: string; at_time?: string; payment: string };
        Returns: Json;
      };
      cancel_register_sale: {
        Args: { actor: string; at_time?: string; sale: string };
        Returns: Json;
      };
      cancel_shift_swap: {
        Args: { actor: string; swap: string };
        Returns: undefined;
      };
      cancel_time_entry: {
        Args: { actor: string; at_time?: string; entry: string; note: string };
        Returns: undefined;
      };
      cancel_unstarted_list: {
        Args: { actor: string; at_time?: string; list: string };
        Returns: undefined;
      };
      change_absence: {
        Args: {
          absence: string;
          absence_kind: string;
          absence_note?: string;
          actor: string;
          at_time?: string;
          first_day: string;
          last_day: string;
        };
        Returns: undefined;
      };
      change_sign_in_number: {
        Args: {
          actor: string;
          business: string;
          new_phone: string;
          person: string;
        };
        Returns: string;
      };
      change_time_break: {
        Args: {
          actor: string;
          at_time?: string;
          new_end: string;
          new_start: string;
          note: string;
          time_break: string;
        };
        Returns: undefined;
      };
      chat_files_closed: { Args: { business: string }; Returns: boolean };
      chat_inbox: {
        Args: { business: string };
        Returns: {
          closed: boolean;
          conversation: string;
          department: string;
          kind: string;
          last_at: string;
          last_author: string;
          last_file_kind: string;
          last_file_name: string;
          last_kind: string;
          last_preview: string;
          muted: boolean;
          other_person: string;
          pinned_waiting: number;
          unread: number;
        }[];
      };
      chat_page: {
        Args: {
          after_at?: string;
          after_id?: string;
          before_at?: string;
          before_id?: string;
          business: string;
          conversation: string;
          page_limit?: number;
        };
        Returns: {
          author_id: string;
          body: string;
          created_at: string;
          file_kind: string;
          file_name: string;
          file_path: string;
          file_removed_at: string;
          file_size: number;
          id: string;
          kind: string;
          pinned: boolean;
          removed_at: string;
          removed_by: string;
          thumb_path: string;
        }[];
      };
      chat_paths_signed: {
        Args: { at_time?: string; paths: string[] };
        Returns: string[];
      };
      chat_seen: { Args: { conversation: string }; Returns: string };
      chat_stamp: {
        Args: { business: string; conversation: string };
        Returns: {
          changed: string;
          kind: string;
        }[];
      };
      chat_sync: {
        Args: {
          after_at?: string;
          after_id?: string;
          business: string;
          conversation: string;
          page_limit?: number;
        };
        Returns: Json;
      };
      chat_upload_place: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          upload: string;
        };
        Returns: Json;
      };
      chat_version: { Args: { business: string }; Returns: string };
      claim_due_pushes: {
        Args: { at_time?: string; max_rows?: number };
        Returns: {
          delivery: string;
          device: string;
          notification: string;
          push_endpoint: string;
          valid_until: string;
          what: string;
        }[];
      };
      claim_invite: {
        Args: { claimant: string; token_hash: string };
        Returns: string;
      };
      clear_profile_bio: {
        Args: { actor: string; business: string; person: string; seen: string };
        Returns: undefined;
      };
      clock_editors: {
        Args: { business: string };
        Returns: {
          name: string;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
        }[];
      };
      clock_in: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          code_hash?: string;
          short_hash?: string;
          without_code?: boolean;
        };
        Returns: string;
      };
      clock_out: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          code_hash?: string;
          short_hash?: string;
          without_code?: boolean;
        };
        Returns: string;
      };
      close_file_step_up: {
        Args: { actor: string; auth_session: string };
        Returns: undefined;
      };
      close_order: {
        Args: { actor: string; at_time?: string; order_ref: string };
        Returns: undefined;
      };
      close_payroll_month: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          closed_snapshot: Json;
          for_month: string;
          with_engine: string;
        };
        Returns: undefined;
      };
      close_register_day: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          counted: number;
          on_day: string;
          seen_drawer: number;
        };
        Returns: Json;
      };
      closed_to_invites: { Args: { business: string }; Returns: boolean };
      comp_order_line: {
        Args: {
          actor: string;
          at_time?: string;
          comped?: boolean;
          line: string;
          reason?: string;
        };
        Returns: undefined;
      };
      confirm_announcement: {
        Args: { actor: string; at_time?: string; message: string };
        Returns: undefined;
      };
      confirm_document: {
        Args: { actor: string; at_time?: string; document: string };
        Returns: undefined;
      };
      confirm_time_entry: {
        Args: { actor: string; at_time?: string; entry: string };
        Returns: undefined;
      };
      correct_time_entry: {
        Args: {
          actor: string;
          at_time?: string;
          entry: string;
          new_clock_in: string;
          new_clock_out?: string;
          note?: string;
        };
        Returns: undefined;
      };
      create_business: {
        Args: {
          accent: string;
          actor: string;
          address: string;
          name: string;
          slug: string;
          staff?: Json;
          template: string;
        };
        Returns: string;
      };
      create_business_role: {
        Args: {
          actor: string;
          base_role: Database["public"]["Enums"]["member_role"];
          business: string;
          copy_from?: string;
          copy_role?: Database["public"]["Enums"]["member_role"];
          role_name: string;
          role_name_en?: string;
        };
        Returns: string;
      };
      decide_shift_swap: {
        Args: {
          actor: string;
          approve: boolean;
          at_time?: string;
          swap: string;
        };
        Returns: Database["public"]["Enums"]["swap_status"];
      };
      dispute_bank_change: {
        Args: { actor: string; at_time?: string; business: string };
        Returns: undefined;
      };
      document_upload_place: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          upload: string;
        };
        Returns: Json;
      };
      documents_closed: { Args: { business: string }; Returns: boolean };
      employee_data_key: {
        Args: {
          actor: string;
          business: string;
          offered_dek: string;
          offered_kek: number;
          person: string;
        };
        Returns: Json;
      };
      employee_file: {
        Args: { business: string; person: string };
        Returns: Json;
      };
      employee_file_status: {
        Args: { business: string };
        Returns: {
          complete: boolean;
          detail: Json;
          form101_in: boolean;
          missing: number;
          user_id: string;
        }[];
      };
      end_break: {
        Args: { actor: string; at_time?: string; business: string };
        Returns: string;
      };
      end_view_session: { Args: { actor: string }; Returns: string };
      entries_to_confirm_counts: {
        Args: { business: string; since: string };
        Returns: {
          entries: number;
          own: boolean;
          owner_only: boolean;
        }[];
      };
      expired_avatars: {
        Args: { at_time?: string; max_rows?: number };
        Returns: {
          path: string;
        }[];
      };
      expired_files: {
        Args: { at_time?: string; max_rows?: number };
        Returns: {
          bucket: string;
          path: string;
        }[];
      };
      expired_list_photos: {
        Args: { at_time?: string; max_rows?: number };
        Returns: {
          item: string;
          path: string;
        }[];
      };
      export_employee_files: {
        Args: { business: string; recipient: string };
        Returns: Json;
      };
      file_holder_state: { Args: { business: string }; Returns: string };
      file_space: { Args: { actor: string; business: string }; Returns: Json };
      finish_list: {
        Args: { actor: string; at_time?: string; list: string };
        Returns: undefined;
      };
      finish_pushes: {
        Args: { at_time?: string; outcomes: Json };
        Returns: undefined;
      };
      fire_order_tickets: {
        Args: { actor: string; at_time?: string; order_ref: string };
        Returns: number;
      };
      first_steps_hidden: { Args: { business: string }; Returns: boolean };
      fix_list_item: {
        Args: { actor: string; at_time?: string; item: string; result: Json };
        Returns: Json;
      };
      fix_list_item_photo: {
        Args: {
          actor: string;
          at_time?: string;
          item: string;
          new_path?: string;
        };
        Returns: string;
      };
      forget_auth_attempt: {
        Args: { at_time: string; caller: string; kind: string; phone: string };
        Returns: undefined;
      };
      forget_files: {
        Args: { at_time?: string; paths: string[] };
        Returns: number;
      };
      forget_list_photos: {
        Args: { at_time?: string; paths: string[] };
        Returns: number;
      };
      forget_number_attempts: { Args: { phone: string }; Returns: undefined };
      hidden_from: {
        Args: { business: string };
        Returns: {
          perm: string;
          user_id: string;
        }[];
      };
      hide_first_steps: { Args: { business: string }; Returns: undefined };
      import_menu: {
        Args: { actor: string; at_time?: string; business: string; rows: Json };
        Returns: Json;
      };
      insights_clock_busy: {
        Args: {
          business: string;
          end_day: string;
          of_department?: string;
          start_day: string;
        };
        Returns: Json;
      };
      insights_coverage: {
        Args: {
          at_time?: string;
          business: string;
          end_day: string;
          start_day: string;
        };
        Returns: {
          away: number;
          day: string;
          filled: number;
          needed: number;
          shifts: number;
          short: number;
          swaps_approved: number;
          swaps_asked: number;
          swaps_lapsed: number;
          swaps_waiting: number;
        }[];
      };
      insights_hours: {
        Args: {
          business: string;
          end_day: string;
          of_department?: string;
          start_day: string;
        };
        Returns: {
          day: string;
          minutes: number;
          people: number;
        }[];
      };
      insights_list_items: {
        Args: {
          business: string;
          end_day: string;
          of_department?: string;
          start_day: string;
        };
        Returns: {
          given: number;
          hint: string;
          item_key: string;
          label: string;
          list_name: string;
          requested: number;
          times: number;
          unit: string;
        }[];
      };
      insights_list_orders: {
        Args: {
          business: string;
          end_day: string;
          of_department?: string;
          start_day: string;
        };
        Returns: Json;
      };
      insights_list_status: {
        Args: {
          business: string;
          end_day: string;
          of_department?: string;
          start_day: string;
        };
        Returns: Json;
      };
      insights_orders: {
        Args: { business: string; end_day: string; start_day: string };
        Returns: Json;
      };
      invite_by_token: { Args: { token_hash: string }; Returns: Json };
      issue_invite_link: {
        Args: { actor: string; invite: string; new_token_hash: string };
        Returns: string;
      };
      issue_punch_code: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          code_hash: string;
          short_hash?: string;
        };
        Returns: string;
      };
      issue_station_code: {
        Args: {
          at_time?: string;
          code_hash: string;
          short_hash: string;
          token_hash: string;
        };
        Returns: Json;
      };
      keep_file_step_up: {
        Args: {
          actor: string;
          at_time?: string;
          auth_session: string;
          business: string;
        };
        Returns: boolean;
      };
      keeps_demo_profile: { Args: { person: string }; Returns: boolean };
      list_photos_closed: { Args: { business: string }; Returns: boolean };
      lock_order_station: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          pairing?: string;
          station_department?: string;
          station_name: string;
          station_shows: string;
        };
        Returns: string;
      };
      move_order: {
        Args: {
          actor: string;
          at_time?: string;
          order_ref: string;
          place: string;
        };
        Returns: undefined;
      };
      mute_chat: {
        Args: { actor: string; conversation: string; mute: boolean };
        Returns: undefined;
      };
      my_open_lists: {
        Args: { actor: string; business: string };
        Returns: number;
      };
      my_permissions: { Args: { business: string }; Returns: string[] };
      next_list_openings: {
        Args: { actor: string; at_time?: string; template: string };
        Returns: Json;
      };
      note_app_error: {
        Args: {
          at_time?: string;
          digest?: string;
          kind: string;
          message: string;
          release?: string;
          route_path: string;
        };
        Returns: undefined;
      };
      note_auth_attempt: {
        Args: { at_time?: string; caller: string; kind: string; phone: string };
        Returns: number;
      };
      note_payroll_access: {
        Args: { business: string; pay_month: string; view_kind: string };
        Returns: undefined;
      };
      note_payroll_export: {
        Args: {
          business: string;
          engine_version: string;
          pay_month: string;
          person_count: number;
          shift_count: number;
        };
        Returns: undefined;
      };
      note_punch_attempt: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          short_hash: string;
        };
        Returns: boolean;
      };
      note_push_fetch: {
        Args: { actor: string; at_time?: string; push_endpoint?: string };
        Returns: {
          business: string;
          since: string;
        }[];
      };
      note_push_signed_out: {
        Args: { push_endpoint: string };
        Returns: undefined;
      };
      note_step_up: {
        Args: { actor: string; at_time?: string; step_purpose: string };
        Returns: undefined;
      };
      open_document: {
        Args: { actor: string; at_time?: string; document: string };
        Returns: Json;
      };
      open_file_step_up: {
        Args: {
          actor: string;
          at_time?: string;
          auth_session: string;
          business: string;
        };
        Returns: undefined;
      };
      open_schedule_week: {
        Args: { business: string; due_at: string; week_start: string };
        Returns: string;
      };
      order_detail: { Args: { order_ref: string }; Returns: Json };
      order_favourites: { Args: { business: string }; Returns: Json };
      order_floor: {
        Args: { business: string; known_version?: number };
        Returns: Json;
      };
      order_menu: {
        Args: { business: string; known_version?: number };
        Returns: Json;
      };
      order_mine: {
        Args: { business: string; known_version?: number };
        Returns: Json;
      };
      order_mode: { Args: { business: string }; Returns: Json };
      order_prep: {
        Args: { business: string; known_version?: number };
        Returns: Json;
      };
      order_till: { Args: { order_ref: string }; Returns: Json };
      own_departures: {
        Args: Record<PropertyKey, never>;
        Returns: {
          accent: string;
          business: string;
          left_at: string;
          name: string;
        }[];
      };
      own_phone: { Args: Record<PropertyKey, never>; Returns: string };
      pass_list: {
        Args: {
          actor: string;
          at_time?: string;
          department: string;
          list: string;
          pass_note?: string;
        };
        Returns: undefined;
      };
      payslip_details: {
        Args: { business: string; for_month: string; person: string };
        Returns: Json;
      };
      payslip_employer: { Args: { business: string }; Returns: Json };
      pin_announcement: {
        Args: {
          actor: string;
          at_time?: string;
          message: string;
          pin: boolean;
        };
        Returns: undefined;
      };
      ping: { Args: Record<PropertyKey, never>; Returns: boolean };
      publish_week_schedule: {
        Args: {
          actor: string;
          at_time?: string;
          basis?: Json;
          joins?: Json;
          shifts: Json;
          week: string;
        };
        Returns: number;
      };
      punch_code_showing: {
        Args: { actor: string; at_time?: string; business: string };
        Returns: boolean;
      };
      push_allowed: { Args: { person: string }; Returns: boolean };
      read_chat: {
        Args: {
          actor: string;
          at_time?: string;
          conversation: string;
          up_to?: string;
        };
        Returns: undefined;
      };
      read_notifications: {
        Args: { actor: string; business: string; ids?: string[] };
        Returns: number;
      };
      read_order_ready: {
        Args: { actor: string; business: string; tickets: string[] };
        Returns: number;
      };
      receive_list: {
        Args: { actor: string; at_time?: string; came?: Json; list: string };
        Returns: Json;
      };
      record_absence: {
        Args: {
          absence_kind: string;
          absence_note?: string;
          actor: string;
          at_time?: string;
          business: string;
          first_day: string;
          last_day: string;
          person: string;
        };
        Returns: string;
      };
      refund_register_sale: {
        Args: { actor: string; at_time?: string; reason: string; sale: string };
        Returns: Json;
      };
      register_day: {
        Args: { business: string; on_day?: string };
        Returns: Json;
      };
      register_menu: {
        Args: { business: string; known_version?: number };
        Returns: Json;
      };
      register_report: {
        Args: { business: string; end_day: string; start_day: string };
        Returns: Json;
      };
      register_sale: { Args: { sale: string }; Returns: Json };
      remove_absence: {
        Args: { absence: string; actor: string; at_time?: string };
        Returns: undefined;
      };
      remove_chat_message: {
        Args: { actor: string; at_time?: string; message: string };
        Returns: undefined;
      };
      remove_document: {
        Args: {
          actor: string;
          at_time?: string;
          document: string;
          reason: string;
        };
        Returns: undefined;
      };
      remove_member: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          person: string;
        };
        Returns: Json;
      };
      remove_push_subscription: {
        Args: { actor: string; device?: string; push_endpoint?: string };
        Returns: boolean;
      };
      remove_time_break: {
        Args: {
          actor: string;
          at_time?: string;
          note: string;
          time_break: string;
        };
        Returns: undefined;
      };
      rename_business_role: {
        Args: {
          actor: string;
          role_id: string;
          role_name: string;
          role_name_en?: string;
        };
        Returns: undefined;
      };
      renew_demo_availability: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      renew_demo_schedules: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      reopen_list: {
        Args: { actor: string; at_time?: string; list: string };
        Returns: undefined;
      };
      reopen_order: {
        Args: { actor: string; at_time?: string; order_ref: string };
        Returns: undefined;
      };
      reopen_payroll_month: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          for_month: string;
          why: string;
        };
        Returns: undefined;
      };
      reopen_register_day: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          on_day: string;
        };
        Returns: undefined;
      };
      request_shift_swap: {
        Args: { actor: string; at_time?: string; note?: string; shift: string };
        Returns: string;
      };
      reserve_chat_upload: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          conversation?: string;
          to_person?: string;
          upload_kind: string;
          upload_name?: string;
          upload_size: number;
          upload_type: string;
        };
        Returns: Json;
      };
      reserve_document_upload: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          upload_direction: string;
          upload_kind: string;
          upload_name?: string;
          upload_size: number;
          upload_type: string;
        };
        Returns: Json;
      };
      reset_demo_business: { Args: { business: string }; Returns: undefined };
      reset_demo_businesses: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      restore_absence: {
        Args: { absence: string; actor: string; at_time?: string };
        Returns: undefined;
      };
      restore_business_role: {
        Args: { actor: string; role_id: string };
        Returns: undefined;
      };
      restore_chat_message: {
        Args: { actor: string; at_time?: string; message: string };
        Returns: undefined;
      };
      restore_document: {
        Args: { actor: string; at_time?: string; document: string };
        Returns: undefined;
      };
      restore_list_template: {
        Args: { actor: string; template: string };
        Returns: undefined;
      };
      restore_menu_item: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          item: string;
        };
        Returns: undefined;
      };
      restore_time_break: {
        Args: { actor: string; at_time?: string; time_break: string };
        Returns: undefined;
      };
      restore_time_entry: {
        Args: { actor: string; at_time?: string; entry: string };
        Returns: undefined;
      };
      reveal_employee_fields: {
        Args: { business: string; fields: string[]; person: string };
        Returns: Json;
      };
      role_permission_matrix: {
        Args: { business: string };
        Returns: {
          area: string;
          by_default: boolean;
          by_owner: boolean;
          given: boolean;
          held: boolean;
          named_role: string;
          perm: string;
          requires: string;
          role: Database["public"]["Enums"]["member_role"];
          role_name: string;
          role_name_en: string;
          settable: boolean;
        }[];
      };
      save_list_template: {
        Args: {
          actor: string;
          business: string;
          seen_version?: number;
          template: Json;
        };
        Returns: Json;
      };
      save_menu_item: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          item: Json;
          known_version?: number;
        };
        Returns: Json;
      };
      save_push_subscription: {
        Args: {
          actor: string;
          at_time?: string;
          device_label?: string;
          key_auth: string;
          key_p256dh: string;
          push_endpoint: string;
        };
        Returns: string;
      };
      save_register_sale: {
        Args: {
          actor: string;
          at_time?: string;
          body: Json;
          business: string;
          sale_key: string;
          seen_revision: number;
        };
        Returns: Json;
      };
      save_week_schedule: {
        Args: {
          actor: string;
          at_time?: string;
          basis?: Json;
          joins?: Json;
          shifts: Json;
          week: string;
        };
        Returns: number;
      };
      see_chat_notice: {
        Args: { actor: string; business: string };
        Returns: undefined;
      };
      see_documents_notice: {
        Args: { actor: string; business: string };
        Returns: undefined;
      };
      see_push_ask: { Args: Record<PropertyKey, never>; Returns: undefined };
      sees_profile_photo: { Args: { photo_path: string }; Returns: boolean };
      send_chat_message: {
        Args: {
          actor: string;
          announce?: boolean;
          at_time?: string;
          business: string;
          conversation?: string;
          draft: string;
          to_person?: string;
          upload?: string;
          words?: string;
        };
        Returns: Json;
      };
      send_document: {
        Args: {
          actor: string;
          asks?: boolean;
          at_time?: string;
          business: string;
          send_category: string;
          send_direction: string;
          send_note?: string;
          send_sample?: string;
          send_title: string;
          send_to?: string[];
          upload?: string;
        };
        Returns: string;
      };
      send_list: {
        Args: { actor: string; at_time?: string; business: string; list: Json };
        Returns: string;
      };
      send_order_round: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          lines: Json;
          round_key: string;
          target: Json;
        };
        Returns: Json;
      };
      send_test_push: {
        Args: { actor: string; at_time?: string; business?: string };
        Returns: boolean;
      };
      serve_order_ticket: {
        Args: {
          actor: string;
          at_time?: string;
          served?: boolean;
          ticket: string;
        };
        Returns: undefined;
      };
      set_avatar_path: {
        Args: { new_path?: string; person: string };
        Returns: string;
      };
      set_business_details: {
        Args: { actor: string; business: string; patch: Json };
        Returns: undefined;
      };
      set_business_wording: {
        Args: {
          actor: string;
          base: string;
          business: string;
          new_sentence: string;
          word_key: string;
        };
        Returns: string;
      };
      set_clock_station_stopped: {
        Args: {
          actor: string;
          at_time?: string;
          station: string;
          stopped: boolean;
        };
        Returns: undefined;
      };
      set_department_members: {
        Args: {
          actor: string;
          business: string;
          department: string;
          members: string[];
        };
        Returns: undefined;
      };
      set_departments: {
        Args: { actor: string; business: string; departments: Json };
        Returns: undefined;
      };
      set_direct_groups: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          file_group: string;
          marked: boolean;
          person: string;
        };
        Returns: boolean;
      };
      set_emergency_contact: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          sealed_contact?: string;
        };
        Returns: undefined;
      };
      set_employee_details: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          patch: Json;
          person: string;
        };
        Returns: Json;
      };
      set_employment_period: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          from_day: string;
          paid_until?: string;
          period_id?: string;
          person: string;
          to_day?: string;
        };
        Returns: string;
      };
      set_hourly_wage: {
        Args: {
          actor: string;
          agorot: number;
          at_time?: string;
          business: string;
          from_day: string;
          person: string;
          wage_note?: string;
        };
        Returns: string;
      };
      set_list_item: {
        Args: { actor: string; at_time?: string; item: string; result: Json };
        Returns: Json;
      };
      set_list_item_photo: {
        Args: {
          actor: string;
          at_time?: string;
          item: string;
          new_path?: string;
        };
        Returns: string;
      };
      set_member_name: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          new_name?: string;
          person: string;
          seen_name?: string;
        };
        Returns: Json;
      };
      set_member_permission: {
        Args: {
          actor: string;
          business: string;
          granted: boolean;
          perm_key: string;
          person: string;
        };
        Returns: undefined;
      };
      set_member_role: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          new_named?: string;
          new_role: Database["public"]["Enums"]["member_role"];
          person: string;
          seen_named?: string;
          seen_role?: Database["public"]["Enums"]["member_role"];
        };
        Returns: Json;
      };
      set_menu_categories: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          categories: Json;
        };
        Returns: Json;
      };
      set_menu_item_available: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          is_available: boolean;
          item: string;
        };
        Returns: undefined;
      };
      set_module_enabled: {
        Args: {
          actor: string;
          business: string;
          enabled: boolean;
          module: Database["public"]["Enums"]["module_key"];
        };
        Returns: undefined;
      };
      set_module_settings: {
        Args: {
          actor: string;
          business: string;
          module: Database["public"]["Enums"]["module_key"];
          patch: Json;
        };
        Returns: undefined;
      };
      set_notification_preferences: {
        Args: {
          lock_previews?: boolean;
          phone_group?: string;
          phone_on?: boolean;
          quiet_on?: boolean;
          quiet_start?: string;
          quiet_stop?: string;
          tz_name?: string;
        };
        Returns: {
          asked_at: string;
          off_groups: string[];
          quiet_starts: string;
          quiet_stops: string;
          shows_previews: boolean;
          zone_name: string;
        }[];
      };
      set_order_label: {
        Args: {
          actor: string;
          at_time?: string;
          label?: string;
          order_ref: string;
        };
        Returns: undefined;
      };
      set_order_places: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          places: Json;
        };
        Returns: Json;
      };
      set_order_ticket_ready: {
        Args: {
          actor: string;
          at_time?: string;
          ready?: boolean;
          ticket: string;
        };
        Returns: undefined;
      };
      set_own_profile: {
        Args: { actor: string; patch: Json };
        Returns: undefined;
      };
      set_pay_terms: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          from_day: string;
          patch: Json;
          person: string;
        };
        Returns: boolean;
      };
      set_payroll_details: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          patch: Json;
          person: string;
        };
        Returns: undefined;
      };
      set_payslip_employer: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          new_address: string;
          new_number: string;
        };
        Returns: boolean;
      };
      set_register_opening: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          on_day: string;
          opening: number;
          seen_opening: number;
        };
        Returns: undefined;
      };
      set_role_permission: {
        Args: {
          actor: string;
          business: string;
          grant_named?: string;
          grant_role: Database["public"]["Enums"]["member_role"];
          granted: boolean;
          perm_key: string;
        };
        Returns: undefined;
      };
      set_role_permissions: {
        Args: {
          actor: string;
          business: string;
          grant_named?: string;
          grant_role: Database["public"]["Enums"]["member_role"];
          granted: boolean[];
          perm_keys: string[];
        };
        Returns: undefined;
      };
      set_tax_form: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          form: Json;
          from_day: string;
          person: string;
        };
        Returns: boolean;
      };
      set_tax_year_status: {
        Args: {
          actor: string;
          at_time?: string;
          business: string;
          changed_on?: string;
          for_year: number;
          new_status?: string;
          person: string;
          via_route?: string;
          why?: string;
        };
        Returns: undefined;
      };
      set_template_wording: {
        Args: {
          actor: string;
          base: string;
          new_sentence: string;
          template: string;
          word_key: string;
        };
        Returns: string;
      };
      show_first_steps: { Args: { business: string }; Returns: undefined };
      start_break: {
        Args: { actor: string; at_time?: string; business: string };
        Returns: string;
      };
      start_station_pairing: {
        Args: {
          at_time?: string;
          pairing_hash: string;
          short_hash: string;
          token_hash: string;
        };
        Returns: string;
      };
      start_view_session: {
        Args: {
          actor: string;
          business: string;
          view_named?: string;
          view_role: Database["public"]["Enums"]["member_role"];
        };
        Returns: string;
      };
      station_by_token: { Args: { token_hash: string }; Returns: Json };
      station_close_order: {
        Args: { at_time?: string; order_ref: string; station_hash: string };
        Returns: undefined;
      };
      station_order_menu: {
        Args: { known_version?: number; station_hash: string };
        Returns: Json;
      };
      station_order_prep: {
        Args: {
          at_time?: string;
          known_version?: number;
          station_hash: string;
        };
        Returns: Json;
      };
      station_order_till: {
        Args: {
          at_time?: string;
          known_version?: number;
          station_hash: string;
        };
        Returns: Json;
      };
      station_reopen_order: {
        Args: { at_time?: string; order_ref: string; station_hash: string };
        Returns: undefined;
      };
      station_set_item_available: {
        Args: {
          at_time?: string;
          is_available: boolean;
          item: string;
          station_hash: string;
        };
        Returns: undefined;
      };
      station_set_ticket_ready: {
        Args: {
          at_time?: string;
          ready?: boolean;
          station_hash: string;
          ticket: string;
        };
        Returns: undefined;
      };
      station_undo_close_order: {
        Args: { at_time?: string; order_ref: string; station_hash: string };
        Returns: undefined;
      };
      submit_availability: {
        Args: { actor: string; note?: string; ranges: Json; week: string };
        Returns: string;
      };
      submit_employee_file: {
        Args: { actor: string; at_time?: string; business: string };
        Returns: undefined;
      };
      take_back_order_line: {
        Args: { actor: string; at_time?: string; line: string };
        Returns: undefined;
      };
      take_register_payment: {
        Args: {
          actor: string;
          amount: number;
          at_time?: string;
          pay_method: string;
          payment_key: string;
          received: number;
          sale: string;
          seen_left?: number;
          seen_total: number;
        };
        Returns: Json;
      };
      take_shift_swap: {
        Args: { actor: string; at_time?: string; swap: string };
        Returns: undefined;
      };
      team_away: {
        Args: { business: string; first_day: string; last_day: string };
        Returns: {
          from_day: string;
          to_day: string;
          user_id: string;
        }[];
      };
      team_emergency_contacts: {
        Args: { business: string };
        Returns: {
          contact: string;
          demo: boolean;
          kek_id: number;
          user_id: string;
          wrapped_dek: string;
        }[];
      };
      team_import_people: {
        Args: { actor: string; business: string; people: Json };
        Returns: Json;
      };
      team_import_undo: {
        Args: { actor: string; batch: string; business: string };
        Returns: Json;
      };
      team_invite: {
        Args: {
          actor: string;
          business: string;
          invite_name: string;
          invite_named?: string;
          invite_phone: string;
          invite_role: Database["public"]["Enums"]["member_role"];
          new_token_hash: string;
        };
        Returns: string;
      };
      team_invite_cancel: {
        Args: { actor: string; at_time?: string; invite: string };
        Returns: undefined;
      };
      team_invite_first_link: {
        Args: { actor: string; invite: string; new_token_hash: string };
        Returns: string;
      };
      team_invite_link: {
        Args: { actor: string; invite: string; new_token_hash: string };
        Returns: string;
      };
      team_phones: {
        Args: { business: string };
        Returns: {
          phone: string;
          user_id: string;
        }[];
      };
      team_youth: {
        Args: { business: string };
        Returns: {
          user_id: string;
          youth_until: string;
        }[];
      };
      undo_clock_out: {
        Args: { actor: string; at_time?: string; entry: string };
        Returns: undefined;
      };
      undo_close_order: {
        Args: { actor: string; at_time?: string; order_ref: string };
        Returns: undefined;
      };
      unread_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          business_id: string;
          kind: string;
          unread: number;
        }[];
      };
      week_shifts: { Args: { week: string }; Returns: Json };
    };
    Enums: {
      member_role: "owner" | "manager" | "worker" | "accountant";
      module_key:
        | "scheduling"
        | "time_clock"
        | "reservations"
        | "storefront"
        | "notifications"
        | "lists"
        | "chat"
        | "order_taking"
        | "employee_files"
        | "insights"
        | "assistant"
        | "register";
      platform_role: "platform_admin" | "onboarder";
      swap_status: "open" | "taken" | "approved" | "declined" | "cancelled";
      time_entry_source: "punch" | "manager";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      member_role: ["owner", "manager", "worker", "accountant"],
      module_key: [
        "scheduling",
        "time_clock",
        "reservations",
        "storefront",
        "notifications",
        "lists",
        "chat",
        "order_taking",
        "employee_files",
        "insights",
        "assistant",
        "register",
      ],
      platform_role: ["platform_admin", "onboarder"],
      swap_status: ["open", "taken", "approved", "declined", "cancelled"],
      time_entry_source: ["punch", "manager"],
    },
  },
} as const;
