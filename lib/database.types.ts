/**
 * Types de la base de données GOUNDO, alignés sur supabase/schema.sql.
 * Utilisés pour typer fortement le client Supabase (createClient<Database>).
 */
export type DenonciationType = 'textuelle' | 'vocale' | 'combinee';
export type DenonciationStatus = 'en cours' | 'traité avec succès' | 'rejeté';
export type GraviteLevel = 'faible' | 'moyenne' | 'haute' | 'critique';
export type ActualiteType = 'annonce' | 'campagne' | 'alerte';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          phone_number: string;
          full_name: string | null;
          avatar_url: string | null;
          push_token: string | null;
          locale: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          phone_number: string;
          full_name?: string | null;
          avatar_url?: string | null;
          push_token?: string | null;
          locale?: string;
        };
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>;
        Relationships: [];
      };
      denonciations: {
        Row: {
          id: string;
          user_id: string | null;
          tracking_number: string;
          type: DenonciationType;
          categorie: string | null;
          gravite: GraviteLevel;
          description: string | null;
          media_url: string | null;
          media_urls: string[];
          latitude: number | null;
          longitude: number | null;
          repere_local: string;
          status: DenonciationStatus;
          agent_assigne: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          tracking_number: string;
          type?: DenonciationType;
          categorie?: string | null;
          gravite?: GraviteLevel;
          description?: string | null;
          media_url?: string | null;
          media_urls?: string[];
          latitude?: number | null;
          longitude?: number | null;
          repere_local?: string;
          status?: DenonciationStatus;
          agent_assigne?: string | null;
        };
        Update: Partial<Database['public']['Tables']['denonciations']['Insert']>;
        Relationships: [];
      };
      denonciation_events: {
        Row: {
          id: string;
          denonciation_id: string;
          status: DenonciationStatus;
          message: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          denonciation_id: string;
          status: DenonciationStatus;
          message?: string | null;
        };
        Update: Partial<Database['public']['Tables']['denonciation_events']['Insert']>;
        Relationships: [];
      };
      actualites: {
        Row: {
          id: string;
          titre: string;
          contenu: string;
          type: ActualiteType;
          image_url: string | null;
          date_event: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          titre: string;
          contenu: string;
          type?: ActualiteType;
          image_url?: string | null;
          date_event?: string | null;
        };
        Update: Partial<Database['public']['Tables']['actualites']['Insert']>;
        Relationships: [];
      };
      categories: {
        Row: {
          id: string;
          label: string;
          emoji: string | null;
          color: string | null;
          ordre: number;
          active: boolean;
        };
        Insert: {
          id: string;
          label: string;
          emoji?: string | null;
          color?: string | null;
          ordre?: number;
          active?: boolean;
        };
        Update: Partial<Database['public']['Tables']['categories']['Insert']>;
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          titre: string;
          corps: string | null;
          data: Record<string, unknown>;
          lue: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          titre: string;
          corps?: string | null;
          data?: Record<string, unknown>;
          lue?: boolean;
        };
        Update: Partial<Database['public']['Tables']['notifications']['Insert']>;
        Relationships: [];
      };
      vehicules: {
        Row: {
          id: string;
          user_id: string;
          type_vehicule: string;
          marque: string;
          modele: string | null;
          numero_chassis: string | null;
          numero_immatriculation: string | null;
          numero_proprietaire: string | null;
          photo_url: string | null;
          photo_identite_url: string | null;
          qr_token: string | null;
          qr_payload: string | null;
          vole: boolean;
          date_vol: string | null;
          vol_tracking: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type_vehicule?: string;
          marque: string;
          modele?: string | null;
          numero_chassis?: string | null;
          numero_immatriculation?: string | null;
          numero_proprietaire?: string | null;
          photo_url?: string | null;
          photo_identite_url?: string | null;
          qr_token?: string | null;
          qr_payload?: string | null;
          vole?: boolean;
          date_vol?: string | null;
          vol_tracking?: string | null;
        };
        Update: Partial<Database['public']['Tables']['vehicules']['Insert']>;
        Relationships: [];
      };
      demandes_immatriculation: {
        Row: {
          id: string;
          user_id: string;
          type_engin: string;
          nom: string;
          prenom: string;
          telephone: string;
          adresse: string;
          type_piece_identite: string;
          numero_nina: string | null;
          numero_carte: string | null;
          numero_passeport: string | null;
          date_expiration_passeport: string | null;
          numero_permis: string | null;
          categorie_permis: string | null;
          date_expiration_permis: string | null;
          piece_identite_url: string | null;
          piece_identite_verso_url: string | null;
          certificat_residence_url: string | null;
          justificatif_propriete_url: string | null;
          dmc_url: string | null;
          montant: number;
          statut: string;
          statut_paiement: string;
          paiement_ref: string | null;
          paid_at: string | null;
          risk_score: number | null;
          risk_level: string | null;
          risk_flags: unknown;
          doc_hashes: unknown;
          extracted_data: unknown;
          analyzed_at: string | null;
          tracking: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type_engin?: string;
          nom: string;
          prenom: string;
          telephone: string;
          adresse: string;
          type_piece_identite?: string;
          numero_nina?: string | null;
          numero_carte?: string | null;
          numero_passeport?: string | null;
          date_expiration_passeport?: string | null;
          numero_permis?: string | null;
          categorie_permis?: string | null;
          date_expiration_permis?: string | null;
          piece_identite_url?: string | null;
          piece_identite_verso_url?: string | null;
          certificat_residence_url?: string | null;
          justificatif_propriete_url?: string | null;
          dmc_url?: string | null;
          montant?: number;
          statut?: string;
          statut_paiement?: string;
          paiement_ref?: string | null;
          paid_at?: string | null;
          tracking?: string | null;
        };
        Update: Partial<Database['public']['Tables']['demandes_immatriculation']['Insert']>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    CompositeTypes: Record<string, never>;
    Enums: {
      denonciation_type: DenonciationType;
      denonciation_status: DenonciationStatus;
      gravite_level: GraviteLevel;
      actualite_type: ActualiteType;
    };
  };
}
