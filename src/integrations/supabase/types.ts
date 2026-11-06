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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      answers: {
        Row: {
          asset_title: string
          comment: string
          created_at: string
          id: string
          kind: string
          owner_id: string
          score: number
          session_id: string
          student_text: string
        }
        Insert: {
          asset_title?: string
          comment?: string
          created_at?: string
          id?: string
          kind: string
          owner_id?: string
          score: number
          session_id: string
          student_text?: string
        }
        Update: {
          asset_title?: string
          comment?: string
          created_at?: string
          id?: string
          kind?: string
          owner_id?: string
          score?: number
          session_id?: string
          student_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "answers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "class_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      assets: {
        Row: {
          aliases: string[]
          code: string
          content: string
          course_id: string
          created_at: string
          id: string
          mime_type: string | null
          misconceptions: string
          owner_id: string
          page_url: string | null
          related_codes: string[]
          require_confirm: boolean
          storage_path: string | null
          title: string
          triggers: string[]
          type: string
        }
        Insert: {
          aliases?: string[]
          code: string
          content?: string
          course_id: string
          created_at?: string
          id?: string
          mime_type?: string | null
          misconceptions?: string
          owner_id?: string
          page_url?: string | null
          related_codes?: string[]
          require_confirm?: boolean
          storage_path?: string | null
          title: string
          triggers?: string[]
          type: string
        }
        Update: {
          aliases?: string[]
          code?: string
          content?: string
          course_id?: string
          created_at?: string
          id?: string
          mime_type?: string | null
          misconceptions?: string
          owner_id?: string
          page_url?: string | null
          related_codes?: string[]
          require_confirm?: boolean
          storage_path?: string | null
          title?: string
          triggers?: string[]
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "assets_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_actions: {
        Row: {
          course_id: string
          created_at: string
          id: string
          instruction: string
          ops: Json
          owner_id: string
          reply: string
          status: string
          undo: Json
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          instruction?: string
          ops?: Json
          owner_id?: string
          reply?: string
          status?: string
          undo?: Json
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          instruction?: string
          ops?: Json
          owner_id?: string
          reply?: string
          status?: string
          undo?: Json
        }
        Relationships: [
          {
            foreignKeyName: "assistant_actions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      class_sessions: {
        Row: {
          course_name: string
          ended_at: string | null
          id: string
          lesson_id: string | null
          lesson_name: string
          owner_id: string
          started_at: string
        }
        Insert: {
          course_name?: string
          ended_at?: string | null
          id?: string
          lesson_id?: string | null
          lesson_name?: string
          owner_id?: string
          started_at?: string
        }
        Update: {
          course_name?: string
          ended_at?: string | null
          id?: string
          lesson_id?: string | null
          lesson_name?: string
          owner_id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_sessions_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          created_at: string
          description: string
          id: string
          name: string
          owner_id: string
        }
        Insert: {
          created_at?: string
          description?: string
          id?: string
          name: string
          owner_id?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          name?: string
          owner_id?: string
        }
        Relationships: []
      }
      lessons: {
        Row: {
          id: string
          name: string
          owner_id: string
          position: number
          unit_id: string
        }
        Insert: {
          id?: string
          name: string
          owner_id?: string
          position?: number
          unit_id: string
        }
        Update: {
          id?: string
          name?: string
          owner_id?: string
          position?: number
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lessons_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          answer: string
          asset_id: string
          concept_code: string | null
          id: string
          options: string[]
          owner_id: string
          position: number
          text: string
        }
        Insert: {
          answer: string
          asset_id: string
          concept_code?: string | null
          id?: string
          options?: string[]
          owner_id?: string
          position?: number
          text: string
        }
        Update: {
          answer?: string
          asset_id?: string
          concept_code?: string | null
          id?: string
          options?: string[]
          owner_id?: string
          position?: number
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "questions_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      rubrics: {
        Row: {
          applies_to: string
          code: string
          course_id: string
          description: string
          feedback_correct: string
          feedback_wrong: string
          id: string
          owner_id: string
          pass_threshold: number
          score_correct: number
          score_wrong: number
          title: string
        }
        Insert: {
          applies_to: string
          code: string
          course_id: string
          description?: string
          feedback_correct?: string
          feedback_wrong?: string
          id?: string
          owner_id?: string
          pass_threshold?: number
          score_correct?: number
          score_wrong?: number
          title: string
        }
        Update: {
          applies_to?: string
          code?: string
          course_id?: string
          description?: string
          feedback_correct?: string
          feedback_wrong?: string
          id?: string
          owner_id?: string
          pass_threshold?: number
          score_correct?: number
          score_wrong?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "rubrics_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      session_events: {
        Row: {
          created_at: string
          id: string
          kind: string
          owner_id: string
          session_id: string
          text: string
          who: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          owner_id?: string
          session_id: string
          text?: string
          who?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          owner_id?: string
          session_id?: string
          text?: string
          who?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "class_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      steps: {
        Row: {
          asset_id: string | null
          id: string
          label: string
          lesson_id: string
          owner_id: string
          position: number
        }
        Insert: {
          asset_id?: string | null
          id?: string
          label: string
          lesson_id: string
          owner_id?: string
          position?: number
        }
        Update: {
          asset_id?: string | null
          id?: string
          label?: string
          lesson_id?: string
          owner_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "steps_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "steps_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          course_id: string
          id: string
          name: string
          owner_id: string
          position: number
        }
        Insert: {
          course_id: string
          id?: string
          name: string
          owner_id?: string
          position?: number
        }
        Update: {
          course_id?: string
          id?: string
          name?: string
          owner_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "units_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      vocabulary: {
        Row: {
          action: string
          course_id: string
          id: string
          intent: string
          keywords: string[]
          owner_id: string
          phrase: string
          position: number
        }
        Insert: {
          action?: string
          course_id: string
          id?: string
          intent: string
          keywords?: string[]
          owner_id?: string
          phrase: string
          position?: number
        }
        Update: {
          action?: string
          course_id?: string
          id?: string
          intent?: string
          keywords?: string[]
          owner_id?: string
          phrase?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "vocabulary_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _copy_course: {
        Args: { _name: string; _owner: string; _src: string }
        Returns: string
      }
      duplicate_course: { Args: { _src: string }; Returns: string }
      seed_demo_course: { Args: { _owner: string }; Returns: string }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
