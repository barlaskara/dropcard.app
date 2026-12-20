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
      air_note_comments: {
        Row: {
          air_note_id: string
          author_device_id: string | null
          author_user_id: string
          body: string
          created_at: string
          edited_at: string | null
          id: string
          status: string
        }
        Insert: {
          air_note_id: string
          author_device_id?: string | null
          author_user_id: string
          body: string
          created_at?: string
          edited_at?: string | null
          id?: string
          status?: string
        }
        Update: {
          air_note_id?: string
          author_device_id?: string | null
          author_user_id?: string
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "air_note_comments_air_note_id_fkey"
            columns: ["air_note_id"]
            isOneToOne: false
            referencedRelation: "air_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      air_note_votes: {
        Row: {
          air_note_id: string
          created_at: string
          user_id: string
          value: number
        }
        Insert: {
          air_note_id: string
          created_at?: string
          user_id: string
          value: number
        }
        Update: {
          air_note_id?: string
          created_at?: string
          user_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "air_note_votes_air_note_id_fkey"
            columns: ["air_note_id"]
            isOneToOne: false
            referencedRelation: "air_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      air_notes: {
        Row: {
          author_device_id: string | null
          author_user_id: string
          body: string
          comments_count: number
          created_at: string
          downvotes: number
          edited_at: string | null
          expires_at: string
          id: string
          lat: number
          lng: number
          place_label: string | null
          radius_m: number
          score: number
          status: string
          updated_at: string
          upvotes: number
          visibility: string
        }
        Insert: {
          author_device_id?: string | null
          author_user_id: string
          body: string
          comments_count?: number
          created_at?: string
          downvotes?: number
          edited_at?: string | null
          expires_at: string
          id?: string
          lat: number
          lng: number
          place_label?: string | null
          radius_m?: number
          score?: number
          status?: string
          updated_at?: string
          upvotes?: number
          visibility?: string
        }
        Update: {
          author_device_id?: string | null
          author_user_id?: string
          body?: string
          comments_count?: number
          created_at?: string
          downvotes?: number
          edited_at?: string | null
          expires_at?: string
          id?: string
          lat?: number
          lng?: number
          place_label?: string | null
          radius_m?: number
          score?: number
          status?: string
          updated_at?: string
          upvotes?: number
          visibility?: string
        }
        Relationships: []
      }
      chats: {
        Row: {
          anon_token_a: string | null
          anon_token_b: string | null
          archived_a_at: string | null
          archived_b_at: string | null
          bound_at: string | null
          created_at: string
          device_a: string | null
          device_b: string | null
          expires_at: string | null
          frozen_at: string | null
          frozen_reason: string | null
          id: string
          keep_a: boolean
          keep_b: boolean
          kind: string
          last_activity_at: string
          left_a_at: string | null
          left_b_at: string | null
          participant_a_id: string | null
          participant_b_id: string | null
          qr_code_id: string | null
          title_a: string | null
          title_b: string | null
          unarchived_a_at: string | null
          unarchived_b_at: string | null
        }
        Insert: {
          anon_token_a?: string | null
          anon_token_b?: string | null
          archived_a_at?: string | null
          archived_b_at?: string | null
          bound_at?: string | null
          created_at?: string
          device_a?: string | null
          device_b?: string | null
          expires_at?: string | null
          frozen_at?: string | null
          frozen_reason?: string | null
          id?: string
          keep_a?: boolean
          keep_b?: boolean
          kind?: string
          last_activity_at?: string
          left_a_at?: string | null
          left_b_at?: string | null
          participant_a_id?: string | null
          participant_b_id?: string | null
          qr_code_id?: string | null
          title_a?: string | null
          title_b?: string | null
          unarchived_a_at?: string | null
          unarchived_b_at?: string | null
        }
        Update: {
          anon_token_a?: string | null
          anon_token_b?: string | null
          archived_a_at?: string | null
          archived_b_at?: string | null
          bound_at?: string | null
          created_at?: string
          device_a?: string | null
          device_b?: string | null
          expires_at?: string | null
          frozen_at?: string | null
          frozen_reason?: string | null
          id?: string
          keep_a?: boolean
          keep_b?: boolean
          kind?: string
          last_activity_at?: string
          left_a_at?: string | null
          left_b_at?: string | null
          participant_a_id?: string | null
          participant_b_id?: string | null
          qr_code_id?: string | null
          title_a?: string | null
          title_b?: string | null
          unarchived_a_at?: string | null
          unarchived_b_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chats_device_a_fkey"
            columns: ["device_a"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chats_device_b_fkey"
            columns: ["device_b"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chats_qr_code_id_fkey"
            columns: ["qr_code_id"]
            isOneToOne: false
            referencedRelation: "qr_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_requests: {
        Row: {
          chat_id: string | null
          created_at: string
          from_device: string
          from_user: string | null
          id: string
          status: string
          to_device: string
          to_user: string | null
          updated_at: string
        }
        Insert: {
          chat_id?: string | null
          created_at?: string
          from_device: string
          from_user?: string | null
          id?: string
          status?: string
          to_device: string
          to_user?: string | null
          updated_at?: string
        }
        Update: {
          chat_id?: string | null
          created_at?: string
          from_device?: string
          from_user?: string | null
          id?: string
          status?: string
          to_device?: string
          to_user?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_requests_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_requests_from_device_fkey"
            columns: ["from_device"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_requests_to_device_fkey"
            columns: ["to_device"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      device_challenges: {
        Row: {
          created_at: string
          device_id: string
          expires_at: string
          nonce: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          device_id: string
          expires_at?: string
          nonce: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          device_id?: string
          expires_at?: string
          nonce?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "device_challenges_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          created_at: string
          id: string
          label: string | null
          last_seen_at: string
          legacy_anon_token: string | null
          platform: string | null
          public_key_jwk: Json
          revoked_at: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          label?: string | null
          last_seen_at?: string
          legacy_anon_token?: string | null
          platform?: string | null
          public_key_jwk: Json
          revoked_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          label?: string | null
          last_seen_at?: string
          legacy_anon_token?: string | null
          platform?: string | null
          public_key_jwk?: Json
          revoked_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      messages: {
        Row: {
          body: string
          chat_id: string
          created_at: string
          id: string
          sender_slot: string
        }
        Insert: {
          body: string
          chat_id: string
          created_at?: string
          id?: string
          sender_slot: string
        }
        Update: {
          body?: string
          chat_id?: string
          created_at?: string
          id?: string
          sender_slot?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
        ]
      }
      pairing_codes: {
        Row: {
          claimed_at: string | null
          claimed_by_device: string | null
          code: string
          created_at: string
          expires_at: string
          source_device: string
        }
        Insert: {
          claimed_at?: string | null
          claimed_by_device?: string | null
          code: string
          created_at?: string
          expires_at?: string
          source_device: string
        }
        Update: {
          claimed_at?: string | null
          claimed_by_device?: string | null
          code?: string
          created_at?: string
          expires_at?: string
          source_device?: string
        }
        Relationships: [
          {
            foreignKeyName: "pairing_codes_claimed_by_device_fkey"
            columns: ["claimed_by_device"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pairing_codes_source_device_fkey"
            columns: ["source_device"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          age: number | null
          avatar_mode: string
          bio: string | null
          cartoon_url: string | null
          created_at: string
          first_name: string | null
          gender: string | null
          id: string
          interests: string[]
          photo_url: string | null
        }
        Insert: {
          age?: number | null
          avatar_mode?: string
          bio?: string | null
          cartoon_url?: string | null
          created_at?: string
          first_name?: string | null
          gender?: string | null
          id: string
          interests?: string[]
          photo_url?: string | null
        }
        Update: {
          age?: number | null
          avatar_mode?: string
          bio?: string | null
          cartoon_url?: string | null
          created_at?: string
          first_name?: string | null
          gender?: string | null
          id?: string
          interests?: string[]
          photo_url?: string | null
        }
        Relationships: []
      }
      qr_codes: {
        Row: {
          claim_limit: number
          claims_used: number
          created_at: string
          doodle_hex: string | null
          doodle_variants_hex: string[]
          expires_at: string
          id: string
          kind: string
          label: string | null
          lat: number | null
          lng: number | null
          location_label: string | null
          locked: boolean
          message: string
          owner_anon_token: string | null
          owner_device_id: string | null
          owner_id: string | null
          radius_m: number | null
          short_id: string
        }
        Insert: {
          claim_limit?: number
          claims_used?: number
          created_at?: string
          doodle_hex?: string | null
          doodle_variants_hex?: string[]
          expires_at?: string
          id?: string
          kind?: string
          label?: string | null
          lat?: number | null
          lng?: number | null
          location_label?: string | null
          locked?: boolean
          message: string
          owner_anon_token?: string | null
          owner_device_id?: string | null
          owner_id?: string | null
          radius_m?: number | null
          short_id: string
        }
        Update: {
          claim_limit?: number
          claims_used?: number
          created_at?: string
          doodle_hex?: string | null
          doodle_variants_hex?: string[]
          expires_at?: string
          id?: string
          kind?: string
          label?: string | null
          lat?: number | null
          lng?: number | null
          location_label?: string | null
          locked?: boolean
          message?: string
          owner_anon_token?: string | null
          owner_device_id?: string | null
          owner_id?: string | null
          radius_m?: number | null
          short_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qr_codes_owner_device_id_fkey"
            columns: ["owner_device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          device_id: string | null
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          auth: string
          created_at?: string
          device_id?: string | null
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          auth?: string
          created_at?: string
          device_id?: string | null
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      offer_redemptions: {
        Row: {
          context_key: string
          created_at: string
          id: string
          offer_id: string
          redeemed_by_device: string | null
          redeemed_by_user: string | null
          space_id: string
        }
        Insert: {
          context_key: string
          created_at?: string
          id?: string
          offer_id: string
          redeemed_by_device?: string | null
          redeemed_by_user?: string | null
          space_id: string
        }
        Update: {
          context_key?: string
          created_at?: string
          id?: string
          offer_id?: string
          redeemed_by_device?: string | null
          redeemed_by_user?: string | null
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "offer_redemptions_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "space_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_redemptions_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      pool_checkins: {
        Row: {
          device_id: string | null
          expires_at: string | null
          joined_at: string
          last_seen_at: string
          paused_at: string | null
          space_id: string
          user_id: string | null
          verified_qr_at: string | null
          visitor_key: string
        }
        Insert: {
          device_id?: string | null
          expires_at?: string | null
          joined_at?: string
          last_seen_at?: string
          paused_at?: string | null
          space_id: string
          user_id?: string | null
          verified_qr_at?: string | null
          visitor_key: string
        }
        Update: {
          device_id?: string | null
          expires_at?: string | null
          joined_at?: string
          last_seen_at?: string
          paused_at?: string | null
          space_id?: string
          user_id?: string | null
          verified_qr_at?: string | null
          visitor_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "pool_checkins_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_member_mutes: {
        Row: {
          created_at: string
          expires_at: string | null
          moderator_id: string | null
          moderator_type: string
          reason: string | null
          space_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string | null
          moderator_id?: string | null
          moderator_type?: string
          reason?: string | null
          space_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          moderator_id?: string | null
          moderator_type?: string
          reason?: string | null
          space_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_member_mutes_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_offers: {
        Row: {
          active: boolean
          code: string
          created_at: string
          discount_label: string
          expires_at: string | null
          id: string
          max_redemptions: number | null
          redemptions_count: number
          space_id: string
          terms: string
          title: string
          trigger_type: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          discount_label: string
          expires_at?: string | null
          id?: string
          max_redemptions?: number | null
          redemptions_count?: number
          space_id: string
          terms?: string
          title: string
          trigger_type?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          discount_label?: string
          expires_at?: string | null
          id?: string
          max_redemptions?: number | null
          redemptions_count?: number
          space_id?: string
          terms?: string
          title?: string
          trigger_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_offers_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_post_comments: {
        Row: {
          author_device_id: string | null
          author_user_id: string
          body: string
          created_at: string
          edited_at: string | null
          id: string
          post_id: string
          space_id: string
          status: string
        }
        Insert: {
          author_device_id?: string | null
          author_user_id: string
          body: string
          created_at?: string
          edited_at?: string | null
          id?: string
          post_id: string
          space_id: string
          status?: string
        }
        Update: {
          author_device_id?: string | null
          author_user_id?: string
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          post_id?: string
          space_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "space_post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "space_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "space_post_comments_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      space_post_votes: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
          value: number
        }
        Insert: {
          created_at?: string
          post_id: string
          user_id: string
          value: number
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "space_post_votes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "space_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      space_posts: {
        Row: {
          author_device_id: string | null
          author_user_id: string
          body: string
          comments_count: number
          created_at: string
          downvotes: number
          edited_at: string | null
          expires_at: string
          id: string
          lat: number | null
          lng: number | null
          location_label: string | null
          pinned: boolean
          score: number
          space_id: string
          status: string
          updated_at: string
          upvotes: number
        }
        Insert: {
          author_device_id?: string | null
          author_user_id: string
          body: string
          comments_count?: number
          created_at?: string
          downvotes?: number
          edited_at?: string | null
          expires_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          location_label?: string | null
          pinned?: boolean
          score?: number
          space_id: string
          status?: string
          updated_at?: string
          upvotes?: number
        }
        Update: {
          author_device_id?: string | null
          author_user_id?: string
          body?: string
          comments_count?: number
          created_at?: string
          downvotes?: number
          edited_at?: string | null
          expires_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          location_label?: string | null
          pinned?: boolean
          score?: number
          space_id?: string
          status?: string
          updated_at?: string
          upvotes?: number
        }
        Relationships: [
          {
            foreignKeyName: "space_posts_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      host_organizations: {
        Row: {
          address_line: string | null
          business_name: string
          business_type: string
          city: string | null
          contact_phone: string | null
          country: string
          created_at: string
          erp_external_ref: string | null
          id: string
          owner_host_user_id: string
          plan_tier: string
          pos_provider: string | null
          subscription_status: string
          tax_or_reg_id: string | null
          updated_at: string
          verification_note: string | null
          verification_status: string
          verified_at: string | null
          verified_by_email: string | null
          website_url: string | null
        }
        Insert: {
          address_line?: string | null
          business_name: string
          business_type?: string
          city?: string | null
          contact_phone?: string | null
          country?: string
          created_at?: string
          erp_external_ref?: string | null
          id?: string
          owner_host_user_id: string
          plan_tier?: string
          pos_provider?: string | null
          subscription_status?: string
          tax_or_reg_id?: string | null
          updated_at?: string
          verification_note?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by_email?: string | null
          website_url?: string | null
        }
        Update: {
          address_line?: string | null
          business_name?: string
          business_type?: string
          city?: string | null
          contact_phone?: string | null
          country?: string
          created_at?: string
          erp_external_ref?: string | null
          id?: string
          owner_host_user_id?: string
          plan_tier?: string
          pos_provider?: string | null
          subscription_status?: string
          tax_or_reg_id?: string | null
          updated_at?: string
          verification_note?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by_email?: string | null
          website_url?: string | null
        }
        Relationships: []
      }
      spaces: {
        Row: {
          active: boolean
          category: string
          checkin_ttl_minutes: number
          created_at: string
          description: string | null
          discoverable_on_map: boolean
          ends_at: string | null
          feed_paused: boolean
          host_device_id: string | null
          host_id: string | null
          host_org_id: string | null
          host_portal_user_id: string | null
          id: string
          last_cleared_at: string | null
          lat: number | null
          lng: number | null
          name: string
          radius_m: number
          require_preapproval: boolean
          short_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          category?: string
          checkin_ttl_minutes?: number
          created_at?: string
          description?: string | null
          discoverable_on_map?: boolean
          ends_at?: string | null
          feed_paused?: boolean
          host_device_id?: string | null
          host_id?: string | null
          host_org_id?: string | null
          host_portal_user_id?: string | null
          id?: string
          last_cleared_at?: string | null
          lat?: number | null
          lng?: number | null
          name: string
          radius_m?: number
          require_preapproval?: boolean
          short_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: string
          checkin_ttl_minutes?: number
          created_at?: string
          description?: string | null
          discoverable_on_map?: boolean
          ends_at?: string | null
          feed_paused?: boolean
          host_device_id?: string | null
          host_id?: string | null
          host_org_id?: string | null
          host_portal_user_id?: string | null
          id?: string
          last_cleared_at?: string | null
          lat?: number | null
          lng?: number | null
          name?: string
          radius_m?: number
          require_preapproval?: boolean
          short_id?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cleanup_expired_anonymous_devices: {
        Args: {
          p_candidate_anon_tokens?: string[]
          p_candidate_device_ids?: string[]
          p_include_idle?: boolean
          p_idle_days?: number
        }
        Returns: number
      }
      haversine_m: {
        Args: { lat1: number; lat2: number; lon1: number; lon2: number }
        Returns: number
      }
      increment_qr_claims_atomic: {
        Args: { p_note_id: string }
        Returns: number | null
      }
      list_chat_summaries: {
        Args: { p_chat_ids: string[]; p_incoming_limit?: number }
        Returns: {
          chat_id: string
          message_count: number
          last_body: string | null
          last_at: string | null
          last_sender_slot: string | null
          slot_a_ats: string[]
          slot_b_ats: string[]
        }[]
      }
      migrate_devices_into_target_atomic: {
        Args: {
          p_user_id: string
          p_target_device_id: string
          p_source_device_ids: string[]
          p_merged_label?: string | null
        }
        Returns: number
      }
      purge_expired_data: {
        Args: {
          p_pending_note_delete_days?: number
          p_anon_inactivity_delete_days?: number
        }
        Returns: Json
      }
      purge_stale_chats: { Args: never; Returns: undefined }
      redeem_space_offer_atomic: {
        Args: {
          p_offer_id: string
          p_space_id: string
          p_context_key: string
          p_device_id: string | null
          p_user_id: string
        }
        Returns: {
          already_redeemed: boolean
          redemptions: number
        }[]
      }
      toggle_chat_keep_atomic: {
        Args: {
          p_chat_id: string
          p_slot: string
          p_keep: boolean
          p_now?: string
        }
        Returns: {
          keep_a: boolean
          keep_b: boolean
          kind: string
        }[]
      }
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
