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
      categories: {
        Row: {
          created_at: string
          id: string
          is_default: boolean
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
        }
        Relationships: []
      }
      chat_groups: {
        Row: {
          avatar_url: string | null
          created_at: string
          id: string
          name: string
          owner_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          id?: string
          name: string
          owner_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_groups_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      friendships: {
        Row: {
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          status: Database["public"]["Enums"]["friendship_status"]
        }
        Insert: {
          addressee_id: string
          created_at?: string
          id?: string
          requester_id: string
          status?: Database["public"]["Enums"]["friendship_status"]
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: string
          requester_id?: string
          status?: Database["public"]["Enums"]["friendship_status"]
        }
        Relationships: [
          {
            foreignKeyName: "friendships_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_invites: {
        Row: {
          created_at: string
          group_id: string
          id: string
          invited_by: string
          invited_user: string
          status: Database["public"]["Enums"]["group_invite_status"]
        }
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          invited_by: string
          invited_user: string
          status?: Database["public"]["Enums"]["group_invite_status"]
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          invited_by?: string
          invited_user?: string
          status?: Database["public"]["Enums"]["group_invite_status"]
        }
        Relationships: [
          {
            foreignKeyName: "group_invites_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "chat_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_invites_invited_user_fkey"
            columns: ["invited_user"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          group_id: string
          joined_at: string
          muted: boolean
          role: string
          user_id: string
        }
        Insert: {
          group_id: string
          joined_at?: string
          muted?: boolean
          role?: string
          user_id: string
        }
        Update: {
          group_id?: string
          joined_at?: string
          muted?: boolean
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "chat_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory: {
        Row: {
          created_at: string
          expires_at: string | null
          id: string
          product_id: string
          quantity: number
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string | null
          id?: string
          product_id: string
          quantity: number
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          id?: string
          product_id?: string
          quantity?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string | null
          created_at: string
          group_id: string | null
          id: string
          image_url: string | null
          recipient_id: string | null
          sender_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          image_url?: string | null
          recipient_id?: string | null
          sender_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          image_url?: string | null
          recipient_id?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "chat_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string | null
          created_at: string
          description: string | null
          expiry_days: number | null
          id: string
          image_size: string
          image_url: string | null
          name: string
          price: number
          stock: number | null
          stock_enabled: boolean
          updated_at: string
        }
        Insert: {
          category_id?: string | null
          created_at?: string
          description?: string | null
          expiry_days?: number | null
          id?: string
          image_size?: string
          image_url?: string | null
          name: string
          price?: number
          stock?: number | null
          stock_enabled?: boolean
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          created_at?: string
          description?: string | null
          expiry_days?: number | null
          id?: string
          image_size?: string
          image_url?: string | null
          name?: string
          price?: number
          stock?: number | null
          stock_enabled?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"]
          avatar_url: string | null
          bloxlink_verified_at: string | null
          created_at: string
          credits: number
          discord_id: string | null
          discord_username: string | null
          display_name: string | null
          id: string
          password_hash: string | null
          roblox_bank: string | null
          roblox_username: string | null
          theme: string
          updated_at: string
          username: string
        }
        Insert: {
          account_type?: Database["public"]["Enums"]["account_type"]
          avatar_url?: string | null
          bloxlink_verified_at?: string | null
          created_at?: string
          credits?: number
          discord_id?: string | null
          discord_username?: string | null
          display_name?: string | null
          id?: string
          password_hash?: string | null
          roblox_bank?: string | null
          roblox_username?: string | null
          theme?: string
          updated_at?: string
          username: string
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"]
          avatar_url?: string | null
          bloxlink_verified_at?: string | null
          created_at?: string
          credits?: number
          discord_id?: string | null
          discord_username?: string | null
          display_name?: string | null
          id?: string
          password_hash?: string | null
          roblox_bank?: string | null
          roblox_username?: string | null
          theme?: string
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      salaries: {
        Row: {
          active: boolean
          amount: number
          created_at: string
          id: string
          interval_days: number
          next_payout_at: string
          user_id: string
        }
        Insert: {
          active?: boolean
          amount: number
          created_at?: string
          id?: string
          interval_days: number
          next_payout_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          amount?: number
          created_at?: string
          id?: string
          interval_days?: number
          next_payout_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salaries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      site_settings: {
        Row: {
          bloxlink_guild_id: string | null
          id: number
          logo_url: string | null
          site_name: string
          updated_at: string
        }
        Insert: {
          bloxlink_guild_id?: string | null
          id?: number
          logo_url?: string | null
          site_name?: string
          updated_at?: string
        }
        Update: {
          bloxlink_guild_id?: string | null
          id?: number
          logo_url?: string | null
          site_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      tax_charges: {
        Row: {
          amount: number
          due_at: string
          id: string
          issued_at: string
          paid_at: string | null
          status: Database["public"]["Enums"]["tax_charge_status"]
          tax_id: string
          user_id: string
        }
        Insert: {
          amount: number
          due_at: string
          id?: string
          issued_at?: string
          paid_at?: string | null
          status?: Database["public"]["Enums"]["tax_charge_status"]
          tax_id: string
          user_id: string
        }
        Update: {
          amount?: number
          due_at?: string
          id?: string
          issued_at?: string
          paid_at?: string | null
          status?: Database["public"]["Enums"]["tax_charge_status"]
          tax_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tax_charges_tax_id_fkey"
            columns: ["tax_id"]
            isOneToOne: false
            referencedRelation: "tax_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_charges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_definitions: {
        Row: {
          active: boolean
          amount: number
          created_at: string
          created_by: string
          description: string | null
          due_days: number
          id: string
          image_url: string | null
          interval_days: number
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          amount: number
          created_at?: string
          created_by: string
          description?: string | null
          due_days: number
          id?: string
          image_url?: string | null
          interval_days: number
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          created_at?: string
          created_by?: string
          description?: string | null
          due_days?: number
          id?: string
          image_url?: string | null
          interval_days?: number
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tax_definitions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_targets: {
        Row: {
          group_id: string | null
          id: string
          tax_id: string
          user_id: string | null
        }
        Insert: {
          group_id?: string | null
          id?: string
          tax_id: string
          user_id?: string | null
        }
        Update: {
          group_id?: string | null
          id?: string
          tax_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tax_targets_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "user_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_targets_tax_id_fkey"
            columns: ["tax_id"]
            isOneToOne: false
            referencedRelation: "tax_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_targets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trade_offers: {
        Row: {
          amount: number | null
          created_at: string
          expires_at: string | null
          id: string
          inventory_id: string | null
          kind: string
          product_id: string | null
          quantity: number | null
          trade_id: string
          user_id: string
        }
        Insert: {
          amount?: number | null
          created_at?: string
          expires_at?: string | null
          id?: string
          inventory_id?: string | null
          kind: string
          product_id?: string | null
          quantity?: number | null
          trade_id: string
          user_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          expires_at?: string | null
          id?: string
          inventory_id?: string | null
          kind?: string
          product_id?: string | null
          quantity?: number | null
          trade_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trade_offers_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_offers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_offers_trade_id_fkey"
            columns: ["trade_id"]
            isOneToOne: false
            referencedRelation: "trades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_offers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trades: {
        Row: {
          cancelled_by: string | null
          completed_at: string | null
          created_at: string
          id: string
          initiator_accepted: boolean
          initiator_id: string
          locked_at: string | null
          note: string | null
          partner_accepted: boolean
          partner_id: string
          status: Database["public"]["Enums"]["trade_status"]
          updated_at: string
        }
        Insert: {
          cancelled_by?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          initiator_accepted?: boolean
          initiator_id: string
          locked_at?: string | null
          note?: string | null
          partner_accepted?: boolean
          partner_id: string
          status?: Database["public"]["Enums"]["trade_status"]
          updated_at?: string
        }
        Update: {
          cancelled_by?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          initiator_accepted?: boolean
          initiator_id?: string
          locked_at?: string | null
          note?: string | null
          partner_accepted?: boolean
          partner_id?: string
          status?: Database["public"]["Enums"]["trade_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trades_initiator_id_fkey"
            columns: ["initiator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trades_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          amount: number | null
          created_at: string
          expires_at: string | null
          from_user: string | null
          id: string
          kind: Database["public"]["Enums"]["tx_kind"]
          note: string | null
          offer: Json | null
          product_id: string | null
          quantity: number | null
          request: Json | null
          status: Database["public"]["Enums"]["tx_status"]
          to_user: string | null
        }
        Insert: {
          amount?: number | null
          created_at?: string
          expires_at?: string | null
          from_user?: string | null
          id?: string
          kind: Database["public"]["Enums"]["tx_kind"]
          note?: string | null
          offer?: Json | null
          product_id?: string | null
          quantity?: number | null
          request?: Json | null
          status?: Database["public"]["Enums"]["tx_status"]
          to_user?: string | null
        }
        Update: {
          amount?: number | null
          created_at?: string
          expires_at?: string | null
          from_user?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["tx_kind"]
          note?: string | null
          offer?: Json | null
          product_id?: string | null
          quantity?: number | null
          request?: Json | null
          status?: Database["public"]["Enums"]["tx_status"]
          to_user?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_from_user_fkey"
            columns: ["from_user"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_to_user_fkey"
            columns: ["to_user"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_group_members: {
        Row: {
          group_id: string
          user_id: string
        }
        Insert: {
          group_id: string
          user_id: string
        }
        Update: {
          group_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "user_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_groups: {
        Row: {
          allowed_category_ids: string[]
          can_buy: boolean
          can_chat: boolean
          created_at: string
          id: string
          manage_category_ids: string[]
          name: string
        }
        Insert: {
          allowed_category_ids?: string[]
          can_buy?: boolean
          can_chat?: boolean
          created_at?: string
          id?: string
          manage_category_ids?: string[]
          name: string
        }
        Update: {
          allowed_category_ids?: string[]
          can_buy?: boolean
          can_chat?: boolean
          created_at?: string
          id?: string
          manage_category_ids?: string[]
          name?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      adjust_inventory: {
        Args: { _delta: number; _product: string; _user: string }
        Returns: undefined
      }
      admin_create_profile:
        | {
            Args: {
              _account_type?: Database["public"]["Enums"]["account_type"]
              _credits?: number
              _password: string
              _roblox_username?: string
              _username: string
            }
            Returns: string
          }
        | {
            Args: {
              _account_type?: Database["public"]["Enums"]["account_type"]
              _credits?: number
              _password: string
              _roblox_bank?: string
              _roblox_username?: string
              _username: string
            }
            Returns: string
          }
      admin_set_password: {
        Args: { _new_password: string; _user_id: string }
        Returns: undefined
      }
      allowed_categories_for: { Args: { _user_id: string }; Returns: string[] }
      create_profile: {
        Args: { _password: string; _username: string }
        Returns: string
      }
      create_profile_from_discord: {
        Args: {
          _discord_id: string
          _discord_username: string
          _roblox_username: string
        }
        Returns: string
      }
      execute_trade: {
        Args: { _trade_id: string }
        Returns: {
          cancelled_by: string | null
          completed_at: string | null
          created_at: string
          id: string
          initiator_accepted: boolean
          initiator_id: string
          locked_at: string | null
          note: string | null
          partner_accepted: boolean
          partner_id: string
          status: Database["public"]["Enums"]["trade_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "trades"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      expire_old_stacks: { Args: never; Returns: number }
      find_profile_by_discord: {
        Args: { _discord_id: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      manage_categories_for: { Args: { _user_id: string }; Returns: string[] }
      pay_tax_charge: {
        Args: { _charge_id: string; _user_id: string }
        Returns: {
          amount: number
          due_at: string
          id: string
          issued_at: string
          paid_at: string | null
          status: Database["public"]["Enums"]["tax_charge_status"]
          tax_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tax_charges"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      process_due_salaries: { Args: never; Returns: number }
      process_tax_cycles: { Args: never; Returns: number }
      purchase_product: {
        Args: { _product_id: string; _quantity: number; _user_id: string }
        Returns: {
          created_at: string
          expires_at: string | null
          id: string
          product_id: string
          quantity: number
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "inventory"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reverify_bloxlink: {
        Args: {
          _discord_id: string
          _discord_username: string
          _roblox_username: string
          _user_id: string
        }
        Returns: undefined
      }
      tax_target_users: { Args: { _tax_id: string }; Returns: string[] }
      transfer_item: {
        Args: {
          _inventory_id: string
          _note?: string
          _quantity: number
          _to: string
        }
        Returns: {
          amount: number | null
          created_at: string
          expires_at: string | null
          from_user: string | null
          id: string
          kind: Database["public"]["Enums"]["tx_kind"]
          note: string | null
          offer: Json | null
          product_id: string | null
          quantity: number | null
          request: Json | null
          status: Database["public"]["Enums"]["tx_status"]
          to_user: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      transfer_money: {
        Args: { _amount: number; _from: string; _note?: string; _to: string }
        Returns: {
          amount: number | null
          created_at: string
          expires_at: string | null
          from_user: string | null
          id: string
          kind: Database["public"]["Enums"]["tx_kind"]
          note: string | null
          offer: Json | null
          product_id: string | null
          quantity: number | null
          request: Json | null
          status: Database["public"]["Enums"]["tx_status"]
          to_user: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      verify_login: {
        Args: { _password: string; _username: string }
        Returns: string
      }
    }
    Enums: {
      account_type: "personal" | "corporate"
      app_role: "admin" | "user"
      friendship_status: "pending" | "accepted" | "declined" | "blocked"
      group_invite_status: "pending" | "accepted" | "declined"
      tax_charge_status: "pending" | "paid" | "overdue"
      trade_status:
        | "pending"
        | "accepted"
        | "declined"
        | "cancelled"
        | "locked"
        | "completed"
        | "expired"
      tx_kind: "money" | "item" | "trade_request"
      tx_status: "pending" | "accepted" | "declined" | "completed" | "cancelled"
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
    Enums: {
      account_type: ["personal", "corporate"],
      app_role: ["admin", "user"],
      friendship_status: ["pending", "accepted", "declined", "blocked"],
      group_invite_status: ["pending", "accepted", "declined"],
      tax_charge_status: ["pending", "paid", "overdue"],
      trade_status: [
        "pending",
        "accepted",
        "declined",
        "cancelled",
        "locked",
        "completed",
        "expired",
      ],
      tx_kind: ["money", "item", "trade_request"],
      tx_status: ["pending", "accepted", "declined", "completed", "cancelled"],
    },
  },
} as const
