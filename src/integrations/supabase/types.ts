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
      admin_members: {
        Row: {
          created_at: string
          id: string
          role: string
          subset_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: string
          subset_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          subset_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_members_subset_id_fkey"
            columns: ["subset_id"]
            isOneToOne: false
            referencedRelation: "subsets"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_responses: {
        Row: {
          answers: Json
          id: string
          questionnaire_id: string
          submitted_at: string
          subset_id: string
          user_code: string
        }
        Insert: {
          answers?: Json
          id?: string
          questionnaire_id: string
          submitted_at?: string
          subset_id: string
          user_code: string
        }
        Update: {
          answers?: Json
          id?: string
          questionnaire_id?: string
          submitted_at?: string
          subset_id?: string
          user_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_responses_questionnaire_id_fkey"
            columns: ["questionnaire_id"]
            isOneToOne: false
            referencedRelation: "questionnaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_responses_subset_id_fkey"
            columns: ["subset_id"]
            isOneToOne: false
            referencedRelation: "subsets"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_log: {
        Row: {
          id: string
          onesignal_response: Json | null
          sent_at: string
          status: string
        }
        Insert: {
          id?: string
          onesignal_response?: Json | null
          sent_at?: string
          status: string
        }
        Update: {
          id?: string
          onesignal_response?: Json | null
          sent_at?: string
          status?: string
        }
        Relationships: []
      }
      notification_schedule: {
        Row: {
          active_days: Json
          created_at: string
          frequency_per_week: number
          id: string
          last_sent_at: string | null
          next_scheduled_at: string | null
          notification_message: string
          notification_title: string
          subset_id: string
          time_window_end: string
          time_window_start: string
        }
        Insert: {
          active_days?: Json
          created_at?: string
          frequency_per_week?: number
          id?: string
          last_sent_at?: string | null
          next_scheduled_at?: string | null
          notification_message?: string
          notification_title?: string
          subset_id: string
          time_window_end?: string
          time_window_start?: string
        }
        Update: {
          active_days?: Json
          created_at?: string
          frequency_per_week?: number
          id?: string
          last_sent_at?: string | null
          next_scheduled_at?: string | null
          notification_message?: string
          notification_title?: string
          subset_id?: string
          time_window_end?: string
          time_window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_schedule_subset_id_fkey"
            columns: ["subset_id"]
            isOneToOne: false
            referencedRelation: "subsets"
            referencedColumns: ["id"]
          },
        ]
      }
      onesignal_config: {
        Row: {
          api_key: string | null
          app_id: string | null
          created_at: string
          id: string
        }
        Insert: {
          api_key?: string | null
          app_id?: string | null
          created_at?: string
          id?: string
        }
        Update: {
          api_key?: string | null
          app_id?: string | null
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      questionnaires: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          questions: Json
          subset_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          questions?: Json
          subset_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          questions?: Json
          subset_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "questionnaires_subset_id_fkey"
            columns: ["subset_id"]
            isOneToOne: false
            referencedRelation: "subsets"
            referencedColumns: ["id"]
          },
        ]
      }
      subset_subscribers: {
        Row: {
          last_seen_at: string
          subset_id: string
          user_code: string
        }
        Insert: {
          last_seen_at?: string
          subset_id: string
          user_code: string
        }
        Update: {
          last_seen_at?: string
          subset_id?: string
          user_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "subset_subscribers_subset_id_fkey"
            columns: ["subset_id"]
            isOneToOne: false
            referencedRelation: "subsets"
            referencedColumns: ["id"]
          },
        ]
      }
      subsets: {
        Row: {
          code: string
          created_at: string
          id: string
          name: string
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      onesignal_public_config: {
        Row: {
          app_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      is_super_admin: { Args: { _uid: string }; Returns: boolean }
      pulse_cron_disable: { Args: never; Returns: undefined }
      pulse_cron_enable: { Args: never; Returns: undefined }
      pulse_cron_is_active: { Args: never; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  platform: {
    Tables: {
      profiles: {
        Row: {
          id: string
          role: "user" | "sub_admin" | "super_admin"
          tenant_id: string | null
        }
        Insert: {
          id: string
          role?: "user" | "sub_admin" | "super_admin"
          tenant_id?: string | null
        }
        Update: {
          role?: "user" | "sub_admin" | "super_admin"
          tenant_id?: string | null
        }
        Relationships: []
      }
      tenants: {
        Row: {
          code: string
          created_at: string
          id: string
          name: string
        }
        Insert: {
          code: string
          id?: string
          name: string
        }
        Update: {
          code?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      save_pulse_feedback: {
        Args: { target_subset: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "user" | "sub_admin" | "super_admin"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
