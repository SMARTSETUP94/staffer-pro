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
      absences: {
        Row: {
          created_at: string
          created_by: string | null
          date_debut: string
          date_fin: string
          demi_journee: Database["public"]["Enums"]["demi_journee_type"] | null
          employe_id: string
          id: string
          motif: string | null
          type: Database["public"]["Enums"]["absence_type"]
          updated_at: string
          valide: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date_debut: string
          date_fin: string
          demi_journee?: Database["public"]["Enums"]["demi_journee_type"] | null
          employe_id: string
          id?: string
          motif?: string | null
          type?: Database["public"]["Enums"]["absence_type"]
          updated_at?: string
          valide?: boolean
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_debut?: string
          date_fin?: string
          demi_journee?: Database["public"]["Enums"]["demi_journee_type"] | null
          employe_id?: string
          id?: string
          motif?: string | null
          type?: Database["public"]["Enums"]["absence_type"]
          updated_at?: string
          valide?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "absences_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "absences_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      absences_reserve: {
        Row: {
          absence_id: string
          maj_le: string
          motif: string | null
          type: Database["public"]["Enums"]["absence_type"]
        }
        ComputedFields: never
        Insert: {
          absence_id: string
          maj_le?: string
          motif?: string | null
          type: Database["public"]["Enums"]["absence_type"]
        }
        Update: {
          absence_id?: string
          maj_le?: string
          motif?: string | null
          type?: Database["public"]["Enums"]["absence_type"]
        }
        Relationships: [
          {
            foreignKeyName: "absences_reserve_absence_id_fkey"
            columns: ["absence_id"]
            isOneToOne: true
            referencedRelation: "absences"
            referencedColumns: ["id"]
          },
        ]
      }
      adresses_favorites: {
        Row: {
          adresse_complete: string
          created_at: string
          id: string
          latitude: number | null
          longitude: number | null
          nom: string
          type: Database["public"]["Enums"]["adresse_favorite_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adresse_complete: string
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          nom: string
          type?: Database["public"]["Enums"]["adresse_favorite_type"]
          updated_at?: string
        }
        Update: {
          adresse_complete?: string
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          nom?: string
          type?: Database["public"]["Enums"]["adresse_favorite_type"]
          updated_at?: string
        }
        Relationships: []
      }
      affaire_alertes_optin: {
        Row: {
          active: boolean
          affaire_id: string
          alerte_code: string
          created_at: string
          created_by: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          affaire_id: string
          alerte_code: string
          created_at?: string
          created_by?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          affaire_id?: string
          alerte_code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affaire_alertes_optin_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_alertes_optin_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "affaire_alertes_optin_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      affaire_besoins_logistiques: {
        Row: {
          affaire_id: string
          article: string
          commande_le: string | null
          created_at: string
          date_limite_atelier: string | null
          fournisseur: string | null
          id: string
          note: string | null
          origine: string
          proposition_id: string | null
          quantite: string | null
          statut: Database["public"]["Enums"]["besoin_statut"]
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          article: string
          commande_le?: string | null
          created_at?: string
          date_limite_atelier?: string | null
          fournisseur?: string | null
          id?: string
          note?: string | null
          origine?: string
          proposition_id?: string | null
          quantite?: string | null
          statut?: Database["public"]["Enums"]["besoin_statut"]
        }
        Update: {
          affaire_id?: string
          article?: string
          commande_le?: string | null
          created_at?: string
          date_limite_atelier?: string | null
          fournisseur?: string | null
          id?: string
          note?: string | null
          origine?: string
          proposition_id?: string | null
          quantite?: string | null
          statut?: Database["public"]["Enums"]["besoin_statut"]
        }
        Relationships: [
          {
            foreignKeyName: "affaire_besoins_logistiques_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_besoins_logistiques_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "affaire_besoins_logistiques_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      affaire_bons_commande: {
        Row: {
          affaire_id: string
          annule_le: string | null
          annule_par: string | null
          created_at: string
          created_by: string
          date_reception: string
          devis_id: string | null
          document_id: string | null
          id: string
          mentions_facture: string | null
          motif_annulation: string | null
          note: string | null
          numero: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          annule_le?: string | null
          annule_par?: string | null
          created_at?: string
          created_by: string
          date_reception: string
          devis_id?: string | null
          document_id?: string | null
          id?: string
          mentions_facture?: string | null
          motif_annulation?: string | null
          note?: string | null
          numero: string
        }
        Update: {
          affaire_id?: string
          annule_le?: string | null
          annule_par?: string | null
          created_at?: string
          created_by?: string
          date_reception?: string
          devis_id?: string | null
          document_id?: string | null
          id?: string
          mentions_facture?: string | null
          motif_annulation?: string | null
          note?: string | null
          numero?: string
        }
        Relationships: [
          {
            foreignKeyName: "affaire_bons_commande_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_bons_commande_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "affaire_bons_commande_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_bons_commande_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_bons_commande_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "affaire_bons_commande_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      affaire_budgets_client: {
        Row: {
          affaire_id: string
          annonce_le: string | null
          montant_ht: number
          source: string | null
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          annonce_le?: string | null
          montant_ht: number
          source?: string | null
          updated_at?: string
          updated_by: string
        }
        Update: {
          affaire_id?: string
          annonce_le?: string | null
          montant_ht?: number
          source?: string | null
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "affaire_budgets_client_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_budgets_client_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "affaire_budgets_client_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      affaire_commentaires: {
        Row: {
          affaire_id: string
          attachments: NonNullable<Json>
          author_id: string
          body: string
          created_at: string
          id: string
          mentions: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          attachments?: NonNullable<Json>
          author_id: string
          body: string
          created_at?: string
          id?: string
          mentions?: string[]
          updated_at?: string
        }
        Update: {
          affaire_id?: string
          attachments?: NonNullable<Json>
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          mentions?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      affaire_documents: {
        Row: {
          affaire_id: string
          categorie: string | null
          categorie_source: string | null
          deleted_at: string | null
          deleted_by: string | null
          derive_type: string | null
          description: string | null
          document_parent_id: string | null
          empreinte_sha256: string | null
          extraction: Json | null
          fabrication_objet_id: string | null
          filename: string
          id: string
          mime_type: string
          mission_phase: string | null
          nom_fichier: string | null
          nom_lisible: string | null
          objet_id: string | null
          page: number | null
          prise_le: string | null
          source_attachment_id: string | null
          source_email_id: string | null
          storage_path: string
          taille_bytes: number
          texte_page: string | null
          updated_at: string
          uploaded_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          categorie?: string | null
          categorie_source?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          derive_type?: string | null
          description?: string | null
          document_parent_id?: string | null
          empreinte_sha256?: string | null
          extraction?: Json | null
          fabrication_objet_id?: string | null
          filename: string
          id?: string
          mime_type: string
          mission_phase?: string | null
          nom_fichier?: never
          nom_lisible?: string | null
          objet_id?: string | null
          page?: number | null
          prise_le?: string | null
          source_attachment_id?: string | null
          source_email_id?: string | null
          storage_path: string
          taille_bytes: number
          texte_page?: string | null
          updated_at?: string
          uploaded_at?: string
          uploaded_by: string
        }
        Update: {
          affaire_id?: string
          categorie?: string | null
          categorie_source?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          derive_type?: string | null
          description?: string | null
          document_parent_id?: string | null
          empreinte_sha256?: string | null
          extraction?: Json | null
          fabrication_objet_id?: string | null
          filename?: string
          id?: string
          mime_type?: string
          mission_phase?: string | null
          nom_fichier?: never
          nom_lisible?: string | null
          objet_id?: string | null
          page?: number | null
          prise_le?: string | null
          source_attachment_id?: string | null
          source_email_id?: string | null
          storage_path?: string
          taille_bytes?: number
          texte_page?: string | null
          updated_at?: string
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "affaire_documents_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_documents_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "affaire_documents_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_documents_document_parent_id_fkey"
            columns: ["document_parent_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_documents_fabrication_objet_id_fkey"
            columns: ["fabrication_objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_documents_fabrication_objet_id_fkey"
            columns: ["fabrication_objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
          {
            foreignKeyName: "affaire_documents_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_documents_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
          {
            foreignKeyName: "affaire_documents_source_email_id_fkey"
            columns: ["source_email_id"]
            isOneToOne: false
            referencedRelation: "emails_entrants"
            referencedColumns: ["id"]
          },
        ]
      }
      affaire_equipe: {
        Row: {
          added_at: string
          added_by: string | null
          affaire_id: string
          created_at: string
          employe_id: string
          id: string
          notes: string | null
          phase: string
          removed_at: string | null
          removed_by: string | null
          role_terrain: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          affaire_id: string
          created_at?: string
          employe_id: string
          id?: string
          notes?: string | null
          phase: string
          removed_at?: string | null
          removed_by?: string | null
          role_terrain?: string | null
          updated_at?: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          affaire_id?: string
          created_at?: string
          employe_id?: string
          id?: string
          notes?: string | null
          phase?: string
          removed_at?: string | null
          removed_by?: string | null
          role_terrain?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affaire_equipe_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_equipe_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "affaire_equipe_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_equipe_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      affaire_equipe_historique: {
        Row: {
          a_ete_absent: boolean
          a_refuse: boolean
          affaire_cloturee: boolean
          affaire_id: string
          affaire_numero: string | null
          affaire_statut: string | null
          chef_id: string
          chef_role: string
          client: string | null
          created_at: string
          date_debut_affaire: string | null
          date_fin_affaire: string | null
          dernier_jour: string | null
          derniere_assignation_at: string | null
          employe_id: string
          id: string
          metier_principal_id: number | null
          nb_demi_jours: number
          nb_jours_distincts: number
          phase: string | null
          premier_jour: string | null
          presence_pct_moyen: number
          type_contrat: string | null
          typologie: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          a_ete_absent?: boolean
          a_refuse?: boolean
          affaire_cloturee?: boolean
          affaire_id: string
          affaire_numero?: string | null
          affaire_statut?: string | null
          chef_id: string
          chef_role: string
          client?: string | null
          created_at?: string
          date_debut_affaire?: string | null
          date_fin_affaire?: string | null
          dernier_jour?: string | null
          derniere_assignation_at?: string | null
          employe_id: string
          id?: string
          metier_principal_id?: number | null
          nb_demi_jours?: number
          nb_jours_distincts?: number
          phase?: string | null
          premier_jour?: string | null
          presence_pct_moyen?: number
          type_contrat?: string | null
          typologie?: string | null
          updated_at?: string
        }
        Update: {
          a_ete_absent?: boolean
          a_refuse?: boolean
          affaire_cloturee?: boolean
          affaire_id?: string
          affaire_numero?: string | null
          affaire_statut?: string | null
          chef_id?: string
          chef_role?: string
          client?: string | null
          created_at?: string
          date_debut_affaire?: string | null
          date_fin_affaire?: string | null
          dernier_jour?: string | null
          derniere_assignation_at?: string | null
          employe_id?: string
          id?: string
          metier_principal_id?: number | null
          nb_demi_jours?: number
          nb_jours_distincts?: number
          phase?: string | null
          premier_jour?: string | null
          presence_pct_moyen?: number
          type_contrat?: string | null
          typologie?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      affaire_etapes_logistiques: {
        Row: {
          a_partir_de: boolean | null
          acces: string | null
          affaire_id: string
          besoins_postes: NonNullable<Json>
          caces_autre_requis: string | null
          caces_requis: string[]
          calcul_regle: string | null
          commentaire_equipe: string | null
          contact_id: string | null
          contenu: string | null
          created_at: string
          created_by: string | null
          date_debut: string
          date_fin: string | null
          duree_minutes: number | null
          equipe: string | null
          heure_debut: string | null
          heure_fin: string | null
          horaire_libre: string | null
          id: string
          immatriculation_libre: string | null
          lieu_douteux: boolean | null
          lieu_id: string | null
          lieu_libre: string | null
          nb_chefs_equipe: number
          nb_personnes: number | null
          nb_vehicules: number | null
          note: string | null
          origine: Database["public"]["Enums"]["etape_logistique_origine"]
          outlook_event_id: string | null
          outlook_synced_at: string | null
          permis_requis: string[]
          photos_optionnelles: boolean
          proposition_id: string | null
          responsable: string | null
          sens: string | null
          source_email_id: string | null
          source_fichier: string | null
          source_jalonnement_id: string | null
          source_type: string | null
          statut: Database["public"]["Enums"]["etape_logistique_statut"]
          trajet_id: string | null
          type: Database["public"]["Enums"]["etape_logistique_type"]
          updated_at: string
          vehicule_id: string | null
        }
        ComputedFields: never
        Insert: {
          a_partir_de?: boolean | null
          acces?: string | null
          affaire_id: string
          besoins_postes?: NonNullable<Json>
          caces_autre_requis?: string | null
          caces_requis?: string[]
          calcul_regle?: string | null
          commentaire_equipe?: string | null
          contact_id?: string | null
          contenu?: string | null
          created_at?: string
          created_by?: string | null
          date_debut: string
          date_fin?: string | null
          duree_minutes?: number | null
          equipe?: string | null
          heure_debut?: string | null
          heure_fin?: string | null
          horaire_libre?: string | null
          id?: string
          immatriculation_libre?: string | null
          lieu_douteux?: boolean | null
          lieu_id?: string | null
          lieu_libre?: string | null
          nb_chefs_equipe?: number
          nb_personnes?: number | null
          nb_vehicules?: number | null
          note?: string | null
          origine?: Database["public"]["Enums"]["etape_logistique_origine"]
          outlook_event_id?: string | null
          outlook_synced_at?: string | null
          permis_requis?: string[]
          photos_optionnelles?: boolean
          proposition_id?: string | null
          responsable?: string | null
          sens?: string | null
          source_email_id?: string | null
          source_fichier?: string | null
          source_jalonnement_id?: string | null
          source_type?: string | null
          statut?: Database["public"]["Enums"]["etape_logistique_statut"]
          trajet_id?: string | null
          type: Database["public"]["Enums"]["etape_logistique_type"]
          updated_at?: string
          vehicule_id?: string | null
        }
        Update: {
          a_partir_de?: boolean | null
          acces?: string | null
          affaire_id?: string
          besoins_postes?: NonNullable<Json>
          caces_autre_requis?: string | null
          caces_requis?: string[]
          calcul_regle?: string | null
          commentaire_equipe?: string | null
          contact_id?: string | null
          contenu?: string | null
          created_at?: string
          created_by?: string | null
          date_debut?: string
          date_fin?: string | null
          duree_minutes?: number | null
          equipe?: string | null
          heure_debut?: string | null
          heure_fin?: string | null
          horaire_libre?: string | null
          id?: string
          immatriculation_libre?: string | null
          lieu_douteux?: boolean | null
          lieu_id?: string | null
          lieu_libre?: string | null
          nb_chefs_equipe?: number
          nb_personnes?: number | null
          nb_vehicules?: number | null
          note?: string | null
          origine?: Database["public"]["Enums"]["etape_logistique_origine"]
          outlook_event_id?: string | null
          outlook_synced_at?: string | null
          permis_requis?: string[]
          photos_optionnelles?: boolean
          proposition_id?: string | null
          responsable?: string | null
          sens?: string | null
          source_email_id?: string | null
          source_fichier?: string | null
          source_jalonnement_id?: string | null
          source_type?: string | null
          statut?: Database["public"]["Enums"]["etape_logistique_statut"]
          trajet_id?: string | null
          type?: Database["public"]["Enums"]["etape_logistique_type"]
          updated_at?: string
          vehicule_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affaire_etapes_logistiques_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_etapes_logistiques_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "affaire_etapes_logistiques_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_etapes_logistiques_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts_logistiques"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_etapes_logistiques_lieu_id_fkey"
            columns: ["lieu_id"]
            isOneToOne: false
            referencedRelation: "lieux"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_etapes_logistiques_source_email_id_fkey"
            columns: ["source_email_id"]
            isOneToOne: false
            referencedRelation: "emails_entrants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_etapes_logistiques_source_jalonnement_id_fkey"
            columns: ["source_jalonnement_id"]
            isOneToOne: false
            referencedRelation: "jalonnements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_etapes_logistiques_trajet_id_fkey"
            columns: ["trajet_id"]
            isOneToOne: false
            referencedRelation: "trajets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_etapes_logistiques_vehicule_id_fkey"
            columns: ["vehicule_id"]
            isOneToOne: false
            referencedRelation: "v_vehicules_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_etapes_logistiques_vehicule_id_fkey"
            columns: ["vehicule_id"]
            isOneToOne: false
            referencedRelation: "vehicules"
            referencedColumns: ["id"]
          },
        ]
      }
      affaire_planning_metier: {
        Row: {
          affaire_id: string
          commentaire: string | null
          created_at: string
          date_debut: string
          date_fin: string
          heures_prevues: number | null
          id: string
          metier_id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          commentaire?: string | null
          created_at?: string
          date_debut: string
          date_fin: string
          heures_prevues?: number | null
          id?: string
          metier_id: number
          updated_at?: string
        }
        Update: {
          affaire_id?: string
          commentaire?: string | null
          created_at?: string
          date_debut?: string
          date_fin?: string
          heures_prevues?: number | null
          id?: string
          metier_id?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affaire_planning_metier_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_planning_metier_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "affaire_planning_metier_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_planning_metier_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_planning_metier_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "affaire_planning_metier_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "affaire_planning_metier_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      affaire_roles: {
        Row: {
          affaire_id: string
          created_at: string
          created_by: string | null
          date_debut: string | null
          date_fin: string | null
          employe_id: string
          id: string
          note: string | null
          role: Database["public"]["Enums"]["projet_role"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          created_at?: string
          created_by?: string | null
          date_debut?: string | null
          date_fin?: string | null
          employe_id: string
          id?: string
          note?: string | null
          role: Database["public"]["Enums"]["projet_role"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          affaire_id?: string
          created_at?: string
          created_by?: string | null
          date_debut?: string | null
          date_fin?: string | null
          employe_id?: string
          id?: string
          note?: string | null
          role?: Database["public"]["Enums"]["projet_role"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affaire_roles_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_roles_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "affaire_roles_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaire_roles_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      affaires: {
        Row: {
          acces_livraison: string | null
          archived_at: string | null
          atelier_date_debut: string | null
          atelier_date_fin: string | null
          atelier_heures_prevues: number | null
          ca_estime_ht: number | null
          charge_affaires_id: string | null
          chef_chantier_id: string | null
          chef_projet_id: string | null
          client: string | null
          client_contact_id: string | null
          client_id: string | null
          code_acces: string | null
          code_opportunite: string | null
          consignes_tenue: string | null
          contact_site_nom: string | null
          contact_site_tel: string | null
          created_at: string
          date_debut: string | null
          date_debut_production: string | null
          date_demontage: string | null
          date_entree_stock: string | null
          date_evenement_debut: string | null
          date_evenement_fin: string | null
          date_fin_prevue: string | null
          date_j1_installation: string | null
          date_montage: string | null
          date_opportunite: string | null
          date_pat: string | null
          date_visite_technique: string | null
          dessinateur_id: string | null
          heures_prevues_demontage: number
          heures_prevues_montage: number
          id: string
          lieu: string | null
          logistique_observations: string | null
          logistique_prochaine_action: string | null
          logistique_prochaine_action_echeance: string | null
          logistique_statut: string
          montage_nature_prestation: string | null
          montage_nb_20m3: number | null
          montage_nb_semi: number | null
          montage_nb_techniciens: number | null
          montage_notes: string | null
          montage_travail_nuit: boolean
          nom: string
          notes: string | null
          numero: string
          opportunite_source: Json | null
          perte_detail: string | null
          perte_raison: string | null
          phase: Database["public"]["Enums"]["affaire_phase"]
          responsable_demontage_id: string | null
          responsable_montage_id: string | null
          responsable_production_id: string | null
          signed_at: string | null
          statut: Database["public"]["Enums"]["affaire_statut"]
          statut_opportunite:
            | Database["public"]["Enums"]["opportunite_statut"]
            | null
          statut_opportunite_depuis: string | null
          taille: Database["public"]["Enums"]["opportunite_taille"] | null
          typologie: string | null
          typologie_future: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acces_livraison?: string | null
          archived_at?: string | null
          atelier_date_debut?: string | null
          atelier_date_fin?: string | null
          atelier_heures_prevues?: number | null
          ca_estime_ht?: number | null
          charge_affaires_id?: string | null
          chef_chantier_id?: string | null
          chef_projet_id?: string | null
          client?: string | null
          client_contact_id?: string | null
          client_id?: string | null
          code_acces?: string | null
          code_opportunite?: string | null
          consignes_tenue?: string | null
          contact_site_nom?: string | null
          contact_site_tel?: string | null
          created_at?: string
          date_debut?: string | null
          date_debut_production?: string | null
          date_demontage?: string | null
          date_entree_stock?: string | null
          date_evenement_debut?: string | null
          date_evenement_fin?: string | null
          date_fin_prevue?: string | null
          date_j1_installation?: string | null
          date_montage?: string | null
          date_opportunite?: string | null
          date_pat?: string | null
          date_visite_technique?: string | null
          dessinateur_id?: string | null
          heures_prevues_demontage?: number
          heures_prevues_montage?: number
          id?: string
          lieu?: string | null
          logistique_observations?: string | null
          logistique_prochaine_action?: string | null
          logistique_prochaine_action_echeance?: string | null
          logistique_statut?: string
          montage_nature_prestation?: string | null
          montage_nb_20m3?: number | null
          montage_nb_semi?: number | null
          montage_nb_techniciens?: number | null
          montage_notes?: string | null
          montage_travail_nuit?: boolean
          nom: string
          notes?: string | null
          numero: string
          opportunite_source?: Json | null
          perte_detail?: string | null
          perte_raison?: string | null
          phase?: Database["public"]["Enums"]["affaire_phase"]
          responsable_demontage_id?: string | null
          responsable_montage_id?: string | null
          responsable_production_id?: string | null
          signed_at?: string | null
          statut?: Database["public"]["Enums"]["affaire_statut"]
          statut_opportunite?:
            | Database["public"]["Enums"]["opportunite_statut"]
            | null
          statut_opportunite_depuis?: string | null
          taille?: Database["public"]["Enums"]["opportunite_taille"] | null
          typologie?: never
          typologie_future?: string | null
          updated_at?: string
        }
        Update: {
          acces_livraison?: string | null
          archived_at?: string | null
          atelier_date_debut?: string | null
          atelier_date_fin?: string | null
          atelier_heures_prevues?: number | null
          ca_estime_ht?: number | null
          charge_affaires_id?: string | null
          chef_chantier_id?: string | null
          chef_projet_id?: string | null
          client?: string | null
          client_contact_id?: string | null
          client_id?: string | null
          code_acces?: string | null
          code_opportunite?: string | null
          consignes_tenue?: string | null
          contact_site_nom?: string | null
          contact_site_tel?: string | null
          created_at?: string
          date_debut?: string | null
          date_debut_production?: string | null
          date_demontage?: string | null
          date_entree_stock?: string | null
          date_evenement_debut?: string | null
          date_evenement_fin?: string | null
          date_fin_prevue?: string | null
          date_j1_installation?: string | null
          date_montage?: string | null
          date_opportunite?: string | null
          date_pat?: string | null
          date_visite_technique?: string | null
          dessinateur_id?: string | null
          heures_prevues_demontage?: number
          heures_prevues_montage?: number
          id?: string
          lieu?: string | null
          logistique_observations?: string | null
          logistique_prochaine_action?: string | null
          logistique_prochaine_action_echeance?: string | null
          logistique_statut?: string
          montage_nature_prestation?: string | null
          montage_nb_20m3?: number | null
          montage_nb_semi?: number | null
          montage_nb_techniciens?: number | null
          montage_notes?: string | null
          montage_travail_nuit?: boolean
          nom?: string
          notes?: string | null
          numero?: string
          opportunite_source?: Json | null
          perte_detail?: string | null
          perte_raison?: string | null
          phase?: Database["public"]["Enums"]["affaire_phase"]
          responsable_demontage_id?: string | null
          responsable_montage_id?: string | null
          responsable_production_id?: string | null
          signed_at?: string | null
          statut?: Database["public"]["Enums"]["affaire_statut"]
          statut_opportunite?:
            | Database["public"]["Enums"]["opportunite_statut"]
            | null
          statut_opportunite_depuis?: string | null
          taille?: Database["public"]["Enums"]["opportunite_taille"] | null
          typologie?: never
          typologie_future?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affaires_charge_affaires_id_fkey"
            columns: ["charge_affaires_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_chef_chantier_id_fkey"
            columns: ["chef_chantier_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_chef_projet_id_fkey"
            columns: ["chef_projet_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_client_contact_id_fkey"
            columns: ["client_contact_id"]
            isOneToOne: false
            referencedRelation: "client_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_dessinateur_id_fkey"
            columns: ["dessinateur_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_responsable_demontage_id_fkey"
            columns: ["responsable_demontage_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_responsable_montage_id_fkey"
            columns: ["responsable_montage_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      agents_ia: {
        Row: {
          adresse_mail: string | null
          code: string
          compte_user_id: string | null
          cree_le: string
          cree_par: string | null
          description: string
          id: string
          metier: string
          modifie_le: string
          modifie_par: string | null
          nom: string
          responsable_id: string | null
          statut: string
        }
        ComputedFields: never
        Insert: {
          adresse_mail?: string | null
          code: string
          compte_user_id?: string | null
          cree_le?: string
          cree_par?: string | null
          description?: string
          id?: string
          metier?: string
          modifie_le?: string
          modifie_par?: string | null
          nom: string
          responsable_id?: string | null
          statut?: string
        }
        Update: {
          adresse_mail?: string | null
          code?: string
          compte_user_id?: string | null
          cree_le?: string
          cree_par?: string | null
          description?: string
          id?: string
          metier?: string
          modifie_le?: string
          modifie_par?: string | null
          nom?: string
          responsable_id?: string | null
          statut?: string
        }
        Relationships: []
      }
      agents_ia_journal: {
        Row: {
          agent_id: string | null
          apres: Json | null
          avant: Json | null
          evenement: string
          fait_le: string
          fait_par: string
          id: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          apres?: Json | null
          avant?: Json | null
          evenement: string
          fait_le?: string
          fait_par: string
          id?: string
        }
        Update: {
          agent_id?: string | null
          apres?: Json | null
          avant?: Json | null
          evenement?: string
          fait_le?: string
          fait_par?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agents_ia_journal_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents_ia"
            referencedColumns: ["id"]
          },
        ]
      }
      agents_ia_taches: {
        Row: {
          agent_id: string
          modifie_le: string
          modifie_par: string | null
          niveau: number
          plafond_jour: number
          tache: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          modifie_le?: string
          modifie_par?: string | null
          niveau?: number
          plafond_jour?: number
          tache: string
        }
        Update: {
          agent_id?: string
          modifie_le?: string
          modifie_par?: string | null
          niveau?: number
          plafond_jour?: number
          tache?: string
        }
        Relationships: [
          {
            foreignKeyName: "agents_ia_taches_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents_ia"
            referencedColumns: ["id"]
          },
        ]
      }
      agents_ia_travaux: {
        Row: {
          actions: NonNullable<Json>
          affaire_id: string | null
          agent_id: string
          contenu: NonNullable<Json>
          decide_le: string | null
          decide_par: string | null
          expire_le: string
          id: string
          motif: string | null
          prepare_le: string
          prepare_par: string
          resume: string
          statut: string
          tache: string
          titre: string
        }
        ComputedFields: never
        Insert: {
          actions?: NonNullable<Json>
          affaire_id?: string | null
          agent_id: string
          contenu: NonNullable<Json>
          decide_le?: string | null
          decide_par?: string | null
          expire_le?: string
          id?: string
          motif?: string | null
          prepare_le?: string
          prepare_par: string
          resume: string
          statut?: string
          tache: string
          titre: string
        }
        Update: {
          actions?: NonNullable<Json>
          affaire_id?: string | null
          agent_id?: string
          contenu?: NonNullable<Json>
          decide_le?: string | null
          decide_par?: string | null
          expire_le?: string
          id?: string
          motif?: string | null
          prepare_le?: string
          prepare_par?: string
          resume?: string
          statut?: string
          tache?: string
          titre?: string
        }
        Relationships: [
          {
            foreignKeyName: "agents_ia_travaux_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents_ia"
            referencedColumns: ["id"]
          },
        ]
      }
      assignation_objets: {
        Row: {
          assignation_id: string
          created_at: string
          created_by: string | null
          objet_id: string
        }
        ComputedFields: never
        Insert: {
          assignation_id: string
          created_at?: string
          created_by?: string | null
          objet_id: string
        }
        Update: {
          assignation_id?: string
          created_at?: string
          created_by?: string | null
          objet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignation_objets_assignation_id_fkey"
            columns: ["assignation_id"]
            isOneToOne: false
            referencedRelation: "assignations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignation_objets_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignation_objets_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
        ]
      }
      assignations: {
        Row: {
          affaire_id: string
          atelier_planning_id: string | null
          badge_atelier: string | null
          confirmee_le: string | null
          created_at: string
          created_by: string | null
          date: string
          demi_journee: Database["public"]["Enums"]["demi_journee_type"]
          devis_id: string | null
          dispos_intervenant_id: string | null
          employe_id: string | null
          est_chef_jour: boolean
          etape_logistique_id: string | null
          fin_jour_suivant: boolean
          heure_debut: string | null
          heure_fin: string | null
          heures: number
          historique_terrain: boolean
          id: string
          metier_id: number | null
          motif_refus: string | null
          notes: string | null
          phase: string | null
          pole_planning: string | null
          provenance_terrain: NonNullable<Json>
          refusee_le: string | null
          role_terrain: string
          source_terrain: string | null
          staffing_plan_id: string | null
          statut_confirmation: Database["public"]["Enums"]["confirmation_status"]
          terrain: boolean
          type_operation: string | null
          updated_at: string
          validation_logistique: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          atelier_planning_id?: string | null
          badge_atelier?: string | null
          confirmee_le?: string | null
          created_at?: string
          created_by?: string | null
          date: string
          demi_journee: Database["public"]["Enums"]["demi_journee_type"]
          devis_id?: string | null
          dispos_intervenant_id?: string | null
          employe_id?: string | null
          est_chef_jour?: boolean
          etape_logistique_id?: string | null
          fin_jour_suivant?: boolean
          heure_debut?: string | null
          heure_fin?: string | null
          heures?: number
          historique_terrain?: boolean
          id?: string
          metier_id?: number | null
          motif_refus?: string | null
          notes?: string | null
          phase?: string | null
          pole_planning?: string | null
          provenance_terrain?: NonNullable<Json>
          refusee_le?: string | null
          role_terrain?: string
          source_terrain?: string | null
          staffing_plan_id?: string | null
          statut_confirmation?: Database["public"]["Enums"]["confirmation_status"]
          terrain?: boolean
          type_operation?: string | null
          updated_at?: string
          validation_logistique?: string
        }
        Update: {
          affaire_id?: string
          atelier_planning_id?: string | null
          badge_atelier?: string | null
          confirmee_le?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          demi_journee?: Database["public"]["Enums"]["demi_journee_type"]
          devis_id?: string | null
          dispos_intervenant_id?: string | null
          employe_id?: string | null
          est_chef_jour?: boolean
          etape_logistique_id?: string | null
          fin_jour_suivant?: boolean
          heure_debut?: string | null
          heure_fin?: string | null
          heures?: number
          historique_terrain?: boolean
          id?: string
          metier_id?: number | null
          motif_refus?: string | null
          notes?: string | null
          phase?: string | null
          pole_planning?: string | null
          provenance_terrain?: NonNullable<Json>
          refusee_le?: string | null
          role_terrain?: string
          source_terrain?: string | null
          staffing_plan_id?: string | null
          statut_confirmation?: Database["public"]["Enums"]["confirmation_status"]
          terrain?: boolean
          type_operation?: string | null
          updated_at?: string
          validation_logistique?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignations_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "assignations_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_atelier_planning_id_fkey"
            columns: ["atelier_planning_id"]
            isOneToOne: false
            referencedRelation: "atelier_planning"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "assignations_dispos_intervenant_id_fkey"
            columns: ["dispos_intervenant_id"]
            isOneToOne: false
            referencedRelation: "dispos_intervenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_etape_logistique_id_fkey"
            columns: ["etape_logistique_id"]
            isOneToOne: false
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "assignations_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "assignations_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "assignations_staffing_plan_id_fkey"
            columns: ["staffing_plan_id"]
            isOneToOne: false
            referencedRelation: "staffing_plan"
            referencedColumns: ["id"]
          },
        ]
      }
      atelier_accueils: {
        Row: {
          employe_id: string
          fait_le: string
          machines: string[]
          maj_le: string
          par: string
          points: NonNullable<Json>
          signature: string | null
          signe_le: string | null
        }
        ComputedFields: never
        Insert: {
          employe_id: string
          fait_le: string
          machines?: string[]
          maj_le?: string
          par: string
          points: NonNullable<Json>
          signature?: string | null
          signe_le?: string | null
        }
        Update: {
          employe_id?: string
          fait_le?: string
          machines?: string[]
          maj_le?: string
          par?: string
          points?: NonNullable<Json>
          signature?: string | null
          signe_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atelier_accueils_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: true
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      atelier_avis: {
        Row: {
          affaire_id: string
          avis: string
          le: string
          metier_id: number
          note: string | null
          par: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          avis: string
          le?: string
          metier_id: number
          note?: string | null
          par: string
        }
        Update: {
          affaire_id?: string
          avis?: string
          le?: string
          metier_id?: number
          note?: string | null
          par?: string
        }
        Relationships: [
          {
            foreignKeyName: "atelier_avis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_avis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "atelier_avis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_avis_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_avis_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_avis_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_avis_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      atelier_chantiers: {
        Row: {
          affaire_id: string
          clos_le: string | null
          clos_par: string | null
          date_demandee_le: string | null
          date_demandee_par: string | null
          lance_le: string | null
          lance_par: string | null
          maj_le: string
          maj_par: string | null
          note: string | null
          priorite_le: string | null
          priorite_par: string | null
          zone: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          clos_le?: string | null
          clos_par?: string | null
          date_demandee_le?: string | null
          date_demandee_par?: string | null
          lance_le?: string | null
          lance_par?: string | null
          maj_le?: string
          maj_par?: string | null
          note?: string | null
          priorite_le?: string | null
          priorite_par?: string | null
          zone?: string | null
        }
        Update: {
          affaire_id?: string
          clos_le?: string | null
          clos_par?: string | null
          date_demandee_le?: string | null
          date_demandee_par?: string | null
          lance_le?: string | null
          lance_par?: string | null
          maj_le?: string
          maj_par?: string | null
          note?: string | null
          priorite_le?: string | null
          priorite_par?: string | null
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atelier_chantiers_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_chantiers_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "atelier_chantiers_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      atelier_controles: {
        Row: {
          affaire_id: string | null
          genre: string
          id: string
          le: string
          note: string | null
          par: string
          photos: string[]
          points: NonNullable<Json>
          resultat: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          genre: string
          id?: string
          le?: string
          note?: string | null
          par: string
          photos?: string[]
          points: NonNullable<Json>
          resultat: string
        }
        Update: {
          affaire_id?: string | null
          genre?: string
          id?: string
          le?: string
          note?: string | null
          par?: string
          photos?: string[]
          points?: NonNullable<Json>
          resultat?: string
        }
        Relationships: [
          {
            foreignKeyName: "atelier_controles_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_controles_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "atelier_controles_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      atelier_journal: {
        Row: {
          affaire_id: string | null
          detail: NonNullable<Json>
          geste: string
          id: number
          le: string
          par: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          detail?: NonNullable<Json>
          geste: string
          id?: never
          le?: string
          par?: string | null
        }
        Update: {
          affaire_id?: string | null
          detail?: NonNullable<Json>
          geste?: string
          id?: never
          le?: string
          par?: string | null
        }
        Relationships: []
      }
      atelier_machine_suivi: {
        Row: {
          genre: string
          id: number
          le: string
          machine_id: string
          note: string | null
          par: string | null
        }
        ComputedFields: never
        Insert: {
          genre: string
          id?: never
          le?: string
          machine_id: string
          note?: string | null
          par?: string | null
        }
        Update: {
          genre?: string
          id?: never
          le?: string
          machine_id?: string
          note?: string | null
          par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atelier_machine_suivi_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "atelier_machines"
            referencedColumns: ["id"]
          },
        ]
      }
      atelier_machines: {
        Row: {
          contact: string | null
          cree_le: string
          emplacement: string | null
          entretien_jours: number | null
          entretien_le: string | null
          entretien_quoi: string | null
          etat: string
          etat_le: string | null
          etat_note: string | null
          etat_par: string | null
          id: string
          metier_id: number | null
          nom: string
          ordre: number
          retire_le: string | null
          retour_le: string | null
          sur_autorisation: boolean
          atelier_int_machine: Json | null
        }
        ComputedFields: "atelier_int_machine"
        Insert: {
          contact?: string | null
          cree_le?: string
          emplacement?: string | null
          entretien_jours?: number | null
          entretien_le?: string | null
          entretien_quoi?: string | null
          etat?: string
          etat_le?: string | null
          etat_note?: string | null
          etat_par?: string | null
          id?: string
          metier_id?: number | null
          nom: string
          ordre?: number
          retire_le?: string | null
          retour_le?: string | null
          sur_autorisation?: boolean
        }
        Update: {
          contact?: string | null
          cree_le?: string
          emplacement?: string | null
          entretien_jours?: number | null
          entretien_le?: string | null
          entretien_quoi?: string | null
          etat?: string
          etat_le?: string | null
          etat_note?: string | null
          etat_par?: string | null
          id?: string
          metier_id?: number | null
          nom?: string
          ordre?: number
          retire_le?: string | null
          retour_le?: string | null
          sur_autorisation?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "atelier_machines_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_machines_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_machines_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_machines_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      atelier_matieres: {
        Row: {
          affaire_id: string | null
          bloque: boolean
          commande_le: string | null
          commande_par: string | null
          cree_le: string
          cree_par: string
          etat: string | null
          fournisseur: string | null
          id: string
          maj_le: string
          metier_id: number | null
          piece_id: string | null
          place: string | null
          pour_le: string | null
          promis_le: string | null
          quantite: string | null
          recu_le: string | null
          recu_par: string | null
          reponse: string | null
          statut: string
          texte: string
          atelier_int_matiere: Json | null
        }
        ComputedFields: "atelier_int_matiere"
        Insert: {
          affaire_id?: string | null
          bloque?: boolean
          commande_le?: string | null
          commande_par?: string | null
          cree_le?: string
          cree_par: string
          etat?: string | null
          fournisseur?: string | null
          id?: string
          maj_le?: string
          metier_id?: number | null
          piece_id?: string | null
          place?: string | null
          pour_le?: string | null
          promis_le?: string | null
          quantite?: string | null
          recu_le?: string | null
          recu_par?: string | null
          reponse?: string | null
          statut?: string
          texte: string
        }
        Update: {
          affaire_id?: string | null
          bloque?: boolean
          commande_le?: string | null
          commande_par?: string | null
          cree_le?: string
          cree_par?: string
          etat?: string | null
          fournisseur?: string | null
          id?: string
          maj_le?: string
          metier_id?: number | null
          piece_id?: string | null
          place?: string | null
          pour_le?: string | null
          promis_le?: string | null
          quantite?: string | null
          recu_le?: string | null
          recu_par?: string | null
          reponse?: string | null
          statut?: string
          texte?: string
        }
        Relationships: [
          {
            foreignKeyName: "atelier_matieres_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_matieres_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "atelier_matieres_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_matieres_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_matieres_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_matieres_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_matieres_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_matieres_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      atelier_options: {
        Row: {
          cle: string
          maj_le: string
          maj_par: string | null
          valeur: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cle: string
          maj_le?: string
          maj_par?: string | null
          valeur: NonNullable<Json>
        }
        Update: {
          cle?: string
          maj_le?: string
          maj_par?: string | null
          valeur?: NonNullable<Json>
        }
        Relationships: []
      }
      atelier_planning: {
        Row: {
          affaire_id: string
          created_at: string
          created_by: string | null
          date: string
          id: string
          lot_id: string | null
          metier_id: number
          nb_pers: number
          note: string | null
          objet_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          created_at?: string
          created_by?: string | null
          date: string
          id?: string
          lot_id?: string | null
          metier_id: number
          nb_pers?: number
          note?: string | null
          objet_id?: string | null
          updated_at?: string
        }
        Update: {
          affaire_id?: string
          created_at?: string
          created_by?: string | null
          date?: string
          id?: string
          lot_id?: string | null
          metier_id?: number
          nb_pers?: number
          note?: string | null
          objet_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "atelier_planning_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_planning_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "atelier_planning_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_planning_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "fabrication_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_planning_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_planning_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_planning_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_planning_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_planning_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_planning_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
        ]
      }
      atelier_renforts: {
        Row: {
          affaire_id: string | null
          au: string
          cree_le: string
          cree_par: string
          du: string
          id: string
          metier_id: number
          nombre: number
          note: string | null
          reponse: string | null
          statut: string
          traite_le: string | null
          traite_par: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          au: string
          cree_le?: string
          cree_par: string
          du: string
          id?: string
          metier_id: number
          nombre: number
          note?: string | null
          reponse?: string | null
          statut?: string
          traite_le?: string | null
          traite_par?: string | null
        }
        Update: {
          affaire_id?: string | null
          au?: string
          cree_le?: string
          cree_par?: string
          du?: string
          id?: string
          metier_id?: number
          nombre?: number
          note?: string | null
          reponse?: string | null
          statut?: string
          traite_le?: string | null
          traite_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atelier_renforts_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_renforts_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "atelier_renforts_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_renforts_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_renforts_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_renforts_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_renforts_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      atelier_reprises: {
        Row: {
          affaire_id: string
          cause: string
          decision: string
          heures: number | null
          id: string
          le: string
          metier_id: number
          note: string | null
          par: string
          piece_id: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          cause: string
          decision: string
          heures?: number | null
          id?: string
          le?: string
          metier_id: number
          note?: string | null
          par: string
          piece_id?: string | null
        }
        Update: {
          affaire_id?: string
          cause?: string
          decision?: string
          heures?: number | null
          id?: string
          le?: string
          metier_id?: number
          note?: string | null
          par?: string
          piece_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atelier_reprises_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_reprises_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "atelier_reprises_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_reprises_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atelier_reprises_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_reprises_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_reprises_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "atelier_reprises_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      candidatures: {
        Row: {
          assignee_rh: string | null
          created_at: string
          created_by: string | null
          cv_path: string | null
          email: string | null
          id: string
          lettre_path: string | null
          metier: string | null
          nom: string
          notes: string | null
          poste_vise: string | null
          prenom: string | null
          source_email_id: string | null
          statut: Database["public"]["Enums"]["candidature_statut"]
          telephone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_rh?: string | null
          created_at?: string
          created_by?: string | null
          cv_path?: string | null
          email?: string | null
          id?: string
          lettre_path?: string | null
          metier?: string | null
          nom: string
          notes?: string | null
          poste_vise?: string | null
          prenom?: string | null
          source_email_id?: string | null
          statut?: Database["public"]["Enums"]["candidature_statut"]
          telephone?: string | null
          updated_at?: string
        }
        Update: {
          assignee_rh?: string | null
          created_at?: string
          created_by?: string | null
          cv_path?: string | null
          email?: string | null
          id?: string
          lettre_path?: string | null
          metier?: string | null
          nom?: string
          notes?: string | null
          poste_vise?: string | null
          prenom?: string | null
          source_email_id?: string | null
          statut?: Database["public"]["Enums"]["candidature_statut"]
          telephone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidatures_source_email_id_fkey"
            columns: ["source_email_id"]
            isOneToOne: false
            referencedRelation: "emails_entrants"
            referencedColumns: ["id"]
          },
        ]
      }
      capabilities: {
        Row: {
          category: string
          created_at: string
          description: string | null
          key: string
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          description?: string | null
          key: string
          label: string
          sort_order?: number
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          key?: string
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      carnet_chantiers: {
        Row: {
          affaire_id: string
          cle: string
          le: string
          par: string
          teinte_id: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          cle?: string
          le?: string
          par: string
          teinte_id: string
        }
        Update: {
          affaire_id?: string
          cle?: string
          le?: string
          par?: string
          teinte_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "carnet_chantiers_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carnet_chantiers_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "carnet_chantiers_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carnet_chantiers_teinte_id_fkey"
            columns: ["teinte_id"]
            isOneToOne: false
            referencedRelation: "carnet_teintes"
            referencedColumns: ["id"]
          },
        ]
      }
      carnet_echantillons: {
        Row: {
          a_qui: string
          affaire_id: string
          cle: string
          couleur: string | null
          etat: string
          id: string
          jalons: NonNullable<Json>
          lien_demande: string | null
          maj_le: string
          mot: string
          nom: string
          version: number
          voulu_le: string | null
          carnet_int_echantillon: Json | null
        }
        ComputedFields: "carnet_int_echantillon"
        Insert: {
          a_qui?: string
          affaire_id: string
          cle: string
          couleur?: string | null
          etat: string
          id?: string
          jalons?: NonNullable<Json>
          lien_demande?: string | null
          maj_le?: string
          mot?: string
          nom: string
          version?: number
          voulu_le?: string | null
        }
        Update: {
          a_qui?: string
          affaire_id?: string
          cle?: string
          couleur?: string | null
          etat?: string
          id?: string
          jalons?: NonNullable<Json>
          lien_demande?: string | null
          maj_le?: string
          mot?: string
          nom?: string
          version?: number
          voulu_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "carnet_echantillons_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carnet_echantillons_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "carnet_echantillons_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      carnet_envois: {
        Row: {
          le: string
          operation: string
          resultat: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          le?: string
          operation: string
          resultat: NonNullable<Json>
        }
        Update: {
          le?: string
          operation?: string
          resultat?: NonNullable<Json>
        }
        Relationships: []
      }
      carnet_historique: {
        Row: {
          avant: NonNullable<Json>
          echantillon_id: string
          geste: string
          id: number
          le: string
          par: string
        }
        ComputedFields: never
        Insert: {
          avant: NonNullable<Json>
          echantillon_id: string
          geste: string
          id?: never
          le?: string
          par: string
        }
        Update: {
          avant?: NonNullable<Json>
          echantillon_id?: string
          geste?: string
          id?: never
          le?: string
          par?: string
        }
        Relationships: [
          {
            foreignKeyName: "carnet_historique_echantillon_id_fkey"
            columns: ["echantillon_id"]
            isOneToOne: false
            referencedRelation: "carnet_echantillons"
            referencedColumns: ["id"]
          },
        ]
      }
      carnet_photos: {
        Row: {
          chemin: string
          echantillon_id: string | null
          id: string
          le: string
          par: string
          retiree_le: string | null
          taille: number
          teinte_id: string | null
        }
        ComputedFields: never
        Insert: {
          chemin: string
          echantillon_id?: string | null
          id: string
          le?: string
          par: string
          retiree_le?: string | null
          taille: number
          teinte_id?: string | null
        }
        Update: {
          chemin?: string
          echantillon_id?: string | null
          id?: string
          le?: string
          par?: string
          retiree_le?: string | null
          taille?: number
          teinte_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "carnet_photos_echantillon_id_fkey"
            columns: ["echantillon_id"]
            isOneToOne: false
            referencedRelation: "carnet_echantillons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carnet_photos_teinte_id_fkey"
            columns: ["teinte_id"]
            isOneToOne: false
            referencedRelation: "carnet_teintes"
            referencedColumns: ["id"]
          },
        ]
      }
      carnet_sechages: {
        Row: {
          etape_cle: string
          heures: number
          maj_le: string
          maj_par: string
        }
        ComputedFields: never
        Insert: {
          etape_cle: string
          heures: number
          maj_le?: string
          maj_par: string
        }
        Update: {
          etape_cle?: string
          heures?: number
          maj_le?: string
          maj_par?: string
        }
        Relationships: []
      }
      carnet_teintes: {
        Row: {
          cree_le: string
          cree_par: string
          fiche: NonNullable<Json>
          id: string
          maj_le: string
          maj_par: string
          retiree_le: string | null
          retiree_par: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          cree_par: string
          fiche: NonNullable<Json>
          id?: string
          maj_le?: string
          maj_par: string
          retiree_le?: string | null
          retiree_par?: string | null
          version?: number
        }
        Update: {
          cree_le?: string
          cree_par?: string
          fiche?: NonNullable<Json>
          id?: string
          maj_le?: string
          maj_par?: string
          retiree_le?: string | null
          retiree_par?: string | null
          version?: number
        }
        Relationships: []
      }
      carnet_versions: {
        Row: {
          fiche: NonNullable<Json>
          le: string
          par: string
          teinte_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          fiche: NonNullable<Json>
          le: string
          par: string
          teinte_id: string
          version: number
        }
        Update: {
          fiche?: NonNullable<Json>
          le?: string
          par?: string
          teinte_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "carnet_versions_teinte_id_fkey"
            columns: ["teinte_id"]
            isOneToOne: false
            referencedRelation: "carnet_teintes"
            referencedColumns: ["id"]
          },
        ]
      }
      chantier_documents_visibles: {
        Row: {
          allume_le: string
          allume_par: string
          document_id: string
          fichier: string
          jpeg_chemin: string | null
          jpeg_taille: number | null
          sans_prix: boolean
        }
        ComputedFields: never
        Insert: {
          allume_le?: string
          allume_par: string
          document_id: string
          fichier: string
          jpeg_chemin?: string | null
          jpeg_taille?: number | null
          sans_prix?: boolean
        }
        Update: {
          allume_le?: string
          allume_par?: string
          document_id?: string
          fichier?: string
          jpeg_chemin?: string | null
          jpeg_taille?: number | null
          sans_prix?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "chantier_documents_visibles_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: true
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      chantier_envois: {
        Row: {
          affaire_id: string
          auteur: string
          cle: string
          compte: string | null
          contenu: string
          employe_id: string | null
          etape_id: string | null
          fichier: string | null
          genre: string
          id: string
          moment: string | null
          motif: string | null
          pris_le: string
          range_document_id: string | null
          recu_le: string
          repondu_le: string | null
          repondu_par: string | null
          reponse: string | null
          taille: number | null
          texte: string | null
          traite_le: string | null
          traite_par: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          auteur: string
          cle: string
          compte?: string | null
          contenu: string
          employe_id?: string | null
          etape_id?: string | null
          fichier?: string | null
          genre: string
          id?: string
          moment?: string | null
          motif?: string | null
          pris_le: string
          range_document_id?: string | null
          recu_le?: string
          repondu_le?: string | null
          repondu_par?: string | null
          reponse?: string | null
          taille?: number | null
          texte?: string | null
          traite_le?: string | null
          traite_par?: string | null
        }
        Update: {
          affaire_id?: string
          auteur?: string
          cle?: string
          compte?: string | null
          contenu?: string
          employe_id?: string | null
          etape_id?: string | null
          fichier?: string | null
          genre?: string
          id?: string
          moment?: string | null
          motif?: string | null
          pris_le?: string
          range_document_id?: string | null
          recu_le?: string
          repondu_le?: string | null
          repondu_par?: string | null
          reponse?: string | null
          taille?: number | null
          texte?: string | null
          traite_le?: string | null
          traite_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chantier_envois_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chantier_envois_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "chantier_envois_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chantier_envois_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chantier_envois_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chantier_envois_range_document_id_fkey"
            columns: ["range_document_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      chantier_etapes_faites: {
        Row: {
          cle: string
          etape_id: string
          fait_le: string
          fait_par: string
          recu_le: string
        }
        ComputedFields: never
        Insert: {
          cle: string
          etape_id: string
          fait_le: string
          fait_par: string
          recu_le?: string
        }
        Update: {
          cle?: string
          etape_id?: string
          fait_le?: string
          fait_par?: string
          recu_le?: string
        }
        Relationships: [
          {
            foreignKeyName: "chantier_etapes_faites_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
        ]
      }
      chantier_metier_config: {
        Row: {
          affaire_id: string
          be_override: boolean
          capa_max_jour: number
          created_at: string
          duree_cible_j: number
          fenetre_end: string | null
          fenetre_start: string | null
          id: string
          lissage_active: boolean
          metier_id: number
          nb_pers_cible: number
          override_reason: string | null
          total_h_calc: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          be_override?: boolean
          capa_max_jour?: number
          created_at?: string
          duree_cible_j?: number
          fenetre_end?: string | null
          fenetre_start?: string | null
          id?: string
          lissage_active?: boolean
          metier_id: number
          nb_pers_cible?: number
          override_reason?: string | null
          total_h_calc?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          affaire_id?: string
          be_override?: boolean
          capa_max_jour?: number
          created_at?: string
          duree_cible_j?: number
          fenetre_end?: string | null
          fenetre_start?: string | null
          id?: string
          lissage_active?: boolean
          metier_id?: number
          nb_pers_cible?: number
          override_reason?: string | null
          total_h_calc?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chantier_metier_config_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chantier_metier_config_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "chantier_metier_config_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chantier_metier_config_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chantier_metier_config_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "chantier_metier_config_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "chantier_metier_config_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      chantier_suivis: {
        Row: {
          affaire_id: string | null
          contenu: NonNullable<Json>
          id: string
          modifie_le: string
          modifie_par: string
          revision: number
          sujet: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          contenu: NonNullable<Json>
          id?: string
          modifie_le?: string
          modifie_par: string
          revision: number
          sujet: string
        }
        Update: {
          affaire_id?: string | null
          contenu?: NonNullable<Json>
          id?: string
          modifie_le?: string
          modifie_par?: string
          revision?: number
          sujet?: string
        }
        Relationships: [
          {
            foreignKeyName: "chantier_suivis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chantier_suivis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "chantier_suivis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      chantier_suivis_historique: {
        Row: {
          affaire_id: string | null
          contenu: NonNullable<Json>
          id: string
          modifie_le: string
          modifie_par: string
          revision: number
          suivi_id: string
          sujet: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          contenu: NonNullable<Json>
          id?: string
          modifie_le: string
          modifie_par: string
          revision: number
          suivi_id: string
          sujet: string
        }
        Update: {
          affaire_id?: string | null
          contenu?: NonNullable<Json>
          id?: string
          modifie_le?: string
          modifie_par?: string
          revision?: number
          suivi_id?: string
          sujet?: string
        }
        Relationships: []
      }
      charges_patronales_lignes: {
        Row: {
          a_confirmer: boolean
          code: string
          id: string
          libelle: string
          ordre: number
          organisme: string
          plafonnee: boolean
          seuil_smic: number | null
          taux: number | null
          taux_reduit: number | null
          version_id: string
        }
        ComputedFields: never
        Insert: {
          a_confirmer?: boolean
          code: string
          id?: string
          libelle: string
          ordre?: number
          organisme: string
          plafonnee?: boolean
          seuil_smic?: number | null
          taux?: number | null
          taux_reduit?: number | null
          version_id: string
        }
        Update: {
          a_confirmer?: boolean
          code?: string
          id?: string
          libelle?: string
          ordre?: number
          organisme?: string
          plafonnee?: boolean
          seuil_smic?: number | null
          taux?: number | null
          taux_reduit?: number | null
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charges_patronales_lignes_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "charges_patronales_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      charges_patronales_versions: {
        Row: {
          cree_le: string
          cree_par: string | null
          date_effet: string
          id: string
          libelle: string
          plafond_horaire_ss: number | null
          smic_horaire: number | null
          source: string
          validee_expert_comptable: boolean
          validee_le: string | null
          validee_par: string | null
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          cree_par?: string | null
          date_effet: string
          id?: string
          libelle: string
          plafond_horaire_ss?: number | null
          smic_horaire?: number | null
          source: string
          validee_expert_comptable?: boolean
          validee_le?: string | null
          validee_par?: string | null
        }
        Update: {
          cree_le?: string
          cree_par?: string | null
          date_effet?: string
          id?: string
          libelle?: string
          plafond_horaire_ss?: number | null
          smic_horaire?: number | null
          source?: string
          validee_expert_comptable?: boolean
          validee_le?: string | null
          validee_par?: string | null
        }
        Relationships: []
      }
      client_contacts: {
        Row: {
          actif: boolean
          client_id: string
          created_at: string
          created_by: string | null
          email: string | null
          fonction: string | null
          id: string
          nom: string | null
          notes: string | null
          prenom: string | null
          telephone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          client_id: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          fonction?: string | null
          id?: string
          nom?: string | null
          notes?: string | null
          prenom?: string | null
          telephone?: string | null
          updated_at?: string
        }
        Update: {
          actif?: boolean
          client_id?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          fonction?: string | null
          id?: string
          nom?: string | null
          notes?: string | null
          prenom?: string | null
          telephone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_contacts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          actif: boolean
          adresse: string | null
          adresse_livraison: string | null
          civilite_facturation: string | null
          code_postal: string | null
          code_postal_livraison: string | null
          comptes_auxiliaires: string[] | null
          conditions_paiement: string | null
          created_at: string
          created_by: string | null
          destinataire_facturation: string | null
          dirigeant: string | null
          domaines_email: string[]
          email: string | null
          emails_facturation: string[]
          fusionne_dans: string | null
          fusionne_le: string | null
          historique_qualite: NonNullable<Json>
          id: string
          import_compta_remarques: string | null
          import_lot: string | null
          langue_facturation: string
          livraison_identique: boolean
          nom: string
          nom_facturation: string | null
          nom_normalise: string
          notes: string | null
          numero_compte_client: string | null
          pays: string
          pays_livraison: string | null
          pennylane_id: string | null
          pennylane_rapproche_le: string | null
          pennylane_rapproche_par: string | null
          pennylane_rapprochement_motif: string | null
          plateforme_facturation: string | null
          prenom_facturation: string | null
          raison_sociale: string | null
          reference_client: string | null
          secteur: string | null
          siren: string | null
          siret: string | null
          site_web: string | null
          telephone: string | null
          tva_intracom: string | null
          type_client: string
          updated_at: string
          ville: string | null
          ville_livraison: string | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          adresse?: string | null
          adresse_livraison?: string | null
          civilite_facturation?: string | null
          code_postal?: string | null
          code_postal_livraison?: string | null
          comptes_auxiliaires?: string[] | null
          conditions_paiement?: string | null
          created_at?: string
          created_by?: string | null
          destinataire_facturation?: string | null
          dirigeant?: string | null
          domaines_email?: string[]
          email?: string | null
          emails_facturation?: string[]
          fusionne_dans?: string | null
          fusionne_le?: string | null
          historique_qualite?: NonNullable<Json>
          id?: string
          import_compta_remarques?: string | null
          import_lot?: string | null
          langue_facturation?: string
          livraison_identique?: boolean
          nom: string
          nom_facturation?: string | null
          nom_normalise: string
          notes?: string | null
          numero_compte_client?: string | null
          pays?: string
          pays_livraison?: string | null
          pennylane_id?: string | null
          pennylane_rapproche_le?: string | null
          pennylane_rapproche_par?: string | null
          pennylane_rapprochement_motif?: string | null
          plateforme_facturation?: string | null
          prenom_facturation?: string | null
          raison_sociale?: string | null
          reference_client?: string | null
          secteur?: string | null
          siren?: string | null
          siret?: string | null
          site_web?: string | null
          telephone?: string | null
          tva_intracom?: string | null
          type_client?: string
          updated_at?: string
          ville?: string | null
          ville_livraison?: string | null
        }
        Update: {
          actif?: boolean
          adresse?: string | null
          adresse_livraison?: string | null
          civilite_facturation?: string | null
          code_postal?: string | null
          code_postal_livraison?: string | null
          comptes_auxiliaires?: string[] | null
          conditions_paiement?: string | null
          created_at?: string
          created_by?: string | null
          destinataire_facturation?: string | null
          dirigeant?: string | null
          domaines_email?: string[]
          email?: string | null
          emails_facturation?: string[]
          fusionne_dans?: string | null
          fusionne_le?: string | null
          historique_qualite?: NonNullable<Json>
          id?: string
          import_compta_remarques?: string | null
          import_lot?: string | null
          langue_facturation?: string
          livraison_identique?: boolean
          nom?: string
          nom_facturation?: string | null
          nom_normalise?: string
          notes?: string | null
          numero_compte_client?: string | null
          pays?: string
          pays_livraison?: string | null
          pennylane_id?: string | null
          pennylane_rapproche_le?: string | null
          pennylane_rapproche_par?: string | null
          pennylane_rapprochement_motif?: string | null
          plateforme_facturation?: string | null
          prenom_facturation?: string | null
          raison_sociale?: string | null
          reference_client?: string | null
          secteur?: string | null
          siren?: string | null
          siret?: string | null
          site_web?: string | null
          telephone?: string | null
          tva_intracom?: string | null
          type_client?: string
          updated_at?: string
          ville?: string | null
          ville_livraison?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clients_fusionne_dans_fkey"
            columns: ["fusionne_dans"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_accords: {
        Row: {
          demande_a: string[]
          demande_le: string
          demande_par: string
          id: string
          mot: string | null
          motif: string | null
          piece_id: string
          repondu_le: string | null
          repondu_par: string | null
          reponse: string | null
        }
        ComputedFields: never
        Insert: {
          demande_a: string[]
          demande_le?: string
          demande_par: string
          id?: string
          mot?: string | null
          motif?: string | null
          piece_id: string
          repondu_le?: string | null
          repondu_par?: string | null
          reponse?: string | null
        }
        Update: {
          demande_a?: string[]
          demande_le?: string
          demande_par?: string
          id?: string
          mot?: string | null
          motif?: string | null
          piece_id?: string
          repondu_le?: string | null
          repondu_par?: string | null
          reponse?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compta_accords_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "compta_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_ecartes: {
        Row: {
          affaire_id: string | null
          cle: string
          le: string
          motif: string
          par: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          cle: string
          le?: string
          motif: string
          par: string
        }
        Update: {
          affaire_id?: string | null
          cle?: string
          le?: string
          motif?: string
          par?: string
        }
        Relationships: [
          {
            foreignKeyName: "compta_ecartes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_ecartes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "compta_ecartes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_factures: {
        Row: {
          affaire_id: string
          annulee_le: string | null
          annulee_motif: string | null
          annulee_par: string | null
          attention: string | null
          avoir_de: string | null
          bdc: string | null
          bon_commande_id: string | null
          client: NonNullable<Json>
          client_id: string | null
          conditions: string | null
          cree_le: string
          cree_par: string
          demande_id: string | null
          devis_id: string | null
          echeance: string
          envoyee_le: string | null
          ht: number
          id: string
          le: string
          lignes: NonNullable<Json>
          maj_le: string
          mentions: string | null
          motif_tva: string | null
          nature: string
          note: string | null
          numero: string | null
          objet: string
          origine: string
          pennylane_detail: string | null
          pennylane_etat: string | null
          pennylane_id: string | null
          pennylane_le: string | null
          pennylane_lien: string | null
          periode: string | null
          pourcentage: number | null
          statut: string
          stockage_id: string | null
          ttc: number
          tva: number
          tva_pct: number
          validee_le: string | null
          validee_par: string | null
          compta_int_etat: string | null
          compta_int_facture: Json | null
          compta_int_rappel: number | null
          compta_int_suivre_demande: string | null
          compta_int_verifs: Json | null
        }
        ComputedFields:
          | "compta_int_etat"
          | "compta_int_facture"
          | "compta_int_rappel"
          | "compta_int_suivre_demande"
          | "compta_int_verifs"
        Insert: {
          affaire_id: string
          annulee_le?: string | null
          annulee_motif?: string | null
          annulee_par?: string | null
          attention?: string | null
          avoir_de?: string | null
          bdc?: string | null
          bon_commande_id?: string | null
          client: NonNullable<Json>
          client_id?: string | null
          conditions?: string | null
          cree_le?: string
          cree_par: string
          demande_id?: string | null
          devis_id?: string | null
          echeance: string
          envoyee_le?: string | null
          ht: number
          id?: string
          le: string
          lignes: NonNullable<Json>
          maj_le?: string
          mentions?: string | null
          motif_tva?: string | null
          nature: string
          note?: string | null
          numero?: string | null
          objet: string
          origine?: string
          pennylane_detail?: string | null
          pennylane_etat?: string | null
          pennylane_id?: string | null
          pennylane_le?: string | null
          pennylane_lien?: string | null
          periode?: string | null
          pourcentage?: number | null
          statut?: string
          stockage_id?: string | null
          ttc: number
          tva: number
          tva_pct: number
          validee_le?: string | null
          validee_par?: string | null
        }
        Update: {
          affaire_id?: string
          annulee_le?: string | null
          annulee_motif?: string | null
          annulee_par?: string | null
          attention?: string | null
          avoir_de?: string | null
          bdc?: string | null
          bon_commande_id?: string | null
          client?: NonNullable<Json>
          client_id?: string | null
          conditions?: string | null
          cree_le?: string
          cree_par?: string
          demande_id?: string | null
          devis_id?: string | null
          echeance?: string
          envoyee_le?: string | null
          ht?: number
          id?: string
          le?: string
          lignes?: NonNullable<Json>
          maj_le?: string
          mentions?: string | null
          motif_tva?: string | null
          nature?: string
          note?: string | null
          numero?: string | null
          objet?: string
          origine?: string
          pennylane_detail?: string | null
          pennylane_etat?: string | null
          pennylane_id?: string | null
          pennylane_le?: string | null
          pennylane_lien?: string | null
          periode?: string | null
          pourcentage?: number | null
          statut?: string
          stockage_id?: string | null
          ttc?: number
          tva?: number
          tva_pct?: number
          validee_le?: string | null
          validee_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compta_factures_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_factures_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "compta_factures_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_factures_avoir_de_fkey"
            columns: ["avoir_de"]
            isOneToOne: false
            referencedRelation: "compta_factures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_factures_bon_commande_id_fkey"
            columns: ["bon_commande_id"]
            isOneToOne: false
            referencedRelation: "affaire_bons_commande"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_factures_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_factures_demande_id_fkey"
            columns: ["demande_id"]
            isOneToOne: false
            referencedRelation: "facturation_demandes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_factures_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_factures_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "compta_factures_stockage_id_fkey"
            columns: ["stockage_id"]
            isOneToOne: false
            referencedRelation: "stockage_periodes"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_fournisseurs: {
        Row: {
          actif: boolean
          categorie: string | null
          cle: string
          compte: string | null
          compte_charge: string | null
          cree_le: string
          cree_par: string | null
          delai_jours: number | null
          email: string | null
          employe_id: string | null
          fin_de_mois: boolean
          id: string
          maj_le: string
          mode: string | null
          nom: string
          note: string | null
          pennylane_id: string | null
          siren: string | null
          sous_traitant: boolean
          telephone: string | null
          tva: string | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          categorie?: string | null
          cle: string
          compte?: string | null
          compte_charge?: string | null
          cree_le?: string
          cree_par?: string | null
          delai_jours?: number | null
          email?: string | null
          employe_id?: string | null
          fin_de_mois?: boolean
          id?: string
          maj_le?: string
          mode?: string | null
          nom: string
          note?: string | null
          pennylane_id?: string | null
          siren?: string | null
          sous_traitant?: boolean
          telephone?: string | null
          tva?: string | null
        }
        Update: {
          actif?: boolean
          categorie?: string | null
          cle?: string
          compte?: string | null
          compte_charge?: string | null
          cree_le?: string
          cree_par?: string | null
          delai_jours?: number | null
          email?: string | null
          employe_id?: string | null
          fin_de_mois?: boolean
          id?: string
          maj_le?: string
          mode?: string | null
          nom?: string
          note?: string | null
          pennylane_id?: string | null
          siren?: string | null
          sous_traitant?: boolean
          telephone?: string | null
          tva?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compta_fournisseurs_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: true
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_frais: {
        Row: {
          affaire_id: string | null
          etat: string | null
          le: string
          lot_id: string | null
          note_id: string
          par: string | null
          question: string | null
          rembourse_le: string | null
          reponse: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          etat?: string | null
          le?: string
          lot_id?: string | null
          note_id: string
          par?: string | null
          question?: string | null
          rembourse_le?: string | null
          reponse?: string | null
        }
        Update: {
          affaire_id?: string | null
          etat?: string | null
          le?: string
          lot_id?: string | null
          note_id?: string
          par?: string | null
          question?: string | null
          rembourse_le?: string | null
          reponse?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compta_frais_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_frais_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "compta_frais_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_frais_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "compta_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_frais_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: true
            referencedRelation: "notes_de_frais"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_journal: {
        Row: {
          affaire_id: string | null
          detail: NonNullable<Json>
          facture_id: string | null
          geste: string
          id: number
          le: string
          par: string | null
          phrase: string | null
          piece_id: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          detail?: NonNullable<Json>
          facture_id?: string | null
          geste: string
          id?: never
          le?: string
          par?: string | null
          phrase?: string | null
          piece_id?: string | null
        }
        Update: {
          affaire_id?: string | null
          detail?: NonNullable<Json>
          facture_id?: string | null
          geste?: string
          id?: never
          le?: string
          par?: string | null
          phrase?: string | null
          piece_id?: string | null
        }
        Relationships: []
      }
      compta_lots: {
        Row: {
          cree_le: string
          cree_par: string
          id: string
          note: string | null
          paye_le: string | null
          paye_par: string | null
          prevu_le: string
          statut: string
          valide_le: string | null
          valide_par: string | null
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          cree_par: string
          id?: string
          note?: string | null
          paye_le?: string | null
          paye_par?: string | null
          prevu_le: string
          statut?: string
          valide_le?: string | null
          valide_par?: string | null
        }
        Update: {
          cree_le?: string
          cree_par?: string
          id?: string
          note?: string | null
          paye_le?: string | null
          paye_par?: string | null
          prevu_le?: string
          statut?: string
          valide_le?: string | null
          valide_par?: string | null
        }
        Relationships: []
      }
      compta_manques: {
        Row: {
          achat_le: string | null
          affaire_id: string | null
          clos_le: string | null
          cree_le: string
          cree_par: string
          demande_a: string
          fournisseur: string | null
          id: string
          montant: number | null
          piece_id: string | null
          rappel_le: string | null
          reponse: string | null
          statut: string
          texte: string
          compta_int_manque: Json | null
        }
        ComputedFields: "compta_int_manque"
        Insert: {
          achat_le?: string | null
          affaire_id?: string | null
          clos_le?: string | null
          cree_le?: string
          cree_par: string
          demande_a: string
          fournisseur?: string | null
          id?: string
          montant?: number | null
          piece_id?: string | null
          rappel_le?: string | null
          reponse?: string | null
          statut?: string
          texte: string
        }
        Update: {
          achat_le?: string | null
          affaire_id?: string | null
          clos_le?: string | null
          cree_le?: string
          cree_par?: string
          demande_a?: string
          fournisseur?: string | null
          id?: string
          montant?: number | null
          piece_id?: string | null
          rappel_le?: string | null
          reponse?: string | null
          statut?: string
          texte?: string
        }
        Relationships: [
          {
            foreignKeyName: "compta_manques_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_manques_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "compta_manques_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_manques_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "compta_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_options: {
        Row: {
          cle: string
          maj_le: string
          maj_par: string | null
          valeur: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cle: string
          maj_le?: string
          maj_par?: string | null
          valeur: NonNullable<Json>
        }
        Update: {
          cle?: string
          maj_le?: string
          maj_par?: string | null
          valeur?: NonNullable<Json>
        }
        Relationships: []
      }
      compta_papiers: {
        Row: {
          chemin: string | null
          cree_le: string
          cree_par: string
          emis_le: string | null
          empreinte: string | null
          fichier: string | null
          fin_le: string | null
          fournisseur_id: string | null
          genre: string
          id: string
          mime: string | null
          note: string | null
          retire_le: string | null
          titre: string
        }
        ComputedFields: never
        Insert: {
          chemin?: string | null
          cree_le?: string
          cree_par: string
          emis_le?: string | null
          empreinte?: string | null
          fichier?: string | null
          fin_le?: string | null
          fournisseur_id?: string | null
          genre: string
          id?: string
          mime?: string | null
          note?: string | null
          retire_le?: string | null
          titre: string
        }
        Update: {
          chemin?: string | null
          cree_le?: string
          cree_par?: string
          emis_le?: string | null
          empreinte?: string | null
          fichier?: string | null
          fin_le?: string | null
          fournisseur_id?: string | null
          genre?: string
          id?: string
          mime?: string | null
          note?: string | null
          retire_le?: string | null
          titre?: string
        }
        Relationships: [
          {
            foreignKeyName: "compta_papiers_fournisseur_id_fkey"
            columns: ["fournisseur_id"]
            isOneToOne: false
            referencedRelation: "compta_fournisseurs"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_pieces: {
        Row: {
          annule_le: string | null
          annule_motif: string | null
          annule_par: string | null
          bon_le: string | null
          bon_motif: string | null
          bon_par: string | null
          categorie: string | null
          chemin: string | null
          cree_le: string
          cree_par: string
          document_id: string | null
          echeance: string | null
          empreinte: string | null
          fichier: string | null
          fournisseur_id: string
          genre: string
          hors_chantier: boolean
          ht: number | null
          id: string
          le: string
          litige: string | null
          lot_id: string | null
          maj_le: string
          mime: string | null
          note: string | null
          numero: string | null
          objet: string | null
          parent_id: string | null
          paye_le: string | null
          paye_mode: string | null
          paye_ref: string | null
          promis_le: string | null
          recu_le: string | null
          source: string
          statut: string
          ttc: number | null
          tva: number | null
          compta_int_attendue: boolean | null
          compta_int_ecart: Json | null
          compta_int_piece: Json | null
        }
        ComputedFields:
          | "compta_int_attendue"
          | "compta_int_ecart"
          | "compta_int_piece"
        Insert: {
          annule_le?: string | null
          annule_motif?: string | null
          annule_par?: string | null
          bon_le?: string | null
          bon_motif?: string | null
          bon_par?: string | null
          categorie?: string | null
          chemin?: string | null
          cree_le?: string
          cree_par: string
          document_id?: string | null
          echeance?: string | null
          empreinte?: string | null
          fichier?: string | null
          fournisseur_id: string
          genre: string
          hors_chantier?: boolean
          ht?: number | null
          id?: string
          le: string
          litige?: string | null
          lot_id?: string | null
          maj_le?: string
          mime?: string | null
          note?: string | null
          numero?: string | null
          objet?: string | null
          parent_id?: string | null
          paye_le?: string | null
          paye_mode?: string | null
          paye_ref?: string | null
          promis_le?: string | null
          recu_le?: string | null
          source?: string
          statut: string
          ttc?: number | null
          tva?: number | null
        }
        Update: {
          annule_le?: string | null
          annule_motif?: string | null
          annule_par?: string | null
          bon_le?: string | null
          bon_motif?: string | null
          bon_par?: string | null
          categorie?: string | null
          chemin?: string | null
          cree_le?: string
          cree_par?: string
          document_id?: string | null
          echeance?: string | null
          empreinte?: string | null
          fichier?: string | null
          fournisseur_id?: string
          genre?: string
          hors_chantier?: boolean
          ht?: number | null
          id?: string
          le?: string
          litige?: string | null
          lot_id?: string | null
          maj_le?: string
          mime?: string | null
          note?: string | null
          numero?: string | null
          objet?: string | null
          parent_id?: string | null
          paye_le?: string | null
          paye_mode?: string | null
          paye_ref?: string | null
          promis_le?: string | null
          recu_le?: string | null
          source?: string
          statut?: string
          ttc?: number | null
          tva?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "compta_pieces_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_pieces_fournisseur_id_fkey"
            columns: ["fournisseur_id"]
            isOneToOne: false
            referencedRelation: "compta_fournisseurs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_pieces_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "compta_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_pieces_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "compta_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_reglements: {
        Row: {
          annule_le: string | null
          annule_par: string | null
          cree_le: string
          facture_id: string
          id: string
          le: string
          mode: string | null
          montant: number
          par: string | null
          reference: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          annule_le?: string | null
          annule_par?: string | null
          cree_le?: string
          facture_id: string
          id?: string
          le: string
          mode?: string | null
          montant: number
          par?: string | null
          reference?: string | null
          source?: string
        }
        Update: {
          annule_le?: string | null
          annule_par?: string | null
          cree_le?: string
          facture_id?: string
          id?: string
          le?: string
          mode?: string | null
          montant?: number
          par?: string | null
          reference?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "compta_reglements_facture_id_fkey"
            columns: ["facture_id"]
            isOneToOne: false
            referencedRelation: "compta_factures"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_relances: {
        Row: {
          cree_le: string
          facture_id: string
          id: string
          le: string
          moyen: string
          niveau: number
          note: string | null
          par: string
          promis_le: string | null
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          facture_id: string
          id?: string
          le: string
          moyen: string
          niveau: number
          note?: string | null
          par: string
          promis_le?: string | null
        }
        Update: {
          cree_le?: string
          facture_id?: string
          id?: string
          le?: string
          moyen?: string
          niveau?: number
          note?: string | null
          par?: string
          promis_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compta_relances_facture_id_fkey"
            columns: ["facture_id"]
            isOneToOne: false
            referencedRelation: "compta_factures"
            referencedColumns: ["id"]
          },
        ]
      }
      compta_ventilations: {
        Row: {
          affaire_id: string
          ht: number
          piece_id: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          ht: number
          piece_id: string
        }
        Update: {
          affaire_id?: string
          ht?: number
          piece_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "compta_ventilations_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_ventilations_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "compta_ventilations_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compta_ventilations_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "compta_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts_logistiques: {
        Row: {
          actif: boolean
          client_id: string | null
          created_at: string
          email: string | null
          fonction: string | null
          id: string
          lieu_id: string | null
          nom: string
          notes: string | null
          societe: string | null
          telephone: string | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          client_id?: string | null
          created_at?: string
          email?: string | null
          fonction?: string | null
          id?: string
          lieu_id?: string | null
          nom: string
          notes?: string | null
          societe?: string | null
          telephone?: string | null
        }
        Update: {
          actif?: boolean
          client_id?: string | null
          created_at?: string
          email?: string | null
          fonction?: string | null
          id?: string
          lieu_id?: string | null
          nom?: string
          notes?: string | null
          societe?: string | null
          telephone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_logistiques_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_logistiques_lieu_id_fkey"
            columns: ["lieu_id"]
            isOneToOne: false
            referencedRelation: "lieux"
            referencedColumns: ["id"]
          },
        ]
      }
      content_astuces: {
        Row: {
          active: boolean
          auteur: string | null
          categorie: string
          created_at: string
          created_by: string | null
          id: string
          texte: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          auteur?: string | null
          categorie?: string
          created_at?: string
          created_by?: string | null
          id?: string
          texte: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          auteur?: string | null
          categorie?: string
          created_at?: string
          created_by?: string | null
          id?: string
          texte?: string
          updated_at?: string
        }
        Relationships: []
      }
      content_quiz: {
        Row: {
          active: boolean
          bonne_reponse_index: number
          categorie: string
          created_at: string
          created_by: string | null
          difficulte: string
          explication: string | null
          id: string
          question: string
          reponses: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          bonne_reponse_index: number
          categorie?: string
          created_at?: string
          created_by?: string | null
          difficulte?: string
          explication?: string | null
          id?: string
          question: string
          reponses: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          active?: boolean
          bonne_reponse_index?: number
          categorie?: string
          created_at?: string
          created_by?: string | null
          difficulte?: string
          explication?: string | null
          id?: string
          question?: string
          reponses?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      contrat_templates: {
        Row: {
          actif: boolean
          contenu_html: string
          contenu_json: Json | null
          created_at: string
          created_by: string | null
          id: string
          nom: string
          notes: string | null
          updated_at: string
          version_int: number
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          contenu_html: string
          contenu_json?: Json | null
          created_at?: string
          created_by?: string | null
          id?: string
          nom: string
          notes?: string | null
          updated_at?: string
          version_int: number
        }
        Update: {
          actif?: boolean
          contenu_html?: string
          contenu_json?: Json | null
          created_at?: string
          created_by?: string | null
          id?: string
          nom?: string
          notes?: string | null
          updated_at?: string
          version_int?: number
        }
        Relationships: []
      }
      contrats_intermittents: {
        Row: {
          chantier_id: string
          created_at: string
          created_by: string | null
          date_debut: string
          date_fin: string
          employee_id: string
          forfait: boolean
          heures_estimees: number | null
          id: string
          pdf_hash_sha256: string | null
          pdf_v1_url: string | null
          pdf_v2_url: string | null
          pdf_v3_url: string | null
          staffing_id: string | null
          statut: Database["public"]["Enums"]["contrat_intermittent_statut"]
          taux_horaire_brut: number | null
          template_version_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chantier_id: string
          created_at?: string
          created_by?: string | null
          date_debut: string
          date_fin: string
          employee_id: string
          forfait?: boolean
          heures_estimees?: number | null
          id?: string
          pdf_hash_sha256?: string | null
          pdf_v1_url?: string | null
          pdf_v2_url?: string | null
          pdf_v3_url?: string | null
          staffing_id?: string | null
          statut?: Database["public"]["Enums"]["contrat_intermittent_statut"]
          taux_horaire_brut?: number | null
          template_version_id?: string | null
          updated_at?: string
        }
        Update: {
          chantier_id?: string
          created_at?: string
          created_by?: string | null
          date_debut?: string
          date_fin?: string
          employee_id?: string
          forfait?: boolean
          heures_estimees?: number | null
          id?: string
          pdf_hash_sha256?: string | null
          pdf_v1_url?: string | null
          pdf_v2_url?: string | null
          pdf_v3_url?: string | null
          staffing_id?: string | null
          statut?: Database["public"]["Enums"]["contrat_intermittent_statut"]
          taux_horaire_brut?: number | null
          template_version_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contrats_intermittents_chantier_id_fkey"
            columns: ["chantier_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrats_intermittents_chantier_id_fkey"
            columns: ["chantier_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "contrats_intermittents_chantier_id_fkey"
            columns: ["chantier_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrats_intermittents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrats_intermittents_template_version_id_fkey"
            columns: ["template_version_id"]
            isOneToOne: false
            referencedRelation: "contrat_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      contrats_signatures: {
        Row: {
          client_ip: string | null
          contrat_id: string
          created_at: string
          id: string
          pdf_hash_sha256: string | null
          role_signature: Database["public"]["Enums"]["signataire_role"]
          signataire_id: string
          signature_image_url: string | null
          signed_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          client_ip?: string | null
          contrat_id: string
          created_at?: string
          id?: string
          pdf_hash_sha256?: string | null
          role_signature: Database["public"]["Enums"]["signataire_role"]
          signataire_id: string
          signature_image_url?: string | null
          signed_at?: string
          user_agent?: string | null
        }
        Update: {
          client_ip?: string | null
          contrat_id?: string
          created_at?: string
          id?: string
          pdf_hash_sha256?: string | null
          role_signature?: Database["public"]["Enums"]["signataire_role"]
          signataire_id?: string
          signature_image_url?: string | null
          signed_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contrats_signatures_contrat_id_fkey"
            columns: ["contrat_id"]
            isOneToOne: false
            referencedRelation: "contrats_intermittents"
            referencedColumns: ["id"]
          },
        ]
      }
      devis: {
        Row: {
          a_relire_le: string | null
          affaire_id: string | null
          anciens_numeros: string[]
          archive: boolean
          auteur_id: string | null
          chantier_adresse: string | null
          classe_sans_suite_le: string | null
          classe_sans_suite_par: string | null
          cle_externe: string | null
          client_final_id: string | null
          client_id: string | null
          coef_materiaux_defaut: number | null
          contact_id: string | null
          created_at: string
          cree_par_mcp: boolean
          date_debut_phase: string | null
          date_devis: string | null
          date_envoi: string | null
          date_fin_phase: string | null
          date_signature: string | null
          date_validite: string | null
          date_validite_manuelle: boolean
          dates_snapshot: Json | null
          ecart_progbat_motif: string | null
          est_modele: boolean
          famille_id: string | null
          fichier_source: string | null
          heures_be_fige: number | null
          id: string
          joindre_cgv: boolean
          libelle: string | null
          livre_le: string | null
          livre_par: string | null
          modele_actif: boolean
          modele_categorie: string | null
          modele_defaut: boolean
          modele_description: string | null
          modele_nom: string | null
          modele_origine_id: string | null
          modifie_par_humain_id: string | null
          modifie_par_humain_le: string | null
          montant_ht: number | null
          motif_tva: string | null
          motif_tva_texte: string | null
          non_retenue_le: string | null
          note_mcp: string | null
          note_mcp_coches: NonNullable<Json>
          numero: string
          numero_progbat: string | null
          numero_progbat_provisoire: string | null
          pennylane_etat: string | null
          pennylane_lien: string | null
          pennylane_numero: string | null
          pennylane_options_retenues: string[] | null
          pennylane_quote_id: string | null
          pennylane_total_ht: number | null
          pennylane_transfere_le: string | null
          pennylane_transfere_par: string | null
          progbat_finalise_le: string | null
          progbat_finalise_par: string | null
          redige_dans_staffing: boolean
          remise_mode: string
          remise_valeur: number | null
          revision: number | null
          signataire_email: string | null
          signataire_nom: string | null
          signataire_prenom: string | null
          signataire_telephone: string | null
          signe_vers_fabrication_le: string | null
          statut: Database["public"]["Enums"]["devis_statut"]
          statut_redaction:
            | Database["public"]["Enums"]["devis_redaction_statut"]
            | null
          supprime_le: string | null
          supprime_par: string | null
          total_progbat: number | null
          totaux_snapshot: Json | null
          transfere_progbat_le: string | null
          transfere_progbat_par: string | null
          travaux_debut: string | null
          travaux_duree_jours: number | null
          travaux_libelle: string | null
          tva_pct: number | null
          updated_at: string
          valide_le: string | null
          valide_par: string | null
          validite_jours: number | null
          version: number
          version_precedente_id: string | null
        }
        ComputedFields: never
        Insert: {
          a_relire_le?: string | null
          affaire_id?: string | null
          anciens_numeros?: string[]
          archive?: boolean
          auteur_id?: string | null
          chantier_adresse?: string | null
          classe_sans_suite_le?: string | null
          classe_sans_suite_par?: string | null
          cle_externe?: string | null
          client_final_id?: string | null
          client_id?: string | null
          coef_materiaux_defaut?: number | null
          contact_id?: string | null
          created_at?: string
          cree_par_mcp?: boolean
          date_debut_phase?: string | null
          date_devis?: string | null
          date_envoi?: string | null
          date_fin_phase?: string | null
          date_signature?: string | null
          date_validite?: string | null
          date_validite_manuelle?: boolean
          dates_snapshot?: Json | null
          ecart_progbat_motif?: string | null
          est_modele?: boolean
          famille_id?: string | null
          fichier_source?: string | null
          heures_be_fige?: number | null
          id?: string
          joindre_cgv?: boolean
          libelle?: string | null
          livre_le?: string | null
          livre_par?: string | null
          modele_actif?: boolean
          modele_categorie?: string | null
          modele_defaut?: boolean
          modele_description?: string | null
          modele_nom?: string | null
          modele_origine_id?: string | null
          modifie_par_humain_id?: string | null
          modifie_par_humain_le?: string | null
          montant_ht?: number | null
          motif_tva?: string | null
          motif_tva_texte?: string | null
          non_retenue_le?: string | null
          note_mcp?: string | null
          note_mcp_coches?: NonNullable<Json>
          numero: string
          numero_progbat?: string | null
          numero_progbat_provisoire?: string | null
          pennylane_etat?: string | null
          pennylane_lien?: string | null
          pennylane_numero?: string | null
          pennylane_options_retenues?: string[] | null
          pennylane_quote_id?: string | null
          pennylane_total_ht?: number | null
          pennylane_transfere_le?: string | null
          pennylane_transfere_par?: string | null
          progbat_finalise_le?: string | null
          progbat_finalise_par?: string | null
          redige_dans_staffing?: boolean
          remise_mode?: string
          remise_valeur?: number | null
          revision?: number | null
          signataire_email?: string | null
          signataire_nom?: string | null
          signataire_prenom?: string | null
          signataire_telephone?: string | null
          signe_vers_fabrication_le?: string | null
          statut?: Database["public"]["Enums"]["devis_statut"]
          statut_redaction?:
            | Database["public"]["Enums"]["devis_redaction_statut"]
            | null
          supprime_le?: string | null
          supprime_par?: string | null
          total_progbat?: number | null
          totaux_snapshot?: Json | null
          transfere_progbat_le?: string | null
          transfere_progbat_par?: string | null
          travaux_debut?: string | null
          travaux_duree_jours?: number | null
          travaux_libelle?: string | null
          tva_pct?: number | null
          updated_at?: string
          valide_le?: string | null
          valide_par?: string | null
          validite_jours?: number | null
          version?: number
          version_precedente_id?: string | null
        }
        Update: {
          a_relire_le?: string | null
          affaire_id?: string | null
          anciens_numeros?: string[]
          archive?: boolean
          auteur_id?: string | null
          chantier_adresse?: string | null
          classe_sans_suite_le?: string | null
          classe_sans_suite_par?: string | null
          cle_externe?: string | null
          client_final_id?: string | null
          client_id?: string | null
          coef_materiaux_defaut?: number | null
          contact_id?: string | null
          created_at?: string
          cree_par_mcp?: boolean
          date_debut_phase?: string | null
          date_devis?: string | null
          date_envoi?: string | null
          date_fin_phase?: string | null
          date_signature?: string | null
          date_validite?: string | null
          date_validite_manuelle?: boolean
          dates_snapshot?: Json | null
          ecart_progbat_motif?: string | null
          est_modele?: boolean
          famille_id?: string | null
          fichier_source?: string | null
          heures_be_fige?: number | null
          id?: string
          joindre_cgv?: boolean
          libelle?: string | null
          livre_le?: string | null
          livre_par?: string | null
          modele_actif?: boolean
          modele_categorie?: string | null
          modele_defaut?: boolean
          modele_description?: string | null
          modele_nom?: string | null
          modele_origine_id?: string | null
          modifie_par_humain_id?: string | null
          modifie_par_humain_le?: string | null
          montant_ht?: number | null
          motif_tva?: string | null
          motif_tva_texte?: string | null
          non_retenue_le?: string | null
          note_mcp?: string | null
          note_mcp_coches?: NonNullable<Json>
          numero?: string
          numero_progbat?: string | null
          numero_progbat_provisoire?: string | null
          pennylane_etat?: string | null
          pennylane_lien?: string | null
          pennylane_numero?: string | null
          pennylane_options_retenues?: string[] | null
          pennylane_quote_id?: string | null
          pennylane_total_ht?: number | null
          pennylane_transfere_le?: string | null
          pennylane_transfere_par?: string | null
          progbat_finalise_le?: string | null
          progbat_finalise_par?: string | null
          redige_dans_staffing?: boolean
          remise_mode?: string
          remise_valeur?: number | null
          revision?: number | null
          signataire_email?: string | null
          signataire_nom?: string | null
          signataire_prenom?: string | null
          signataire_telephone?: string | null
          signe_vers_fabrication_le?: string | null
          statut?: Database["public"]["Enums"]["devis_statut"]
          statut_redaction?:
            | Database["public"]["Enums"]["devis_redaction_statut"]
            | null
          supprime_le?: string | null
          supprime_par?: string | null
          total_progbat?: number | null
          totaux_snapshot?: Json | null
          transfere_progbat_le?: string | null
          transfere_progbat_par?: string | null
          travaux_debut?: string | null
          travaux_duree_jours?: number | null
          travaux_libelle?: string | null
          tva_pct?: number | null
          updated_at?: string
          valide_le?: string | null
          valide_par?: string | null
          validite_jours?: number | null
          version?: number
          version_precedente_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "devis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "devis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_client_final_id_fkey"
            columns: ["client_final_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "client_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_famille_id_fkey"
            columns: ["famille_id"]
            isOneToOne: false
            referencedRelation: "devis_familles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_livre_par_fkey"
            columns: ["livre_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_modele_origine_id_fkey"
            columns: ["modele_origine_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_modele_origine_id_fkey"
            columns: ["modele_origine_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "devis_version_precedente_id_fkey"
            columns: ["version_precedente_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_version_precedente_id_fkey"
            columns: ["version_precedente_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      devis_cgv_versions: {
        Row: {
          created_at: string
          created_by: string
          date_effet: string
          id: string
          texte: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          date_effet: string
          id?: string
          texte: string
        }
        Update: {
          created_at?: string
          created_by?: string
          date_effet?: string
          id?: string
          texte?: string
        }
        Relationships: [
          {
            foreignKeyName: "devis_cgv_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      devis_controles_journal: {
        Row: {
          auteur: string
          avertissements_confirmes: boolean
          cible: Database["public"]["Enums"]["devis_redaction_statut"]
          confirmation: string | null
          controles: NonNullable<Json>
          created_at: string
          devis_id: string
          empreinte: string
          id: string
          source: string
          transaction_id: number
        }
        ComputedFields: never
        Insert: {
          auteur: string
          avertissements_confirmes?: boolean
          cible: Database["public"]["Enums"]["devis_redaction_statut"]
          confirmation?: string | null
          controles: NonNullable<Json>
          created_at?: string
          devis_id: string
          empreinte: string
          id?: string
          source: string
          transaction_id: number
        }
        Update: {
          auteur?: string
          avertissements_confirmes?: boolean
          cible?: Database["public"]["Enums"]["devis_redaction_statut"]
          confirmation?: string | null
          controles?: NonNullable<Json>
          created_at?: string
          devis_id?: string
          empreinte?: string
          id?: string
          source?: string
          transaction_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "devis_controles_journal_auteur_fkey"
            columns: ["auteur"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_controles_journal_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_controles_journal_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      devis_deletion_log: {
        Row: {
          action: string
          affaire_id: string | null
          affaire_numero: string | null
          created_at: string
          deleted_by: string
          deleted_by_email: string | null
          devis_id: string
          devis_numero: string | null
          fichier_hash: string | null
          fichier_nom: string | null
          heures_preservees: number
          heures_supprimees: number
          id: string
          objets_archives: number
          objets_supprimes: number
          postes_supprimes: number
        }
        ComputedFields: never
        Insert: {
          action: string
          affaire_id?: string | null
          affaire_numero?: string | null
          created_at?: string
          deleted_by: string
          deleted_by_email?: string | null
          devis_id: string
          devis_numero?: string | null
          fichier_hash?: string | null
          fichier_nom?: string | null
          heures_preservees?: number
          heures_supprimees?: number
          id?: string
          objets_archives?: number
          objets_supprimes?: number
          postes_supprimes?: number
        }
        Update: {
          action?: string
          affaire_id?: string | null
          affaire_numero?: string | null
          created_at?: string
          deleted_by?: string
          deleted_by_email?: string | null
          devis_id?: string
          devis_numero?: string | null
          fichier_hash?: string | null
          fichier_nom?: string | null
          heures_preservees?: number
          heures_supprimees?: number
          id?: string
          objets_archives?: number
          objets_supprimes?: number
          postes_supprimes?: number
        }
        Relationships: []
      }
      devis_deplacements_journal: {
        Row: {
          affaire_cible_id: string
          affaire_origine_id: string
          auteur: string
          client_choix: string | null
          consequences: NonNullable<Json>
          cree_le: string
          devis_id: string
          famille: string[]
          id: string
          motif_code: string
          motif_texte: string | null
          origine_archivee: boolean
        }
        ComputedFields: never
        Insert: {
          affaire_cible_id: string
          affaire_origine_id: string
          auteur: string
          client_choix?: string | null
          consequences?: NonNullable<Json>
          cree_le?: string
          devis_id: string
          famille: string[]
          id?: string
          motif_code: string
          motif_texte?: string | null
          origine_archivee?: boolean
        }
        Update: {
          affaire_cible_id?: string
          affaire_origine_id?: string
          auteur?: string
          client_choix?: string | null
          consequences?: NonNullable<Json>
          cree_le?: string
          devis_id?: string
          famille?: string[]
          id?: string
          motif_code?: string
          motif_texte?: string | null
          origine_archivee?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "devis_deplacements_journal_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_deplacements_journal_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      devis_exports: {
        Row: {
          cree_le: string
          cree_par: string
          devis_id: string
          fiche: Json | null
          filigrane: boolean
          format: string
          id: string
          niveau: string
          statut_redaction: string
          storage_path: string
          taille_octets: number | null
          version: number
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          cree_par: string
          devis_id: string
          fiche?: Json | null
          filigrane?: boolean
          format?: string
          id?: string
          niveau: string
          statut_redaction: string
          storage_path: string
          taille_octets?: number | null
          version: number
        }
        Update: {
          cree_le?: string
          cree_par?: string
          devis_id?: string
          fiche?: Json | null
          filigrane?: boolean
          format?: string
          id?: string
          niveau?: string
          statut_redaction?: string
          storage_path?: string
          taille_octets?: number | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "devis_exports_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_exports_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      devis_familles: {
        Row: {
          affaire_id: string
          cree_le: string
          cree_par: string | null
          groupe_options_id: string | null
          id: string
          intitule: string | null
          numero_base: string
          rang: number | null
          reference_famille_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          cree_le?: string
          cree_par?: string | null
          groupe_options_id?: string | null
          id?: string
          intitule?: string | null
          numero_base: string
          rang?: number | null
          reference_famille_id?: string | null
          type?: string
        }
        Update: {
          affaire_id?: string
          cree_le?: string
          cree_par?: string | null
          groupe_options_id?: string | null
          id?: string
          intitule?: string | null
          numero_base?: string
          rang?: number | null
          reference_famille_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "devis_familles_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_familles_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "devis_familles_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_familles_reference_famille_id_fkey"
            columns: ["reference_famille_id"]
            isOneToOne: false
            referencedRelation: "devis_familles"
            referencedColumns: ["id"]
          },
        ]
      }
      devis_fiches_journal: {
        Row: {
          acteur: string | null
          action: string
          champs: string[]
          cible: string
          cible_id: string
          created_at: string
          devis_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          acteur?: string | null
          action: string
          champs?: string[]
          cible: string
          cible_id: string
          created_at?: string
          devis_id: string
          id?: string
        }
        Update: {
          acteur?: string | null
          action?: string
          champs?: string[]
          cible?: string
          cible_id?: string
          created_at?: string
          devis_id?: string
          id?: string
        }
        Relationships: []
      }
      devis_heures: {
        Row: {
          cout_revient: number | null
          created_at: string
          heures: number
          id: string
          ligne_id: string
          montant_force: number | null
          niveau: string
          ordre: number
          par_unite: boolean
          poste_id: string
          supprime_le: string | null
          taux_grille: number | null
          taux_vente: number
        }
        ComputedFields: never
        Insert: {
          cout_revient?: number | null
          created_at?: string
          heures?: number
          id?: string
          ligne_id: string
          montant_force?: number | null
          niveau: string
          ordre?: number
          par_unite?: boolean
          poste_id: string
          supprime_le?: string | null
          taux_grille?: number | null
          taux_vente?: number
        }
        Update: {
          cout_revient?: number | null
          created_at?: string
          heures?: number
          id?: string
          ligne_id?: string
          montant_force?: number | null
          niveau?: string
          ordre?: number
          par_unite?: boolean
          poste_id?: string
          supprime_le?: string | null
          taux_grille?: number | null
          taux_vente?: number
        }
        Relationships: [
          {
            foreignKeyName: "devis_heures_ligne_id_fkey"
            columns: ["ligne_id"]
            isOneToOne: false
            referencedRelation: "devis_lignes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_heures_poste_id_fkey"
            columns: ["poste_id"]
            isOneToOne: false
            referencedRelation: "devis_postes_ref"
            referencedColumns: ["id"]
          },
        ]
      }
      devis_imports: {
        Row: {
          affaire_id: string | null
          affaire_nom: string | null
          affaire_numero: string | null
          created_at: string
          devis_id: string | null
          devis_numero: string | null
          fichier_hash: string
          fichier_nom: string
          id: string
          postes_count: number
          total_heures: number
          total_montant_ht: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          affaire_nom?: string | null
          affaire_numero?: string | null
          created_at?: string
          devis_id?: string | null
          devis_numero?: string | null
          fichier_hash: string
          fichier_nom: string
          id?: string
          postes_count?: number
          total_heures?: number
          total_montant_ht?: number | null
          user_id: string
        }
        Update: {
          affaire_id?: string | null
          affaire_nom?: string | null
          affaire_numero?: string | null
          created_at?: string
          devis_id?: string | null
          devis_numero?: string | null
          fichier_hash?: string
          fichier_nom?: string
          id?: string
          postes_count?: number
          total_heures?: number
          total_montant_ht?: number | null
          user_id?: string
        }
        Relationships: []
      }
      devis_lignes: {
        Row: {
          created_at: string
          deplace_groupe: string | null
          descriptif_client: string | null
          devis_id: string
          finition: string | null
          hauteur_mm: number | null
          id: string
          interne: boolean
          largeur_mm: number | null
          libelle: string | null
          longueur_mm: number | null
          option_incluse: boolean
          ordre: number
          parent_avant: string | null
          parent_id: string | null
          quantite: number
          source_ligne_id: string | null
          suppression_groupe: string | null
          supprime_le: string | null
          supprime_par: string | null
          texte: string | null
          type: Database["public"]["Enums"]["devis_ligne_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deplace_groupe?: string | null
          descriptif_client?: string | null
          devis_id: string
          finition?: string | null
          hauteur_mm?: number | null
          id?: string
          interne?: boolean
          largeur_mm?: number | null
          libelle?: string | null
          longueur_mm?: number | null
          option_incluse?: boolean
          ordre?: number
          parent_avant?: string | null
          parent_id?: string | null
          quantite?: number
          source_ligne_id?: string | null
          suppression_groupe?: string | null
          supprime_le?: string | null
          supprime_par?: string | null
          texte?: string | null
          type: Database["public"]["Enums"]["devis_ligne_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          deplace_groupe?: string | null
          descriptif_client?: string | null
          devis_id?: string
          finition?: string | null
          hauteur_mm?: number | null
          id?: string
          interne?: boolean
          largeur_mm?: number | null
          libelle?: string | null
          longueur_mm?: number | null
          option_incluse?: boolean
          ordre?: number
          parent_avant?: string | null
          parent_id?: string | null
          quantite?: number
          source_ligne_id?: string | null
          suppression_groupe?: string | null
          supprime_le?: string | null
          supprime_par?: string | null
          texte?: string | null
          type?: Database["public"]["Enums"]["devis_ligne_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "devis_lignes_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_lignes_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "devis_lignes_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "devis_lignes"
            referencedColumns: ["id"]
          },
        ]
      }
      devis_lignes_libres: {
        Row: {
          categorie: string
          coefficient: number
          created_at: string
          designation: string
          forfait_cle: string | null
          heures_info: number | null
          id: string
          ligne_id: string
          ordre: number
          par_unite: boolean
          poste_info_id: string | null
          prix_achat: number | null
          prix_forfait: number | null
          quantite: number
          supprime_le: string | null
          unite: string | null
        }
        ComputedFields: never
        Insert: {
          categorie?: string
          coefficient?: number
          created_at?: string
          designation: string
          forfait_cle?: string | null
          heures_info?: number | null
          id?: string
          ligne_id: string
          ordre?: number
          par_unite?: boolean
          poste_info_id?: string | null
          prix_achat?: number | null
          prix_forfait?: number | null
          quantite?: number
          supprime_le?: string | null
          unite?: string | null
        }
        Update: {
          categorie?: string
          coefficient?: number
          created_at?: string
          designation?: string
          forfait_cle?: string | null
          heures_info?: number | null
          id?: string
          ligne_id?: string
          ordre?: number
          par_unite?: boolean
          poste_info_id?: string | null
          prix_achat?: number | null
          prix_forfait?: number | null
          quantite?: number
          supprime_le?: string | null
          unite?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "devis_lignes_libres_ligne_id_fkey"
            columns: ["ligne_id"]
            isOneToOne: false
            referencedRelation: "devis_lignes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_lignes_libres_poste_info_id_fkey"
            columns: ["poste_info_id"]
            isOneToOne: false
            referencedRelation: "devis_postes_ref"
            referencedColumns: ["id"]
          },
        ]
      }
      devis_materiaux: {
        Row: {
          aide_conversion: Json | null
          ajoute_par_mcp: boolean
          coefficient: number
          created_at: string
          created_by: string | null
          date_tarif: string | null
          designation: string
          epaisseur_mm: number | null
          epaisseur_supposee: boolean
          epaisseur_verifiee_le: string | null
          epaisseur_verifiee_par: string | null
          fournisseur: string | null
          id: string
          largeur_mm: number | null
          ligne_id: string
          longueur_mm: number | null
          materiau_id: string | null
          ordre: number
          prix_achat: number
          propose_catalogue: boolean
          quantite: number
          ref: string | null
          supprime_le: string | null
          unite: string | null
        }
        ComputedFields: never
        Insert: {
          aide_conversion?: Json | null
          ajoute_par_mcp?: boolean
          coefficient?: number
          created_at?: string
          created_by?: string | null
          date_tarif?: string | null
          designation: string
          epaisseur_mm?: number | null
          epaisseur_supposee?: boolean
          epaisseur_verifiee_le?: string | null
          epaisseur_verifiee_par?: string | null
          fournisseur?: string | null
          id?: string
          largeur_mm?: number | null
          ligne_id: string
          longueur_mm?: number | null
          materiau_id?: string | null
          ordre?: number
          prix_achat?: number
          propose_catalogue?: boolean
          quantite?: number
          ref?: string | null
          supprime_le?: string | null
          unite?: string | null
        }
        Update: {
          aide_conversion?: Json | null
          ajoute_par_mcp?: boolean
          coefficient?: number
          created_at?: string
          created_by?: string | null
          date_tarif?: string | null
          designation?: string
          epaisseur_mm?: number | null
          epaisseur_supposee?: boolean
          epaisseur_verifiee_le?: string | null
          epaisseur_verifiee_par?: string | null
          fournisseur?: string | null
          id?: string
          largeur_mm?: number | null
          ligne_id?: string
          longueur_mm?: number | null
          materiau_id?: string | null
          ordre?: number
          prix_achat?: number
          propose_catalogue?: boolean
          quantite?: number
          ref?: string | null
          supprime_le?: string | null
          unite?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "devis_materiaux_ligne_id_fkey"
            columns: ["ligne_id"]
            isOneToOne: false
            referencedRelation: "devis_lignes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_materiaux_materiau_id_fkey"
            columns: ["materiau_id"]
            isOneToOne: false
            referencedRelation: "materiaux_catalogue"
            referencedColumns: ["id"]
          },
        ]
      }
      devis_mcp_journal: {
        Row: {
          affaire_id: string | null
          apercu: NonNullable<Json>
          arguments: NonNullable<Json>
          auteur: string | null
          client_id: string | null
          cree_le: string
          devis_id: string | null
          id: string
          mode: string | null
          outil: string
          resultat: NonNullable<Json>
          statut: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          apercu?: NonNullable<Json>
          arguments?: NonNullable<Json>
          auteur?: string | null
          client_id?: string | null
          cree_le?: string
          devis_id?: string | null
          id?: string
          mode?: string | null
          outil: string
          resultat?: NonNullable<Json>
          statut: string
        }
        Update: {
          affaire_id?: string | null
          apercu?: NonNullable<Json>
          arguments?: NonNullable<Json>
          auteur?: string | null
          client_id?: string | null
          cree_le?: string
          devis_id?: string | null
          id?: string
          mode?: string | null
          outil?: string
          resultat?: NonNullable<Json>
          statut?: string
        }
        Relationships: []
      }
      devis_parametres: {
        Row: {
          cle: string
          created_at: string
          created_by: string | null
          date_effet: string
          id: string
          unite: string | null
          valeur: number | null
        }
        ComputedFields: never
        Insert: {
          cle: string
          created_at?: string
          created_by?: string | null
          date_effet?: string
          id?: string
          unite?: string | null
          valeur?: number | null
        }
        Update: {
          cle?: string
          created_at?: string
          created_by?: string | null
          date_effet?: string
          id?: string
          unite?: string | null
          valeur?: number | null
        }
        Relationships: []
      }
      devis_photos: {
        Row: {
          deleted_at: string | null
          deleted_by: string | null
          devis_id: string
          height: number | null
          id: string
          legende: string | null
          ligne_id: string
          mime: string | null
          ordre: number
          size_bytes: number | null
          source_document_id: string | null
          storage_path: string
          thumb_path: string | null
          uploaded_at: string
          uploaded_by: string | null
          visible_client: boolean
          width: number | null
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string | null
          deleted_by?: string | null
          devis_id: string
          height?: number | null
          id?: string
          legende?: string | null
          ligne_id: string
          mime?: string | null
          ordre?: number
          size_bytes?: number | null
          source_document_id?: string | null
          storage_path: string
          thumb_path?: string | null
          uploaded_at?: string
          uploaded_by?: string | null
          visible_client?: boolean
          width?: number | null
        }
        Update: {
          deleted_at?: string | null
          deleted_by?: string | null
          devis_id?: string
          height?: number | null
          id?: string
          legende?: string | null
          ligne_id?: string
          mime?: string | null
          ordre?: number
          size_bytes?: number | null
          source_document_id?: string | null
          storage_path?: string
          thumb_path?: string | null
          uploaded_at?: string
          uploaded_by?: string | null
          visible_client?: boolean
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "devis_photos_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_photos_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "devis_photos_ligne_id_fkey"
            columns: ["ligne_id"]
            isOneToOne: false
            referencedRelation: "devis_lignes"
            referencedColumns: ["id"]
          },
        ]
      }
      devis_postes: {
        Row: {
          created_at: string
          devis_id: string
          heures_prevues: number
          id: string
          libelle_source: string | null
          metier_id: number
          montant_ht: number | null
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          devis_id: string
          heures_prevues?: number
          id?: string
          libelle_source?: string | null
          metier_id: number
          montant_ht?: number | null
          notes?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          devis_id?: string
          heures_prevues?: number
          id?: string
          libelle_source?: string | null
          metier_id?: number
          montant_ht?: number | null
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "devis_postes_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_postes_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "devis_postes_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_postes_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "devis_postes_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "devis_postes_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      devis_postes_ref: {
        Row: {
          actif: boolean
          code: string
          compte_be: boolean
          created_at: string
          id: string
          libelle: string
          metier_id: number | null
          ordre: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          code: string
          compte_be?: boolean
          created_at?: string
          id?: string
          libelle: string
          metier_id?: number | null
          ordre?: number
          updated_at?: string
        }
        Update: {
          actif?: boolean
          code?: string
          compte_be?: boolean
          created_at?: string
          id?: string
          libelle?: string
          metier_id?: number | null
          ordre?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "devis_postes_ref_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_postes_ref_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "devis_postes_ref_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "devis_postes_ref_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      devis_propositions_photos: {
        Row: {
          appels: number
          canal: string
          cout_estime_eur: number
          cout_reel_eur: number | null
          cree_le: string
          demande_par: string
          devis_id: string
          duree_ms: number | null
          expire_le: string
          id: string
          modele: string
          propositions: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          appels: number
          canal: string
          cout_estime_eur: number
          cout_reel_eur?: number | null
          cree_le?: string
          demande_par?: string
          devis_id: string
          duree_ms?: number | null
          expire_le?: string
          id?: string
          modele: string
          propositions: NonNullable<Json>
        }
        Update: {
          appels?: number
          canal?: string
          cout_estime_eur?: number
          cout_reel_eur?: number | null
          cree_le?: string
          demande_par?: string
          devis_id?: string
          duree_ms?: number | null
          expire_le?: string
          id?: string
          modele?: string
          propositions?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "devis_propositions_photos_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_propositions_photos_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      devis_rangs: {
        Row: {
          affaire_id: string
          dernier_rang: number
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          dernier_rang: number
        }
        Update: {
          affaire_id?: string
          dernier_rang?: number
        }
        Relationships: [
          {
            foreignKeyName: "devis_rangs_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_rangs_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "devis_rangs_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      devis_snapshot_couts: {
        Row: {
          cout_total: number | null
          detail: Json | null
          devis_id: string
          fige_le: string
          marge: Json | null
        }
        ComputedFields: never
        Insert: {
          cout_total?: number | null
          detail?: Json | null
          devis_id: string
          fige_le?: string
          marge?: Json | null
        }
        Update: {
          cout_total?: number | null
          detail?: Json | null
          devis_id?: string
          fige_le?: string
          marge?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "devis_snapshot_couts_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: true
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_snapshot_couts_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: true
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      devis_statuts_journal: {
        Row: {
          affaire_id: string | null
          auteur: string
          consequences: NonNullable<Json>
          cree_le: string
          de: Database["public"]["Enums"]["devis_redaction_statut"]
          devis_id: string
          id: string
          motif_code: string
          motif_texte: string | null
          nouvelle_version_id: string | null
          vers: Database["public"]["Enums"]["devis_redaction_statut"]
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          auteur: string
          consequences?: NonNullable<Json>
          cree_le?: string
          de: Database["public"]["Enums"]["devis_redaction_statut"]
          devis_id: string
          id?: string
          motif_code: string
          motif_texte?: string | null
          nouvelle_version_id?: string | null
          vers: Database["public"]["Enums"]["devis_redaction_statut"]
        }
        Update: {
          affaire_id?: string | null
          auteur?: string
          consequences?: NonNullable<Json>
          cree_le?: string
          de?: Database["public"]["Enums"]["devis_redaction_statut"]
          devis_id?: string
          id?: string
          motif_code?: string
          motif_texte?: string | null
          nouvelle_version_id?: string | null
          vers?: Database["public"]["Enums"]["devis_redaction_statut"]
        }
        Relationships: [
          {
            foreignKeyName: "devis_statuts_journal_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_statuts_journal_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      devis_taux: {
        Row: {
          cout_revient: number | null
          created_at: string
          created_by: string | null
          date_effet: string
          id: string
          niveau: string
          par_defaut: boolean
          poste_id: string
          taux_vente: number | null
        }
        ComputedFields: never
        Insert: {
          cout_revient?: number | null
          created_at?: string
          created_by?: string | null
          date_effet?: string
          id?: string
          niveau: string
          par_defaut?: boolean
          poste_id: string
          taux_vente?: number | null
        }
        Update: {
          cout_revient?: number | null
          created_at?: string
          created_by?: string | null
          date_effet?: string
          id?: string
          niveau?: string
          par_defaut?: boolean
          poste_id?: string
          taux_vente?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "devis_taux_poste_id_fkey"
            columns: ["poste_id"]
            isOneToOne: false
            referencedRelation: "devis_postes_ref"
            referencedColumns: ["id"]
          },
        ]
      }
      devis_taux_historique: {
        Row: {
          ancien: Json | null
          auteur: string | null
          cree_le: string
          id: string
          nouveau: Json | null
          objet: string
          ref_id: string
        }
        ComputedFields: never
        Insert: {
          ancien?: Json | null
          auteur?: string | null
          cree_le?: string
          id?: string
          nouveau?: Json | null
          objet: string
          ref_id: string
        }
        Update: {
          ancien?: Json | null
          auteur?: string | null
          cree_le?: string
          id?: string
          nouveau?: Json | null
          objet?: string
          ref_id?: string
        }
        Relationships: []
      }
      devis_textes_historique: {
        Row: {
          apres: string | null
          auteur_id: string | null
          avant: string | null
          cible: string
          cree_le: string
          devis_id: string
          id: string
          ligne_id: string | null
          restaure_depuis: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          apres?: string | null
          auteur_id?: string | null
          avant?: string | null
          cible: string
          cree_le?: string
          devis_id: string
          id?: string
          ligne_id?: string | null
          restaure_depuis?: string | null
          source: string
        }
        Update: {
          apres?: string | null
          auteur_id?: string | null
          avant?: string | null
          cible?: string
          cree_le?: string
          devis_id?: string
          id?: string
          ligne_id?: string | null
          restaure_depuis?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "devis_textes_historique_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_textes_historique_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "devis_textes_historique_ligne_id_fkey"
            columns: ["ligne_id"]
            isOneToOne: false
            referencedRelation: "devis_lignes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_textes_historique_restaure_depuis_fkey"
            columns: ["restaure_depuis"]
            isOneToOne: false
            referencedRelation: "devis_textes_historique"
            referencedColumns: ["id"]
          },
        ]
      }
      dispos_intervenants: {
        Row: {
          a_valider: boolean
          actif: boolean
          caces: string[]
          caces_autre: string | null
          cree_le: string
          email_terrain: string | null
          employe_id: string | null
          employes_refuses: string[]
          est_chef_equipe_terrain: boolean
          id: string
          jeton_hash: string | null
          nom: string
          nom_normalise: string
          permis: string[]
          poste_terrain: string | null
          prenom: string
          statut_terrain: string | null
          telephone: string
        }
        ComputedFields: never
        Insert: {
          a_valider?: boolean
          actif?: boolean
          caces?: string[]
          caces_autre?: string | null
          cree_le?: string
          email_terrain?: string | null
          employe_id?: string | null
          employes_refuses?: string[]
          est_chef_equipe_terrain?: boolean
          id?: string
          jeton_hash?: string | null
          nom: string
          nom_normalise?: string
          permis?: string[]
          poste_terrain?: string | null
          prenom: string
          statut_terrain?: string | null
          telephone: string
        }
        Update: {
          a_valider?: boolean
          actif?: boolean
          caces?: string[]
          caces_autre?: string | null
          cree_le?: string
          email_terrain?: string | null
          employe_id?: string | null
          employes_refuses?: string[]
          est_chef_equipe_terrain?: boolean
          id?: string
          jeton_hash?: string | null
          nom?: string
          nom_normalise?: string
          permis?: string[]
          poste_terrain?: string | null
          prenom?: string
          statut_terrain?: string | null
          telephone?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispos_intervenants_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      dispos_jours: {
        Row: {
          id: string
          intervenant_id: string
          jour: string
          journee: boolean
          maj_le: string
          maj_par: string | null
          pas_dispo: boolean
          soiree: boolean
          source: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          intervenant_id: string
          jour: string
          journee?: boolean
          maj_le?: string
          maj_par?: string | null
          pas_dispo?: boolean
          soiree?: boolean
          source?: string
        }
        Update: {
          id?: string
          intervenant_id?: string
          jour?: string
          journee?: boolean
          maj_le?: string
          maj_par?: string | null
          pas_dispo?: boolean
          soiree?: boolean
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispos_jours_intervenant_id_fkey"
            columns: ["intervenant_id"]
            isOneToOne: false
            referencedRelation: "dispos_intervenants"
            referencedColumns: ["id"]
          },
        ]
      }
      dispos_notes: {
        Row: {
          envoye_le: string
          intervenant_id: string
          note: string | null
          semaine: string
        }
        ComputedFields: never
        Insert: {
          envoye_le?: string
          intervenant_id: string
          note?: string | null
          semaine: string
        }
        Update: {
          envoye_le?: string
          intervenant_id?: string
          note?: string | null
          semaine?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispos_notes_intervenant_id_fkey"
            columns: ["intervenant_id"]
            isOneToOne: false
            referencedRelation: "dispos_intervenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispos_notes_semaine_fkey"
            columns: ["semaine"]
            isOneToOne: false
            referencedRelation: "dispos_semaines"
            referencedColumns: ["debut"]
          },
        ]
      }
      dispos_rate_limit: {
        Row: {
          cle: string
          fenetre: string
          nb: number
        }
        ComputedFields: never
        Insert: {
          cle: string
          fenetre: string
          nb?: number
        }
        Update: {
          cle?: string
          fenetre?: string
          nb?: number
        }
        Relationships: []
      }
      dispos_semaines: {
        Row: {
          cree_le: string
          debut: string
          heure_limite: string
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          debut: string
          heure_limite: string
        }
        Update: {
          cree_le?: string
          debut?: string
          heure_limite?: string
        }
        Relationships: []
      }
      emails_entrants: {
        Row: {
          archived_outlook: boolean
          attachments_count: number
          body_content_type: string | null
          body_full: string | null
          body_html: string | null
          body_preview: string | null
          candidature_id: string | null
          categorie_ia: Database["public"]["Enums"]["email_categorie"] | null
          classement_pj: Json | null
          client_a_identifier: boolean
          client_id: string | null
          confiance_ia: number | null
          contact_id: string | null
          conversation_id: string | null
          created_at: string
          dismiss_reason: string | null
          from_email: string
          from_name: string | null
          has_attachments: boolean
          id: string
          internet_message_id: string | null
          message_id_outlook: string
          metadata_ia: NonNullable<Json>
          motif_classement: string | null
          opportunite_id: string | null
          raw_payload: Json | null
          received_at: string
          source_boite: string
          statut: Database["public"]["Enums"]["email_statut"]
          subject: string | null
          transmis_par: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_outlook?: boolean
          attachments_count?: number
          body_content_type?: string | null
          body_full?: string | null
          body_html?: string | null
          body_preview?: string | null
          candidature_id?: string | null
          categorie_ia?: Database["public"]["Enums"]["email_categorie"] | null
          classement_pj?: Json | null
          client_a_identifier?: boolean
          client_id?: string | null
          confiance_ia?: number | null
          contact_id?: string | null
          conversation_id?: string | null
          created_at?: string
          dismiss_reason?: string | null
          from_email: string
          from_name?: string | null
          has_attachments?: boolean
          id?: string
          internet_message_id?: string | null
          message_id_outlook: string
          metadata_ia?: NonNullable<Json>
          motif_classement?: string | null
          opportunite_id?: string | null
          raw_payload?: Json | null
          received_at: string
          source_boite?: string
          statut?: Database["public"]["Enums"]["email_statut"]
          subject?: string | null
          transmis_par?: string | null
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Update: {
          archived_outlook?: boolean
          attachments_count?: number
          body_content_type?: string | null
          body_full?: string | null
          body_html?: string | null
          body_preview?: string | null
          candidature_id?: string | null
          categorie_ia?: Database["public"]["Enums"]["email_categorie"] | null
          classement_pj?: Json | null
          client_a_identifier?: boolean
          client_id?: string | null
          confiance_ia?: number | null
          contact_id?: string | null
          conversation_id?: string | null
          created_at?: string
          dismiss_reason?: string | null
          from_email?: string
          from_name?: string | null
          has_attachments?: boolean
          id?: string
          internet_message_id?: string | null
          message_id_outlook?: string
          metadata_ia?: NonNullable<Json>
          motif_classement?: string | null
          opportunite_id?: string | null
          raw_payload?: Json | null
          received_at?: string
          source_boite?: string
          statut?: Database["public"]["Enums"]["email_statut"]
          subject?: string | null
          transmis_par?: string | null
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "emails_entrants_candidature_fk"
            columns: ["candidature_id"]
            isOneToOne: false
            referencedRelation: "candidatures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emails_entrants_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emails_entrants_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "client_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      employe_metiers: {
        Row: {
          employe_id: string
          id: number
          metier_id: number
          niveau: Database["public"]["Enums"]["competence_niveau"]
        }
        ComputedFields: never
        Insert: {
          employe_id: string
          id?: number
          metier_id: number
          niveau?: Database["public"]["Enums"]["competence_niveau"]
        }
        Update: {
          employe_id?: string
          id?: number
          metier_id?: number
          niveau?: Database["public"]["Enums"]["competence_niveau"]
        }
        Relationships: [
          {
            foreignKeyName: "employe_metiers_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employe_metiers_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employe_metiers_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "employe_metiers_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "employe_metiers_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      employes: {
        Row: {
          a_completer: boolean
          actif: boolean
          adresse: string | null
          agence_interim: string | null
          caces: string[]
          categories_permis: Database["public"]["Enums"]["categorie_permis"][]
          code_postal: string | null
          competences_polyvalentes: NonNullable<Json>
          created_at: string
          date_entree: string | null
          date_naissance: string | null
          date_sortie: string | null
          email: string | null
          est_cadre: boolean
          est_chef_equipe_terrain: boolean
          est_livreur: boolean
          forfait: boolean
          fusionne_dans: string | null
          fusionne_le: string | null
          historique_qualite: NonNullable<Json>
          id: string
          is_apprenti: boolean
          matricule_silae: string | null
          metier_principal_id: number
          metiers_secondaires: number[]
          mobile: string | null
          niveau_seniorite: number
          nom: string
          non_staffing: boolean
          notes: string | null
          poste_principal: string | null
          prenom: string
          profile_id: string | null
          sous_type_contrat: string | null
          statut_contrat:
            | Database["public"]["Enums"]["statut_contrat_type"]
            | null
          taux_horaire_brut: number | null
          taux_horaire_charge: number | null
          telephone: string | null
          type_contrat: Database["public"]["Enums"]["contrat_type"]
          updated_at: string
          ville: string | null
          rh_int_adresse: string | null
          rh_int_manques: Json | null
          rh_int_personne: Json | null
          rh_int_statut_personne: string | null
        }
        ComputedFields:
          | "rh_int_adresse"
          | "rh_int_manques"
          | "rh_int_personne"
          | "rh_int_statut_personne"
        Insert: {
          a_completer?: boolean
          actif?: boolean
          adresse?: string | null
          agence_interim?: string | null
          caces?: string[]
          categories_permis?: Database["public"]["Enums"]["categorie_permis"][]
          code_postal?: string | null
          competences_polyvalentes?: NonNullable<Json>
          created_at?: string
          date_entree?: string | null
          date_naissance?: string | null
          date_sortie?: string | null
          email?: string | null
          est_cadre?: boolean
          est_chef_equipe_terrain?: boolean
          est_livreur?: boolean
          forfait?: boolean
          fusionne_dans?: string | null
          fusionne_le?: string | null
          historique_qualite?: NonNullable<Json>
          id?: string
          is_apprenti?: boolean
          matricule_silae?: string | null
          metier_principal_id: number
          metiers_secondaires?: number[]
          mobile?: string | null
          niveau_seniorite?: number
          nom: string
          non_staffing?: boolean
          notes?: string | null
          poste_principal?: string | null
          prenom: string
          profile_id?: string | null
          sous_type_contrat?: string | null
          statut_contrat?:
            | Database["public"]["Enums"]["statut_contrat_type"]
            | null
          taux_horaire_brut?: number | null
          taux_horaire_charge?: number | null
          telephone?: string | null
          type_contrat?: Database["public"]["Enums"]["contrat_type"]
          updated_at?: string
          ville?: string | null
        }
        Update: {
          a_completer?: boolean
          actif?: boolean
          adresse?: string | null
          agence_interim?: string | null
          caces?: string[]
          categories_permis?: Database["public"]["Enums"]["categorie_permis"][]
          code_postal?: string | null
          competences_polyvalentes?: NonNullable<Json>
          created_at?: string
          date_entree?: string | null
          date_naissance?: string | null
          date_sortie?: string | null
          email?: string | null
          est_cadre?: boolean
          est_chef_equipe_terrain?: boolean
          est_livreur?: boolean
          forfait?: boolean
          fusionne_dans?: string | null
          fusionne_le?: string | null
          historique_qualite?: NonNullable<Json>
          id?: string
          is_apprenti?: boolean
          matricule_silae?: string | null
          metier_principal_id?: number
          metiers_secondaires?: number[]
          mobile?: string | null
          niveau_seniorite?: number
          nom?: string
          non_staffing?: boolean
          notes?: string | null
          poste_principal?: string | null
          prenom?: string
          profile_id?: string | null
          sous_type_contrat?: string | null
          statut_contrat?:
            | Database["public"]["Enums"]["statut_contrat_type"]
            | null
          taux_horaire_brut?: number | null
          taux_horaire_charge?: number | null
          telephone?: string | null
          type_contrat?: Database["public"]["Enums"]["contrat_type"]
          updated_at?: string
          ville?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employes_fusionne_dans_fkey"
            columns: ["fusionne_dans"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employes_metier_principal_id_fkey"
            columns: ["metier_principal_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employes_metier_principal_id_fkey"
            columns: ["metier_principal_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "employes_metier_principal_id_fkey"
            columns: ["metier_principal_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "employes_metier_principal_id_fkey"
            columns: ["metier_principal_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "employes_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employes_autorisations_vehicules: {
        Row: {
          created_at: string
          created_by: string | null
          date_expiration: string | null
          date_obtention: string | null
          employe_id: string
          fichier_url: string | null
          id: string
          notes: string | null
          numero: string | null
          type_autorisation: Database["public"]["Enums"]["autorisation_vehicule_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date_expiration?: string | null
          date_obtention?: string | null
          employe_id: string
          fichier_url?: string | null
          id?: string
          notes?: string | null
          numero?: string | null
          type_autorisation: Database["public"]["Enums"]["autorisation_vehicule_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_expiration?: string | null
          date_obtention?: string | null
          employe_id?: string
          fichier_url?: string | null
          id?: string
          notes?: string | null
          numero?: string | null
          type_autorisation?: Database["public"]["Enums"]["autorisation_vehicule_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employes_autorisations_vehicules_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      employes_modifications_journal: {
        Row: {
          action: string
          apres: NonNullable<Json>
          auteur: string
          avant: NonNullable<Json>
          cree_le: string
          employe_id: string
          fichier_nom: string | null
          fichier_sha256: string | null
          id: string
          lot_id: string
          origine: string
        }
        ComputedFields: never
        Insert: {
          action: string
          apres?: NonNullable<Json>
          auteur: string
          avant?: NonNullable<Json>
          cree_le?: string
          employe_id: string
          fichier_nom?: string | null
          fichier_sha256?: string | null
          id?: string
          lot_id: string
          origine: string
        }
        Update: {
          action?: string
          apres?: NonNullable<Json>
          auteur?: string
          avant?: NonNullable<Json>
          cree_le?: string
          employe_id?: string
          fichier_nom?: string | null
          fichier_sha256?: string | null
          id?: string
          lot_id?: string
          origine?: string
        }
        Relationships: [
          {
            foreignKeyName: "employes_modifications_journal_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      equipe_demandes: {
        Row: {
          demande_le: string
          demande_par: string
          employe_id: string
          etape_id: string
          id: string
          jour: string
          statut: string
          traite_le: string | null
          traite_par: string | null
        }
        ComputedFields: never
        Insert: {
          demande_le?: string
          demande_par: string
          employe_id: string
          etape_id: string
          id?: string
          jour: string
          statut?: string
          traite_le?: string | null
          traite_par?: string | null
        }
        Update: {
          demande_le?: string
          demande_par?: string
          employe_id?: string
          etape_id?: string
          id?: string
          jour?: string
          statut?: string
          traite_le?: string | null
          traite_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "equipe_demandes_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipe_demandes_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
        ]
      }
      etape_a_rendre: {
        Row: {
          a_qui: string | null
          alerte_le: string | null
          avant: string
          cree_le: string
          etape_id: string
          id: string
          quoi: string
          rendu_le: string | null
        }
        ComputedFields: never
        Insert: {
          a_qui?: string | null
          alerte_le?: string | null
          avant: string
          cree_le?: string
          etape_id: string
          id?: string
          quoi: string
          rendu_le?: string | null
        }
        Update: {
          a_qui?: string | null
          alerte_le?: string | null
          avant?: string
          cree_le?: string
          etape_id?: string
          id?: string
          quoi?: string
          rendu_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "etape_a_rendre_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
        ]
      }
      etape_complements: {
        Row: {
          accorde_au: string | null
          accorde_du: string | null
          chauffeur_employe_id: string | null
          chauffeur_nom: string | null
          chauffeur_portable: string | null
          contraintes: string | null
          demande_le: string | null
          etape_id: string
          ouvre_a: string | null
          stationnement: string | null
          stationnement_document_id: string | null
          stationnement_numero: string | null
          transporteur: string | null
        }
        ComputedFields: never
        Insert: {
          accorde_au?: string | null
          accorde_du?: string | null
          chauffeur_employe_id?: string | null
          chauffeur_nom?: string | null
          chauffeur_portable?: string | null
          contraintes?: string | null
          demande_le?: string | null
          etape_id: string
          ouvre_a?: string | null
          stationnement?: string | null
          stationnement_document_id?: string | null
          stationnement_numero?: string | null
          transporteur?: string | null
        }
        Update: {
          accorde_au?: string | null
          accorde_du?: string | null
          chauffeur_employe_id?: string | null
          chauffeur_nom?: string | null
          chauffeur_portable?: string | null
          contraintes?: string | null
          demande_le?: string | null
          etape_id?: string
          ouvre_a?: string | null
          stationnement?: string | null
          stationnement_document_id?: string | null
          stationnement_numero?: string | null
          transporteur?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "etape_complements_chauffeur_employe_id_fkey"
            columns: ["chauffeur_employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "etape_complements_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: true
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "etape_complements_stationnement_document_id_fkey"
            columns: ["stationnement_document_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      etape_gestes: {
        Row: {
          cle: string
          ligne_id: string
        }
        ComputedFields: never
        Insert: {
          cle: string
          ligne_id: string
        }
        Update: {
          cle?: string
          ligne_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "etape_gestes_ligne_id_fkey"
            columns: ["ligne_id"]
            isOneToOne: false
            referencedRelation: "etape_lignes"
            referencedColumns: ["id"]
          },
        ]
      }
      etape_lignes: {
        Row: {
          charge_par: string | null
          decharge_par: string | null
          etape_id: string
          genre: string
          id: string
          manque: string | null
          manque_par: string | null
          nom: string
          ordre: number
          piece_id: string | null
          quantite: number
          repere: string | null
        }
        ComputedFields: never
        Insert: {
          charge_par?: string | null
          decharge_par?: string | null
          etape_id: string
          genre: string
          id?: string
          manque?: string | null
          manque_par?: string | null
          nom: string
          ordre?: number
          piece_id?: string | null
          quantite?: number
          repere?: string | null
        }
        Update: {
          charge_par?: string | null
          decharge_par?: string | null
          etape_id?: string
          genre?: string
          id?: string
          manque?: string | null
          manque_par?: string | null
          nom?: string
          ordre?: number
          piece_id?: string | null
          quantite?: number
          repere?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "etape_lignes_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "etape_listes"
            referencedColumns: ["etape_id"]
          },
        ]
      }
      etape_listes: {
        Row: {
          cree_le: string
          etape_id: string
          generation: number
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          etape_id: string
          generation?: number
        }
        Update: {
          cree_le?: string
          etape_id?: string
          generation?: number
        }
        Relationships: [
          {
            foreignKeyName: "etape_listes_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: true
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
        ]
      }
      etape_modeles: {
        Row: {
          criteres: string[]
          materiel: NonNullable<Json>
          type: Database["public"]["Enums"]["etape_logistique_type"]
        }
        ComputedFields: never
        Insert: {
          criteres?: string[]
          materiel?: NonNullable<Json>
          type: Database["public"]["Enums"]["etape_logistique_type"]
        }
        Update: {
          criteres?: string[]
          materiel?: NonNullable<Json>
          type?: Database["public"]["Enums"]["etape_logistique_type"]
        }
        Relationships: []
      }
      etape_voyages: {
        Row: {
          adresse: string | null
          cree_le: string
          document_id: string | null
          etape_id: string
          genre: string
          id: string
          lieu: string | null
          numero: string | null
          par: string | null
          reserve: boolean
        }
        ComputedFields: never
        Insert: {
          adresse?: string | null
          cree_le?: string
          document_id?: string | null
          etape_id: string
          genre: string
          id?: string
          lieu?: string | null
          numero?: string | null
          par?: string | null
          reserve?: boolean
        }
        Update: {
          adresse?: string | null
          cree_le?: string
          document_id?: string | null
          etape_id?: string
          genre?: string
          id?: string
          lieu?: string | null
          numero?: string | null
          par?: string | null
          reserve?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "etape_voyages_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "etape_voyages_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_affichages: {
        Row: {
          affaire_id: string
          affiche: boolean
          choix_manuel: boolean
          modifie_le: string
          modifie_par: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          affiche?: boolean
          choix_manuel?: boolean
          modifie_le?: string
          modifie_par: string
        }
        Update: {
          affaire_id?: string
          affiche?: boolean
          choix_manuel?: boolean
          modifie_le?: string
          modifie_par?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_affichages_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_affichages_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_affichages_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_documents: {
        Row: {
          affaire_id: string
          cree_le: string
          cree_par: string
          document_id: string
          id: string
          piece_id: string | null
          retire_le: string | null
          retire_par: string | null
          usage: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          cree_le?: string
          cree_par: string
          document_id: string
          id?: string
          piece_id?: string | null
          retire_le?: string | null
          retire_par?: string | null
          usage: string
        }
        Update: {
          affaire_id?: string
          cree_le?: string
          cree_par?: string
          document_id?: string
          id?: string
          piece_id?: string | null
          retire_le?: string | null
          retire_par?: string | null
          usage?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_documents_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_documents_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_documents_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_documents_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_documents_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_ecran_appairages: {
        Row: {
          cree_le: string
          cree_par: string
          empreinte: string
          expire_le: string
          id: string
          poste_id: string
          utilise_le: string | null
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          cree_par: string
          empreinte: string
          expire_le?: string
          id?: string
          poste_id: string
          utilise_le?: string | null
        }
        Update: {
          cree_le?: string
          cree_par?: string
          empreinte?: string
          expire_le?: string
          id?: string
          poste_id?: string
          utilise_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_ecran_appairages_poste_id_fkey"
            columns: ["poste_id"]
            isOneToOne: false
            referencedRelation: "fabrication_ecran_postes"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_ecran_liens: {
        Row: {
          cree_le: string
          cree_par: string
          empreinte: string
          id: string
          poste_id: string
          revoque_le: string | null
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          cree_par: string
          empreinte: string
          id?: string
          poste_id: string
          revoque_le?: string | null
        }
        Update: {
          cree_le?: string
          cree_par?: string
          empreinte?: string
          id?: string
          poste_id?: string
          revoque_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_ecran_liens_poste_id_fkey"
            columns: ["poste_id"]
            isOneToOne: false
            referencedRelation: "fabrication_ecran_postes"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_ecran_postes: {
        Row: {
          actif: boolean
          cree_le: string
          cree_par: string
          entree: boolean
          id: string
          libelle: string
          metier_defaut: number | null
          metier_ids: number[]
          modifie_le: string
          taille_cartes: string
          theme: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          cree_le?: string
          cree_par: string
          entree?: boolean
          id?: string
          libelle: string
          metier_defaut?: number | null
          metier_ids: number[]
          modifie_le?: string
          taille_cartes?: string
          theme?: string
        }
        Update: {
          actif?: boolean
          cree_le?: string
          cree_par?: string
          entree?: boolean
          id?: string
          libelle?: string
          metier_defaut?: number | null
          metier_ids?: number[]
          modifie_le?: string
          taille_cartes?: string
          theme?: string
        }
        Relationships: []
      }
      fabrication_ecran_sessions: {
        Row: {
          cree_le: string
          derniere_activite: string
          empreinte: string
          expire_le: string
          id: string
          lien_id: string | null
          navigateur: string | null
          poste_id: string
          revoque_le: string | null
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          derniere_activite?: string
          empreinte: string
          expire_le?: string
          id?: string
          lien_id?: string | null
          navigateur?: string | null
          poste_id: string
          revoque_le?: string | null
        }
        Update: {
          cree_le?: string
          derniere_activite?: string
          empreinte?: string
          expire_le?: string
          id?: string
          lien_id?: string | null
          navigateur?: string | null
          poste_id?: string
          revoque_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_ecran_sessions_lien_id_fkey"
            columns: ["lien_id"]
            isOneToOne: false
            referencedRelation: "fabrication_ecran_liens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_ecran_sessions_poste_id_fkey"
            columns: ["poste_id"]
            isOneToOne: false
            referencedRelation: "fabrication_ecran_postes"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_ecran_suivi: {
        Row: {
          commence_le: string
          commence_par: string
          faits: number
          maj_le: string
          metier_id: number
          operations: string[]
          piece_id: string
        }
        ComputedFields: never
        Insert: {
          commence_le?: string
          commence_par: string
          faits?: number
          maj_le?: string
          metier_id: number
          operations?: string[]
          piece_id: string
        }
        Update: {
          commence_le?: string
          commence_par?: string
          faits?: number
          maj_le?: string
          metier_id?: number
          operations?: string[]
          piece_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_ecran_suivi_piece_id_metier_id_fkey"
            columns: ["piece_id", "metier_id"]
            isOneToOne: true
            referencedRelation: "fabrication_piece_metiers"
            referencedColumns: ["piece_id", "metier_id"]
          },
        ]
      }
      fabrication_etapes: {
        Row: {
          assignee_id: string | null
          commentaire: string | null
          created_at: string
          date_debut: string | null
          date_fin: string | null
          id: string
          objet_id: string
          statut: Database["public"]["Enums"]["fabrication_etape_statut"]
          type_etape: Database["public"]["Enums"]["fabrication_etape_type"]
          updated_at: string
          validateur_id: string | null
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          commentaire?: string | null
          created_at?: string
          date_debut?: string | null
          date_fin?: string | null
          id?: string
          objet_id: string
          statut?: Database["public"]["Enums"]["fabrication_etape_statut"]
          type_etape: Database["public"]["Enums"]["fabrication_etape_type"]
          updated_at?: string
          validateur_id?: string | null
        }
        Update: {
          assignee_id?: string | null
          commentaire?: string | null
          created_at?: string
          date_debut?: string | null
          date_fin?: string | null
          id?: string
          objet_id?: string
          statut?: Database["public"]["Enums"]["fabrication_etape_statut"]
          type_etape?: Database["public"]["Enums"]["fabrication_etape_type"]
          updated_at?: string
          validateur_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_etapes_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_etapes_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_etapes_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
          {
            foreignKeyName: "fabrication_etapes_validateur_id_fkey"
            columns: ["validateur_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_etapes_historique: {
        Row: {
          action: string
          ancien_assignee_id: string | null
          ancien_statut:
            | Database["public"]["Enums"]["fabrication_etape_statut"]
            | null
          commentaire: string | null
          created_at: string
          etape_id: string
          fait_par_id: string | null
          id: string
          nouveau_assignee_id: string | null
          nouveau_statut:
            | Database["public"]["Enums"]["fabrication_etape_statut"]
            | null
        }
        ComputedFields: never
        Insert: {
          action: string
          ancien_assignee_id?: string | null
          ancien_statut?:
            | Database["public"]["Enums"]["fabrication_etape_statut"]
            | null
          commentaire?: string | null
          created_at?: string
          etape_id: string
          fait_par_id?: string | null
          id?: string
          nouveau_assignee_id?: string | null
          nouveau_statut?:
            | Database["public"]["Enums"]["fabrication_etape_statut"]
            | null
        }
        Update: {
          action?: string
          ancien_assignee_id?: string | null
          ancien_statut?:
            | Database["public"]["Enums"]["fabrication_etape_statut"]
            | null
          commentaire?: string | null
          created_at?: string
          etape_id?: string
          fait_par_id?: string | null
          id?: string
          nouveau_assignee_id?: string | null
          nouveau_statut?:
            | Database["public"]["Enums"]["fabrication_etape_statut"]
            | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_etapes_historique_ancien_assignee_id_fkey"
            columns: ["ancien_assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_etapes_historique_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "fabrication_etapes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_etapes_historique_fait_par_id_fkey"
            columns: ["fait_par_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_etapes_historique_nouveau_assignee_id_fkey"
            columns: ["nouveau_assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_fiche_coches: {
        Row: {
          cle: string
          fiche_id: string
          le: string | null
          par: string
        }
        ComputedFields: never
        Insert: {
          cle: string
          fiche_id: string
          le?: string | null
          par: string
        }
        Update: {
          cle?: string
          fiche_id?: string
          le?: string | null
          par?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_fiche_coches_fiche_id_fkey"
            columns: ["fiche_id"]
            isOneToOne: false
            referencedRelation: "fabrication_fiches"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_fiches: {
        Row: {
          affaire_id: string
          contenu: NonNullable<Json>
          cree_le: string
          cree_par: string
          empreinte: string
          genre: string
          id: string
          piece_id: string | null
          retire_le: string | null
          retire_par: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          contenu: NonNullable<Json>
          cree_le?: string
          cree_par: string
          empreinte: string
          genre: string
          id?: string
          piece_id?: string | null
          retire_le?: string | null
          retire_par?: string | null
        }
        Update: {
          affaire_id?: string
          contenu?: NonNullable<Json>
          cree_le?: string
          cree_par?: string
          empreinte?: string
          genre?: string
          id?: string
          piece_id?: string | null
          retire_le?: string | null
          retire_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_fiches_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_fiches_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_fiches_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_fiches_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_gammes: {
        Row: {
          etapes: NonNullable<Json>
          maj_le: string
          maj_par: string
          metier_id: number
        }
        ComputedFields: never
        Insert: {
          etapes: NonNullable<Json>
          maj_le?: string
          maj_par: string
          metier_id: number
        }
        Update: {
          etapes?: NonNullable<Json>
          maj_le?: string
          maj_par?: string
          metier_id?: number
        }
        Relationships: []
      }
      fabrication_journal: {
        Row: {
          acteur_id: string | null
          acteur_libelle: string
          affaire_id: string
          cible_evenement_id: string | null
          code_piece: string | null
          evenement: string
          id: string
          metier_id: number | null
          motif: string | null
          nom_piece: string | null
          piece_id: string | null
          reference_document: string | null
          reference_operation: string | null
          survenu_le: string
        }
        ComputedFields: never
        Insert: {
          acteur_id?: string | null
          acteur_libelle: string
          affaire_id: string
          cible_evenement_id?: string | null
          code_piece?: string | null
          evenement: string
          id?: string
          metier_id?: number | null
          motif?: string | null
          nom_piece?: string | null
          piece_id?: string | null
          reference_document?: string | null
          reference_operation?: string | null
          survenu_le?: string
        }
        Update: {
          acteur_id?: string | null
          acteur_libelle?: string
          affaire_id?: string
          cible_evenement_id?: string | null
          code_piece?: string | null
          evenement?: string
          id?: string
          metier_id?: number | null
          motif?: string | null
          nom_piece?: string | null
          piece_id?: string | null
          reference_document?: string | null
          reference_operation?: string | null
          survenu_le?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_journal_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_journal_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_journal_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_journal_cible_evenement_id_fkey"
            columns: ["cible_evenement_id"]
            isOneToOne: false
            referencedRelation: "fabrication_journal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_journal_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_journal_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "fabrication_journal_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "fabrication_journal_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "fabrication_journal_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_journal_reference_document_fkey"
            columns: ["reference_document"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_lots: {
        Row: {
          affaire_id: string
          couleur: string | null
          created_at: string
          created_by: string | null
          id: string
          nom: string
          ordre: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          couleur?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          nom: string
          ordre?: number
          updated_at?: string
        }
        Update: {
          affaire_id?: string
          couleur?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          nom?: string
          ordre?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_lots_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_lots_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_lots_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_objet_equipe: {
        Row: {
          added_at: string
          added_by: string | null
          created_at: string
          employe_id: string
          id: string
          notes: string | null
          objet_id: string
          removed_at: string | null
          removed_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          created_at?: string
          employe_id: string
          id?: string
          notes?: string | null
          objet_id: string
          removed_at?: string | null
          removed_by?: string | null
          updated_at?: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          created_at?: string
          employe_id?: string
          id?: string
          notes?: string | null
          objet_id?: string
          removed_at?: string | null
          removed_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_objet_equipe_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objet_equipe_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objet_equipe_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
        ]
      }
      fabrication_objets: {
        Row: {
          a_construire: boolean
          a_dessiner: boolean
          a_emballer: boolean
          a_usiner: boolean
          affaire_id: string
          archive: boolean
          budget_materiaux: number
          commentaire: string | null
          commentaire_chef: string | null
          created_at: string
          created_by: string | null
          devis_id: string | null
          est_brut: boolean
          finition_detail: string | null
          hauteur_mm: number | null
          heures_prevues_be: number
          heures_prevues_bois: number
          heures_prevues_manutention: number
          heures_prevues_metal: number
          heures_prevues_numerique: number
          heures_prevues_peinture: number
          heures_prevues_tapisserie: number
          id: string
          largeur_mm: number | null
          longueur_mm: number | null
          lot_id: string | null
          materiaux: string | null
          nom: string
          ordre: number
          plan_publie_le: string | null
          plan_publie_par: string | null
          plan_url: string | null
          quantite: number
          reference: string
          respo_fab_id: string | null
          statut_chef: Database["public"]["Enums"]["objet_fab_statut_chef"]
          statut_chef_updated_at: string | null
          statut_chef_updated_by: string | null
          type_finition: Database["public"]["Enums"]["fabrication_finition_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          a_construire?: boolean
          a_dessiner?: boolean
          a_emballer?: boolean
          a_usiner?: boolean
          affaire_id: string
          archive?: boolean
          budget_materiaux?: number
          commentaire?: string | null
          commentaire_chef?: string | null
          created_at?: string
          created_by?: string | null
          devis_id?: string | null
          est_brut?: boolean
          finition_detail?: string | null
          hauteur_mm?: number | null
          heures_prevues_be?: number
          heures_prevues_bois?: number
          heures_prevues_manutention?: number
          heures_prevues_metal?: number
          heures_prevues_numerique?: number
          heures_prevues_peinture?: number
          heures_prevues_tapisserie?: number
          id?: string
          largeur_mm?: number | null
          longueur_mm?: number | null
          lot_id?: string | null
          materiaux?: string | null
          nom: string
          ordre?: number
          plan_publie_le?: string | null
          plan_publie_par?: string | null
          plan_url?: string | null
          quantite?: number
          reference: string
          respo_fab_id?: string | null
          statut_chef?: Database["public"]["Enums"]["objet_fab_statut_chef"]
          statut_chef_updated_at?: string | null
          statut_chef_updated_by?: string | null
          type_finition?: Database["public"]["Enums"]["fabrication_finition_type"]
          updated_at?: string
        }
        Update: {
          a_construire?: boolean
          a_dessiner?: boolean
          a_emballer?: boolean
          a_usiner?: boolean
          affaire_id?: string
          archive?: boolean
          budget_materiaux?: number
          commentaire?: string | null
          commentaire_chef?: string | null
          created_at?: string
          created_by?: string | null
          devis_id?: string | null
          est_brut?: boolean
          finition_detail?: string | null
          hauteur_mm?: number | null
          heures_prevues_be?: number
          heures_prevues_bois?: number
          heures_prevues_manutention?: number
          heures_prevues_metal?: number
          heures_prevues_numerique?: number
          heures_prevues_peinture?: number
          heures_prevues_tapisserie?: number
          id?: string
          largeur_mm?: number | null
          longueur_mm?: number | null
          lot_id?: string | null
          materiaux?: string | null
          nom?: string
          ordre?: number
          plan_publie_le?: string | null
          plan_publie_par?: string | null
          plan_url?: string | null
          quantite?: number
          reference?: string
          respo_fab_id?: string | null
          statut_chef?: Database["public"]["Enums"]["objet_fab_statut_chef"]
          statut_chef_updated_at?: string | null
          statut_chef_updated_by?: string | null
          type_finition?: Database["public"]["Enums"]["fabrication_finition_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_objets_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objets_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_objets_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objets_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objets_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "fabrication_objets_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "fabrication_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objets_respo_fab_id_fkey"
            columns: ["respo_fab_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_objets_photos: {
        Row: {
          affaire_id: string
          commentaire: string | null
          deleted_at: string | null
          deleted_by: string | null
          etape_id: string | null
          height: number | null
          id: string
          objet_id: string
          size_bytes: number | null
          storage_path: string
          thumb_path: string | null
          uploaded_at: string
          uploaded_by: string | null
          width: number | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          commentaire?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          etape_id?: string | null
          height?: number | null
          id?: string
          objet_id: string
          size_bytes?: number | null
          storage_path: string
          thumb_path?: string | null
          uploaded_at?: string
          uploaded_by?: string | null
          width?: number | null
        }
        Update: {
          affaire_id?: string
          commentaire?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          etape_id?: string | null
          height?: number | null
          id?: string
          objet_id?: string
          size_bytes?: number | null
          storage_path?: string
          thumb_path?: string | null
          uploaded_at?: string
          uploaded_by?: string | null
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_objets_photos_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "fabrication_etapes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objets_photos_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objets_photos_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
        ]
      }
      fabrication_panneaux: {
        Row: {
          affaire_id: string
          cle: string
          faits: number
          maj_le: string
          operations: string[]
          par: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          cle: string
          faits: number
          maj_le?: string
          operations?: string[]
          par?: string | null
        }
        Update: {
          affaire_id?: string
          cle?: string
          faits?: number
          maj_le?: string
          operations?: string[]
          par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_panneaux_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_panneaux_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_panneaux_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_piece_heures: {
        Row: {
          heures_unite: number
          metier_id: number
          modifie_le: string
          modifie_par: string
          origine: string
          piece_id: string
        }
        ComputedFields: never
        Insert: {
          heures_unite?: number
          metier_id: number
          modifie_le?: string
          modifie_par: string
          origine: string
          piece_id: string
        }
        Update: {
          heures_unite?: number
          metier_id?: number
          modifie_le?: string
          modifie_par?: string
          origine?: string
          piece_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_piece_heures_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_piece_heures_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "fabrication_piece_heures_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "fabrication_piece_heures_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "fabrication_piece_heures_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_piece_metiers: {
        Row: {
          actif: boolean
          metier_id: number
          ordre: number
          piece_id: string
          statut: string
          termine_le: string | null
          termine_par: string | null
          termine_par_libelle: string | null
          validation_id: string | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          metier_id: number
          ordre?: number
          piece_id: string
          statut?: string
          termine_le?: string | null
          termine_par?: string | null
          termine_par_libelle?: string | null
          validation_id?: string | null
        }
        Update: {
          actif?: boolean
          metier_id?: number
          ordre?: number
          piece_id?: string
          statut?: string
          termine_le?: string | null
          termine_par?: string | null
          termine_par_libelle?: string | null
          validation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_piece_metiers_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_piece_metiers_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "fabrication_piece_metiers_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "fabrication_piece_metiers_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "fabrication_piece_metiers_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_pieces: {
        Row: {
          affaire_id: string
          code: string | null
          cree_le: string
          cree_par: string
          description_atelier: string | null
          devis_famille_id: string | null
          devis_ligne_id: string | null
          dimensions: string | null
          emplacement: string | null
          est_groupe: boolean
          finition: string | null
          groupe_id: string | null
          id: string
          lien_3d: string | null
          modifie_le: string
          nom: string
          note_atelier: string | null
          ordre: number
          quantite: number
          source_cle: string | null
          suppression_id: string | null
          supprime_le: string | null
          supprime_par: string | null
          version_liste: number
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          code?: string | null
          cree_le?: string
          cree_par: string
          description_atelier?: string | null
          devis_famille_id?: string | null
          devis_ligne_id?: string | null
          dimensions?: string | null
          emplacement?: string | null
          est_groupe?: boolean
          finition?: string | null
          groupe_id?: string | null
          id?: string
          lien_3d?: string | null
          modifie_le?: string
          nom: string
          note_atelier?: string | null
          ordre?: number
          quantite?: number
          source_cle?: string | null
          suppression_id?: string | null
          supprime_le?: string | null
          supprime_par?: string | null
          version_liste?: number
        }
        Update: {
          affaire_id?: string
          code?: string | null
          cree_le?: string
          cree_par?: string
          description_atelier?: string | null
          devis_famille_id?: string | null
          devis_ligne_id?: string | null
          dimensions?: string | null
          emplacement?: string | null
          est_groupe?: boolean
          finition?: string | null
          groupe_id?: string | null
          id?: string
          lien_3d?: string | null
          modifie_le?: string
          nom?: string
          note_atelier?: string | null
          ordre?: number
          quantite?: number
          source_cle?: string | null
          suppression_id?: string | null
          supprime_le?: string | null
          supprime_par?: string | null
          version_liste?: number
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_pieces_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_pieces_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_pieces_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_pieces_devis_famille_id_fkey"
            columns: ["devis_famille_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_pieces_devis_famille_id_fkey"
            columns: ["devis_famille_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "fabrication_pieces_devis_ligne_id_fkey"
            columns: ["devis_ligne_id"]
            isOneToOne: false
            referencedRelation: "devis_lignes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_pieces_groupe_id_fkey"
            columns: ["groupe_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_signalements: {
        Row: {
          affaire_id: string
          cree_le: string
          cree_par: string
          id: string
          motif: string
          note: string | null
          piece_id: string
          reponse: string | null
          traite_le: string | null
          traite_par: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          cree_le?: string
          cree_par: string
          id?: string
          motif: string
          note?: string | null
          piece_id: string
          reponse?: string | null
          traite_le?: string | null
          traite_par?: string | null
        }
        Update: {
          affaire_id?: string
          cree_le?: string
          cree_par?: string
          id?: string
          motif?: string
          note?: string | null
          piece_id?: string
          reponse?: string | null
          traite_le?: string | null
          traite_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_signalements_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_signalements_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_signalements_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_signalements_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      fabrication_teintes: {
        Row: {
          affaire_id: string
          choisi_le: string
          choisi_par: string
          cle: string
          code: string
          nuancier: string
          par: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          choisi_le?: string
          choisi_par: string
          cle: string
          code: string
          nuancier: string
          par: string
        }
        Update: {
          affaire_id?: string
          choisi_le?: string
          choisi_par?: string
          cle?: string
          code?: string
          nuancier?: string
          par?: string
        }
        Relationships: [
          {
            foreignKeyName: "fabrication_teintes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_teintes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_teintes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      facturation_demandes: {
        Row: {
          affaire_id: string
          annulee_le: string | null
          annulee_par: string | null
          bon_commande_id: string | null
          demandee_le: string
          demandee_par: string
          devis_id: string | null
          facture_numero: string | null
          facturee_le: string | null
          facturee_par: string | null
          id: string
          libelle: string | null
          motif_annulation: string | null
          nature: string
          note: string | null
          periode: string | null
          pourcentage: number | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          annulee_le?: string | null
          annulee_par?: string | null
          bon_commande_id?: string | null
          demandee_le?: string
          demandee_par: string
          devis_id?: string | null
          facture_numero?: string | null
          facturee_le?: string | null
          facturee_par?: string | null
          id?: string
          libelle?: string | null
          motif_annulation?: string | null
          nature: string
          note?: string | null
          periode?: string | null
          pourcentage?: number | null
        }
        Update: {
          affaire_id?: string
          annulee_le?: string | null
          annulee_par?: string | null
          bon_commande_id?: string | null
          demandee_le?: string
          demandee_par?: string
          devis_id?: string | null
          facture_numero?: string | null
          facturee_le?: string | null
          facturee_par?: string | null
          id?: string
          libelle?: string | null
          motif_annulation?: string | null
          nature?: string
          note?: string | null
          periode?: string | null
          pourcentage?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "facturation_demandes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturation_demandes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "facturation_demandes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturation_demandes_bon_commande_id_fkey"
            columns: ["bon_commande_id"]
            isOneToOne: false
            referencedRelation: "affaire_bons_commande"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturation_demandes_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturation_demandes_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          created_at: string
          description: string | null
          enabled_for_roles: string[]
          enabled_for_user_ids: string[]
          enabled_globally: boolean
          flag_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          enabled_for_roles?: string[]
          enabled_for_user_ids?: string[]
          enabled_globally?: boolean
          flag_key: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          enabled_for_roles?: string[]
          enabled_for_user_ids?: string[]
          enabled_globally?: boolean
          flag_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      feedbacks: {
        Row: {
          author_id: string
          created_at: string
          description: string
          id: string
          notes_admin: string | null
          page_url: string | null
          priorite: Database["public"]["Enums"]["feedback_priorite"]
          resolved_at: string | null
          resolved_by: string | null
          screenshot_path: string | null
          statut: Database["public"]["Enums"]["feedback_statut"]
          titre: string
          type: Database["public"]["Enums"]["feedback_type"]
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          created_at?: string
          description: string
          id?: string
          notes_admin?: string | null
          page_url?: string | null
          priorite?: Database["public"]["Enums"]["feedback_priorite"]
          resolved_at?: string | null
          resolved_by?: string | null
          screenshot_path?: string | null
          statut?: Database["public"]["Enums"]["feedback_statut"]
          titre: string
          type?: Database["public"]["Enums"]["feedback_type"]
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          author_id?: string
          created_at?: string
          description?: string
          id?: string
          notes_admin?: string | null
          page_url?: string | null
          priorite?: Database["public"]["Enums"]["feedback_priorite"]
          resolved_at?: string | null
          resolved_by?: string | null
          screenshot_path?: string | null
          statut?: Database["public"]["Enums"]["feedback_statut"]
          titre?: string
          type?: Database["public"]["Enums"]["feedback_type"]
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedbacks_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedbacks_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      feuille_route_lignes: {
        Row: {
          adresse_override: string | null
          affaire_id: string
          commentaires: string | null
          created_at: string
          created_by: string | null
          date: string
          horaire_rdv: string | null
          id: string
          type_operation: string | null
          updated_at: string
          vehicules_ids: string[]
        }
        ComputedFields: never
        Insert: {
          adresse_override?: string | null
          affaire_id: string
          commentaires?: string | null
          created_at?: string
          created_by?: string | null
          date: string
          horaire_rdv?: string | null
          id?: string
          type_operation?: string | null
          updated_at?: string
          vehicules_ids?: string[]
        }
        Update: {
          adresse_override?: string | null
          affaire_id?: string
          commentaires?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          horaire_rdv?: string | null
          id?: string
          type_operation?: string | null
          updated_at?: string
          vehicules_ids?: string[]
        }
        Relationships: []
      }
      fournisseurs_tarifs: {
        Row: {
          conditions: string | null
          date_tarif: string | null
          etat: string
          id: string
          mode_lecture_prix: string | null
          nom: string
          prix_public: boolean
          slug: string
          updated_at: string
          validite: string | null
        }
        ComputedFields: never
        Insert: {
          conditions?: string | null
          date_tarif?: string | null
          etat?: string
          id?: string
          mode_lecture_prix?: string | null
          nom: string
          prix_public?: boolean
          slug: string
          updated_at?: string
          validite?: string | null
        }
        Update: {
          conditions?: string | null
          date_tarif?: string | null
          etat?: string
          id?: string
          mode_lecture_prix?: string | null
          nom?: string
          prix_public?: boolean
          slug?: string
          updated_at?: string
          validite?: string | null
        }
        Relationships: []
      }
      heures_chefs: {
        Row: {
          employe_id: string
          id: string
          maj_le: string
          maj_par: string | null
          metier_id: number | null
          perimetre: string
          remplacant_id: string | null
        }
        ComputedFields: never
        Insert: {
          employe_id: string
          id?: string
          maj_le?: string
          maj_par?: string | null
          metier_id?: number | null
          perimetre: string
          remplacant_id?: string | null
        }
        Update: {
          employe_id?: string
          id?: string
          maj_le?: string
          maj_par?: string | null
          metier_id?: number | null
          perimetre?: string
          remplacant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "heures_chefs_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_chefs_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_chefs_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "heures_chefs_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "heures_chefs_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "heures_chefs_remplacant_id_fkey"
            columns: ["remplacant_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      heures_controles: {
        Row: {
          employe_id: string | null
          facture: string
          fournisseur_id: string | null
          id: string
          le: string
          mois: string
          note: string | null
          par: string
          quantite: number
          retire_le: string | null
          unite: string
        }
        ComputedFields: never
        Insert: {
          employe_id?: string | null
          facture: string
          fournisseur_id?: string | null
          id?: string
          le?: string
          mois: string
          note?: string | null
          par: string
          quantite: number
          retire_le?: string | null
          unite: string
        }
        Update: {
          employe_id?: string | null
          facture?: string
          fournisseur_id?: string | null
          id?: string
          le?: string
          mois?: string
          note?: string | null
          par?: string
          quantite?: number
          retire_le?: string | null
          unite?: string
        }
        Relationships: [
          {
            foreignKeyName: "heures_controles_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_controles_fournisseur_id_fkey"
            columns: ["fournisseur_id"]
            isOneToOne: false
            referencedRelation: "compta_fournisseurs"
            referencedColumns: ["id"]
          },
        ]
      }
      heures_envois_recus: {
        Row: {
          cle: string
          employe_id: string
          empreinte: string
          fonction: string
          jour: string
          recu_le: string
        }
        ComputedFields: never
        Insert: {
          cle: string
          employe_id: string
          empreinte: string
          fonction: string
          jour: string
          recu_le?: string
        }
        Update: {
          cle?: string
          employe_id?: string
          empreinte?: string
          fonction?: string
          jour?: string
          recu_le?: string
        }
        Relationships: []
      }
      heures_hors_chantier: {
        Row: {
          code: string
          cree_le: string
          duree_pause_minutes: number
          employe_id: string
          heure_debut: string | null
          heure_fin: string | null
          heures: number
          heures_nuit: number
          id: string
          jour: string
          maj_le: string
          motif_rejet: string | null
          retire_le: string | null
          saisi_par: string | null
          source: string | null
          statut: Database["public"]["Enums"]["heures_statut"]
          valide_le: string | null
          valide_par: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          cree_le?: string
          duree_pause_minutes?: number
          employe_id: string
          heure_debut?: string | null
          heure_fin?: string | null
          heures?: number
          heures_nuit?: number
          id?: string
          jour: string
          maj_le?: string
          motif_rejet?: string | null
          retire_le?: string | null
          saisi_par?: string | null
          source?: string | null
          statut?: Database["public"]["Enums"]["heures_statut"]
          valide_le?: string | null
          valide_par?: string | null
        }
        Update: {
          code?: string
          cree_le?: string
          duree_pause_minutes?: number
          employe_id?: string
          heure_debut?: string | null
          heure_fin?: string | null
          heures?: number
          heures_nuit?: number
          id?: string
          jour?: string
          maj_le?: string
          motif_rejet?: string | null
          retire_le?: string | null
          saisi_par?: string | null
          source?: string | null
          statut?: Database["public"]["Enums"]["heures_statut"]
          valide_le?: string | null
          valide_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "heures_hors_chantier_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      heures_hors_ligne_essai: {
        Row: {
          ajoute_le: string
          ajoute_par: string | null
          employe_id: string
        }
        ComputedFields: never
        Insert: {
          ajoute_le?: string
          ajoute_par?: string | null
          employe_id: string
        }
        Update: {
          ajoute_le?: string
          ajoute_par?: string | null
          employe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "heures_hors_ligne_essai_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: true
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      heures_journal: {
        Row: {
          action: string
          detail: NonNullable<Json>
          employe_id: string | null
          id: number
          jour: string | null
          le: string
          ligne_id: string | null
          par: string | null
          par_connecteur: boolean
        }
        ComputedFields: never
        Insert: {
          action: string
          detail?: NonNullable<Json>
          employe_id?: string | null
          id?: never
          jour?: string | null
          le?: string
          ligne_id?: string | null
          par?: string | null
          par_connecteur?: boolean
        }
        Update: {
          action?: string
          detail?: NonNullable<Json>
          employe_id?: string | null
          id?: never
          jour?: string | null
          le?: string
          ligne_id?: string | null
          par?: string | null
          par_connecteur?: boolean
        }
        Relationships: []
      }
      heures_journees: {
        Row: {
          employe_id: string
          envoye_le: string | null
          jour: string
          maj_le: string
          mot: string | null
          repas_non_fourni: boolean
          source: string
        }
        ComputedFields: never
        Insert: {
          employe_id: string
          envoye_le?: string | null
          jour: string
          maj_le?: string
          mot?: string | null
          repas_non_fourni?: boolean
          source: string
        }
        Update: {
          employe_id?: string
          envoye_le?: string | null
          jour?: string
          maj_le?: string
          mot?: string | null
          repas_non_fourni?: boolean
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "heures_journees_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      heures_mois: {
        Row: {
          arrete: boolean
          arrete_le: string
          arrete_par: string | null
          mois: string
        }
        ComputedFields: never
        Insert: {
          arrete?: boolean
          arrete_le?: string
          arrete_par?: string | null
          mois: string
        }
        Update: {
          arrete?: boolean
          arrete_le?: string
          arrete_par?: string | null
          mois?: string
        }
        Relationships: []
      }
      heures_options: {
        Row: {
          cle: string
          maj_le: string
          maj_par: string | null
          valeur: string
        }
        ComputedFields: never
        Insert: {
          cle: string
          maj_le?: string
          maj_par?: string | null
          valeur: string
        }
        Update: {
          cle?: string
          maj_le?: string
          maj_par?: string | null
          valeur?: string
        }
        Relationships: []
      }
      heures_regimes: {
        Row: {
          employe_id: string
          maj_le: string
          maj_par: string | null
          regime: string
        }
        ComputedFields: never
        Insert: {
          employe_id: string
          maj_le?: string
          maj_par?: string | null
          regime: string
        }
        Update: {
          employe_id?: string
          maj_le?: string
          maj_par?: string | null
          regime?: string
        }
        Relationships: [
          {
            foreignKeyName: "heures_regimes_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: true
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      heures_renforts: {
        Row: {
          affaire_id: string
          debut: string
          en_plus: boolean
          fin: string
          fournisseur_id: string
          genre: string
          heures: number
          id: string
          jour: string
          le: string
          lieu: string
          maj_le: string
          metier_id: number | null
          mot: string | null
          nombre: number
          noms: string | null
          nuit: number
          par: string
          pause: number
          retire_le: string | null
          retire_motif: string | null
          retire_par: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          debut: string
          en_plus?: boolean
          fin: string
          fournisseur_id: string
          genre: string
          heures: number
          id?: string
          jour: string
          le?: string
          lieu: string
          maj_le?: string
          metier_id?: number | null
          mot?: string | null
          nombre: number
          noms?: string | null
          nuit?: number
          par: string
          pause?: number
          retire_le?: string | null
          retire_motif?: string | null
          retire_par?: string | null
        }
        Update: {
          affaire_id?: string
          debut?: string
          en_plus?: boolean
          fin?: string
          fournisseur_id?: string
          genre?: string
          heures?: number
          id?: string
          jour?: string
          le?: string
          lieu?: string
          maj_le?: string
          metier_id?: number | null
          mot?: string | null
          nombre?: number
          noms?: string | null
          nuit?: number
          par?: string
          pause?: number
          retire_le?: string | null
          retire_motif?: string | null
          retire_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "heures_renforts_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_renforts_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "heures_renforts_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_renforts_fournisseur_id_fkey"
            columns: ["fournisseur_id"]
            isOneToOne: false
            referencedRelation: "compta_fournisseurs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_renforts_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_renforts_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "heures_renforts_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "heures_renforts_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      heures_saisies: {
        Row: {
          affaire_id: string
          assignation_id: string | null
          commentaire: string | null
          created_at: string
          date: string
          devis_id: string | null
          duree_pause_minutes: number
          employe_id: string
          etape_chantier: string | null
          fabrication_etape_type:
            | Database["public"]["Enums"]["fabrication_etape_type"]
            | null
          fabrication_objet_id: string | null
          heure_debut: string | null
          heure_fin: string | null
          heures_nuit: number
          heures_reelles: number | null
          id: string
          lieu: string | null
          metier_id: number | null
          motif_rejet: string | null
          motif_rejet_lu_le: string | null
          rejete_le: string | null
          rejete_par: string | null
          retire_le: string | null
          saisi_par: string | null
          saisi_par_chef: boolean
          source: string | null
          statut: Database["public"]["Enums"]["heures_statut"]
          updated_at: string
          valide_le: string | null
          valide_par: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          assignation_id?: string | null
          commentaire?: string | null
          created_at?: string
          date: string
          devis_id?: string | null
          duree_pause_minutes?: number
          employe_id: string
          etape_chantier?: string | null
          fabrication_etape_type?:
            | Database["public"]["Enums"]["fabrication_etape_type"]
            | null
          fabrication_objet_id?: string | null
          heure_debut?: string | null
          heure_fin?: string | null
          heures_nuit?: number
          heures_reelles?: number | null
          id?: string
          lieu?: string | null
          metier_id?: number | null
          motif_rejet?: string | null
          motif_rejet_lu_le?: string | null
          rejete_le?: string | null
          rejete_par?: string | null
          retire_le?: string | null
          saisi_par?: string | null
          saisi_par_chef?: boolean
          source?: string | null
          statut?: Database["public"]["Enums"]["heures_statut"]
          updated_at?: string
          valide_le?: string | null
          valide_par?: string | null
        }
        Update: {
          affaire_id?: string
          assignation_id?: string | null
          commentaire?: string | null
          created_at?: string
          date?: string
          devis_id?: string | null
          duree_pause_minutes?: number
          employe_id?: string
          etape_chantier?: string | null
          fabrication_etape_type?:
            | Database["public"]["Enums"]["fabrication_etape_type"]
            | null
          fabrication_objet_id?: string | null
          heure_debut?: string | null
          heure_fin?: string | null
          heures_nuit?: number
          heures_reelles?: number | null
          id?: string
          lieu?: string | null
          metier_id?: number | null
          motif_rejet?: string | null
          motif_rejet_lu_le?: string | null
          rejete_le?: string | null
          rejete_par?: string | null
          retire_le?: string | null
          saisi_par?: string | null
          saisi_par_chef?: boolean
          source?: string | null
          statut?: Database["public"]["Enums"]["heures_statut"]
          updated_at?: string
          valide_le?: string | null
          valide_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "heures_saisies_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "heures_saisies_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_assignation_id_fkey"
            columns: ["assignation_id"]
            isOneToOne: false
            referencedRelation: "assignations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
          {
            foreignKeyName: "heures_saisies_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_fabrication_objet_id_fkey"
            columns: ["fabrication_objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_fabrication_objet_id_fkey"
            columns: ["fabrication_objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
          {
            foreignKeyName: "heures_saisies_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "heures_saisies_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "heures_saisies_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "heures_saisies_rejete_par_fkey"
            columns: ["rejete_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_saisi_par_fkey"
            columns: ["saisi_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_valide_par_fkey"
            columns: ["valide_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      heures_saisies_historique: {
        Row: {
          action_type: string | null
          ancien_statut: Database["public"]["Enums"]["heures_statut"] | null
          commentaire: string | null
          created_at: string
          heure_saisie_id: string
          id: string
          nouveau_statut: Database["public"]["Enums"]["heures_statut"]
          pour_compte_de: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_type?: string | null
          ancien_statut?: Database["public"]["Enums"]["heures_statut"] | null
          commentaire?: string | null
          created_at?: string
          heure_saisie_id: string
          id?: string
          nouveau_statut: Database["public"]["Enums"]["heures_statut"]
          pour_compte_de?: string | null
          user_id?: string | null
        }
        Update: {
          action_type?: string | null
          ancien_statut?: Database["public"]["Enums"]["heures_statut"] | null
          commentaire?: string | null
          created_at?: string
          heure_saisie_id?: string
          id?: string
          nouveau_statut?: Database["public"]["Enums"]["heures_statut"]
          pour_compte_de?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "heures_saisies_historique_heure_saisie_id_fkey"
            columns: ["heure_saisie_id"]
            isOneToOne: false
            referencedRelation: "heures_saisies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_historique_pour_compte_de_fkey"
            columns: ["pour_compte_de"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_saisies_historique_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      heures_telephones: {
        Row: {
          decide_le: string | null
          decide_par: string | null
          demande_le: string
          intervenant_id: string
          jeton_accepte: string | null
          jeton_hash: string
          statut: string
        }
        ComputedFields: never
        Insert: {
          decide_le?: string | null
          decide_par?: string | null
          demande_le?: string
          intervenant_id: string
          jeton_accepte?: string | null
          jeton_hash: string
          statut?: string
        }
        Update: {
          decide_le?: string | null
          decide_par?: string | null
          demande_le?: string
          intervenant_id?: string
          jeton_accepte?: string | null
          jeton_hash?: string
          statut?: string
        }
        Relationships: [
          {
            foreignKeyName: "heures_telephones_intervenant_id_fkey"
            columns: ["intervenant_id"]
            isOneToOne: true
            referencedRelation: "dispos_intervenants"
            referencedColumns: ["id"]
          },
        ]
      }
      heures_validations: {
        Row: {
          action: string
          commentaire: string | null
          created_at: string
          heure_saisie_id: string
          id: string
          role_au_moment: string
          valeur_apres: number
          valeur_avant: number | null
          valide_at: string
          valide_par_chef_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          commentaire?: string | null
          created_at?: string
          heure_saisie_id: string
          id?: string
          role_au_moment: string
          valeur_apres: number
          valeur_avant?: number | null
          valide_at?: string
          valide_par_chef_id: string
        }
        Update: {
          action?: string
          commentaire?: string | null
          created_at?: string
          heure_saisie_id?: string
          id?: string
          role_au_moment?: string
          valeur_apres?: number
          valeur_avant?: number | null
          valide_at?: string
          valide_par_chef_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "heures_validations_heure_saisie_id_fkey"
            columns: ["heure_saisie_id"]
            isOneToOne: false
            referencedRelation: "heures_saisies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "heures_validations_valide_par_chef_id_fkey"
            columns: ["valide_par_chef_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_appels: {
        Row: {
          code_http: number | null
          cout_estime: number | null
          created_at: string
          duree_ms: number | null
          id: string
          jetons_entree: number | null
          jetons_sortie: number | null
          modele: string
          motif_secours: string | null
          run_id: string | null
          secours: boolean
          statut: string
          usage: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          code_http?: number | null
          cout_estime?: number | null
          created_at?: string
          duree_ms?: number | null
          id?: string
          jetons_entree?: number | null
          jetons_sortie?: number | null
          modele: string
          motif_secours?: string | null
          run_id?: string | null
          secours?: boolean
          statut: string
          usage: string
          user_id?: string | null
        }
        Update: {
          code_http?: number | null
          cout_estime?: number | null
          created_at?: string
          duree_ms?: number | null
          id?: string
          jetons_entree?: number | null
          jetons_sortie?: number | null
          modele?: string
          motif_secours?: string | null
          run_id?: string | null
          secours?: boolean
          statut?: string
          usage?: string
          user_id?: string | null
        }
        Relationships: []
      }
      ia_feedback_logistique: {
        Row: {
          commentaire: string | null
          created_at: string
          created_by: string | null
          email_id: string | null
          email_subject: string | null
          id: string
          propose: NonNullable<Json>
          retenu: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          commentaire?: string | null
          created_at?: string
          created_by?: string | null
          email_id?: string | null
          email_subject?: string | null
          id?: string
          propose?: NonNullable<Json>
          retenu?: NonNullable<Json>
        }
        Update: {
          commentaire?: string | null
          created_at?: string
          created_by?: string | null
          email_id?: string | null
          email_subject?: string | null
          id?: string
          propose?: NonNullable<Json>
          retenu?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "ia_feedback_logistique_email_id_fkey"
            columns: ["email_id"]
            isOneToOne: false
            referencedRelation: "emails_entrants"
            referencedColumns: ["id"]
          },
        ]
      }
      inbox_dismissed: {
        Row: {
          created_at: string
          id: string
          item_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_key: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_key?: string
          user_id?: string
        }
        Relationships: []
      }
      inbox_smart_settings: {
        Row: {
          auto_validate_enabled: boolean
          auto_validate_min_confiance: number
          id: number
          last_poll_at: string | null
          last_poll_count: number | null
          last_poll_error: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_validate_enabled?: boolean
          auto_validate_min_confiance?: number
          id?: number
          last_poll_at?: string | null
          last_poll_count?: number | null
          last_poll_error?: string | null
          updated_at?: string
        }
        Update: {
          auto_validate_enabled?: boolean
          auto_validate_min_confiance?: number
          id?: number
          last_poll_at?: string | null
          last_poll_count?: number | null
          last_poll_error?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      jalonnements: {
        Row: {
          affaire_id: string | null
          created_at: string
          created_by: string | null
          erreur: string | null
          id: string
          mime: string | null
          nb_etapes_planifiees: number
          nom_fichier: string
          resultat_ia: Json | null
          statut: string
          storage_path: string
          taille: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          created_at?: string
          created_by?: string | null
          erreur?: string | null
          id?: string
          mime?: string | null
          nb_etapes_planifiees?: number
          nom_fichier: string
          resultat_ia?: Json | null
          statut?: string
          storage_path: string
          taille?: number | null
          updated_at?: string
        }
        Update: {
          affaire_id?: string | null
          created_at?: string
          created_by?: string | null
          erreur?: string | null
          id?: string
          mime?: string | null
          nb_etapes_planifiees?: number
          nom_fichier?: string
          resultat_ia?: Json | null
          statut?: string
          storage_path?: string
          taille?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jalonnements_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jalonnements_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "jalonnements_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      liens_demandes: {
        Row: {
          affaire_id: string
          copie: NonNullable<Json>
          cree_le: string
          cree_par: string
          date_voulue: string | null
          devis_id: string | null
          enregistre: Json | null
          enregistre_le: string | null
          enregistre_par: string | null
          expire_le: string
          ferme_le: string | null
          ferme_par: string | null
          genre: string
          id: string
          jeton_empreinte: string
          langue: string
          ouvert_le: string | null
          piece_id: string | null
          repondu_le: string | null
          titre: string
          liens_int_valide: boolean | null
          liens_int_vue: Json | null
        }
        ComputedFields: "liens_int_valide" | "liens_int_vue"
        Insert: {
          affaire_id: string
          copie: NonNullable<Json>
          cree_le?: string
          cree_par: string
          date_voulue?: string | null
          devis_id?: string | null
          enregistre?: Json | null
          enregistre_le?: string | null
          enregistre_par?: string | null
          expire_le: string
          ferme_le?: string | null
          ferme_par?: string | null
          genre: string
          id?: string
          jeton_empreinte: string
          langue: string
          ouvert_le?: string | null
          piece_id?: string | null
          repondu_le?: string | null
          titre: string
        }
        Update: {
          affaire_id?: string
          copie?: NonNullable<Json>
          cree_le?: string
          cree_par?: string
          date_voulue?: string | null
          devis_id?: string | null
          enregistre?: Json | null
          enregistre_le?: string | null
          enregistre_par?: string | null
          expire_le?: string
          ferme_le?: string | null
          ferme_par?: string | null
          genre?: string
          id?: string
          jeton_empreinte?: string
          langue?: string
          ouvert_le?: string | null
          piece_id?: string | null
          repondu_le?: string | null
          titre?: string
        }
        Relationships: [
          {
            foreignKeyName: "liens_demandes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liens_demandes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "liens_demandes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      liens_fichiers: {
        Row: {
          chemin: string
          cle: string | null
          cree_le: string
          demande_id: string
          empreinte: string
          id: string
          mime: string
          nom: string
          ordre: number
          reponse_id: string | null
          sens: string
          source_document_id: string | null
          source_empreinte: string | null
          taille: number
        }
        ComputedFields: never
        Insert: {
          chemin: string
          cle?: string | null
          cree_le?: string
          demande_id: string
          empreinte: string
          id?: string
          mime: string
          nom: string
          ordre?: number
          reponse_id?: string | null
          sens: string
          source_document_id?: string | null
          source_empreinte?: string | null
          taille: number
        }
        Update: {
          chemin?: string
          cle?: string | null
          cree_le?: string
          demande_id?: string
          empreinte?: string
          id?: string
          mime?: string
          nom?: string
          ordre?: number
          reponse_id?: string | null
          sens?: string
          source_document_id?: string | null
          source_empreinte?: string | null
          taille?: number
        }
        Relationships: [
          {
            foreignKeyName: "liens_fichiers_demande_id_fkey"
            columns: ["demande_id"]
            isOneToOne: false
            referencedRelation: "liens_demandes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liens_fichiers_reponse_id_fkey"
            columns: ["reponse_id"]
            isOneToOne: false
            referencedRelation: "liens_reponses"
            referencedColumns: ["id"]
          },
        ]
      }
      liens_limites: {
        Row: {
          cle: string
          fenetre: string
          nb: number
        }
        ComputedFields: never
        Insert: {
          cle: string
          fenetre: string
          nb?: number
        }
        Update: {
          cle?: string
          fenetre?: string
          nb?: number
        }
        Relationships: []
      }
      liens_options: {
        Row: {
          sel: string
          seul: boolean
        }
        ComputedFields: never
        Insert: {
          sel?: string
          seul?: boolean
        }
        Update: {
          sel?: string
          seul?: boolean
        }
        Relationships: []
      }
      liens_reponses: {
        Row: {
          cle: string
          contenu: NonNullable<Json>
          cree_le: string
          demande_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          cle: string
          contenu: NonNullable<Json>
          cree_le?: string
          demande_id: string
          id?: string
        }
        Update: {
          cle?: string
          contenu?: NonNullable<Json>
          cree_le?: string
          demande_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "liens_reponses_demande_id_fkey"
            columns: ["demande_id"]
            isOneToOne: false
            referencedRelation: "liens_demandes"
            referencedColumns: ["id"]
          },
        ]
      }
      lieux: {
        Row: {
          actif: boolean
          adresse_complete: string
          created_at: string
          id: string
          label: string
          latitude: number | null
          longitude: number | null
          type: Database["public"]["Enums"]["lieu_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          adresse_complete: string
          created_at?: string
          id?: string
          label: string
          latitude?: number | null
          longitude?: number | null
          type: Database["public"]["Enums"]["lieu_type"]
          updated_at?: string
        }
        Update: {
          actif?: boolean
          adresse_complete?: string
          created_at?: string
          id?: string
          label?: string
          latitude?: number | null
          longitude?: number | null
          type?: Database["public"]["Enums"]["lieu_type"]
          updated_at?: string
        }
        Relationships: []
      }
      lieux_alias: {
        Row: {
          alias: string
          created_at: string
          created_by: string | null
          id: string
          lieu_id: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          created_at?: string
          created_by?: string | null
          id?: string
          lieu_id: string
        }
        Update: {
          alias?: string
          created_at?: string
          created_by?: string | null
          id?: string
          lieu_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lieux_alias_lieu_id_fkey"
            columns: ["lieu_id"]
            isOneToOne: false
            referencedRelation: "lieux"
            referencedColumns: ["id"]
          },
        ]
      }
      logistique_parametres: {
        Row: {
          alias_noms: string[]
          delai_appro: number
          delai_chargement: number
          delai_chargement_retour: number
          delai_dechargement: number
          delai_emballage: number
          demande_log_config: NonNullable<Json>
          demande_log_jeton_cree_le: string | null
          demande_log_jeton_hash: string | null
          duree_montage: number
          id: boolean
          modele_ia: string | null
          planning_public_jeton_cree_le: string | null
          planning_public_jeton_hash: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alias_noms?: string[]
          delai_appro?: number
          delai_chargement?: number
          delai_chargement_retour?: number
          delai_dechargement?: number
          delai_emballage?: number
          demande_log_config?: NonNullable<Json>
          demande_log_jeton_cree_le?: string | null
          demande_log_jeton_hash?: string | null
          duree_montage?: number
          id?: boolean
          modele_ia?: string | null
          planning_public_jeton_cree_le?: string | null
          planning_public_jeton_hash?: string | null
          updated_at?: string
        }
        Update: {
          alias_noms?: string[]
          delai_appro?: number
          delai_chargement?: number
          delai_chargement_retour?: number
          delai_dechargement?: number
          delai_emballage?: number
          demande_log_config?: NonNullable<Json>
          demande_log_jeton_cree_le?: string | null
          demande_log_jeton_hash?: string | null
          duree_montage?: number
          id?: boolean
          modele_ia?: string | null
          planning_public_jeton_cree_le?: string | null
          planning_public_jeton_hash?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      machine_reservation: {
        Row: {
          affaire_id: string
          created_at: string
          date: string
          id: string
          machine_id: string
          step_id: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          created_at?: string
          date: string
          id?: string
          machine_id?: string
          step_id: string
        }
        Update: {
          affaire_id?: string
          created_at?: string
          date?: string
          id?: string
          machine_id?: string
          step_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "machine_reservation_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_reservation_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "machine_reservation_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_reservation_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "staffing_plan_step"
            referencedColumns: ["id"]
          },
        ]
      }
      marge_chantier_workspace: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      materiaux_catalogue: {
        Row: {
          actif: boolean
          caracteristiques: string | null
          cle_comparaison: string | null
          conditionnement: string | null
          created_at: string
          date_tarif: string | null
          decision_le: string | null
          decision_par: string | null
          desactive_le: string | null
          devis_materiau_origine_id: string | null
          devis_origine_id: string | null
          document_ligne: number | null
          document_origine_id: string | null
          epaisseur_mm: number | null
          famille: string | null
          format_texte: string | null
          fournisseur_id: string | null
          fournisseur_libre: string | null
          id: string
          import_id: string | null
          largeur_mm: number | null
          longueur_mm: number | null
          motif_refus: string | null
          prix_achat_net: number | null
          prix_catalogue: number | null
          prix_m2: number | null
          prix_ml: number | null
          produit: string
          produit_norm: string | null
          propose_le: string | null
          propose_par: string | null
          proposition_statut: string | null
          ref: string | null
          remarque: string | null
          remplace_materiau_id: string | null
          search_norm: string | null
          search_text: string
          source: string | null
          type_prix: string
          unite: string
          valide_jusquau: string | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          caracteristiques?: string | null
          cle_comparaison?: string | null
          conditionnement?: string | null
          created_at?: string
          date_tarif?: string | null
          decision_le?: string | null
          decision_par?: string | null
          desactive_le?: string | null
          devis_materiau_origine_id?: string | null
          devis_origine_id?: string | null
          document_ligne?: number | null
          document_origine_id?: string | null
          epaisseur_mm?: number | null
          famille?: string | null
          format_texte?: string | null
          fournisseur_id?: string | null
          fournisseur_libre?: string | null
          id?: string
          import_id?: string | null
          largeur_mm?: number | null
          longueur_mm?: number | null
          motif_refus?: string | null
          prix_achat_net?: number | null
          prix_catalogue?: number | null
          prix_m2?: number | null
          prix_ml?: number | null
          produit: string
          produit_norm?: string | null
          propose_le?: string | null
          propose_par?: string | null
          proposition_statut?: string | null
          ref?: string | null
          remarque?: string | null
          remplace_materiau_id?: string | null
          search_norm?: string | null
          search_text?: string
          source?: string | null
          type_prix?: string
          unite: string
          valide_jusquau?: string | null
        }
        Update: {
          actif?: boolean
          caracteristiques?: string | null
          cle_comparaison?: string | null
          conditionnement?: string | null
          created_at?: string
          date_tarif?: string | null
          decision_le?: string | null
          decision_par?: string | null
          desactive_le?: string | null
          devis_materiau_origine_id?: string | null
          devis_origine_id?: string | null
          document_ligne?: number | null
          document_origine_id?: string | null
          epaisseur_mm?: number | null
          famille?: string | null
          format_texte?: string | null
          fournisseur_id?: string | null
          fournisseur_libre?: string | null
          id?: string
          import_id?: string | null
          largeur_mm?: number | null
          longueur_mm?: number | null
          motif_refus?: string | null
          prix_achat_net?: number | null
          prix_catalogue?: number | null
          prix_m2?: number | null
          prix_ml?: number | null
          produit?: string
          produit_norm?: string | null
          propose_le?: string | null
          propose_par?: string | null
          proposition_statut?: string | null
          ref?: string | null
          remarque?: string | null
          remplace_materiau_id?: string | null
          search_norm?: string | null
          search_text?: string
          source?: string | null
          type_prix?: string
          unite?: string
          valide_jusquau?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materiaux_catalogue_document_origine_id_fkey"
            columns: ["document_origine_id"]
            isOneToOne: false
            referencedRelation: "materiaux_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiaux_catalogue_fournisseur_id_fkey"
            columns: ["fournisseur_id"]
            isOneToOne: false
            referencedRelation: "fournisseurs_tarifs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiaux_catalogue_remplace_materiau_id_fkey"
            columns: ["remplace_materiau_id"]
            isOneToOne: false
            referencedRelation: "materiaux_catalogue"
            referencedColumns: ["id"]
          },
        ]
      }
      materiaux_documents: {
        Row: {
          chemin: string
          date_document: string | null
          depose_le: string
          depose_par: string
          empreinte: string
          fournisseur_id: string | null
          fournisseur_libre: string | null
          id: string
          lignes_ecartees: NonNullable<Json>
          nb_lignes: number
          nom_fichier: string
          numero: string | null
          reference_projet: string | null
          type_document: string
          type_mime: string
          valide_jusquau: string | null
        }
        ComputedFields: never
        Insert: {
          chemin: string
          date_document?: string | null
          depose_le?: string
          depose_par: string
          empreinte: string
          fournisseur_id?: string | null
          fournisseur_libre?: string | null
          id?: string
          lignes_ecartees?: NonNullable<Json>
          nb_lignes?: number
          nom_fichier: string
          numero?: string | null
          reference_projet?: string | null
          type_document: string
          type_mime: string
          valide_jusquau?: string | null
        }
        Update: {
          chemin?: string
          date_document?: string | null
          depose_le?: string
          depose_par?: string
          empreinte?: string
          fournisseur_id?: string | null
          fournisseur_libre?: string | null
          id?: string
          lignes_ecartees?: NonNullable<Json>
          nb_lignes?: number
          nom_fichier?: string
          numero?: string | null
          reference_projet?: string | null
          type_document?: string
          type_mime?: string
          valide_jusquau?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materiaux_documents_fournisseur_id_fkey"
            columns: ["fournisseur_id"]
            isOneToOne: false
            referencedRelation: "fournisseurs_tarifs"
            referencedColumns: ["id"]
          },
        ]
      }
      materiaux_favoris: {
        Row: {
          cree_le: string
          materiau_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          materiau_id: string
          user_id?: string
        }
        Update: {
          cree_le?: string
          materiau_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "materiaux_favoris_materiau_id_fkey"
            columns: ["materiau_id"]
            isOneToOne: false
            referencedRelation: "materiaux_catalogue"
            referencedColumns: ["id"]
          },
        ]
      }
      materiaux_imports: {
        Row: {
          bilan: Json | null
          cree_le: string
          cree_par: string | null
          fichier_hash: string | null
          fichier_nom: string | null
          fournisseur_id: string
          id: string
          statut: string
          valide_le: string | null
        }
        ComputedFields: never
        Insert: {
          bilan?: Json | null
          cree_le?: string
          cree_par?: string | null
          fichier_hash?: string | null
          fichier_nom?: string | null
          fournisseur_id: string
          id?: string
          statut?: string
          valide_le?: string | null
        }
        Update: {
          bilan?: Json | null
          cree_le?: string
          cree_par?: string | null
          fichier_hash?: string | null
          fichier_nom?: string | null
          fournisseur_id?: string
          id?: string
          statut?: string
          valide_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materiaux_imports_fournisseur_id_fkey"
            columns: ["fournisseur_id"]
            isOneToOne: false
            referencedRelation: "fournisseurs_tarifs"
            referencedColumns: ["id"]
          },
        ]
      }
      materiaux_imports_lignes: {
        Row: {
          data: NonNullable<Json>
          import_id: string
        }
        ComputedFields: never
        Insert: {
          data: NonNullable<Json>
          import_id: string
        }
        Update: {
          data?: NonNullable<Json>
          import_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "materiaux_imports_lignes_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "materiaux_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      materiaux_prix_historique: {
        Row: {
          ancien_prix: number | null
          ancienne_date_tarif: string | null
          auteur: string
          created_at: string
          id: string
          lot_id: string
          materiau_id: string
          nouveau_prix: number
          nouvelle_date_tarif: string
        }
        ComputedFields: never
        Insert: {
          ancien_prix?: number | null
          ancienne_date_tarif?: string | null
          auteur: string
          created_at?: string
          id?: string
          lot_id: string
          materiau_id: string
          nouveau_prix: number
          nouvelle_date_tarif: string
        }
        Update: {
          ancien_prix?: number | null
          ancienne_date_tarif?: string | null
          auteur?: string
          created_at?: string
          id?: string
          lot_id?: string
          materiau_id?: string
          nouveau_prix?: number
          nouvelle_date_tarif?: string
        }
        Relationships: [
          {
            foreignKeyName: "materiaux_prix_historique_auteur_fkey"
            columns: ["auteur"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiaux_prix_historique_materiau_id_fkey"
            columns: ["materiau_id"]
            isOneToOne: false
            referencedRelation: "materiaux_catalogue"
            referencedColumns: ["id"]
          },
        ]
      }
      materiaux_synonymes: {
        Row: {
          created_at: string
          groupe: string
          id: string
          terme: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          groupe: string
          id?: string
          terme: string
        }
        Update: {
          created_at?: string
          groupe?: string
          id?: string
          terme?: string
        }
        Relationships: []
      }
      mcp_acces_personnes: {
        Row: {
          accorde_le: string
          accorde_par: string | null
          ecriture: boolean
          lecture: boolean
          motif: string | null
          retire_le: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accorde_le?: string
          accorde_par?: string | null
          ecriture?: boolean
          lecture?: boolean
          motif?: string | null
          retire_le?: string | null
          user_id: string
        }
        Update: {
          accorde_le?: string
          accorde_par?: string | null
          ecriture?: boolean
          lecture?: boolean
          motif?: string | null
          retire_le?: string | null
          user_id?: string
        }
        Relationships: []
      }
      mcp_acces_personnes_journal: {
        Row: {
          apres: Json | null
          avant: Json | null
          fait_le: string
          fait_par: string | null
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          apres?: Json | null
          avant?: Json | null
          fait_le?: string
          fait_par?: string | null
          id?: never
          user_id: string
        }
        Update: {
          apres?: Json | null
          avant?: Json | null
          fait_le?: string
          fait_par?: string | null
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      mcp_audit_log: {
        Row: {
          affaire_id: string | null
          arguments: NonNullable<Json>
          client_id: string
          confirmation_id: string | null
          created_at: string
          diff: NonNullable<Json>
          duree_ms: number
          etape_id: string | null
          id: string
          nb_lignes: number
          statut: string
          tool: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          arguments?: NonNullable<Json>
          client_id: string
          confirmation_id?: string | null
          created_at?: string
          diff?: NonNullable<Json>
          duree_ms?: number
          etape_id?: string | null
          id?: string
          nb_lignes?: number
          statut: string
          tool: string
          user_id: string
        }
        Update: {
          affaire_id?: string | null
          arguments?: NonNullable<Json>
          client_id?: string
          confirmation_id?: string | null
          created_at?: string
          diff?: NonNullable<Json>
          duree_ms?: number
          etape_id?: string | null
          id?: string
          nb_lignes?: number
          statut?: string
          tool?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_audit_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_connections: {
        Row: {
          authorized_at: string
          client_id: string
          client_name: string
          last_seen_at: string | null
          redirect_uri: string
          revoked_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          authorized_at?: string
          client_id: string
          client_name: string
          last_seen_at?: string | null
          redirect_uri: string
          revoked_at?: string | null
          user_id: string
        }
        Update: {
          authorized_at?: string
          client_id?: string
          client_name?: string
          last_seen_at?: string | null
          redirect_uri?: string
          revoked_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_rate_limit_windows: {
        Row: {
          accepted_at: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string[]
          user_id: string
        }
        Update: {
          accepted_at?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_rate_limit_windows_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_write_confirmations: {
        Row: {
          affaire_id: string | null
          arguments_hash: string
          client_id: string
          etape_id: string | null
          executed_at: string | null
          expires_at: string
          id: string
          payload_hash: string
          result: Json | null
          snapshot: string | null
          tool: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          arguments_hash: string
          client_id: string
          etape_id?: string | null
          executed_at?: string | null
          expires_at?: string
          id?: string
          payload_hash: string
          result?: Json | null
          snapshot?: string | null
          tool: string
          user_id: string
        }
        Update: {
          affaire_id?: string | null
          arguments_hash?: string
          client_id?: string
          etape_id?: string | null
          executed_at?: string | null
          expires_at?: string
          id?: string
          payload_hash?: string
          result?: Json | null
          snapshot?: string | null
          tool?: string
          user_id?: string
        }
        Relationships: []
      }
      mcp_write_dispatch_context: {
        Row: {
          client_id: string
          created_at: string
          tool: string
          txid: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          tool: string
          txid: number
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          tool?: string
          txid?: number
          user_id?: string
        }
        Relationships: []
      }
      mcp_write_external_keys: {
        Row: {
          affaire_id: string | null
          etape_id: string | null
          key_hash: string
          request_hash: string | null
          result: NonNullable<Json>
          tool: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          etape_id?: string | null
          key_hash: string
          request_hash?: string | null
          result: NonNullable<Json>
          tool: string
        }
        Update: {
          affaire_id?: string | null
          etape_id?: string | null
          key_hash?: string
          request_hash?: string | null
          result?: NonNullable<Json>
          tool?: string
        }
        Relationships: []
      }
      metiers: {
        Row: {
          capacite_jour: number | null
          code: string
          couleur: string
          id: number
          libelle: string
          ordre: number
        }
        ComputedFields: never
        Insert: {
          capacite_jour?: number | null
          code: string
          couleur: string
          id?: number
          libelle: string
          ordre?: number
        }
        Update: {
          capacite_jour?: number | null
          code?: string
          couleur?: string
          id?: number
          libelle?: string
          ordre?: number
        }
        Relationships: []
      }
      mission_events: {
        Row: {
          affaire_id: string
          created_at: string
          created_by: string | null
          employe_id: string
          id: string
          latitude: number | null
          longitude: number | null
          note: string | null
          occurred_at: string
          phase: string
          photo_doc_id: string | null
          type: Database["public"]["Enums"]["mission_event_type"]
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          created_at?: string
          created_by?: string | null
          employe_id: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          note?: string | null
          occurred_at?: string
          phase: string
          photo_doc_id?: string | null
          type: Database["public"]["Enums"]["mission_event_type"]
        }
        Update: {
          affaire_id?: string
          created_at?: string
          created_by?: string | null
          employe_id?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          note?: string | null
          occurred_at?: string
          phase?: string
          photo_doc_id?: string | null
          type?: Database["public"]["Enums"]["mission_event_type"]
        }
        Relationships: [
          {
            foreignKeyName: "mission_events_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mission_events_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "mission_events_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mission_events_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mission_events_photo_doc_id_fkey"
            columns: ["photo_doc_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      notes_de_frais: {
        Row: {
          affaire_id: string | null
          categorie: string
          chantier_libre: string | null
          commentaire: string | null
          created_at: string
          date_depense: string
          fournisseur: string
          id: string
          justificatif_path: string | null
          montant_ht: number
          montant_ttc: number
          montant_tva: number
          motif_rejet: string | null
          rembourse_le: string | null
          rembourse_par: string | null
          statut: Database["public"]["Enums"]["note_frais_statut"]
          taux_tva: number
          updated_at: string
          user_id: string
          valide_le: string | null
          valide_par: string | null
          compta_int_etape: string | null
          compta_int_frais: Json | null
        }
        ComputedFields: "compta_int_etape" | "compta_int_frais"
        Insert: {
          affaire_id?: string | null
          categorie?: string
          chantier_libre?: string | null
          commentaire?: string | null
          created_at?: string
          date_depense?: string
          fournisseur: string
          id?: string
          justificatif_path?: string | null
          montant_ht?: number
          montant_ttc: number
          montant_tva?: number
          motif_rejet?: string | null
          rembourse_le?: string | null
          rembourse_par?: string | null
          statut?: Database["public"]["Enums"]["note_frais_statut"]
          taux_tva?: number
          updated_at?: string
          user_id?: string
          valide_le?: string | null
          valide_par?: string | null
        }
        Update: {
          affaire_id?: string | null
          categorie?: string
          chantier_libre?: string | null
          commentaire?: string | null
          created_at?: string
          date_depense?: string
          fournisseur?: string
          id?: string
          justificatif_path?: string | null
          montant_ht?: number
          montant_ttc?: number
          montant_tva?: number
          motif_rejet?: string | null
          rembourse_le?: string | null
          rembourse_par?: string | null
          statut?: Database["public"]["Enums"]["note_frais_statut"]
          taux_tva?: number
          updated_at?: string
          user_id?: string
          valide_le?: string | null
          valide_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notes_de_frais_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_de_frais_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "notes_de_frais_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          lien: string | null
          lu: boolean
          lu_le: string | null
          message: string
          metadata: Json | null
          titre: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lien?: string | null
          lu?: boolean
          lu_le?: string | null
          message: string
          metadata?: Json | null
          titre: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lien?: string | null
          lu?: boolean
          lu_le?: string | null
          message?: string
          metadata?: Json | null
          titre?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: []
      }
      objet_commentaires: {
        Row: {
          affaire_id: string
          author_id: string
          content: string
          created_at: string
          etape_id: string | null
          id: string
          objet_id: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          author_id: string
          content: string
          created_at?: string
          etape_id?: string | null
          id?: string
          objet_id: string
        }
        Update: {
          affaire_id?: string
          author_id?: string
          content?: string
          created_at?: string
          etape_id?: string | null
          id?: string
          objet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "objet_commentaires_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "fabrication_etapes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objet_commentaires_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objet_commentaires_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
        ]
      }
      objet_heures_metier: {
        Row: {
          created_at: string
          created_by: string | null
          heures_prevues: number
          id: string
          metier_id: number
          note: string | null
          objet_id: string
          origine: string
          sous_traitance: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          heures_prevues?: number
          id?: string
          metier_id: number
          note?: string | null
          objet_id: string
          origine?: string
          sous_traitance?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          heures_prevues?: number
          id?: string
          metier_id?: number
          note?: string | null
          objet_id?: string
          origine?: string
          sous_traitance?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "objet_heures_metier_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objet_heures_metier_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "objet_heures_metier_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "objet_heures_metier_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "objet_heures_metier_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objet_heures_metier_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
        ]
      }
      objet_journal_events: {
        Row: {
          actor_id: string | null
          actor_label: string | null
          affaire_id: string
          created_at: string
          etape_id: string | null
          event_type: Database["public"]["Enums"]["objet_journal_event_type"]
          id: string
          metier_id: number | null
          objet_id: string
          occurred_at: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_label?: string | null
          affaire_id: string
          created_at?: string
          etape_id?: string | null
          event_type: Database["public"]["Enums"]["objet_journal_event_type"]
          id?: string
          metier_id?: number | null
          objet_id: string
          occurred_at?: string
          payload?: NonNullable<Json>
        }
        Update: {
          actor_id?: string | null
          actor_label?: string | null
          affaire_id?: string
          created_at?: string
          etape_id?: string | null
          event_type?: Database["public"]["Enums"]["objet_journal_event_type"]
          id?: string
          metier_id?: number | null
          objet_id?: string
          occurred_at?: string
          payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "objet_journal_events_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objet_journal_events_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
        ]
      }
      opportunite_actions: {
        Row: {
          affaire_id: string
          attachments: NonNullable<Json>
          auteur_id: string | null
          created_at: string
          date: string
          id: string
          prochaine_action_close_le: string | null
          prochaine_action_due_le: string | null
          texte: string
          type: Database["public"]["Enums"]["opp_action_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          attachments?: NonNullable<Json>
          auteur_id?: string | null
          created_at?: string
          date?: string
          id?: string
          prochaine_action_close_le?: string | null
          prochaine_action_due_le?: string | null
          texte: string
          type: Database["public"]["Enums"]["opp_action_type"]
          updated_at?: string
        }
        Update: {
          affaire_id?: string
          attachments?: NonNullable<Json>
          auteur_id?: string | null
          created_at?: string
          date?: string
          id?: string
          prochaine_action_close_le?: string | null
          prochaine_action_due_le?: string | null
          texte?: string
          type?: Database["public"]["Enums"]["opp_action_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunite_actions_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunite_actions_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "opportunite_actions_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunite_actions_auteur_id_fkey"
            columns: ["auteur_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunite_jalons: {
        Row: {
          affaire_id: string
          created_at: string
          date_atteinte: string | null
          date_prevue: string | null
          etape: Database["public"]["Enums"]["opp_jalon_etape"]
          id: string
          notes: string | null
          ordre: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          created_at?: string
          date_atteinte?: string | null
          date_prevue?: string | null
          etape: Database["public"]["Enums"]["opp_jalon_etape"]
          id?: string
          notes?: string | null
          ordre: number
          updated_at?: string
        }
        Update: {
          affaire_id?: string
          created_at?: string
          date_atteinte?: string | null
          date_prevue?: string | null
          etape?: Database["public"]["Enums"]["opp_jalon_etape"]
          id?: string
          notes?: string | null
          ordre?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunite_jalons_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunite_jalons_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "opportunite_jalons_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunites_imports: {
        Row: {
          created_at: string
          created_count: number
          errored_count: number
          fichier_hash: string
          fichier_nom: string
          id: string
          rows_count: number
          updated_count: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_count?: number
          errored_count?: number
          fichier_hash: string
          fichier_nom: string
          id?: string
          rows_count?: number
          updated_count?: number
          user_id: string
        }
        Update: {
          created_at?: string
          created_count?: number
          errored_count?: number
          fichier_hash?: string
          fichier_nom?: string
          id?: string
          rows_count?: number
          updated_count?: number
          user_id?: string
        }
        Relationships: []
      }
      parametres_entreprise: {
        Row: {
          acompte_pct: number | null
          adresse_ligne1: string
          bic: string | null
          caisse_conges_spectacles: string
          caisse_retraite: string
          capital_social_euros: number | null
          cgv_devis: string | null
          code_postal: string
          convention_collective_brochure: string
          convention_collective_nom: string
          created_at: string
          delai_reglement_jours: number | null
          employeur_email_contact: string
          forme_sociale: string | null
          iban: string | null
          id: string
          label: string
          lieu_signature_defaut: string
          logo_storage_path: string | null
          marque_commerciale: string
          medecine_travail: string
          mentions_devis: string | null
          mode_reglement: string | null
          naf: string
          raison_sociale: string
          representant_legal_nom: string
          representant_legal_titre: string
          singleton: boolean
          siret: string
          telephone: string | null
          tva_intracom: string | null
          updated_at: string
          urssaf: string
          ville: string
        }
        ComputedFields: never
        Insert: {
          acompte_pct?: number | null
          adresse_ligne1: string
          bic?: string | null
          caisse_conges_spectacles: string
          caisse_retraite: string
          capital_social_euros?: number | null
          cgv_devis?: string | null
          code_postal: string
          convention_collective_brochure: string
          convention_collective_nom: string
          created_at?: string
          delai_reglement_jours?: number | null
          employeur_email_contact?: string
          forme_sociale?: string | null
          iban?: string | null
          id?: string
          label: string
          lieu_signature_defaut: string
          logo_storage_path?: string | null
          marque_commerciale: string
          medecine_travail: string
          mentions_devis?: string | null
          mode_reglement?: string | null
          naf: string
          raison_sociale: string
          representant_legal_nom: string
          representant_legal_titre: string
          singleton?: boolean
          siret: string
          telephone?: string | null
          tva_intracom?: string | null
          updated_at?: string
          urssaf: string
          ville: string
        }
        Update: {
          acompte_pct?: number | null
          adresse_ligne1?: string
          bic?: string | null
          caisse_conges_spectacles?: string
          caisse_retraite?: string
          capital_social_euros?: number | null
          cgv_devis?: string | null
          code_postal?: string
          convention_collective_brochure?: string
          convention_collective_nom?: string
          created_at?: string
          delai_reglement_jours?: number | null
          employeur_email_contact?: string
          forme_sociale?: string | null
          iban?: string | null
          id?: string
          label?: string
          lieu_signature_defaut?: string
          logo_storage_path?: string | null
          marque_commerciale?: string
          medecine_travail?: string
          mentions_devis?: string | null
          mode_reglement?: string | null
          naf?: string
          raison_sociale?: string
          representant_legal_nom?: string
          representant_legal_titre?: string
          singleton?: boolean
          siret?: string
          telephone?: string | null
          tva_intracom?: string | null
          updated_at?: string
          urssaf?: string
          ville?: string
        }
        Relationships: []
      }
      pennylane_journal: {
        Row: {
          auteur: string | null
          client_id: string | null
          cree_le: string
          detail: NonNullable<Json>
          devis_id: string | null
          etape: string
          id: string
        }
        ComputedFields: never
        Insert: {
          auteur?: string | null
          client_id?: string | null
          cree_le?: string
          detail?: NonNullable<Json>
          devis_id?: string | null
          etape: string
          id?: string
        }
        Update: {
          auteur?: string | null
          client_id?: string | null
          cree_le?: string
          detail?: NonNullable<Json>
          devis_id?: string | null
          etape?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pennylane_journal_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pennylane_journal_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pennylane_journal_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      permanence_depannages: {
        Row: {
          affaire_id: string
          cle: string
          contenu: string
          demande_par: string | null
          employe_id: string
          facturation_id: string | null
          id: string
          jour: string
          photos: string[]
          pourquoi: string
          prenom: string
          quoi: string
          recu_le: string
          repondu_le: string | null
          repondu_par: string | null
          reponse: string | null
          servi: string | null
          signature: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          cle: string
          contenu: string
          demande_par?: string | null
          employe_id: string
          facturation_id?: string | null
          id?: string
          jour: string
          photos?: string[]
          pourquoi: string
          prenom: string
          quoi: string
          recu_le?: string
          repondu_le?: string | null
          repondu_par?: string | null
          reponse?: string | null
          servi?: string | null
          signature?: string | null
        }
        Update: {
          affaire_id?: string
          cle?: string
          contenu?: string
          demande_par?: string | null
          employe_id?: string
          facturation_id?: string | null
          id?: string
          jour?: string
          photos?: string[]
          pourquoi?: string
          prenom?: string
          quoi?: string
          recu_le?: string
          repondu_le?: string | null
          repondu_par?: string | null
          reponse?: string | null
          servi?: string | null
          signature?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "permanence_depannages_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permanence_depannages_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "permanence_depannages_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permanence_depannages_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permanence_depannages_facturation_id_fkey"
            columns: ["facturation_id"]
            isOneToOne: false
            referencedRelation: "facturation_demandes"
            referencedColumns: ["id"]
          },
        ]
      }
      permanence_listes: {
        Row: {
          affaire_id: string
          ecrit_par: string
          points: NonNullable<Json>
          revision: number
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          ecrit_par: string
          points?: NonNullable<Json>
          revision?: number
        }
        Update: {
          affaire_id?: string
          ecrit_par?: string
          points?: NonNullable<Json>
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "permanence_listes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permanence_listes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "permanence_listes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: true
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      permanence_lus: {
        Row: {
          personne: string
          relais_id: string
        }
        ComputedFields: never
        Insert: {
          personne: string
          relais_id: string
        }
        Update: {
          personne?: string
          relais_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "permanence_lus_relais_id_fkey"
            columns: ["relais_id"]
            isOneToOne: false
            referencedRelation: "permanence_relais"
            referencedColumns: ["id"]
          },
        ]
      }
      permanence_relais: {
        Row: {
          affaire_id: string
          cle: string
          contenu: string
          employe_id: string
          id: string
          jour: string
          photos: string[]
          prenom: string
          recu_le: string
          retire_le: string | null
          texte: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          cle: string
          contenu: string
          employe_id: string
          id?: string
          jour: string
          photos?: string[]
          prenom: string
          recu_le?: string
          retire_le?: string | null
          texte: string
        }
        Update: {
          affaire_id?: string
          cle?: string
          contenu?: string
          employe_id?: string
          id?: string
          jour?: string
          photos?: string[]
          prenom?: string
          recu_le?: string
          retire_le?: string | null
          texte?: string
        }
        Relationships: [
          {
            foreignKeyName: "permanence_relais_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permanence_relais_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "permanence_relais_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permanence_relais_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      permanence_rondes: {
        Row: {
          affaire_id: string
          employe_id: string
          finie: boolean
          id: string
          jour: string
          points: NonNullable<Json>
          prenom: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          employe_id: string
          finie?: boolean
          id?: string
          jour: string
          points: NonNullable<Json>
          prenom: string
        }
        Update: {
          affaire_id?: string
          employe_id?: string
          finie?: boolean
          id?: string
          jour?: string
          points?: NonNullable<Json>
          prenom?: string
        }
        Relationships: [
          {
            foreignKeyName: "permanence_rondes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permanence_rondes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "permanence_rondes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "permanence_rondes_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      postes_catalogue: {
        Row: {
          actif: boolean
          created_at: string
          id: string
          libelle: string
          ordre: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          created_at?: string
          id?: string
          libelle: string
          ordre?: number
          updated_at?: string
        }
        Update: {
          actif?: boolean
          created_at?: string
          id?: string
          libelle?: string
          ordre?: number
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          adresse_code_postal: string | null
          adresse_pays: string | null
          adresse_rue: string | null
          adresse_ville: string | null
          avatar_path: string | null
          avatar_url: string | null
          bio_courte: string | null
          contact_urgence_lien: string | null
          contact_urgence_nom: string | null
          contact_urgence_telephone: string | null
          created_at: string
          dashboard_layout: Json | null
          date_naissance: string | null
          derniere_connexion_le: string | null
          email: string
          est_bureau_etude: boolean
          est_chef_projet: boolean
          est_finition: boolean
          est_manutention: boolean
          est_respo_fab: boolean
          est_usinage_numerique: boolean
          full_name: string | null
          id: string
          matricule_silae: string | null
          password_set_at: string | null
          password_set_done: boolean
          preferred_role: string | null
          profile_completed_at: string | null
          rgpd_consent_at: string | null
          telephone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adresse_code_postal?: string | null
          adresse_pays?: string | null
          adresse_rue?: string | null
          adresse_ville?: string | null
          avatar_path?: string | null
          avatar_url?: string | null
          bio_courte?: string | null
          contact_urgence_lien?: string | null
          contact_urgence_nom?: string | null
          contact_urgence_telephone?: string | null
          created_at?: string
          dashboard_layout?: Json | null
          date_naissance?: string | null
          derniere_connexion_le?: string | null
          email: string
          est_bureau_etude?: boolean
          est_chef_projet?: boolean
          est_finition?: boolean
          est_manutention?: boolean
          est_respo_fab?: boolean
          est_usinage_numerique?: boolean
          full_name?: string | null
          id: string
          matricule_silae?: string | null
          password_set_at?: string | null
          password_set_done?: boolean
          preferred_role?: string | null
          profile_completed_at?: string | null
          rgpd_consent_at?: string | null
          telephone?: string | null
          updated_at?: string
        }
        Update: {
          adresse_code_postal?: string | null
          adresse_pays?: string | null
          adresse_rue?: string | null
          adresse_ville?: string | null
          avatar_path?: string | null
          avatar_url?: string | null
          bio_courte?: string | null
          contact_urgence_lien?: string | null
          contact_urgence_nom?: string | null
          contact_urgence_telephone?: string | null
          created_at?: string
          dashboard_layout?: Json | null
          date_naissance?: string | null
          derniere_connexion_le?: string | null
          email?: string
          est_bureau_etude?: boolean
          est_chef_projet?: boolean
          est_finition?: boolean
          est_manutention?: boolean
          est_respo_fab?: boolean
          est_usinage_numerique?: boolean
          full_name?: string | null
          id?: string
          matricule_silae?: string | null
          password_set_at?: string | null
          password_set_done?: boolean
          preferred_role?: string | null
          profile_completed_at?: string | null
          rgpd_consent_at?: string | null
          telephone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      quiz_responses: {
        Row: {
          answer_index: number
          answered_at: string
          answered_day_paris: string
          id: string
          is_correct: boolean
          points_earned: number
          quiz_id: string
          streak_at_answer: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer_index: number
          answered_at?: string
          answered_day_paris?: string
          id?: string
          is_correct: boolean
          points_earned?: number
          quiz_id: string
          streak_at_answer?: number
          user_id: string
        }
        Update: {
          answer_index?: number
          answered_at?: string
          answered_day_paris?: string
          id?: string
          is_correct?: boolean
          points_earned?: number
          quiz_id?: string
          streak_at_answer?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_responses_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "content_quiz"
            referencedColumns: ["id"]
          },
        ]
      }
      rappels_commerciaux: {
        Row: {
          affaire_id: string | null
          client_id: string
          created_at: string
          created_by: string
          echeance: string | null
          fait_le: string | null
          fait_par: string | null
          id: string
          note: string | null
          objet: string
          responsable_id: string | null
          resultat: string | null
          satisfaction: number | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          client_id: string
          created_at?: string
          created_by: string
          echeance?: string | null
          fait_le?: string | null
          fait_par?: string | null
          id?: string
          note?: string | null
          objet: string
          responsable_id?: string | null
          resultat?: string | null
          satisfaction?: number | null
          type: string
          updated_at?: string
        }
        Update: {
          affaire_id?: string | null
          client_id?: string
          created_at?: string
          created_by?: string
          echeance?: string | null
          fait_le?: string | null
          fait_par?: string | null
          id?: string
          note?: string | null
          objet?: string
          responsable_id?: string | null
          resultat?: string | null
          satisfaction?: number | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rappels_commerciaux_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rappels_commerciaux_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "rappels_commerciaux_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rappels_commerciaux_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rappels_commerciaux_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      relances_reports: {
        Row: {
          affaire_id: string
          annule_le: string | null
          auteur_id: string
          created_at: string
          id: string
          jusqu_au: string
          motif: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          annule_le?: string | null
          auteur_id: string
          created_at?: string
          id?: string
          jusqu_au: string
          motif?: string | null
          type: string
        }
        Update: {
          affaire_id?: string
          annule_le?: string | null
          auteur_id?: string
          created_at?: string
          id?: string
          jusqu_au?: string
          motif?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "relances_reports_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "relances_reports_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "relances_reports_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      repond_conges: {
        Row: {
          absence_id: string | null
          au: string
          cle: string | null
          demandee_le: string
          demi: string | null
          du: string
          employe_id: string
          id: string
          mot: string | null
          repondu_le: string | null
          repondu_par: string | null
          reponse_mot: string | null
          statut: string
          type: string
        }
        ComputedFields: never
        Insert: {
          absence_id?: string | null
          au: string
          cle?: string | null
          demandee_le?: string
          demi?: string | null
          du: string
          employe_id: string
          id?: string
          mot?: string | null
          repondu_le?: string | null
          repondu_par?: string | null
          reponse_mot?: string | null
          statut?: string
          type: string
        }
        Update: {
          absence_id?: string | null
          au?: string
          cle?: string | null
          demandee_le?: string
          demi?: string | null
          du?: string
          employe_id?: string
          id?: string
          mot?: string | null
          repondu_le?: string | null
          repondu_par?: string | null
          reponse_mot?: string | null
          statut?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "repond_conges_absence_id_fkey"
            columns: ["absence_id"]
            isOneToOne: false
            referencedRelation: "absences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repond_conges_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      repond_etapes_bougees: {
        Row: {
          etape_id: string
          le: string
        }
        ComputedFields: never
        Insert: {
          etape_id: string
          le: string
        }
        Update: {
          etape_id?: string
          le?: string
        }
        Relationships: [
          {
            foreignKeyName: "repond_etapes_bougees_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: true
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
        ]
      }
      repond_personnes: {
        Row: {
          employe_id: string
          envois: string[]
        }
        ComputedFields: never
        Insert: {
          employe_id: string
          envois?: string[]
        }
        Update: {
          employe_id?: string
          envois?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "repond_personnes_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: true
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      repond_reponses: {
        Row: {
          employe_id: string
          empreinte: string
          etape_id: string
          mot: string | null
          reponse: string
        }
        ComputedFields: never
        Insert: {
          employe_id: string
          empreinte: string
          etape_id: string
          mot?: string | null
          reponse: string
        }
        Update: {
          employe_id?: string
          empreinte?: string
          etape_id?: string
          mot?: string | null
          reponse?: string
        }
        Relationships: [
          {
            foreignKeyName: "repond_reponses_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repond_reponses_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
        ]
      }
      repond_secret: {
        Row: {
          valeur: string
        }
        ComputedFields: never
        Insert: {
          valeur: string
        }
        Update: {
          valeur?: string
        }
        Relationships: []
      }
      repond_vu: {
        Row: {
          affaire_id: string
          atelier: boolean
          cle: string
          debut: string | null
          employe_id: string
          etape_id: string | null
          fin: string | null
          horaires: string | null
          jour: string
          lieu: string | null
          metier_id: number | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          atelier?: boolean
          cle: string
          debut?: string | null
          employe_id: string
          etape_id?: string | null
          fin?: string | null
          horaires?: string | null
          jour: string
          lieu?: string | null
          metier_id?: number | null
          type?: string | null
        }
        Update: {
          affaire_id?: string
          atelier?: boolean
          cle?: string
          debut?: string | null
          employe_id?: string
          etape_id?: string | null
          fin?: string | null
          horaires?: string | null
          jour?: string
          lieu?: string | null
          metier_id?: number | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "repond_vu_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "repond_personnes"
            referencedColumns: ["employe_id"]
          },
        ]
      }
      rh_contrat_chantiers: {
        Row: {
          affaire_id: string
          contrat_id: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          contrat_id: string
        }
        Update: {
          affaire_id?: string
          contrat_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rh_contrat_chantiers_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_contrat_chantiers_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "rh_contrat_chantiers_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_contrat_chantiers_contrat_id_fkey"
            columns: ["contrat_id"]
            isOneToOne: false
            referencedRelation: "rh_contrats"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_contrats: {
        Row: {
          annule_le: string | null
          annule_motif: string | null
          annule_par: string | null
          avenant_de: string | null
          cadre: boolean
          chantier_texte: string | null
          classification: string | null
          cree_le: string
          cree_par: string | null
          date_debut: string
          date_emission: string | null
          date_fin: string
          dpae_le: string | null
          dpae_par: string | null
          dpae_ref: string | null
          employe_id: string
          empreinte: string | null
          envoye_le: string | null
          essais: number
          fichier_signe: string | null
          fige_le: string | null
          forfait: boolean
          genre: string
          id: string
          jeton_expire: string | null
          jeton_hash: string | null
          lieu: string | null
          maj_le: string
          mention_employeur: string | null
          mode: string | null
          modele_id: string | null
          note: string | null
          numero: string
          numero_objet: string | null
          ouvert_le: string | null
          poste: string | null
          refus_le: string | null
          refus_mot: string | null
          relance_le: string | null
          relances: number
          remplace_par: string | null
          signature_employeur: string | null
          signature_salarie: string | null
          signe_employeur_le: string | null
          signe_employeur_par: string | null
          signe_salarie_appareil: string | null
          signe_salarie_ip: string | null
          signe_salarie_le: string | null
          source: string
          taux: number | null
          texte: string | null
          rh_int_contrat: Json | null
          rh_int_statut: string | null
        }
        ComputedFields: "rh_int_contrat" | "rh_int_statut"
        Insert: {
          annule_le?: string | null
          annule_motif?: string | null
          annule_par?: string | null
          avenant_de?: string | null
          cadre?: boolean
          chantier_texte?: string | null
          classification?: string | null
          cree_le?: string
          cree_par?: string | null
          date_debut: string
          date_emission?: string | null
          date_fin: string
          dpae_le?: string | null
          dpae_par?: string | null
          dpae_ref?: string | null
          employe_id: string
          empreinte?: string | null
          envoye_le?: string | null
          essais?: number
          fichier_signe?: string | null
          fige_le?: string | null
          forfait?: boolean
          genre?: string
          id?: string
          jeton_expire?: string | null
          jeton_hash?: string | null
          lieu?: string | null
          maj_le?: string
          mention_employeur?: string | null
          mode?: string | null
          modele_id?: string | null
          note?: string | null
          numero: string
          numero_objet?: string | null
          ouvert_le?: string | null
          poste?: string | null
          refus_le?: string | null
          refus_mot?: string | null
          relance_le?: string | null
          relances?: number
          remplace_par?: string | null
          signature_employeur?: string | null
          signature_salarie?: string | null
          signe_employeur_le?: string | null
          signe_employeur_par?: string | null
          signe_salarie_appareil?: string | null
          signe_salarie_ip?: string | null
          signe_salarie_le?: string | null
          source?: string
          taux?: number | null
          texte?: string | null
        }
        Update: {
          annule_le?: string | null
          annule_motif?: string | null
          annule_par?: string | null
          avenant_de?: string | null
          cadre?: boolean
          chantier_texte?: string | null
          classification?: string | null
          cree_le?: string
          cree_par?: string | null
          date_debut?: string
          date_emission?: string | null
          date_fin?: string
          dpae_le?: string | null
          dpae_par?: string | null
          dpae_ref?: string | null
          employe_id?: string
          empreinte?: string | null
          envoye_le?: string | null
          essais?: number
          fichier_signe?: string | null
          fige_le?: string | null
          forfait?: boolean
          genre?: string
          id?: string
          jeton_expire?: string | null
          jeton_hash?: string | null
          lieu?: string | null
          maj_le?: string
          mention_employeur?: string | null
          mode?: string | null
          modele_id?: string | null
          note?: string | null
          numero?: string
          numero_objet?: string | null
          ouvert_le?: string | null
          poste?: string | null
          refus_le?: string | null
          refus_mot?: string | null
          relance_le?: string | null
          relances?: number
          remplace_par?: string | null
          signature_employeur?: string | null
          signature_salarie?: string | null
          signe_employeur_le?: string | null
          signe_employeur_par?: string | null
          signe_salarie_appareil?: string | null
          signe_salarie_ip?: string | null
          signe_salarie_le?: string | null
          source?: string
          taux?: number | null
          texte?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_contrats_avenant_de_fkey"
            columns: ["avenant_de"]
            isOneToOne: false
            referencedRelation: "rh_contrats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_contrats_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_contrats_modele_id_fkey"
            columns: ["modele_id"]
            isOneToOne: false
            referencedRelation: "rh_modeles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_contrats_remplace_par_fkey"
            columns: ["remplace_par"]
            isOneToOne: false
            referencedRelation: "rh_contrats"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_demandes: {
        Row: {
          chantiers: string[]
          contrat_id: string | null
          date_debut: string
          date_fin: string
          demande_le: string
          demande_par: string
          employe_id: string
          id: string
          mot: string | null
          reponse: string | null
          statut: string
          traite_le: string | null
          traite_par: string | null
        }
        ComputedFields: never
        Insert: {
          chantiers?: string[]
          contrat_id?: string | null
          date_debut: string
          date_fin: string
          demande_le?: string
          demande_par: string
          employe_id: string
          id?: string
          mot?: string | null
          reponse?: string | null
          statut?: string
          traite_le?: string | null
          traite_par?: string | null
        }
        Update: {
          chantiers?: string[]
          contrat_id?: string | null
          date_debut?: string
          date_fin?: string
          demande_le?: string
          demande_par?: string
          employe_id?: string
          id?: string
          mot?: string | null
          reponse?: string | null
          statut?: string
          traite_le?: string | null
          traite_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_demandes_contrat_id_fkey"
            columns: ["contrat_id"]
            isOneToOne: false
            referencedRelation: "rh_contrats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rh_demandes_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_ecartes: {
        Row: {
          date_debut: string
          date_fin: string
          employe_id: string
          id: string
          le: string
          motif: string
          par: string | null
          retire_le: string | null
        }
        ComputedFields: never
        Insert: {
          date_debut: string
          date_fin: string
          employe_id: string
          id?: string
          le?: string
          motif: string
          par?: string | null
          retire_le?: string | null
        }
        Update: {
          date_debut?: string
          date_fin?: string
          employe_id?: string
          id?: string
          le?: string
          motif?: string
          par?: string | null
          retire_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_ecartes_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_journal: {
        Row: {
          action: string
          contrat_id: string | null
          detail: NonNullable<Json>
          employe_id: string | null
          id: number
          le: string
          par: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          contrat_id?: string | null
          detail?: NonNullable<Json>
          employe_id?: string | null
          id?: never
          le?: string
          par?: string | null
        }
        Update: {
          action?: string
          contrat_id?: string | null
          detail?: NonNullable<Json>
          employe_id?: string | null
          id?: never
          le?: string
          par?: string | null
        }
        Relationships: []
      }
      rh_modeles: {
        Row: {
          active_le: string | null
          active_par: string | null
          corps: string
          cree_le: string
          cree_par: string | null
          genre: string
          id: string
          nom: string
          note: string | null
          statut: string
        }
        ComputedFields: never
        Insert: {
          active_le?: string | null
          active_par?: string | null
          corps: string
          cree_le?: string
          cree_par?: string | null
          genre?: string
          id?: string
          nom: string
          note?: string | null
          statut?: string
        }
        Update: {
          active_le?: string | null
          active_par?: string | null
          corps?: string
          cree_le?: string
          cree_par?: string | null
          genre?: string
          id?: string
          nom?: string
          note?: string | null
          statut?: string
        }
        Relationships: []
      }
      rh_options: {
        Row: {
          cle: string
          maj_le: string
          maj_par: string | null
          valeur: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cle: string
          maj_le?: string
          maj_par?: string | null
          valeur: NonNullable<Json>
        }
        Update: {
          cle?: string
          maj_le?: string
          maj_par?: string | null
          valeur?: NonNullable<Json>
        }
        Relationships: []
      }
      rh_paie: {
        Row: {
          employe_id: string
          etape: string
          le: string
          mois: string
          par: string | null
        }
        ComputedFields: never
        Insert: {
          employe_id: string
          etape: string
          le?: string
          mois: string
          par?: string | null
        }
        Update: {
          employe_id?: string
          etape?: string
          le?: string
          mois?: string
          par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_paie_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      rh_pieces: {
        Row: {
          employe_id: string
          expire_le: string | null
          maj_le: string
          maj_par: string | null
          piece: string
          recu_le: string | null
        }
        ComputedFields: never
        Insert: {
          employe_id: string
          expire_le?: string | null
          maj_le?: string
          maj_par?: string | null
          piece: string
          recu_le?: string | null
        }
        Update: {
          employe_id?: string
          expire_le?: string | null
          maj_le?: string
          maj_par?: string | null
          piece?: string
          recu_le?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rh_pieces_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      role_capabilities: {
        Row: {
          capability: string
          granted: boolean
          role: Database["public"]["Enums"]["app_role"]
          scope: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          capability: string
          granted?: boolean
          role: Database["public"]["Enums"]["app_role"]
          scope?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          capability?: string
          granted?: boolean
          role?: Database["public"]["Enums"]["app_role"]
          scope?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "role_capabilities_capability_fkey"
            columns: ["capability"]
            isOneToOne: false
            referencedRelation: "capabilities"
            referencedColumns: ["key"]
          },
        ]
      }
      role_referents: {
        Row: {
          capacite_be_pct: number
          created_at: string
          employe_id: string
          id: string
          niveau: Database["public"]["Enums"]["referent_niveau"]
          role: Database["public"]["Enums"]["projet_role"]
          updated_at: string
          updated_by: string | null
          visible_planning_be: boolean
        }
        ComputedFields: never
        Insert: {
          capacite_be_pct?: number
          created_at?: string
          employe_id: string
          id?: string
          niveau?: Database["public"]["Enums"]["referent_niveau"]
          role: Database["public"]["Enums"]["projet_role"]
          updated_at?: string
          updated_by?: string | null
          visible_planning_be?: boolean
        }
        Update: {
          capacite_be_pct?: number
          created_at?: string
          employe_id?: string
          id?: string
          niveau?: Database["public"]["Enums"]["referent_niveau"]
          role?: Database["public"]["Enums"]["projet_role"]
          updated_at?: string
          updated_by?: string | null
          visible_planning_be?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "role_referents_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      securite_accidents: {
        Row: {
          affaire_id: string | null
          cle: string
          compte: string | null
          employe_id: string | null
          id: string
          lieu: string
          poste_id: string | null
          recu_le: string
          signale_le: string
          traite_le: string | null
          traite_par: string | null
          securite_int_phrase: string | null
        }
        ComputedFields: "securite_int_phrase"
        Insert: {
          affaire_id?: string | null
          cle: string
          compte?: string | null
          employe_id?: string | null
          id?: string
          lieu: string
          poste_id?: string | null
          recu_le?: string
          signale_le: string
          traite_le?: string | null
          traite_par?: string | null
        }
        Update: {
          affaire_id?: string | null
          cle?: string
          compte?: string | null
          employe_id?: string | null
          id?: string
          lieu?: string
          poste_id?: string | null
          recu_le?: string
          signale_le?: string
          traite_le?: string | null
          traite_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "securite_accidents_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "securite_accidents_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "securite_accidents_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "securite_accidents_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      securite_alertes: {
        Row: {
          controle_id: string
          echeance: string
          le: string
        }
        ComputedFields: never
        Insert: {
          controle_id: string
          echeance: string
          le?: string
        }
        Update: {
          controle_id?: string
          echeance?: string
          le?: string
        }
        Relationships: [
          {
            foreignKeyName: "securite_alertes_controle_id_fkey"
            columns: ["controle_id"]
            isOneToOne: false
            referencedRelation: "securite_controles"
            referencedColumns: ["id"]
          },
        ]
      }
      securite_attendus: {
        Row: {
          affaire_id: string
          genre: string
          marque_le: string
          marque_par: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          genre: string
          marque_le?: string
          marque_par: string
        }
        Update: {
          affaire_id?: string
          genre?: string
          marque_le?: string
          marque_par?: string
        }
        Relationships: [
          {
            foreignKeyName: "securite_attendus_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "securite_attendus_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "securite_attendus_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      securite_controle_faits: {
        Row: {
          chemin: string | null
          cle: string
          controle_id: string
          fait_le: string
          id: string
          mime: string | null
          par_qui: string | null
          saisi_le: string
          saisi_par: string
        }
        ComputedFields: never
        Insert: {
          chemin?: string | null
          cle: string
          controle_id: string
          fait_le: string
          id?: string
          mime?: string | null
          par_qui?: string | null
          saisi_le?: string
          saisi_par: string
        }
        Update: {
          chemin?: string | null
          cle?: string
          controle_id?: string
          fait_le?: string
          id?: string
          mime?: string | null
          par_qui?: string | null
          saisi_le?: string
          saisi_par?: string
        }
        Relationships: [
          {
            foreignKeyName: "securite_controle_faits_controle_id_fkey"
            columns: ["controle_id"]
            isOneToOne: false
            referencedRelation: "securite_controles"
            referencedColumns: ["id"]
          },
        ]
      }
      securite_controles: {
        Row: {
          cle: string
          cree_le: string
          cree_par: string
          endroit: string | null
          famille: string
          id: string
          metier_id: number | null
          mot: string | null
          nom: string
          periodicite: number | null
          retire_le: string | null
          retire_par: string | null
        }
        ComputedFields: never
        Insert: {
          cle: string
          cree_le?: string
          cree_par: string
          endroit?: string | null
          famille: string
          id?: string
          metier_id?: number | null
          mot?: string | null
          nom: string
          periodicite?: number | null
          retire_le?: string | null
          retire_par?: string | null
        }
        Update: {
          cle?: string
          cree_le?: string
          cree_par?: string
          endroit?: string | null
          famille?: string
          id?: string
          metier_id?: number | null
          mot?: string | null
          nom?: string
          periodicite?: number | null
          retire_le?: string | null
          retire_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "securite_controles_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "securite_controles_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "securite_controles_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "securite_controles_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
        ]
      }
      securite_permis: {
        Row: {
          affaire_id: string
          autorise_par: string | null
          cle: string
          cree_employe: string | null
          cree_le: string
          cree_par: string | null
          debut: string | null
          document_id: string | null
          document_ronde_id: string | null
          etape_id: string | null
          fin: string | null
          id: string
          jour: string
          lieu: string | null
          modifie_le: string
          points: NonNullable<Json>
          qui_fait: string | null
          retire_le: string | null
          ronde_heure: string | null
          ronde_le: string | null
          ronde_par: string | null
          signature_autorise: string | null
          signature_fait: string | null
          signe_le: string | null
          travail: string | null
          securite_int_version: string | null
        }
        ComputedFields: "securite_int_version"
        Insert: {
          affaire_id: string
          autorise_par?: string | null
          cle: string
          cree_employe?: string | null
          cree_le?: string
          cree_par?: string | null
          debut?: string | null
          document_id?: string | null
          document_ronde_id?: string | null
          etape_id?: string | null
          fin?: string | null
          id?: string
          jour: string
          lieu?: string | null
          modifie_le?: string
          points?: NonNullable<Json>
          qui_fait?: string | null
          retire_le?: string | null
          ronde_heure?: string | null
          ronde_le?: string | null
          ronde_par?: string | null
          signature_autorise?: string | null
          signature_fait?: string | null
          signe_le?: string | null
          travail?: string | null
        }
        Update: {
          affaire_id?: string
          autorise_par?: string | null
          cle?: string
          cree_employe?: string | null
          cree_le?: string
          cree_par?: string | null
          debut?: string | null
          document_id?: string | null
          document_ronde_id?: string | null
          etape_id?: string | null
          fin?: string | null
          id?: string
          jour?: string
          lieu?: string | null
          modifie_le?: string
          points?: NonNullable<Json>
          qui_fait?: string | null
          retire_le?: string | null
          ronde_heure?: string | null
          ronde_le?: string | null
          ronde_par?: string | null
          signature_autorise?: string | null
          signature_fait?: string | null
          signe_le?: string | null
          travail?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "securite_permis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "securite_permis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "securite_permis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "securite_permis_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "securite_permis_document_ronde_id_fkey"
            columns: ["document_ronde_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "securite_permis_etape_id_fkey"
            columns: ["etape_id"]
            isOneToOne: false
            referencedRelation: "affaire_etapes_logistiques"
            referencedColumns: ["id"]
          },
        ]
      }
      securite_reglages: {
        Row: {
          cle: string
          modifie_le: string
          modifie_par: string
          valeur: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cle: string
          modifie_le?: string
          modifie_par: string
          valeur: NonNullable<Json>
        }
        Update: {
          cle?: string
          modifie_le?: string
          modifie_par?: string
          valeur?: NonNullable<Json>
        }
        Relationships: []
      }
      societe_alertes: {
        Row: {
          echeance: string
          le: string
          objet: string
          stade: string
        }
        ComputedFields: never
        Insert: {
          echeance: string
          le?: string
          objet: string
          stade: string
        }
        Update: {
          echeance?: string
          le?: string
          objet?: string
          stade?: string
        }
        Relationships: []
      }
      societe_envoi_pieces: {
        Row: {
          envoi_id: string
          nom: string
          perime: boolean
          version_id: string
        }
        ComputedFields: never
        Insert: {
          envoi_id: string
          nom: string
          perime: boolean
          version_id: string
        }
        Update: {
          envoi_id?: string
          nom?: string
          perime?: boolean
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "societe_envoi_pieces_envoi_id_fkey"
            columns: ["envoi_id"]
            isOneToOne: false
            referencedRelation: "societe_envois"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "societe_envoi_pieces_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "societe_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      societe_envois: {
        Row: {
          affaire_id: string | null
          chantier: string | null
          cle: string
          destinataire: string
          id: string
          le: string
          message: string
          mot: string | null
          par: string
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          chantier?: string | null
          cle: string
          destinataire: string
          id?: string
          le?: string
          message: string
          mot?: string | null
          par: string
        }
        Update: {
          affaire_id?: string | null
          chantier?: string | null
          cle?: string
          destinataire?: string
          id?: string
          le?: string
          message?: string
          mot?: string | null
          par?: string
        }
        Relationships: [
          {
            foreignKeyName: "societe_envois_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "societe_envois_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "societe_envois_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      societe_garanties: {
        Row: {
          a_rendre_le: string | null
          affaire_id: string
          chemin: string | null
          cle: string
          client_id: string | null
          cree_le: string
          cree_par: string
          fichier: string | null
          fournisseur_id: string | null
          genre: string
          id: string
          le: string
          mime: string | null
          montant: number
          motif: string
          rendue_le: string | null
          retiree_le: string | null
          retiree_par: string | null
          taille: number | null
        }
        ComputedFields: never
        Insert: {
          a_rendre_le?: string | null
          affaire_id: string
          chemin?: string | null
          cle: string
          client_id?: string | null
          cree_le?: string
          cree_par: string
          fichier?: string | null
          fournisseur_id?: string | null
          genre: string
          id?: string
          le: string
          mime?: string | null
          montant: number
          motif: string
          rendue_le?: string | null
          retiree_le?: string | null
          retiree_par?: string | null
          taille?: number | null
        }
        Update: {
          a_rendre_le?: string | null
          affaire_id?: string
          chemin?: string | null
          cle?: string
          client_id?: string | null
          cree_le?: string
          cree_par?: string
          fichier?: string | null
          fournisseur_id?: string | null
          genre?: string
          id?: string
          le?: string
          mime?: string | null
          montant?: number
          motif?: string
          rendue_le?: string | null
          retiree_le?: string | null
          retiree_par?: string | null
          taille?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "societe_garanties_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "societe_garanties_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "societe_garanties_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "societe_garanties_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "societe_garanties_fournisseur_id_fkey"
            columns: ["fournisseur_id"]
            isOneToOne: false
            referencedRelation: "compta_fournisseurs"
            referencedColumns: ["id"]
          },
        ]
      }
      societe_papiers: {
        Row: {
          cree_le: string
          cree_par: string
          genre: string
          id: string
          intitule: string | null
          mot: string | null
          responsable: string | null
          retire_le: string | null
          retire_par: string | null
          societe: string
        }
        ComputedFields: never
        Insert: {
          cree_le?: string
          cree_par: string
          genre: string
          id?: string
          intitule?: string | null
          mot?: string | null
          responsable?: string | null
          retire_le?: string | null
          retire_par?: string | null
          societe: string
        }
        Update: {
          cree_le?: string
          cree_par?: string
          genre?: string
          id?: string
          intitule?: string | null
          mot?: string | null
          responsable?: string | null
          retire_le?: string | null
          retire_par?: string | null
          societe?: string
        }
        Relationships: []
      }
      societe_sinistre_photos: {
        Row: {
          ajoute_le: string
          ajoute_par: string
          bucket: string
          chemin: string
          cle: string
          envoi_id: string | null
          id: string
          nom: string
          sinistre_id: string
        }
        ComputedFields: never
        Insert: {
          ajoute_le?: string
          ajoute_par: string
          bucket: string
          chemin: string
          cle: string
          envoi_id?: string | null
          id?: string
          nom: string
          sinistre_id: string
        }
        Update: {
          ajoute_le?: string
          ajoute_par?: string
          bucket?: string
          chemin?: string
          cle?: string
          envoi_id?: string | null
          id?: string
          nom?: string
          sinistre_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "societe_sinistre_photos_sinistre_id_fkey"
            columns: ["sinistre_id"]
            isOneToOne: false
            referencedRelation: "societe_sinistres"
            referencedColumns: ["id"]
          },
        ]
      }
      societe_sinistres: {
        Row: {
          affaire_id: string | null
          circonstances: string
          cle: string
          cree_le: string
          cree_par: string
          degats: string
          id: string
          lieu: string
          lieu_genre: string
          retire_le: string | null
          retire_par: string | null
          survenu_le: string
          tiers: string | null
        }
        ComputedFields: never
        Insert: {
          affaire_id?: string | null
          circonstances: string
          cle: string
          cree_le?: string
          cree_par: string
          degats: string
          id?: string
          lieu: string
          lieu_genre: string
          retire_le?: string | null
          retire_par?: string | null
          survenu_le: string
          tiers?: string | null
        }
        Update: {
          affaire_id?: string | null
          circonstances?: string
          cle?: string
          cree_le?: string
          cree_par?: string
          degats?: string
          id?: string
          lieu?: string
          lieu_genre?: string
          retire_le?: string | null
          retire_par?: string | null
          survenu_le?: string
          tiers?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "societe_sinistres_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "societe_sinistres_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "societe_sinistres_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      societe_versions: {
        Row: {
          chemin: string
          cle: string
          depose_le: string
          depose_par: string
          empreinte: string
          fichier: string
          id: string
          mime: string
          numero: number
          papier_id: string
          taille: number
          valable_jusquau: string | null
          societe_int_version: Json | null
        }
        ComputedFields: "societe_int_version"
        Insert: {
          chemin: string
          cle: string
          depose_le?: string
          depose_par: string
          empreinte: string
          fichier: string
          id?: string
          mime: string
          numero: number
          papier_id: string
          taille: number
          valable_jusquau?: string | null
        }
        Update: {
          chemin?: string
          cle?: string
          depose_le?: string
          depose_par?: string
          empreinte?: string
          fichier?: string
          id?: string
          mime?: string
          numero?: number
          papier_id?: string
          taille?: number
          valable_jusquau?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "societe_versions_papier_id_fkey"
            columns: ["papier_id"]
            isOneToOne: false
            referencedRelation: "societe_papiers"
            referencedColumns: ["id"]
          },
        ]
      }
      solidite_releve: {
        Row: {
          en_cours: string | null
          fini_le: string | null
          garde: boolean
          id: boolean
          pris_le: string | null
        }
        ComputedFields: never
        Insert: {
          en_cours?: string | null
          fini_le?: string | null
          garde?: boolean
          id?: boolean
          pris_le?: string | null
        }
        Update: {
          en_cours?: string | null
          fini_le?: string | null
          garde?: boolean
          id?: boolean
          pris_le?: string | null
        }
        Relationships: []
      }
      sous_traitants: {
        Row: {
          actif: boolean
          adresse: string | null
          contact_nom: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          nom: string
          notes: string | null
          siret: string | null
          tarif_jour_eur: number | null
          tarif_km_eur: number | null
          telephone: string | null
          type: Database["public"]["Enums"]["sous_traitant_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          adresse?: string | null
          contact_nom?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          nom: string
          notes?: string | null
          siret?: string | null
          tarif_jour_eur?: number | null
          tarif_km_eur?: number | null
          telephone?: string | null
          type?: Database["public"]["Enums"]["sous_traitant_type"]
          updated_at?: string
        }
        Update: {
          actif?: boolean
          adresse?: string | null
          contact_nom?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          nom?: string
          notes?: string | null
          siret?: string | null
          tarif_jour_eur?: number | null
          tarif_km_eur?: number | null
          telephone?: string | null
          type?: Database["public"]["Enums"]["sous_traitant_type"]
          updated_at?: string
        }
        Relationships: []
      }
      staffing_divergence_log: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          affaire_id: string | null
          assignation_id: string | null
          code: string
          date: string | null
          details: NonNullable<Json>
          detected_at: string
          employe_id: string | null
          id: string
          metier_id: number | null
          notes: string | null
          objet_id: string | null
          plan_id: string | null
          resolved_at: string | null
          run_id: string
          severity: string
          step_id: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          affaire_id?: string | null
          assignation_id?: string | null
          code: string
          date?: string | null
          details?: NonNullable<Json>
          detected_at?: string
          employe_id?: string | null
          id?: string
          metier_id?: number | null
          notes?: string | null
          objet_id?: string | null
          plan_id?: string | null
          resolved_at?: string | null
          run_id: string
          severity?: string
          step_id?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          affaire_id?: string | null
          assignation_id?: string | null
          code?: string
          date?: string | null
          details?: NonNullable<Json>
          detected_at?: string
          employe_id?: string | null
          id?: string
          metier_id?: number | null
          notes?: string | null
          objet_id?: string | null
          plan_id?: string | null
          resolved_at?: string | null
          run_id?: string
          severity?: string
          step_id?: string | null
        }
        Relationships: []
      }
      staffing_plan: {
        Row: {
          affaire_id: string
          created_at: string
          created_by: string | null
          date_debut_fab: string
          date_fin_fab: string
          id: string
          include_weekends: boolean
          is_manut_absorbed: boolean
          parent_plan_id: string | null
          published_at: string | null
          published_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          created_at?: string
          created_by?: string | null
          date_debut_fab: string
          date_fin_fab: string
          id?: string
          include_weekends?: boolean
          is_manut_absorbed?: boolean
          parent_plan_id?: string | null
          published_at?: string | null
          published_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          affaire_id?: string
          created_at?: string
          created_by?: string | null
          date_debut_fab?: string
          date_fin_fab?: string
          id?: string
          include_weekends?: boolean
          is_manut_absorbed?: boolean
          parent_plan_id?: string | null
          published_at?: string | null
          published_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staffing_plan_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staffing_plan_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "staffing_plan_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staffing_plan_parent_plan_id_fkey"
            columns: ["parent_plan_id"]
            isOneToOne: false
            referencedRelation: "staffing_plan"
            referencedColumns: ["id"]
          },
        ]
      }
      staffing_plan_assignment: {
        Row: {
          created_at: string
          date: string
          employe_id: string
          id: string
          manual_assignment_origin: boolean
          presence_pct: number
          step_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          employe_id: string
          id?: string
          manual_assignment_origin?: boolean
          presence_pct?: number
          step_id: string
        }
        Update: {
          created_at?: string
          date?: string
          employe_id?: string
          id?: string
          manual_assignment_origin?: boolean
          presence_pct?: number
          step_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staffing_plan_assignment_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staffing_plan_assignment_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "staffing_plan_step"
            referencedColumns: ["id"]
          },
        ]
      }
      staffing_plan_object: {
        Row: {
          created_at: string
          display_order: number
          id: string
          included: boolean
          objet_id: string
          plan_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          included?: boolean
          objet_id: string
          plan_id: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          included?: boolean
          objet_id?: string
          plan_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staffing_plan_object_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staffing_plan_object_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
          {
            foreignKeyName: "staffing_plan_object_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "staffing_plan"
            referencedColumns: ["id"]
          },
        ]
      }
      staffing_plan_snapshot: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          plan_id: string
          reason: string
          snapshot_data: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          plan_id: string
          reason: string
          snapshot_data: NonNullable<Json>
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          plan_id?: string
          reason?: string
          snapshot_data?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "staffing_plan_snapshot_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "staffing_plan"
            referencedColumns: ["id"]
          },
        ]
      }
      staffing_plan_step: {
        Row: {
          created_at: string
          h_par_jour: number
          id: string
          manual_pers: boolean
          manual_shift: number
          manual_span_demi: number | null
          metier_id: number
          objet_id: string | null
          pers: number
          phase: string | null
          plan_id: string
          source: string
          span_days: number
          span_demi_jours: number | null
          start_date: string
          start_half_day: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          h_par_jour?: number
          id?: string
          manual_pers?: boolean
          manual_shift?: number
          manual_span_demi?: number | null
          metier_id: number
          objet_id?: string | null
          pers: number
          phase?: string | null
          plan_id: string
          source?: string
          span_days: number
          span_demi_jours?: number | null
          start_date: string
          start_half_day?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          h_par_jour?: number
          id?: string
          manual_pers?: boolean
          manual_shift?: number
          manual_span_demi?: number | null
          metier_id?: number
          objet_id?: string | null
          pers?: number
          phase?: string | null
          plan_id?: string
          source?: string
          span_days?: number
          span_demi_jours?: number | null
          start_date?: string
          start_half_day?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staffing_plan_step_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "metiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staffing_plan_step_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_atelier_charge_jour"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "staffing_plan_step_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "staffing_plan_step_metier_id_fkey"
            columns: ["metier_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["metier_id"]
          },
          {
            foreignKeyName: "staffing_plan_step_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "fabrication_objets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staffing_plan_step_objet_id_fkey"
            columns: ["objet_id"]
            isOneToOne: false
            referencedRelation: "v_objet_heures_consolidees"
            referencedColumns: ["objet_id"]
          },
          {
            foreignKeyName: "staffing_plan_step_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "staffing_plan"
            referencedColumns: ["id"]
          },
        ]
      }
      stockage_periodes: {
        Row: {
          affaire_id: string
          annule_le: string | null
          annule_par: string | null
          created_at: string
          created_by: string
          debut: string
          devis_id: string | null
          emplacement: string | null
          fin: string
          id: string
          motif_annulation: string | null
          note: string | null
          periodicite: string | null
          surface_m2: number | null
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          annule_le?: string | null
          annule_par?: string | null
          created_at?: string
          created_by: string
          debut: string
          devis_id?: string | null
          emplacement?: string | null
          fin: string
          id?: string
          motif_annulation?: string | null
          note?: string | null
          periodicite?: string | null
          surface_m2?: number | null
        }
        Update: {
          affaire_id?: string
          annule_le?: string | null
          annule_par?: string | null
          created_at?: string
          created_by?: string
          debut?: string
          devis_id?: string | null
          emplacement?: string | null
          fin?: string
          id?: string
          motif_annulation?: string | null
          note?: string | null
          periodicite?: string | null
          surface_m2?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stockage_periodes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stockage_periodes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "stockage_periodes_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stockage_periodes_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "devis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stockage_periodes_devis_id_fkey"
            columns: ["devis_id"]
            isOneToOne: false
            referencedRelation: "v_devis_consommation"
            referencedColumns: ["devis_id"]
          },
        ]
      }
      swap_requests: {
        Row: {
          appliquee_le: string | null
          chef_decide_le: string | null
          chef_decide_par: string | null
          chef_motif: string | null
          collegue_decide_le: string | null
          collegue_motif: string | null
          created_at: string
          from_assignation_id: string
          from_employe_id: string
          id: string
          motif_demande: string | null
          statut: Database["public"]["Enums"]["swap_status"]
          to_assignation_id: string | null
          to_employe_id: string
          type: Database["public"]["Enums"]["swap_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appliquee_le?: string | null
          chef_decide_le?: string | null
          chef_decide_par?: string | null
          chef_motif?: string | null
          collegue_decide_le?: string | null
          collegue_motif?: string | null
          created_at?: string
          from_assignation_id: string
          from_employe_id: string
          id?: string
          motif_demande?: string | null
          statut?: Database["public"]["Enums"]["swap_status"]
          to_assignation_id?: string | null
          to_employe_id: string
          type?: Database["public"]["Enums"]["swap_type"]
          updated_at?: string
        }
        Update: {
          appliquee_le?: string | null
          chef_decide_le?: string | null
          chef_decide_par?: string | null
          chef_motif?: string | null
          collegue_decide_le?: string | null
          collegue_motif?: string | null
          created_at?: string
          from_assignation_id?: string
          from_employe_id?: string
          id?: string
          motif_demande?: string | null
          statut?: Database["public"]["Enums"]["swap_status"]
          to_assignation_id?: string | null
          to_employe_id?: string
          type?: Database["public"]["Enums"]["swap_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "swap_requests_chef_decide_par_fkey"
            columns: ["chef_decide_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "swap_requests_from_assignation_id_fkey"
            columns: ["from_assignation_id"]
            isOneToOne: false
            referencedRelation: "assignations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "swap_requests_from_employe_id_fkey"
            columns: ["from_employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "swap_requests_to_assignation_id_fkey"
            columns: ["to_assignation_id"]
            isOneToOne: false
            referencedRelation: "assignations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "swap_requests_to_employe_id_fkey"
            columns: ["to_employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      trajet_categories: {
        Row: {
          actif: boolean
          created_at: string
          created_by: string | null
          id: string
          nom: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          nom: string
        }
        Update: {
          actif?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          nom?: string
        }
        Relationships: []
      }
      trajets: {
        Row: {
          adresse_arrivee: string
          adresse_arrivee_favorite_id: string | null
          adresse_depart: string
          adresse_depart_favorite_id: string | null
          affaire_id: string | null
          aller_retour: boolean
          categorie: Database["public"]["Enums"]["trajet_categorie"]
          categorie_libre: string | null
          chauffeur_id: string | null
          created_at: string
          created_by: string | null
          date: string
          heure_arrivee: string | null
          heure_depart: string | null
          id: string
          kilometrage: number | null
          notes: string | null
          parent_trajet_id: string | null
          prestataire: string | null
          reference: string | null
          soustraitance_envoye_le: string | null
          statut_soustraitance: Database["public"]["Enums"]["trajet_statut_soustraitance"]
          updated_at: string
          vehicule_id: string | null
        }
        ComputedFields: never
        Insert: {
          adresse_arrivee: string
          adresse_arrivee_favorite_id?: string | null
          adresse_depart: string
          adresse_depart_favorite_id?: string | null
          affaire_id?: string | null
          aller_retour?: boolean
          categorie?: Database["public"]["Enums"]["trajet_categorie"]
          categorie_libre?: string | null
          chauffeur_id?: string | null
          created_at?: string
          created_by?: string | null
          date: string
          heure_arrivee?: string | null
          heure_depart?: string | null
          id?: string
          kilometrage?: number | null
          notes?: string | null
          parent_trajet_id?: string | null
          prestataire?: string | null
          reference?: string | null
          soustraitance_envoye_le?: string | null
          statut_soustraitance?: Database["public"]["Enums"]["trajet_statut_soustraitance"]
          updated_at?: string
          vehicule_id?: string | null
        }
        Update: {
          adresse_arrivee?: string
          adresse_arrivee_favorite_id?: string | null
          adresse_depart?: string
          adresse_depart_favorite_id?: string | null
          affaire_id?: string | null
          aller_retour?: boolean
          categorie?: Database["public"]["Enums"]["trajet_categorie"]
          categorie_libre?: string | null
          chauffeur_id?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          heure_arrivee?: string | null
          heure_depart?: string | null
          id?: string
          kilometrage?: number | null
          notes?: string | null
          parent_trajet_id?: string | null
          prestataire?: string | null
          reference?: string | null
          soustraitance_envoye_le?: string | null
          statut_soustraitance?: Database["public"]["Enums"]["trajet_statut_soustraitance"]
          updated_at?: string
          vehicule_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trajets_adresse_arrivee_favorite_id_fkey"
            columns: ["adresse_arrivee_favorite_id"]
            isOneToOne: false
            referencedRelation: "adresses_favorites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trajets_adresse_depart_favorite_id_fkey"
            columns: ["adresse_depart_favorite_id"]
            isOneToOne: false
            referencedRelation: "adresses_favorites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trajets_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trajets_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "trajets_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trajets_chauffeur_id_fkey"
            columns: ["chauffeur_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trajets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trajets_parent_trajet_id_fkey"
            columns: ["parent_trajet_id"]
            isOneToOne: false
            referencedRelation: "trajets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trajets_vehicule_id_fkey"
            columns: ["vehicule_id"]
            isOneToOne: false
            referencedRelation: "v_vehicules_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trajets_vehicule_id_fkey"
            columns: ["vehicule_id"]
            isOneToOne: false
            referencedRelation: "vehicules"
            referencedColumns: ["id"]
          },
        ]
      }
      typologie_phases: {
        Row: {
          phases: string[]
          typologie: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          phases: string[]
          typologie: string
          updated_at?: string
        }
        Update: {
          phases?: string[]
          typologie?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          activated_at: string | null
          created_at: string
          id: string
          invited_at: string | null
          invited_by: string | null
          role: Database["public"]["Enums"]["app_role"]
          status: Database["public"]["Enums"]["user_status"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          created_at?: string
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          role: Database["public"]["Enums"]["app_role"]
          status?: Database["public"]["Enums"]["user_status"]
          user_id: string
        }
        Update: {
          activated_at?: string | null
          created_at?: string
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          status?: Database["public"]["Enums"]["user_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicule_chauffeurs_autorises: {
        Row: {
          created_at: string
          employe_id: string
          id: number
          vehicule_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employe_id: string
          id?: number
          vehicule_id: string
        }
        Update: {
          created_at?: string
          employe_id?: string
          id?: number
          vehicule_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicule_chauffeurs_autorises_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicule_chauffeurs_autorises_vehicule_id_fkey"
            columns: ["vehicule_id"]
            isOneToOne: false
            referencedRelation: "v_vehicules_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicule_chauffeurs_autorises_vehicule_id_fkey"
            columns: ["vehicule_id"]
            isOneToOne: false
            referencedRelation: "vehicules"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicules: {
        Row: {
          actif: boolean
          capacite_passagers: number | null
          cout_journalier_eur: number | null
          created_at: string
          date_controle_technique: string | null
          date_debut_location: string | null
          date_expiration_assurance: string | null
          date_fin_location: string | null
          date_prochaine_revision: string | null
          fournisseur_location: string | null
          id: string
          immatriculation: string | null
          marque: string | null
          modele: string | null
          nom: string
          notes: string | null
          permis_requis: Database["public"]["Enums"]["permis_type"]
          poids_max_kg: number | null
          prestataire_location: string | null
          proprietaire: Database["public"]["Enums"]["vehicule_proprietaire"]
          reference_contrat: string | null
          type: Database["public"]["Enums"]["vehicule_type"]
          updated_at: string
          volume_m3: number | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          capacite_passagers?: number | null
          cout_journalier_eur?: number | null
          created_at?: string
          date_controle_technique?: string | null
          date_debut_location?: string | null
          date_expiration_assurance?: string | null
          date_fin_location?: string | null
          date_prochaine_revision?: string | null
          fournisseur_location?: string | null
          id?: string
          immatriculation?: string | null
          marque?: string | null
          modele?: string | null
          nom: string
          notes?: string | null
          permis_requis?: Database["public"]["Enums"]["permis_type"]
          poids_max_kg?: number | null
          prestataire_location?: string | null
          proprietaire?: Database["public"]["Enums"]["vehicule_proprietaire"]
          reference_contrat?: string | null
          type: Database["public"]["Enums"]["vehicule_type"]
          updated_at?: string
          volume_m3?: number | null
        }
        Update: {
          actif?: boolean
          capacite_passagers?: number | null
          cout_journalier_eur?: number | null
          created_at?: string
          date_controle_technique?: string | null
          date_debut_location?: string | null
          date_expiration_assurance?: string | null
          date_fin_location?: string | null
          date_prochaine_revision?: string | null
          fournisseur_location?: string | null
          id?: string
          immatriculation?: string | null
          marque?: string | null
          modele?: string | null
          nom?: string
          notes?: string | null
          permis_requis?: Database["public"]["Enums"]["permis_type"]
          poids_max_kg?: number | null
          prestataire_location?: string | null
          proprietaire?: Database["public"]["Enums"]["vehicule_proprietaire"]
          reference_contrat?: string | null
          type?: Database["public"]["Enums"]["vehicule_type"]
          updated_at?: string
          volume_m3?: number | null
        }
        Relationships: []
      }
      visuels: {
        Row: {
          a_verifier: boolean
          affaire_id: string
          alerte: string | null
          attendu_le: string | null
          controle: Json | null
          cree_le: string
          cree_par: string
          document_id: string | null
          etat: string
          exemplaires: number
          finition: string
          hauteur_mm: number | null
          id: string
          imprimes: number
          imprimeur: string
          imprimeur_nom: string
          jalons: NonNullable<Json>
          largeur_mm: number | null
          les: Json | null
          lien_demande: string | null
          maj_le: string
          maj_par: string
          matiere: string
          mot: string
          nom: string
          operations: string[]
          piece_id: string | null
          promis_le: string | null
          retire_le: string | null
          retire_par: string | null
          version: number
          vignette: string | null
          visuels_int_ligne: Json | null
        }
        ComputedFields: "visuels_int_ligne"
        Insert: {
          a_verifier?: boolean
          affaire_id: string
          alerte?: string | null
          attendu_le?: string | null
          controle?: Json | null
          cree_le?: string
          cree_par: string
          document_id?: string | null
          etat?: string
          exemplaires?: number
          finition?: string
          hauteur_mm?: number | null
          id?: string
          imprimes?: number
          imprimeur?: string
          imprimeur_nom?: string
          jalons?: NonNullable<Json>
          largeur_mm?: number | null
          les?: Json | null
          lien_demande?: string | null
          maj_le?: string
          maj_par: string
          matiere?: string
          mot?: string
          nom: string
          operations?: string[]
          piece_id?: string | null
          promis_le?: string | null
          retire_le?: string | null
          retire_par?: string | null
          version?: number
          vignette?: string | null
        }
        Update: {
          a_verifier?: boolean
          affaire_id?: string
          alerte?: string | null
          attendu_le?: string | null
          controle?: Json | null
          cree_le?: string
          cree_par?: string
          document_id?: string | null
          etat?: string
          exemplaires?: number
          finition?: string
          hauteur_mm?: number | null
          id?: string
          imprimes?: number
          imprimeur?: string
          imprimeur_nom?: string
          jalons?: NonNullable<Json>
          largeur_mm?: number | null
          les?: Json | null
          lien_demande?: string | null
          maj_le?: string
          maj_par?: string
          matiere?: string
          mot?: string
          nom?: string
          operations?: string[]
          piece_id?: string | null
          promis_le?: string | null
          retire_le?: string | null
          retire_par?: string | null
          version?: number
          vignette?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "visuels_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visuels_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "visuels_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visuels_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "affaire_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visuels_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: false
            referencedRelation: "fabrication_pieces"
            referencedColumns: ["id"]
          },
        ]
      }
      visuels_historique: {
        Row: {
          affaire_id: string
          compte: string | null
          detail: NonNullable<Json>
          geste: string
          id: number
          le: string
          par: string
          visuel_id: string
        }
        ComputedFields: never
        Insert: {
          affaire_id: string
          compte?: string | null
          detail?: NonNullable<Json>
          geste: string
          id?: never
          le?: string
          par: string
          visuel_id: string
        }
        Update: {
          affaire_id?: string
          compte?: string | null
          detail?: NonNullable<Json>
          geste?: string
          id?: never
          le?: string
          par?: string
          visuel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visuels_historique_visuel_id_fkey"
            columns: ["visuel_id"]
            isOneToOne: false
            referencedRelation: "visuels"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      heures_int_toutes: {
        Row: {
          affaire_id: string | null
          code: string | null
          debut: string | null
          employe_id: string | null
          etape: string | null
          fin: string | null
          genre: string | null
          heures: number | null
          id: string | null
          jour: string | null
          lieu: string | null
          maj: string | null
          motif: string | null
          nuit: number | null
          pause: number | null
          source: string | null
          statut: string | null
          valide_le: string | null
          valide_par: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      planning_terrain_historique: {
        Row: {
          affaire_id: string | null
          affectation_ids: string[] | null
          chantier: string | null
          code_chantier: string | null
          date: string | null
          fichiers_source: string | null
          format: string | null
          lieux: string[] | null
          lieux_terrain: string[] | null
          nom_original: string | null
          operations: string[] | null
          operations_terrain: string[] | null
          passage_atelier: boolean | null
          passage_terrain: boolean | null
          personne: string | null
          personne_cle: string | null
          responsable: string | null
          source: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "assignations_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignations_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "assignations_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      user_quiz_stats: {
        Row: {
          accuracy_pct: number | null
          best_streak: number | null
          current_streak: number | null
          last_answered_at: string | null
          rank_global: number | null
          rank_weekly: number | null
          total_answered: number | null
          total_correct: number | null
          total_points: number | null
          user_id: string | null
          week_points: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_affaire_consommation: {
        Row: {
          affaire_id: string | null
          nom: string | null
          numero: string | null
          total_heures_assignees: number | null
          total_heures_prevues: number | null
          total_heures_reelles_soumises: number | null
          total_heures_reelles_validees: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_affaire_equipe_capacite: {
        Row: {
          affaire_id: string | null
          capacite_estimee_h: number | null
          heures_prevues: number | null
          jours_ouvres_phase: number | null
          nb_personnes_castees: number | null
          phase: string | null
          phase_end: string | null
          phase_start: string | null
          ratio_capacite_vs_prevu: number | null
          statut: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_affaire_equipe_capacite_metier: {
        Row: {
          affaire_id: string | null
          capacite_estimee_h: number | null
          heures_prevues: number | null
          jours_ouvres_phase: number | null
          metier_id: number | null
          nb_personnes_castees: number | null
          ratio_capacite_vs_prevu: number | null
          statut: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_affaires_avec_plan_status: {
        Row: {
          charge_affaires_id: string | null
          chef_chantier_id: string | null
          chef_projet_id: string | null
          client: string | null
          code_opportunite: string | null
          created_at: string | null
          date_debut: string | null
          date_demontage: string | null
          date_fin_prevue: string | null
          date_montage: string | null
          date_opportunite: string | null
          date_pat: string | null
          heures_prevues_demontage: number | null
          heures_prevues_montage: number | null
          id: string | null
          lieu: string | null
          nom: string | null
          notes: string | null
          numero: string | null
          phase: Database["public"]["Enums"]["affaire_phase"] | null
          plan_count: number | null
          plan_published_at: string | null
          plan_status: string | null
          responsable_demontage_id: string | null
          responsable_montage_id: string | null
          signed_at: string | null
          statut: Database["public"]["Enums"]["affaire_statut"] | null
          statut_opportunite:
            | Database["public"]["Enums"]["opportunite_statut"]
            | null
          taille: Database["public"]["Enums"]["opportunite_taille"] | null
          typologie: string | null
          typologie_future: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          charge_affaires_id?: string | null
          chef_chantier_id?: string | null
          chef_projet_id?: string | null
          client?: string | null
          code_opportunite?: string | null
          created_at?: string | null
          date_debut?: string | null
          date_demontage?: string | null
          date_fin_prevue?: string | null
          date_montage?: string | null
          date_opportunite?: string | null
          date_pat?: string | null
          heures_prevues_demontage?: number | null
          heures_prevues_montage?: number | null
          id?: string | null
          lieu?: string | null
          nom?: string | null
          notes?: string | null
          numero?: string | null
          phase?: Database["public"]["Enums"]["affaire_phase"] | null
          plan_count?: never
          plan_published_at?: never
          plan_status?: never
          responsable_demontage_id?: string | null
          responsable_montage_id?: string | null
          signed_at?: string | null
          statut?: Database["public"]["Enums"]["affaire_statut"] | null
          statut_opportunite?:
            | Database["public"]["Enums"]["opportunite_statut"]
            | null
          taille?: Database["public"]["Enums"]["opportunite_taille"] | null
          typologie?: string | null
          typologie_future?: string | null
          updated_at?: string | null
        }
        Update: {
          charge_affaires_id?: string | null
          chef_chantier_id?: string | null
          chef_projet_id?: string | null
          client?: string | null
          code_opportunite?: string | null
          created_at?: string | null
          date_debut?: string | null
          date_demontage?: string | null
          date_fin_prevue?: string | null
          date_montage?: string | null
          date_opportunite?: string | null
          date_pat?: string | null
          heures_prevues_demontage?: number | null
          heures_prevues_montage?: number | null
          id?: string | null
          lieu?: string | null
          nom?: string | null
          notes?: string | null
          numero?: string | null
          phase?: Database["public"]["Enums"]["affaire_phase"] | null
          plan_count?: never
          plan_published_at?: never
          plan_status?: never
          responsable_demontage_id?: string | null
          responsable_montage_id?: string | null
          signed_at?: string | null
          statut?: Database["public"]["Enums"]["affaire_statut"] | null
          statut_opportunite?:
            | Database["public"]["Enums"]["opportunite_statut"]
            | null
          taille?: Database["public"]["Enums"]["opportunite_taille"] | null
          typologie?: string | null
          typologie_future?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affaires_charge_affaires_id_fkey"
            columns: ["charge_affaires_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_chef_chantier_id_fkey"
            columns: ["chef_chantier_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_chef_projet_id_fkey"
            columns: ["chef_projet_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_responsable_demontage_id_fkey"
            columns: ["responsable_demontage_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affaires_responsable_montage_id_fkey"
            columns: ["responsable_montage_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_atelier_charge_jour: {
        Row: {
          capacite_jour: number | null
          date: string | null
          metier_id: number | null
          metier_libelle: string | null
          nb_affaires: number | null
          nb_pers_nommees: number | null
          nb_pers_total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_chefs_par_affaire: {
        Row: {
          affaire_id: string | null
          employe_id: string | null
          role: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_devis_consommation: {
        Row: {
          affaire_id: string | null
          couleur: string | null
          devis_id: string | null
          devis_numero: string | null
          heures_assignees: number | null
          heures_prevues: number | null
          heures_reelles_soumises: number | null
          heures_reelles_validees: number | null
          heures_restantes: number | null
          heures_restantes_vs_validees: number | null
          metier: string | null
          metier_id: number | null
          ordre: number | null
          pct_consomme: number | null
          pct_consomme_reel: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "devis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "devis_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      v_devis_parametres_courants: {
        Row: {
          cle: string | null
          created_at: string | null
          created_by: string | null
          date_effet: string | null
          id: string | null
          unite: string | null
          valeur: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_devis_taux_courants: {
        Row: {
          cout_revient: number | null
          created_at: string | null
          created_by: string | null
          date_effet: string | null
          id: string | null
          niveau: string | null
          par_defaut: boolean | null
          poste_id: string | null
          taux_vente: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "devis_taux_poste_id_fkey"
            columns: ["poste_id"]
            isOneToOne: false
            referencedRelation: "devis_postes_ref"
            referencedColumns: ["id"]
          },
        ]
      }
      v_documents_supprimes_30j: {
        Row: {
          affaire_id: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_email: string | null
          filename: string | null
          id: string | null
          source: string | null
          uploaded_at: string | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_employes_autorisations_actives: {
        Row: {
          created_at: string | null
          created_by: string | null
          date_expiration: string | null
          date_obtention: string | null
          employe_id: string | null
          fichier_url: string | null
          id: string | null
          jours_restants: number | null
          notes: string | null
          numero: string | null
          statut_validite: string | null
          type_autorisation:
            | Database["public"]["Enums"]["autorisation_vehicule_type"]
            | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          date_expiration?: string | null
          date_obtention?: string | null
          employe_id?: string | null
          fichier_url?: string | null
          id?: string | null
          jours_restants?: never
          notes?: string | null
          numero?: string | null
          statut_validite?: never
          type_autorisation?:
            | Database["public"]["Enums"]["autorisation_vehicule_type"]
            | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          date_expiration?: string | null
          date_obtention?: string | null
          employe_id?: string | null
          fichier_url?: string | null
          id?: string | null
          jours_restants?: never
          notes?: string | null
          numero?: string | null
          statut_validite?: never
          type_autorisation?:
            | Database["public"]["Enums"]["autorisation_vehicule_type"]
            | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employes_autorisations_vehicules_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "employes"
            referencedColumns: ["id"]
          },
        ]
      }
      v_feedbacks_public: {
        Row: {
          author_id: string | null
          created_at: string | null
          description: string | null
          id: string | null
          page_url: string | null
          priorite: Database["public"]["Enums"]["feedback_priorite"] | null
          resolved_at: string | null
          screenshot_path: string | null
          statut: Database["public"]["Enums"]["feedback_statut"] | null
          titre: string | null
          type: Database["public"]["Enums"]["feedback_type"] | null
          updated_at: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string | null
          page_url?: string | null
          priorite?: Database["public"]["Enums"]["feedback_priorite"] | null
          resolved_at?: string | null
          screenshot_path?: string | null
          statut?: Database["public"]["Enums"]["feedback_statut"] | null
          titre?: string | null
          type?: Database["public"]["Enums"]["feedback_type"] | null
          updated_at?: string | null
          user_agent?: string | null
        }
        Update: {
          author_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string | null
          page_url?: string | null
          priorite?: Database["public"]["Enums"]["feedback_priorite"] | null
          resolved_at?: string | null
          screenshot_path?: string | null
          statut?: Database["public"]["Enums"]["feedback_statut"] | null
          titre?: string | null
          type?: Database["public"]["Enums"]["feedback_type"] | null
          updated_at?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedbacks_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_objet_heures_consolidees: {
        Row: {
          affaire_id: string | null
          derniere_validation_le: string | null
          heures_reelles: number | null
          metier_code: string | null
          metier_id: number | null
          nb_saisies: number | null
          objet_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fabrication_objets_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "affaires"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabrication_objets_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaire_consommation"
            referencedColumns: ["affaire_id"]
          },
          {
            foreignKeyName: "fabrication_objets_affaire_id_fkey"
            columns: ["affaire_id"]
            isOneToOne: false
            referencedRelation: "v_affaires_avec_plan_status"
            referencedColumns: ["id"]
          },
        ]
      }
      v_vehicules_public: {
        Row: {
          actif: boolean | null
          capacite_passagers: number | null
          created_at: string | null
          date_controle_technique: string | null
          date_debut_location: string | null
          date_expiration_assurance: string | null
          date_fin_location: string | null
          date_prochaine_revision: string | null
          id: string | null
          immatriculation: string | null
          marque: string | null
          modele: string | null
          nom: string | null
          notes: string | null
          permis_requis: Database["public"]["Enums"]["permis_type"] | null
          poids_max_kg: number | null
          proprietaire:
            | Database["public"]["Enums"]["vehicule_proprietaire"]
            | null
          type: Database["public"]["Enums"]["vehicule_type"] | null
          updated_at: string | null
          volume_m3: number | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean | null
          capacite_passagers?: number | null
          created_at?: string | null
          date_controle_technique?: string | null
          date_debut_location?: string | null
          date_expiration_assurance?: string | null
          date_fin_location?: string | null
          date_prochaine_revision?: string | null
          id?: string | null
          immatriculation?: string | null
          marque?: string | null
          modele?: string | null
          nom?: string | null
          notes?: string | null
          permis_requis?: Database["public"]["Enums"]["permis_type"] | null
          poids_max_kg?: number | null
          proprietaire?:
            | Database["public"]["Enums"]["vehicule_proprietaire"]
            | null
          type?: Database["public"]["Enums"]["vehicule_type"] | null
          updated_at?: string | null
          volume_m3?: number | null
        }
        Update: {
          actif?: boolean | null
          capacite_passagers?: number | null
          created_at?: string | null
          date_controle_technique?: string | null
          date_debut_location?: string | null
          date_expiration_assurance?: string | null
          date_fin_location?: string | null
          date_prochaine_revision?: string | null
          id?: string | null
          immatriculation?: string | null
          marque?: string | null
          modele?: string | null
          nom?: string | null
          notes?: string | null
          permis_requis?: Database["public"]["Enums"]["permis_type"] | null
          poids_max_kg?: number | null
          proprietaire?:
            | Database["public"]["Enums"]["vehicule_proprietaire"]
            | null
          type?: Database["public"]["Enums"]["vehicule_type"] | null
          updated_at?: string | null
          volume_m3?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      absences_int_code: {
        Args: {
          _absence: string
          _rh: boolean
          _type: Database["public"]["Enums"]["absence_type"]
        }
        Returns: string
      }
      absences_int_lire: { Args: { _absence: string }; Returns: boolean }
      absences_int_mot: { Args: { _type: string }; Returns: string }
      acknowledge_heures_rejet: {
        Args: { _saisie_id: string }
        Returns: {
          affaire_id: string
          assignation_id: string | null
          commentaire: string | null
          created_at: string
          date: string
          devis_id: string | null
          duree_pause_minutes: number
          employe_id: string
          etape_chantier: string | null
          fabrication_etape_type:
            | Database["public"]["Enums"]["fabrication_etape_type"]
            | null
          fabrication_objet_id: string | null
          heure_debut: string | null
          heure_fin: string | null
          heures_nuit: number
          heures_reelles: number | null
          id: string
          lieu: string | null
          metier_id: number | null
          motif_rejet: string | null
          motif_rejet_lu_le: string | null
          rejete_le: string | null
          rejete_par: string | null
          retire_le: string | null
          saisi_par: string | null
          saisi_par_chef: boolean
          source: string | null
          statut: Database["public"]["Enums"]["heures_statut"]
          updated_at: string
          valide_le: string | null
          valide_par: string | null
        }
        SetofOptions: {
          from: "*"
          to: "heures_saisies"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      activate_contrat_template: {
        Args: { p_template_id: string }
        Returns: undefined
      }
      admin_get_auth_events: {
        Args: {
          p_from?: string
          p_limit?: number
          p_offset?: number
          p_to?: string
          p_types?: string[]
        }
        Returns: {
          action: string
          actor_email: string
          actor_id: string
          actor_name: string
          created_at: string
          id: string
          ip_address: string
          log_type: string
          raw_payload: Json
        }[]
      }
      admin_get_invitations: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          email_confirmed_at: string
          full_name: string
          invited_at: string
          invited_by: string
          invited_by_name: string
          last_sign_in_at: string
          role: string
          statut: string
          user_id: string
        }[]
      }
      admin_get_user_connection_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          created_at: string
          email: string
          email_confirmed_at: string
          full_name: string
          last_sign_in_at: string
          role: string
          sessions_30d: number
          status: string
          user_id: string
        }[]
      }
      affaire_document_categoriser: {
        Args: {
          _categorie: string
          _id: string
          _nom_lisible: string
          _source: string
        }
        Returns: boolean
      }
      affaire_document_extraction_noter: {
        Args: { _etat: Json; _id: string }
        Returns: undefined
      }
      agent_ia_enregistrer: {
        Args: {
          _adresse_mail: string
          _code: string
          _description: string
          _id: string
          _metier: string
          _nom: string
          _responsable_id: string
        }
        Returns: string
      }
      agent_ia_statut: {
        Args: { _id: string; _statut: string }
        Returns: undefined
      }
      agent_ia_tache_regler: {
        Args: {
          _agent: string
          _niveau: number
          _plafond: number
          _tache: string
        }
        Returns: undefined
      }
      agents_ia_actifs: { Args: Record<PropertyKey, never>; Returns: boolean }
      agents_ia_assert_admin: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      agents_ia_compte_agent: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      agents_ia_peut_deposer: { Args: { _agent: string }; Returns: boolean }
      agents_ia_tout_suspendre: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      agents_ia_voit_affaire: { Args: { _affaire: string }; Returns: boolean }
      annuler_contrat_intermittent: {
        Args: { p_contrat_id: string; p_motif?: string }
        Returns: undefined
      }
      app_affecter_personne_etape: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      app_affecter_role_projet: {
        Args: {
          _affaire_id: string
          _date_debut?: string
          _date_fin?: string
          _employe_id: string
          _note?: string
          _remplacer_dates?: boolean
          _role: Database["public"]["Enums"]["projet_role"]
        }
        Returns: Json
      }
      app_ajouter_action_opportunite: {
        Args: {
          _affaire_id: string
          _echeance?: string
          _note: string
          _type: Database["public"]["Enums"]["opp_action_type"]
        }
        Returns: Json
      }
      app_ajouter_note_chantier: {
        Args: { _affaire_id: string; _texte: string }
        Returns: Json
      }
      app_assert_affaire_write: {
        Args: { _cap: string; _id: string }
        Returns: undefined
      }
      app_creer_etape_logistique: { Args: { _payload: Json }; Returns: Json }
      app_creer_opportunite_client: { Args: { _p: Json }; Returns: Json }
      app_demandes_resoudre: {
        Args: { _email_ids: string[]; _inclure_fil?: boolean }
        Returns: string[]
      }
      app_modifier_affaire: {
        Args: { _id: string; _patch: Json }
        Returns: Json
      }
      app_modifier_etape_logistique: {
        Args: { _id: string; _patch: Json }
        Returns: Json
      }
      app_retirer_personne_etape: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      app_traiter_demande: {
        Args: {
          _action: string
          _email_ids: string[]
          _inclure_fil?: boolean
          _motif?: string
          _opportunite_id?: string
        }
        Returns: Json
      }
      archive_affaire: { Args: { _affaire_id: string }; Returns: undefined }
      atelier_bilan_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      atelier_compte: { Args: Record<PropertyKey, never>; Returns: number }
      atelier_empreinte: { Args: { _actions: Json }; Returns: string }
      atelier_enregistrer: {
        Args: { _actions: Json; _essai?: boolean }
        Returns: Json
      }
      atelier_int_absent: {
        Args: { _employe: string; _jour: string }
        Returns: boolean
      }
      atelier_int_acces: { Args: Record<PropertyKey, never>; Returns: boolean }
      atelier_int_acheteurs: { Args: { _affaire: string }; Returns: string[] }
      atelier_int_appliquer: { Args: { _actions: Json }; Returns: Json }
      atelier_int_arrivees: {
        Args: { _affaire: string; _avant: string[] }
        Returns: Json
      }
      atelier_int_chantier: { Args: { _affaire: string }; Returns: string }
      atelier_int_chantier_ouvert: {
        Args: { _affaire: string }
        Returns: string
      }
      atelier_int_chantiers: {
        Args: { _jour: string }
        Returns: {
          affaire_id: string
          be: string
          ca: string
          cp: string
          date_demandee_le: string
          depart: string
          heure: string
          lance_le: string
          nom: string
          note: string
          numero: string
          ouvres: number
          priorite: boolean
          quoi: string
          signe_le: string
          source: string
          zone: string
        }[]
      }
      atelier_int_chef: { Args: Record<PropertyKey, never>; Returns: boolean }
      atelier_int_chefs: { Args: { _metier: number }; Returns: string[] }
      atelier_int_comptes: { Args: { _roles: string[] }; Returns: string[] }
      atelier_int_depart: {
        Args: { _affaire: string; _jour: string }
        Returns: {
          heure: string
          le: string
          quoi: string
        }[]
      }
      atelier_int_ecriture: { Args: { _essai: boolean }; Returns: undefined }
      atelier_int_equipe: {
        Args: { _au: string; _du: string }
        Returns: {
          apprenti: boolean
          employe_id: string
          id: string
          metier_id: number
          nom: string
          origine: string
          permanent: boolean
          prenom: string
        }[]
      }
      atelier_int_etapes: {
        Args: { _affaires: string[] }
        Returns: {
          affaire_id: string
          arrivee: string
          heures: number
          metier_id: number
          par: string
          piece_id: string
          prete: boolean
          quantite: number
          rang: number
          statut: string
          termine_le: string
        }[]
      }
      atelier_int_finir: {
        Args: { _metier: number; _piece: string }
        Returns: boolean
      }
      atelier_int_garde: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      atelier_int_heures_devis: {
        Args: { _affaire: string }
        Returns: {
          heures: number
          metier_id: number
        }[]
      }
      atelier_int_jours: { Args: { _au: string; _du: string }; Returns: string }
      atelier_int_libelle: { Args: { _code: string }; Returns: string }
      atelier_int_liste_metiers: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      atelier_int_machine: {
        Args: {
          _m: Omit<
            Database["public"]["Tables"]["atelier_machines"]["Row"],
            Database["public"]["Tables"]["atelier_machines"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      atelier_int_matiere: {
        Args: {
          _m: Omit<
            Database["public"]["Tables"]["atelier_matieres"]["Row"],
            Database["public"]["Tables"]["atelier_matieres"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      atelier_int_mes_metiers: {
        Args: Record<PropertyKey, never>
        Returns: number[]
      }
      atelier_int_metier: { Args: { _metier: number }; Returns: string }
      atelier_int_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      atelier_int_noter: {
        Args: { _affaire: string; _detail?: Json; _geste: string }
        Returns: undefined
      }
      atelier_int_peut_finir: {
        Args: { _affaire: string; _metier: number }
        Returns: boolean
      }
      atelier_int_prevenir: {
        Args: { _message: string; _qui: string[]; _titre: string }
        Returns: number
      }
      atelier_int_projet: { Args: { _affaire: string }; Returns: string[] }
      atelier_int_rang: {
        Args: { _metier: number; _ordre: number }
        Returns: number
      }
      atelier_int_renforts: {
        Args: { _au: string; _du: string }
        Returns: Json
      }
      atelier_int_role: { Args: { _roles: string[] }; Returns: boolean }
      atelier_int_rouvrir: {
        Args: {
          _annuler: boolean
          _metier: number
          _motif: string
          _piece: string
        }
        Returns: boolean
      }
      atelier_int_sinon: {
        Args: { _a: string[]; _b: string[] }
        Returns: string[]
      }
      atelier_int_travaux: {
        Args: { _affaires: string[] }
        Returns: {
          affaire_id: string
          arrivee: string
          finies: number
          heures: number
          metier_id: number
          pieces: number
          pretes: number
          reste: number
          source: string
        }[]
      }
      atelier_int_vers: { Args: { _metier: number }; Returns: string }
      atelier_int_vue_chantiers: { Args: { _jour: string }; Returns: Json }
      atelier_jour: { Args: { _jour?: string }; Returns: Json }
      atelier_libres: {
        Args: { _au: string; _du: string; _metier: number }
        Returns: Json
      }
      atelier_machines_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      atelier_matieres_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      atelier_module_version: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      atelier_pieces: { Args: { _affaire: string }; Returns: Json }
      atelier_reglages: { Args: Record<PropertyKey, never>; Returns: Json }
      atelier_semaine: { Args: { _lundi?: string }; Returns: Json }
      audit_staffing_divergence: {
        Args: Record<PropertyKey, never>
        Returns: {
          run_id: string
          total_findings: number
        }[]
      }
      bon_commande_annuler: {
        Args: { _id: string; _motif: string }
        Returns: Json
      }
      bon_commande_enregistrer: {
        Args: {
          _affaire_id: string
          _date_reception: string
          _devis_id?: string
          _document_id?: string
          _mentions_facture?: string
          _note?: string
          _numero: string
        }
        Returns: Json
      }
      budget_client_enregistrer: {
        Args: {
          _affaire_id: string
          _annonce_le?: string
          _montant_ht: number
          _source?: string
        }
        Returns: Json
      }
      can_saisie_on_affaire: {
        Args: { _affaire_id: string; _date: string }
        Returns: boolean
      }
      capacite_par_metier: {
        Args: Record<PropertyKey, never>
        Returns: {
          capacite_cdi_cdd: number
          capacite_interim: number
          capacite_totale: number
          metier_couleur: string
          metier_id: number
          metier_libelle: string
          metier_ordre: number
        }[]
      }
      carnet_chantier_lire: { Args: { _affaire: string }; Returns: Json }
      carnet_couleurs: { Args: Record<PropertyKey, never>; Returns: Json }
      carnet_echantillon_lien: {
        Args: { _demande: string; _echantillon: string }
        Returns: boolean
      }
      carnet_echantillon_noter: {
        Args: {
          _affaire: string
          _champs: Json
          _cle: string
          _etat: string
          _version: number
        }
        Returns: Json
      }
      carnet_ecran_ca_seche: {
        Args: { _empreinte: string; _metier: number }
        Returns: Json
      }
      carnet_ecran_couleurs: {
        Args: { _empreinte: string; _metier: number }
        Returns: Json
      }
      carnet_ecran_echantillon_fait: {
        Args: {
          _echantillon: string
          _empreinte: string
          _metier: number
          _prenom: string
        }
        Returns: Json
      }
      carnet_ecran_enregistrer: {
        Args: {
          _cle: string
          _empreinte: string
          _fiche: Json
          _metier: number
          _operation: string
          _piece: string
          _prenom: string
          _teinte: string
          _version: number
        }
        Returns: Json
      }
      carnet_ecran_lire: {
        Args: {
          _debut?: number
          _empreinte: string
          _metier: number
          _q?: string
        }
        Returns: Json
      }
      carnet_ecran_photo: {
        Args: {
          _chemin: string
          _echantillon: string
          _empreinte: string
          _metier: number
          _photo: string
          _prenom: string
          _taille: number
          _teinte: string
        }
        Returns: Json
      }
      carnet_ecran_photo_chemin: {
        Args: { _empreinte: string; _metier: number; _photo: string }
        Returns: string
      }
      carnet_ecran_servir: {
        Args: {
          _cle: string
          _empreinte: string
          _metier: number
          _piece: string
          _prenom: string
          _teinte: string
        }
        Returns: boolean
      }
      carnet_ecran_teintes: {
        Args: { _empreinte: string; _metier: number; _piece?: string }
        Returns: Json
      }
      carnet_enregistrer: {
        Args: {
          _affaire?: string
          _cle?: string
          _fiche: Json
          _operation: string
          _teinte: string
          _version: number
        }
        Returns: Json
      }
      carnet_fiche_lire: { Args: { _teinte: string }; Returns: Json }
      carnet_int_affiche: { Args: { _affaire: string }; Returns: boolean }
      carnet_int_bureau: { Args: { _ecrire: boolean }; Returns: undefined }
      carnet_int_chercher: {
        Args: { _debut: number; _q: string }
        Returns: Json
      }
      carnet_int_correspondances: {
        Args: { _affaire: string; _cle: string; _reference: string }
        Returns: string[]
      }
      carnet_int_couleurs: { Args: Record<PropertyKey, never>; Returns: Json }
      carnet_int_droit_ecrire: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      carnet_int_droit_lire: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      carnet_int_echantillon: {
        Args: {
          _e: Omit<
            Database["public"]["Tables"]["carnet_echantillons"]["Row"],
            Database["public"]["Tables"]["carnet_echantillons"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      carnet_int_ecrire: {
        Args: {
          _affaire: string
          _cle: string
          _fiche: Json
          _id: string
          _operation: string
          _par: string
          _version: number
        }
        Returns: Json
      }
      carnet_int_ligne: { Args: { _id: string }; Returns: Json }
      carnet_int_noter: {
        Args: {
          _affaire: string
          _champs: Json
          _cle: string
          _etat: string
          _par: string
          _version: number
        }
        Returns: Json
      }
      carnet_int_peinture: {
        Args: { _empreinte: string; _metier: number; _piece?: string }
        Returns: {
          cree_le: string
          derniere_activite: string
          empreinte: string
          expire_le: string
          id: string
          lien_id: string | null
          navigateur: string | null
          poste_id: string
          revoque_le: string | null
        }
        SetofOptions: {
          from: "*"
          to: "fabrication_ecran_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      carnet_int_photo: {
        Args: {
          _chemin: string
          _echantillon: string
          _id: string
          _par: string
          _taille: number
          _teinte: string
        }
        Returns: Json
      }
      carnet_int_plat: { Args: { _t: string }; Returns: string }
      carnet_int_prenom: { Args: { _compte: string }; Returns: string }
      carnet_int_propre: { Args: { _base: Json; _f: Json }; Returns: Json }
      carnet_int_reference: {
        Args: { _code: string; _nuancier: string }
        Returns: string
      }
      carnet_int_sechage: { Args: { _piece: string }; Returns: Json }
      carnet_int_signature: {
        Args: {
          _prenom: string
          _s: Omit<
            Database["public"]["Tables"]["fabrication_ecran_sessions"]["Row"],
            Database["public"]["Tables"]["fabrication_ecran_sessions"]["ComputedFields"]
          >
        }
        Returns: string
      }
      carnet_int_teintes: { Args: { _affaire: string }; Returns: Json }
      carnet_lire: { Args: { _debut?: number; _q?: string }; Returns: Json }
      carnet_photo_ajouter: {
        Args: {
          _chemin: string
          _echantillon: string
          _photo: string
          _taille: number
          _teinte: string
        }
        Returns: Json
      }
      carnet_photo_chemin: { Args: { _photo: string }; Returns: string }
      carnet_photo_retirer: { Args: { _photo: string }; Returns: boolean }
      carnet_pret: { Args: Record<PropertyKey, never>; Returns: boolean }
      carnet_retirer: {
        Args: { _teinte: string; _version: number }
        Returns: Json
      }
      carnet_sechages_ecrire: { Args: { _sechages: Json }; Returns: Json }
      carnet_sechages_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      carnet_servir: {
        Args: { _affaire: string; _cle: string; _teinte: string }
        Returns: boolean
      }
      chantier_bureau_ouvert: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      chantier_document_allumer: {
        Args: { _document: string; _sans_prix?: boolean }
        Returns: Json
      }
      chantier_document_eteindre: { Args: { _document: string }; Returns: Json }
      chantier_documents_lire: { Args: { _affaire: string }; Returns: Json }
      chantier_envoi_ranger: {
        Args: { _document: string; _envoi: string }
        Returns: Json
      }
      chantier_envoi_repondre: {
        Args: { _envoi: string; _texte: string }
        Returns: Json
      }
      chantier_envoi_traiter: {
        Args: { _envoi: string; _traite?: boolean }
        Returns: Json
      }
      chantier_etape_faire: {
        Args: { _cle: string; _etape: string; _fait_le: string; _vu: string }
        Returns: Json
      }
      chantier_int_allumer: {
        Args: {
          _document: string
          _jpeg_chemin: string
          _jpeg_taille: number
          _sans_prix: boolean
        }
        Returns: Json
      }
      chantier_int_bureau: { Args: { _affaire: string }; Returns: boolean }
      chantier_int_comme: { Args: { _compte: string }; Returns: undefined }
      chantier_int_document_permis: {
        Args: { _document: string }
        Returns: boolean
      }
      chantier_int_droit: {
        Args: { _affaire: string; _jeton: string; _quand?: string }
        Returns: Record<string, unknown>
      }
      chantier_int_envoi_bureau: {
        Args: { _envoi: string }
        Returns: {
          affaire_id: string
          auteur: string
          cle: string
          compte: string | null
          contenu: string
          employe_id: string | null
          etape_id: string | null
          fichier: string | null
          genre: string
          id: string
          moment: string | null
          motif: string | null
          pris_le: string
          range_document_id: string | null
          recu_le: string
          repondu_le: string | null
          repondu_par: string | null
          reponse: string | null
          taille: number | null
          texte: string | null
          traite_le: string | null
          traite_par: string | null
        }
        SetofOptions: {
          from: "*"
          to: "chantier_envois"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      chantier_int_etape_version: { Args: { _etape: string }; Returns: string }
      chantier_int_fichier: { Args: { _chemin: string }; Returns: string }
      chantier_int_heic: {
        Args: { _mime: string; _nom: string }
        Returns: boolean
      }
      chantier_int_ouvert_bureau: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      chantier_int_page: {
        Args: {
          _affaire: string
          _compte: string
          _employe: string
          _jusqu_au: string
        }
        Returns: Json
      }
      chantier_int_peut_allumer: {
        Args: { _affaire: string }
        Returns: boolean
      }
      chantier_int_peut_valider: {
        Args: { _affaire: string }
        Returns: boolean
      }
      chantier_int_visibles: {
        Args: { _affaire: string }
        Returns: {
          allume_le: string
          allume_par: string
          categorie: string
          chemin: string
          depose_le: string
          id: string
          jpeg: boolean
          mime: string
          nom: string
          taille: number
          version: string
        }[]
      }
      chantier_int_voit_affaire: {
        Args: { _affaire: string }
        Returns: boolean
      }
      chantier_lire: { Args: { _affaire: string }; Returns: Json }
      chantier_public_lire: {
        Args: { _affaire: string; _jeton: string }
        Returns: Json
      }
      chantier_recus: { Args: { _affaire: string }; Returns: Json }
      chantier_srv_document_allumer: {
        Args: {
          _compte: string
          _document: string
          _jpeg_chemin: string
          _jpeg_taille: number
          _sans_prix: boolean
        }
        Returns: Json
      }
      chantier_srv_envoi: {
        Args: {
          _compte: string
          _controle: boolean
          _envoi: Json
          _fichier: string
          _jeton: string
          _taille: number
        }
        Returns: Json
      }
      chantier_srv_fichier: {
        Args: {
          _compte: string
          _document: string
          _envoi: string
          _jeton: string
        }
        Returns: Json
      }
      chantier_srv_orphelins: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      chantier_srv_ranger: {
        Args: { _compte: string; _envoi: string }
        Returns: Json
      }
      chantier_suivi_droit: { Args: { _affaire: string }; Returns: boolean }
      chantier_suivi_enregistrer: {
        Args: {
          _affaire: string
          _contenu: Json
          _revision_attendue: number
          _sujet: string
        }
        Returns: Json
      }
      chantier_suivi_etat: {
        Args: { _affaire: string; _sujet: string }
        Returns: Json
      }
      charge_roles_projet: {
        Args: Record<PropertyKey, never>
        Returns: {
          employe_id: string
          nb_en_cours: number
          nb_potentielles: number
          role: Database["public"]["Enums"]["projet_role"]
        }[]
      }
      chef_projet_lectures_pretes: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      cleanup_fabrication_orphelins: {
        Args: { p_affaire_id: string }
        Returns: Json
      }
      client_pennylane_rapprocher: {
        Args: { _client_id: string; _motif: string; _pennylane_id: string }
        Returns: undefined
      }
      clients_suivi_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_accueil: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_achats_lire: {
        Args: {
          _affaire?: string
          _fournisseur?: string
          _limit?: number
          _offset?: number
          _recherche?: string
          _vue?: string
        }
        Returns: Json
      }
      compta_chantier_lire: { Args: { _affaire: string }; Returns: Json }
      compta_chantiers_lire: {
        Args: { _recherche?: string; _tous?: boolean }
        Returns: Json
      }
      compta_compte: { Args: Record<PropertyKey, never>; Returns: number }
      compta_devis_detail: { Args: { _devis: string }; Returns: Json }
      compta_devis_lire: {
        Args: {
          _limit?: number
          _offset?: number
          _recherche?: string
          _vue?: string
        }
        Returns: Json
      }
      compta_empreinte: { Args: { _actions: Json }; Returns: string }
      compta_enregistrer: {
        Args: { _actions: Json; _essai?: boolean }
        Returns: Json
      }
      compta_facture_lire: { Args: { _id: string }; Returns: Json }
      compta_facturer_lire: { Args: { _anciens?: boolean }; Returns: Json }
      compta_factures_lire: {
        Args: {
          _limit?: number
          _offset?: number
          _recherche?: string
          _vue?: string
        }
        Returns: Json
      }
      compta_fichier: { Args: { _genre: string; _id: string }; Returns: Json }
      compta_fournisseurs_lire: { Args: { _recherche?: string }; Returns: Json }
      compta_frais_lire: { Args: { _vue?: string }; Returns: Json }
      compta_int_a_facturer: {
        Args: { _affaire?: string }
        Returns: {
          affaire_id: string
          ancien: boolean
          cle: string
          client_id: string
          demande_id: string
          demande_note: string
          demande_par: string
          depuis: string
          devis_id: string
          ht: number
          motif: string
          nature: string
          periode: string
          periode_fin: string
          pourcentage: number
          stockage_id: string
        }[]
      }
      compta_int_a_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_int_acces: { Args: Record<PropertyKey, never>; Returns: boolean }
      compta_int_affaire: { Args: { _affaire: string }; Returns: Json }
      compta_int_appliquer: { Args: { _actions: Json }; Returns: Json }
      compta_int_attendue: {
        Args: {
          _p: Omit<
            Database["public"]["Tables"]["compta_pieces"]["Row"],
            Database["public"]["Tables"]["compta_pieces"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      compta_int_chantier: { Args: { _affaire: string }; Returns: string }
      compta_int_chiffres: { Args: { _affaire: string }; Returns: Json }
      compta_int_cle: { Args: { _t: string }; Returns: string }
      compta_int_client: { Args: { _client: string }; Returns: Json }
      compta_int_comptable: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      compta_int_comptes: { Args: { _roles: string[] }; Returns: string[] }
      compta_int_deja: {
        Args: { _devis: string; _sauf?: string }
        Returns: {
          acompte: number
          fabrication: number
          facture_id: string
          ht: number
          le: string
          nature: string
          numero: string
          pourcentage: number
          prestation: number
        }[]
      }
      compta_int_ecart: {
        Args: {
          _p: Omit<
            Database["public"]["Tables"]["compta_pieces"]["Row"],
            Database["public"]["Tables"]["compta_pieces"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      compta_int_echeance: {
        Args: { _conditions: string; _le: string }
        Returns: string
      }
      compta_int_ecriture: { Args: { _essai: boolean }; Returns: undefined }
      compta_int_etape: {
        Args: {
          _n: Omit<
            Database["public"]["Tables"]["notes_de_frais"]["Row"],
            Database["public"]["Tables"]["notes_de_frais"]["ComputedFields"]
          >
        }
        Returns: string
      }
      compta_int_etat: {
        Args: {
          _f: Omit<
            Database["public"]["Tables"]["compta_factures"]["Row"],
            Database["public"]["Tables"]["compta_factures"]["ComputedFields"]
          >
        }
        Returns: string
      }
      compta_int_eur: { Args: { _n: number }; Returns: string }
      compta_int_facture: {
        Args: {
          _f: Omit<
            Database["public"]["Tables"]["compta_factures"]["Row"],
            Database["public"]["Tables"]["compta_factures"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      compta_int_filtrer: {
        Args: { _c: Json; _couts: boolean; _ventes: boolean }
        Returns: Json
      }
      compta_int_fournisseur: { Args: { _x: Json }; Returns: string }
      compta_int_frais: {
        Args: {
          _n: Omit<
            Database["public"]["Tables"]["notes_de_frais"]["Row"],
            Database["public"]["Tables"]["notes_de_frais"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      compta_int_frais_droit: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      compta_int_garde: { Args: { _gere?: boolean }; Returns: undefined }
      compta_int_gere: { Args: Record<PropertyKey, never>; Returns: boolean }
      compta_int_geste_achat: { Args: { x: Json }; Returns: Json }
      compta_int_geste_vente: { Args: { x: Json }; Returns: Json }
      compta_int_jour: { Args: { _d: string }; Returns: string }
      compta_int_lignes: {
        Args: { _devis: string; _nature: string; _pct: number; _sauf?: string }
        Returns: Json
      }
      compta_int_lignes_sures: { Args: { _lignes: Json }; Returns: Json }
      compta_int_livre: { Args: { _affaire: string }; Returns: string }
      compta_int_lots: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_int_manque: {
        Args: {
          _m: Omit<
            Database["public"]["Tables"]["compta_manques"]["Row"],
            Database["public"]["Tables"]["compta_manques"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      compta_int_mode: { Args: { _m: string }; Returns: string }
      compta_int_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_int_montant: { Args: { _cle: string; _x: Json }; Returns: number }
      compta_int_nature: { Args: { _n: string }; Returns: string }
      compta_int_nature_sure: { Args: { x: Json }; Returns: undefined }
      compta_int_noter: {
        Args: {
          _affaire: string
          _detail?: Json
          _facture: string
          _geste: string
          _phrase: string
          _piece: string
        }
        Returns: undefined
      }
      compta_int_opt: { Args: { _cle: string }; Returns: Json }
      compta_int_papiers_manquants: {
        Args: { _fournisseur: string }
        Returns: Json
      }
      compta_int_paye: { Args: { _facture: string }; Returns: number }
      compta_int_pct: { Args: { _n: number }; Returns: string }
      compta_int_personne: { Args: { _uid: string }; Returns: Json }
      compta_int_piece: {
        Args: {
          _p: Omit<
            Database["public"]["Tables"]["compta_pieces"]["Row"],
            Database["public"]["Tables"]["compta_pieces"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      compta_int_prevenir: {
        Args: {
          _lien?: string
          _message: string
          _qui: string[]
          _titre: string
        }
        Returns: number
      }
      compta_int_projet: { Args: { _affaire: string }; Returns: string[] }
      compta_int_rappel: {
        Args: {
          _f: Omit<
            Database["public"]["Tables"]["compta_factures"]["Row"],
            Database["public"]["Tables"]["compta_factures"]["ComputedFields"]
          >
        }
        Returns: number
      }
      compta_int_role: { Args: { _roles: string[] }; Returns: boolean }
      compta_int_signes: {
        Args: { _affaire?: string }
        Returns: {
          affaire_id: string
          client_id: string
          devis_id: string
          fabrication: number
          genre: string
          libelle: string
          livre_le: string
          motif_tva: string
          net: number
          numero: string
          prestation: number
          signe_le: string
          tva_pct: number
        }[]
      }
      compta_int_suivre_demande: {
        Args: {
          _f: Omit<
            Database["public"]["Tables"]["compta_factures"]["Row"],
            Database["public"]["Tables"]["compta_factures"]["ComputedFields"]
          >
        }
        Returns: string
      }
      compta_int_taches: {
        Args: Record<PropertyKey, never>
        Returns: {
          cle: string
          exemples: Json
          montant: number
          nombre: number
          presse: boolean
        }[]
      }
      compta_int_total: { Args: { _lignes: Json }; Returns: number }
      compta_int_ventiler: {
        Args: { _chantiers: Json; _hors: boolean; _piece: string }
        Returns: string
      }
      compta_int_verifs: {
        Args: {
          _f: Omit<
            Database["public"]["Tables"]["compta_factures"]["Row"],
            Database["public"]["Tables"]["compta_factures"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      compta_int_voit: { Args: { _affaire: string }; Returns: boolean }
      compta_int_voit_devis: { Args: { _devis: string }; Returns: boolean }
      compta_int_voit_piece: { Args: { _piece: string }; Returns: boolean }
      compta_listes: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_manques_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_mes_questions: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_module_version: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      compta_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_papiers_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_pennylane_a_relire: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      compta_pennylane_rendre: {
        Args: { _facture: string; _resultat: Json }
        Returns: Json
      }
      compta_pennylane_reserver: { Args: { _facture: string }; Returns: Json }
      compta_piece_lire: { Args: { _id: string }; Returns: Json }
      compta_reglages_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      compta_repondre: {
        Args: { _note: string; _texte: string }
        Returns: undefined
      }
      compute_affaire_typologie: { Args: { num: string }; Returns: string }
      consume_mcp_rate_limit: {
        Args: { _arguments?: Json; _tool?: string }
        Returns: Json
      }
      contrat_public_lire: {
        Args: { _jeton: string; _naissance?: string }
        Returns: Json
      }
      contrat_public_refuser: {
        Args: { _jeton: string; _mot: string; _naissance: string }
        Returns: Json
      }
      contrat_public_signer: {
        Args: {
          _empreinte: string
          _jeton: string
          _lu: boolean
          _naissance: string
          _signature: string
        }
        Returns: Json
      }
      create_contrat_intermittent:
        | {
            Args: {
              _chantier_id: string
              _date_debut: string
              _date_fin: string
              _employee_id: string
              _heures_estimees: number
              _staffing_id?: string
            }
            Returns: string
          }
        | {
            Args: {
              _chantier_id: string
              _date_debut: string
              _date_fin: string
              _employee_id: string
              _heures_estimees: number
              _staffing_id: string
            }
            Returns: string
          }
      create_contrat_template_version:
        | {
            Args: { p_actif?: boolean; p_contenu_html: string; p_nom: string }
            Returns: string
          }
        | {
            Args: {
              p_actif?: boolean
              p_contenu_html: string
              p_contenu_json?: Json
              p_nom: string
              p_notes?: string
            }
            Returns: string
          }
      create_notification: {
        Args: {
          _lien?: string
          _message: string
          _metadata?: Json
          _titre: string
          _type: Database["public"]["Enums"]["notification_type"]
          _user_id: string
        }
        Returns: string
      }
      create_opportunite: {
        Args: {
          _charge_affaires_id: string
          _client: string
          _code: string
          _commentaires?: string
          _date_opportunite: string
          _nom: string
          _taille: Database["public"]["Enums"]["opportunite_taille"]
        }
        Returns: string
      }
      current_user_has_capability: {
        Args: { _cap_key: string }
        Returns: boolean
      }
      current_user_is_chef_on_affaire: {
        Args: { _affaire_id: string }
        Returns: boolean
      }
      current_user_metier_principal: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      delete_devis_atomique: { Args: { p_devis_id: string }; Returns: Json }
      delete_my_hors_planning_saisie: {
        Args: { _saisie_id: string }
        Returns: boolean
      }
      demande_log_acces: { Args: { _jeton: string }; Returns: boolean }
      demande_log_config_admin_enregistrer: {
        Args: { _config: Json }
        Returns: undefined
      }
      demande_log_config_admin_lire: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      demande_log_config_lire: { Args: { _jeton: string }; Returns: Json }
      demande_log_jeton_etat: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      demande_log_jeton_regenerer: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      demande_log_public_creer: {
        Args: {
          _cle: string
          _demandeur: string
          _interventions: Json
          _jeton: string
          _nb_fichiers?: number
          _projet: string
        }
        Returns: string
      }
      demande_log_public_fichier: {
        Args: { _chemin: string; _demande: string; _jeton: string }
        Returns: undefined
      }
      demande_log_public_personnes: {
        Args: { _jeton: string }
        Returns: {
          chef: boolean
          employe_id: string
          id: string
          libelle: string
        }[]
      }
      demande_log_public_projet: {
        Args: { _jeton: string; _numero: string }
        Returns: {
          id: string
          nom: string
          numero: string
        }[]
      }
      demande_log_public_vehicules: {
        Args: { _jeton: string }
        Returns: {
          id: string
          nom: string
        }[]
      }
      deplacer_etape_logistique: {
        Args: {
          _etape_id: string
          _nouveau_debut: string
          _nouvelle_fin?: string
        }
        Returns: Json
      }
      detect_client_duplicates: {
        Args: { min_similarity?: number }
        Returns: {
          client_a_domaines: string[]
          client_a_id: string
          client_a_nb_affaires: number
          client_a_nb_contacts: number
          client_a_nom: string
          client_b_domaines: string[]
          client_b_id: string
          client_b_nb_affaires: number
          client_b_nb_contacts: number
          client_b_nom: string
          similarity: number
        }[]
      }
      detect_equipe_overrides: { Args: { p_plan_id: string }; Returns: Json }
      devis_affaire_totaux: { Args: { _affaire_id: string }; Returns: Json }
      devis_assert_brouillon: {
        Args: { _devis_id: string }
        Returns: undefined
      }
      devis_assert_ecriture: {
        Args: { _brouillon?: boolean; _devis_id: string }
        Returns: undefined
      }
      devis_assert_fiches_completables: {
        Args: { _devis_id: string }
        Returns: undefined
      }
      devis_bareme_enregistrer: {
        Args: {
          _changements: Json
          _confirmer_passe?: boolean
          _date_effet: string
        }
        Returns: number
      }
      devis_bareme_historique: {
        Args: { _cle?: string; _niveau?: string; _poste_id?: string }
        Returns: {
          auteur: string
          cout: number
          cree_le: string
          date_effet: string
          unite: string
          vente: number
        }[]
      }
      devis_bibliotheque_rechercher: {
        Args: { _limit?: number; _q: string }
        Returns: {
          descriptif_client: string
          libelle: string
          ligne_id: string
          montant: number
          quantite: number
          source: string
          source_est_modele: boolean
        }[]
      }
      devis_calculer: { Args: { _devis_id: string }; Returns: Json }
      devis_calculer_interne: { Args: { _devis_id: string }; Returns: Json }
      devis_cgv_enregistrer: {
        Args: {
          _confirmer_passe?: boolean
          _date_effet: string
          _texte: string
        }
        Returns: string
      }
      devis_charge_affaires_actuel: {
        Args: { _devis_id: string }
        Returns: {
          employe_id: string
          nom: string
          peut_modifier: boolean
          prenom: string
        }[]
      }
      devis_charge_be: {
        Args: { _affaire_ids: string[] }
        Returns: {
          affaire_id: string
          devis_id: string
          etat: string
          figee: boolean
          heures_be: number
          jours_be: number
          numero: string
          version: number
        }[]
      }
      devis_charges_affaires_choix: {
        Args: { _devis_id: string }
        Returns: {
          habituel: boolean
          id: string
          nom: string
          prenom: string
        }[]
      }
      devis_client_completer: {
        Args: { _devis_id: string; _patch: Json }
        Returns: undefined
      }
      devis_client_email: { Args: { _devis_id: string }; Returns: string }
      devis_contact_completer: {
        Args: { _contact_id: string; _devis_id: string; _patch: Json }
        Returns: undefined
      }
      devis_contact_creer: {
        Args: {
          _devis_id: string
          _email: string
          _nom: string
          _prenom: string
          _telephone: string
        }
        Returns: string
      }
      devis_contacts_client: {
        Args: { _devis_id: string }
        Returns: {
          email: string
          id: string
          nom: string
          prenom: string
          telephone: string
        }[]
      }
      devis_controles_accepter_interne: {
        Args: {
          _cible: Database["public"]["Enums"]["devis_redaction_statut"]
          _confirmer: boolean
          _devis_id: string
          _empreinte: string
        }
        Returns: undefined
      }
      devis_controles_lire: { Args: { _devis_id: string }; Returns: Json }
      devis_copier_sous_arbre: {
        Args: {
          _dst_devis: string
          _ordre?: number
          _parent_dst: string
          _racine: string
          _reevaluer: boolean
          _src_devis: string
        }
        Returns: string
      }
      devis_corbeille_restaurer: {
        Args: { _devis_id: string; _groupe: string }
        Returns: undefined
      }
      devis_creer: {
        Args: { _affaire_id: string; _modele_id?: string }
        Returns: string
      }
      devis_creer_depuis_pipeline: {
        Args: { _affaire_id: string; _modele_id?: string }
        Returns: Json
      }
      devis_creer_separe: {
        Args: {
          _affaire_id: string
          _intitule?: string
          _modele_id?: string
          _reference_dans_groupe?: boolean
          _reference_devis_id?: string
          _type: string
        }
        Returns: string
      }
      devis_dates_modifier: {
        Args: { _devis_id: string; _patch: Json }
        Returns: undefined
      }
      devis_de_ligne: { Args: { _ligne_id: string }; Returns: string }
      devis_deplacement_cibles: {
        Args: { _devis_id: string; _recherche?: string }
        Returns: Json
      }
      devis_deplacement_consequences: {
        Args: { _cible?: string; _devis_id: string }
        Returns: Json
      }
      devis_deplacement_consequences_interne: {
        Args: { _cible: string; _devis_id: string }
        Returns: Json
      }
      devis_deplacement_droit_interne: {
        Args: { _affaire_id: string }
        Returns: boolean
      }
      devis_deplacement_famille_interne: {
        Args: { _devis_id: string }
        Returns: string[]
      }
      devis_deplacement_pieces_interne: {
        Args: { _famille: string[]; _origine: string }
        Returns: string[]
      }
      devis_deplacements_historique: {
        Args: { _devis_id: string }
        Returns: Json
      }
      devis_deplacer: {
        Args: {
          _archiver_origine?: boolean
          _cible: string
          _client?: string
          _devis_id: string
          _motif: string
          _motif_texte?: string
        }
        Returns: Json
      }
      devis_derniers_par_affaire: {
        Args: { _affaire_ids: string[] }
        Returns: {
          affaire_id: string
          date_envoi: string
          devis_id: string
          numero_progbat: string
          statut_redaction: Database["public"]["Enums"]["devis_redaction_statut"]
          version: number
        }[]
      }
      devis_element_supprimer: {
        Args: { _id: string; _kind: string; _restaurer?: boolean }
        Returns: undefined
      }
      devis_enregistrer_transfert: {
        Args: {
          _devis_id: string
          _motif?: string
          _numero: string
          _total_progbat: number
        }
        Returns: Json
      }
      devis_entete_modifier: {
        Args: { _devis_id: string; _maj_affaire_client?: boolean; _patch: Json }
        Returns: undefined
      }
      devis_eur_fr: { Args: { _v: number }; Returns: string }
      devis_export_enregistrer: {
        Args: {
          _devis_id: string
          _niveau: string
          _storage_path: string
          _taille: number
        }
        Returns: Json
      }
      devis_export_progbat_enregistrer: {
        Args: {
          _devis_id: string
          _fiche: Json
          _storage_path: string
          _taille: number
        }
        Returns: Json
      }
      devis_exports_lister: { Args: { _devis_id: string }; Returns: Json }
      devis_familles_infos: {
        Args: { _devis_ids: string[] }
        Returns: {
          devis_id: string
          famille_id: string
          groupe_options_id: string
          intitule: string
          non_retenue: boolean
          numero_base: string
          reference_famille_id: string
          reference_numero: string
          revision: number
          type: string
        }[]
      }
      devis_finaliser: {
        Args: {
          _confirmer_avertissements: boolean
          _devis_id: string
          _empreinte_controles: string
        }
        Returns: undefined
      }
      devis_heure_enregistrer: {
        Args: { _h: Json; _ligne_id: string }
        Returns: string
      }
      devis_heures_be: { Args: { _devis_id: string }; Returns: number }
      devis_heures_be_net: { Args: { _devis_id: string }; Returns: number }
      devis_joindre_cgv_modifier: {
        Args: { _devis_id: string; _joindre: boolean }
        Returns: undefined
      }
      devis_libre_enregistrer: {
        Args: { _f: Json; _ligne_id: string }
        Returns: string
      }
      devis_ligne_deplacer: {
        Args: { _ligne_id: string; _ordre: number; _parent_id: string }
        Returns: undefined
      }
      devis_ligne_dupliquer: { Args: { _ligne_id: string }; Returns: string }
      devis_ligne_enregistrer: {
        Args: { _devis_id: string; _l: Json }
        Returns: string
      }
      devis_ligne_supprimer: {
        Args: { _cible?: string; _ligne_id: string; _mode?: string }
        Returns: string
      }
      devis_lire: { Args: { _devis_id: string }; Returns: Json }
      devis_lire_client: { Args: { _devis_id: string }; Returns: Json }
      devis_lister: {
        Args: { _affaire_id: string }
        Returns: {
          auteur: string
          created_at: string
          date_devis: string
          date_envoi: string
          id: string
          modele_origine: string
          numero: string
          numero_progbat: string
          statut_redaction: Database["public"]["Enums"]["devis_redaction_statut"]
          total_ht: number
          version: number
        }[]
      }
      devis_lister_global: {
        Args: {
          _charge_affaires_id?: string
          _limit?: number
          _offset?: number
          _recherche?: string
          _statuts?: string[]
        }
        Returns: {
          affaire_id: string
          affaire_nom: string
          affaire_numero: string
          charge_affaires_id: string
          charge_affaires_nom: string
          client_nom: string
          date_devis: string
          date_envoi: string
          id: string
          net_ht: number
          numero: string
          numero_progbat: string
          statut_redaction: Database["public"]["Enums"]["devis_redaction_statut"]
          updated_at: string
          version: number
        }[]
      }
      devis_marquer_envoye:
        | { Args: { _date?: string; _devis_id: string }; Returns: Json }
        | {
            Args: {
              _canal: string
              _date: string
              _devis_id: string
              _note: string
            }
            Returns: Json
          }
      devis_marquer_signe: { Args: { _devis_id: string }; Returns: Json }
      devis_materiau_enregistrer: {
        Args: { _ligne_id: string; _m: Json }
        Returns: string
      }
      devis_materiau_epaisseur_verifier: {
        Args: { _devis_materiau_id: string }
        Returns: undefined
      }
      devis_materiau_maj_prix: {
        Args: { _devis_materiau_id: string }
        Returns: undefined
      }
      devis_materiaux_ecarts: {
        Args: { _devis_id: string }
        Returns: {
          ancien_prix: number
          devis_materiau_id: string
          nouveau_materiau_id: string
          nouveau_prix: number
          nouvelle_date: string
        }[]
      }
      devis_materiaux_propositions_etat: {
        Args: { _devis_id: string }
        Returns: {
          devis_materiau_id: string
          statut: string
        }[]
      }
      devis_mcp_appliquer: {
        Args: { _affaire_id: string; _p: Json; _tool: string }
        Returns: Json
      }
      devis_mcp_etat: { Args: { _devis_id: string }; Returns: Json }
      devis_mcp_existants: {
        Args: { _affaire_id: string; _cle: string }
        Returns: Json
      }
      devis_mcp_ligne_objet: {
        Args: { _devis_id: string; _ligne_id: string }
        Returns: {
          id: string
        }[]
      }
      devis_mcp_marquer: {
        Args: { _cle: string; _devis_id: string; _note: string }
        Returns: undefined
      }
      devis_mcp_simuler: {
        Args: { _affaire_id: string; _payload: Json; _tool: string }
        Returns: Json
      }
      devis_modele_activer: {
        Args: { _actif: boolean; _devis_id: string }
        Returns: undefined
      }
      devis_modele_creer_vierge: {
        Args: { _categorie: string; _description: string; _nom: string }
        Returns: string
      }
      devis_modele_defaut_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      devis_modele_definir_defaut: {
        Args: { _defaut: boolean; _devis_id: string }
        Returns: undefined
      }
      devis_modele_enregistrer: {
        Args: {
          _categorie: string
          _description: string
          _devis_id: string
          _nom: string
        }
        Returns: string
      }
      devis_modeles_lister: {
        Args: { _actifs_seulement?: boolean }
        Returns: {
          id: string
          modele_actif: boolean
          modele_categorie: string
          modele_description: string
          modele_nom: string
          nb_lignes: number
          updated_at: string
        }[]
      }
      devis_normalize: { Args: { t: string }; Returns: string }
      devis_note_fusionner: {
        Args: { _devis_id: string; _texte: string }
        Returns: undefined
      }
      devis_note_mcp_cocher: {
        Args: { _coches: Json; _devis_id: string }
        Returns: undefined
      }
      devis_note_separateur: { Args: { _auteur: string }; Returns: string }
      devis_nouvelle_version: { Args: { _devis_id: string }; Returns: string }
      devis_numero_base_interne: {
        Args: { _affaire_id: string; _rang: number }
        Returns: string
      }
      devis_numeros_infos: {
        Args: { _devis_ids: string[] }
        Returns: {
          anciens_numeros: string[]
          devis_id: string
          rang: number
        }[]
      }
      devis_objet_inserer: {
        Args: {
          _devis_id: string
          _parent_id: string
          _source_ligne_id: string
        }
        Returns: string
      }
      devis_objets_rechercher: {
        Args: {
          _hauteur?: number
          _largeur?: number
          _limit?: number
          _longueur?: number
          _q: string
        }
        Returns: Json
      }
      devis_opp_avancer: {
        Args: {
          _affaire_id: string
          _cible: Database["public"]["Enums"]["opportunite_statut"]
          _texte: string
        }
        Returns: boolean
      }
      devis_option_inclure: {
        Args: { _incluse: boolean; _ligne_id: string }
        Returns: undefined
      }
      devis_options_exclure_interne: {
        Args: { _devis_id: string }
        Returns: number
      }
      devis_parametre_ajouter: {
        Args: {
          _cle: string
          _date_effet: string
          _unite: string
          _valeur: number
        }
        Returns: string
      }
      devis_pennylane_echec: {
        Args: { _detail: Json; _devis_id: string }
        Returns: undefined
      }
      devis_pennylane_enregistrer: {
        Args: {
          _detail: Json
          _devis_id: string
          _ecart: boolean
          _lien: string
          _numero: string
          _quote_id: string
          _total_ht: number
        }
        Returns: undefined
      }
      devis_pennylane_reserver: {
        Args: { _devis_id: string; _options: string[] }
        Returns: Json
      }
      devis_peut_ecrire: { Args: { _devis_id: string }; Returns: boolean }
      devis_peut_lire: { Args: { _devis_id: string }; Returns: boolean }
      devis_peut_supprimer: { Args: { _devis_id: string }; Returns: boolean }
      devis_peut_valider: { Args: { _devis_id: string }; Returns: boolean }
      devis_photo_ajouter: {
        Args: { _ligne_id: string; _p: Json }
        Returns: string
      }
      devis_photo_modifier: {
        Args: { _p: Json; _photo_id: string }
        Returns: undefined
      }
      devis_poste_compte_be: {
        Args: { _compte: boolean; _id: string }
        Returns: undefined
      }
      devis_poste_enregistrer: {
        Args: {
          _actif: boolean
          _code: string
          _id: string
          _libelle: string
          _metier_id: number
          _ordre: number
        }
        Returns: string
      }
      devis_progbat_donnees: { Args: { _devis_id: string }; Returns: Json }
      devis_rang_suivant_interne: {
        Args: { _affaire_id: string }
        Returns: number
      }
      devis_refus_signe_consequences: {
        Args: { _devis_id: string }
        Returns: Json
      }
      devis_refus_signe_consequences_interne: {
        Args: { _devis_id: string }
        Returns: Json
      }
      devis_remise_modifier: {
        Args: { _devis_id: string; _mode: string; _valeur: number }
        Returns: Json
      }
      devis_remplir_lot:
        | { Args: { _devis_id: string; _lignes: Json }; Returns: Json }
        | {
            Args: { _devis_id: string; _lignes: Json; _ops: Json }
            Returns: Json
          }
      devis_repasser_brouillon: {
        Args: { _devis_id: string; _motif: string }
        Returns: Json
      }
      devis_restaurer: { Args: { _devis_id: string }; Returns: undefined }
      devis_retenu_pipeline: {
        Args: { _affaire_ids: string[] }
        Returns: {
          affaire_id: string
          date_envoi: string
          devis_id: string
          montant_devis_id: string
          montant_version: number
          net_ht: number
          numero: string
          numero_progbat: string
          source_montant: string
          statut_redaction: Database["public"]["Enums"]["devis_redaction_statut"]
          version: number
        }[]
      }
      devis_retenus_affaire: {
        Args: { _affaire_ids: string[] }
        Returns: {
          affaire_id: string
          date_envoi: string
          date_validite: string
          devis_id: string
          famille_id: string
          groupe_options_id: string
          groupe_signe: boolean
          intitule: string
          net_ht: number
          numero: string
          reference_famille_id: string
          reference_numero: string
          revision: number
          source_montant: string
          statut_redaction: Database["public"]["Enums"]["devis_redaction_statut"]
          type: string
        }[]
      }
      devis_signe_refuser: {
        Args: {
          _devis_id: string
          _motif: string
          _motif_texte?: string
          _nouvelle_version?: boolean
        }
        Returns: Json
      }
      devis_signer_vers_fabrication: {
        Args: { _devis_id: string }
        Returns: Json
      }
      devis_signer_version: {
        Args: { _date: string; _devis_id: string; _remplacer_autres?: boolean }
        Returns: Json
      }
      devis_soumettre:
        | { Args: { _devis_id: string; _note: string }; Returns: Json }
        | {
            Args: {
              _confirmer_avertissements: boolean
              _devis_id: string
              _empreinte_controles: string
              _note: string
            }
            Returns: Json
          }
      devis_statut_changer: {
        Args: {
          _devis_id: string
          _statut: Database["public"]["Enums"]["devis_redaction_statut"]
        }
        Returns: undefined
      }
      devis_statuts_historique: { Args: { _devis_id: string }; Returns: Json }
      devis_supprimer: { Args: { _devis_id: string }; Returns: undefined }
      devis_supprimes_lister: {
        Args: Record<PropertyKey, never>
        Returns: {
          affaire_id: string
          affaire_nom: string
          id: string
          numero: string
          statut_redaction: Database["public"]["Enums"]["devis_redaction_statut"]
          supprime_le: string
          supprime_par_nom: string
          version: number
        }[]
      }
      devis_taux_ajouter: {
        Args: {
          _cout_revient: number
          _date_effet: string
          _niveau: string
          _par_defaut: boolean
          _poste_id: string
          _taux_vente: number
        }
        Returns: string
      }
      devis_taux_lister: {
        Args: Record<PropertyKey, never>
        Returns: {
          actif: boolean
          code: string
          cout_revient: number
          date_effet: string
          libelle: string
          metier_id: number
          niveau: string
          ordre: number
          par_defaut: boolean
          poste_id: string
          taux_vente: number
        }[]
      }
      devis_texte_modifier: {
        Args: {
          _cible: string
          _devis_id: string
          _ligne_id: string
          _mode?: string
          _restaure_depuis?: string
          _texte: string
        }
        Returns: Json
      }
      devis_tva_modifier: {
        Args: {
          _devis_id: string
          _motif?: string
          _motif_texte?: string
          _tva_pct: number
        }
        Returns: undefined
      }
      dismiss_inbox_item: { Args: { p_item_key: string }; Returns: undefined }
      dispos_debit: {
        Args: { _cle: string; _max?: number }
        Returns: undefined
      }
      dispos_int_meme_personne: {
        Args: { _intervenant: string; _nom: string; _prenom: string }
        Returns: boolean
      }
      dispos_int_noms: { Args: { _nom: string }; Returns: string[] }
      dispos_intervenant_par_jeton: {
        Args: { _jeton: string }
        Returns: {
          a_valider: boolean
          actif: boolean
          caces: string[]
          caces_autre: string | null
          cree_le: string
          email_terrain: string | null
          employe_id: string | null
          employes_refuses: string[]
          est_chef_equipe_terrain: boolean
          id: string
          jeton_hash: string | null
          nom: string
          nom_normalise: string
          permis: string[]
          poste_terrain: string | null
          prenom: string
          statut_terrain: string | null
          telephone: string
        }
        SetofOptions: {
          from: "*"
          to: "dispos_intervenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      dispos_ip: { Args: Record<PropertyKey, never>; Returns: string }
      dispos_public_enregistrer: {
        Args: { _jeton: string; _jours: Json; _note?: string }
        Returns: Json
      }
      dispos_public_identifier: {
        Args: {
          _caces?: string[]
          _caces_autre?: string
          _nom: string
          _permis?: string[]
          _prenom: string
          _telephone: string
        }
        Returns: Json
      }
      dispos_public_maj_qualifs: {
        Args: {
          _caces: string[]
          _caces_autre?: string
          _jeton: string
          _permis: string[]
        }
        Returns: Json
      }
      dispos_public_moi: { Args: { _jeton: string }; Returns: Json }
      dispos_public_semaine: { Args: Record<PropertyKey, never>; Returns: Json }
      dispos_semaine_ouverte: {
        Args: Record<PropertyKey, never>
        Returns: {
          cree_le: string
          debut: string
          heure_limite: string
        }
        SetofOptions: {
          from: "*"
          to: "dispos_semaines"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      dispos_valider_qualifs: {
        Args: { _autre: string; _caces: string[]; _permis: string[] }
        Returns: undefined
      }
      email_domain: { Args: { p: string }; Returns: string }
      emails_classement_pj_enregistrer: {
        Args: { _affaire_id: string; _bilan: Json; _email_id: string }
        Returns: undefined
      }
      employes_remuneration_lire: {
        Args: Record<PropertyKey, never>
        Returns: {
          employe_id: string
          forfait: boolean
          taux_horaire_brut: number
          taux_horaire_charge: number
        }[]
      }
      equipe_demande_traiter: {
        Args: { _accepter: boolean; _id: string }
        Returns: Json
      }
      etape_choix: { Args: { _etape: string }; Returns: Json }
      etape_cocher: {
        Args: {
          _cle: string
          _generation: number
          _jeton: string
          _ligne: string
          _mot: string
          _quoi: string
          _valeur: boolean
        }
        Returns: Json
      }
      etape_complet_enregistrer: {
        Args: { _etape: string; _x: Json }
        Returns: Json
      }
      etape_depart_lire: { Args: { _etapes: string[] }; Returns: Json }
      etape_departs_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      etape_emporter_chantier: {
        Args: { _affaire: string; _jeton: string }
        Returns: Json
      }
      etape_emporter_lire: {
        Args: { _etape: string; _jeton: string }
        Returns: Json
      }
      etape_for_metier: {
        Args: { metier: string }
        Returns: Database["public"]["Enums"]["fabrication_etape_type"]
      }
      etape_int_alerter: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      etape_int_complet: {
        Args: { _etape: string; _portables: boolean }
        Returns: Json
      }
      etape_int_date: { Args: { _v: string }; Returns: string }
      etape_int_document: {
        Args: { _affaire: string; _document: string }
        Returns: string
      }
      etape_int_liste: { Args: { _etape: string }; Returns: Json }
      etape_int_lit: { Args: Record<PropertyKey, never>; Returns: boolean }
      etape_int_manque: { Args: { _etape: string }; Returns: string[] }
      etape_int_modifie: { Args: { _affaire: string }; Returns: boolean }
      etape_int_nom_document: { Args: { _document: string }; Returns: Json }
      etape_int_place: {
        Args: { _employe: string; _etape: string }
        Returns: boolean
      }
      etape_int_qui: {
        Args: { _jeton: string }
        Returns: Record<string, unknown>
      }
      etape_int_regle: { Args: Record<PropertyKey, never>; Returns: boolean }
      etape_int_texte: {
        Args: { _cle: string; _max: number; _x: Json }
        Returns: string
      }
      etape_liste_materiel: {
        Args: { _etape: string; _x: Json }
        Returns: Json
      }
      etape_liste_preparer: { Args: { _etape: string }; Returns: Json }
      etape_moi: { Args: { _jeton: string }; Returns: Json }
      etape_prete: { Args: { _etape_id: string }; Returns: Json }
      etape_reglages_ecrire: {
        Args: { _criteres: string[]; _materiel: Json; _type: string }
        Returns: Json
      }
      etape_reglages_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      etape_srv_document: {
        Args: { _compte: string; _document: string; _jeton: string }
        Returns: Json
      }
      etapes_pretes_batch: {
        Args: { _objet_ids: string[] }
        Returns: {
          etape_id: string
          manques: Json
          objet_id: string
          prete: boolean
          statut: Database["public"]["Enums"]["fabrication_etape_statut"]
          type_etape: Database["public"]["Enums"]["fabrication_etape_type"]
        }[]
      }
      fab_objet_affaire_id: { Args: { _objet_id: string }; Returns: string }
      fabrication_acteur_interne: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      fabrication_affichage_enregistrer: {
        Args: { _affaire: string; _affiche: boolean }
        Returns: undefined
      }
      fabrication_assert: {
        Args: { _action: string; _affaire_id: string }
        Returns: undefined
      }
      fabrication_avancement_lire: { Args: { _affaire: string }; Returns: Json }
      fabrication_chantiers_lire: {
        Args: { _debut?: number; _filtre?: string; _limite?: number }
        Returns: Json
      }
      fabrication_debit_etat_interne: {
        Args: { _affaire: string }
        Returns: Json
      }
      fabrication_decoupe_interne: { Args: { _piece: string }; Returns: Json }
      fabrication_description_enregistrer: {
        Args: { _description: string; _piece: string }
        Returns: undefined
      }
      fabrication_devis_non_signes_lire: {
        Args: { _affaire: string }
        Returns: Json
      }
      fabrication_document_rattacher: {
        Args: {
          _affaire: string
          _document: string
          _piece: string
          _usage: string
        }
        Returns: string
      }
      fabrication_documents_lire: {
        Args: {
          _affaire: string
          _debut?: number
          _limite?: number
          _piece?: string
        }
        Returns: Json
      }
      fabrication_droit: {
        Args: { _action: string; _affaire_id: string }
        Returns: boolean
      }
      fabrication_droit_interne: {
        Args: { _action: string; _affaire_id: string }
        Returns: boolean
      }
      fabrication_dupliquer: {
        Args: { _nom: string; _piece: string }
        Returns: string
      }
      fabrication_eclater: {
        Args: { _piece: string; _reperes: Json; _version: number }
        Returns: Json
      }
      fabrication_ecran_admin_assert: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      fabrication_ecran_annuler: {
        Args: {
          _empreinte: string
          _metier: number
          _piece: string
          _validation: string
        }
        Returns: undefined
      }
      fabrication_ecran_apercu: {
        Args: {
          _affaire?: string
          _debut?: number
          _lecture: string
          _limite?: number
          _metier: number
          _piece?: string
          _tout?: boolean
        }
        Returns: Json
      }
      fabrication_ecran_apercu_atelier: {
        Args: {
          _fiche?: string
          _metier: number
          _piece: string
          _quoi: string
        }
        Returns: Json
      }
      fabrication_ecran_apercu_chaines: {
        Args: {
          _affaire: string
          _debut?: number
          _limite?: number
          _metier: number
        }
        Returns: Json
      }
      fabrication_ecran_apercu_fiche: {
        Args: {
          _fiche?: string
          _genre: string
          _metier: number
          _piece: string
        }
        Returns: Json
      }
      fabrication_ecran_apercu_suivi: {
        Args: { _affaire: string; _metier: number }
        Returns: Json
      }
      fabrication_ecran_appairage_creer: {
        Args: { _empreinte: string; _poste: string }
        Returns: string
      }
      fabrication_ecran_appairer: {
        Args: { _appairage: string; _session: string }
        Returns: string
      }
      fabrication_ecran_assert_interne: {
        Args: { _empreinte: string; _metier: number; _piece?: string }
        Returns: {
          cree_le: string
          derniere_activite: string
          empreinte: string
          expire_le: string
          id: string
          lien_id: string | null
          navigateur: string | null
          poste_id: string
          revoque_le: string | null
        }
        SetofOptions: {
          from: "*"
          to: "fabrication_ecran_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fabrication_ecran_chaines: {
        Args: {
          _affaire: string
          _debut?: number
          _empreinte: string
          _limite?: number
          _metier: number
        }
        Returns: Json
      }
      fabrication_ecran_chantiers: {
        Args: {
          _debut?: number
          _empreinte: string
          _limite?: number
          _metier: number
        }
        Returns: Json
      }
      fabrication_ecran_commencer: {
        Args: {
          _empreinte: string
          _metier: number
          _piece: string
          _prenom: string
        }
        Returns: Json
      }
      fabrication_ecran_compter: {
        Args: {
          _ecart: number
          _empreinte: string
          _metier: number
          _operation: string
          _piece: string
          _prenom: string
        }
        Returns: Json
      }
      fabrication_ecran_debit: {
        Args: { _empreinte: string; _metier: number; _piece: string }
        Returns: Json
      }
      fabrication_ecran_debit_contenu: {
        Args: {
          _empreinte: string
          _fiche: string
          _metier: number
          _piece: string
        }
        Returns: Json
      }
      fabrication_ecran_decoupe: {
        Args: { _empreinte: string; _metier: number; _piece: string }
        Returns: Json
      }
      fabrication_ecran_direct: {
        Args: {
          _debut?: number
          _depuis: string
          _empreinte: string
          _limite?: number
          _metier: number
        }
        Returns: Json
      }
      fabrication_ecran_documents: {
        Args: {
          _debut?: number
          _empreinte: string
          _limite?: number
          _metier: number
          _piece: string
        }
        Returns: Json
      }
      fabrication_ecran_fiche: {
        Args: {
          _empreinte: string
          _genre: string
          _metier: number
          _piece: string
        }
        Returns: Json
      }
      fabrication_ecran_fiche_cocher: {
        Args: {
          _cle: string
          _coche: boolean
          _empreinte: string
          _fiche: string
          _metier: number
          _piece: string
          _prenom: string
        }
        Returns: Json
      }
      fabrication_ecran_fiche_contenu: {
        Args: {
          _empreinte: string
          _fiche: string
          _metier: number
          _piece: string
        }
        Returns: Json
      }
      fabrication_ecran_fiche_tout_decocher: {
        Args: {
          _empreinte: string
          _fiche: string
          _metier: number
          _piece: string
        }
        Returns: Json
      }
      fabrication_ecran_finition: {
        Args: { _empreinte: string; _metier: number; _piece: string }
        Returns: Json
      }
      fabrication_ecran_identite: {
        Args: { _empreinte: string }
        Returns: Json
      }
      fabrication_ecran_lien_generer: {
        Args: { _empreinte: string; _entree?: boolean; _poste: string }
        Returns: string
      }
      fabrication_ecran_lien_ouvrir: {
        Args: {
          _actuelle: string
          _lien: string
          _navigateur: string
          _nouvelle: string
        }
        Returns: Json
      }
      fabrication_ecran_liens_etat: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      fabrication_ecran_notifier_interne: {
        Args: { _affaires: string[] }
        Returns: undefined
      }
      fabrication_ecran_panneau: {
        Args: {
          _a: number
          _cle: string
          _de: number
          _empreinte: string
          _fiche: string
          _metier: number
          _operation: string
          _piece: string
          _prenom: string
        }
        Returns: Json
      }
      fabrication_ecran_pas_commence: {
        Args: { _empreinte: string; _metier: number; _piece: string }
        Returns: undefined
      }
      fabrication_ecran_photo: {
        Args: {
          _document: string
          _empreinte: string
          _extension: string
          _metier: number
          _mime: string
          _piece: string
          _taille: number
        }
        Returns: string
      }
      fabrication_ecran_piece: {
        Args: { _empreinte: string; _metier: number; _piece: string }
        Returns: Json
      }
      fabrication_ecran_pieces: {
        Args: {
          _affaire: string
          _debut?: number
          _empreinte: string
          _limite?: number
          _metier: number
          _tout?: boolean
        }
        Returns: Json
      }
      fabrication_ecran_planning: {
        Args: {
          _debut?: number
          _empreinte: string
          _limite?: number
          _metier: number
        }
        Returns: Json
      }
      fabrication_ecran_planning_couleurs: {
        Args: {
          _debut?: number
          _empreinte: string
          _limite?: number
          _metier: number
        }
        Returns: Json
      }
      fabrication_ecran_poste_enregistrer: {
        Args: { _libelle: string; _metiers: number[]; _poste: string }
        Returns: string
      }
      fabrication_ecran_poste_reglages: {
        Args: {
          _metier_defaut: number
          _poste: string
          _taille: string
          _theme: string
        }
        Returns: undefined
      }
      fabrication_ecran_poste_revoquer: {
        Args: { _desactiver?: boolean; _poste: string }
        Returns: undefined
      }
      fabrication_ecran_prenom_interne: {
        Args: { _prenom: string }
        Returns: string
      }
      fabrication_ecran_reglages: {
        Args: { _empreinte: string }
        Returns: Json
      }
      fabrication_ecran_service_assert: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      fabrication_ecran_session: { Args: { _empreinte: string }; Returns: Json }
      fabrication_ecran_session_interne: {
        Args: { _empreinte: string }
        Returns: {
          cree_le: string
          derniere_activite: string
          empreinte: string
          expire_le: string
          id: string
          lien_id: string | null
          navigateur: string | null
          poste_id: string
          revoque_le: string | null
        }
        SetofOptions: {
          from: "*"
          to: "fabrication_ecran_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fabrication_ecran_signaler: {
        Args: {
          _empreinte: string
          _metier: number
          _motif: string
          _note: string
          _operation: string
          _piece: string
        }
        Returns: string
      }
      fabrication_ecran_suivi: {
        Args: { _affaire: string; _empreinte: string; _metier: number }
        Returns: Json
      }
      fabrication_ecran_terminer: {
        Args: { _empreinte: string; _metier: number; _piece: string }
        Returns: Json
      }
      fabrication_ecran_terminer_par: {
        Args: {
          _empreinte: string
          _metier: number
          _piece: string
          _prenom: string
        }
        Returns: Json
      }
      fabrication_famille_interne: { Args: { _devis: string }; Returns: string }
      fabrication_fiche_cle_interne: {
        Args: { _cle: string; _contenu: Json }
        Returns: boolean
      }
      fabrication_fiche_deposer: {
        Args: {
          _affaire: string
          _contenu: Json
          _genre: string
          _piece: string
          _vue: string
        }
        Returns: Json
      }
      fabrication_fiche_etat_interne: {
        Args: { _genre: string; _piece: string }
        Returns: Json
      }
      fabrication_fiches_lire: { Args: { _affaire: string }; Returns: Json }
      fabrication_finition_etat_interne: {
        Args: { _piece: string }
        Returns: Json
      }
      fabrication_gamme_ecrire: {
        Args: { _etapes: Json; _metier: number }
        Returns: Json
      }
      fabrication_gamme_lire: { Args: { _metier: number }; Returns: Json }
      fabrication_heures_enregistrer: {
        Args: { _heures_unite: number; _metier: number; _piece: string }
        Returns: undefined
      }
      fabrication_heures_lire: {
        Args: { _affaire: string; _debut?: number; _limite?: number }
        Returns: Json
      }
      fabrication_heures_source_interne: {
        Args: { _ligne: string }
        Returns: {
          heures_unite: number
          metier_id: number
        }[]
      }
      fabrication_historique_lire: {
        Args: {
          _affaire?: string
          _au?: string
          _debut?: number
          _du?: string
          _limite?: number
          _metier?: number
        }
        Returns: Json
      }
      fabrication_journaliser_interne: {
        Args: {
          _affaire: string
          _cible?: string
          _document?: string
          _evenement: string
          _metier: number
          _motif?: string
          _operation?: string
          _piece: string
        }
        Returns: string
      }
      fabrication_lire: {
        Args: { _affaire: string; _debut?: number; _limite?: number }
        Returns: Json
      }
      fabrication_liste_ajouter: {
        Args: { _affaire: string; _lignes: Json }
        Returns: string[]
      }
      fabrication_metiers_enregistrer: {
        Args: { _metiers: number[]; _piece: string }
        Returns: undefined
      }
      fabrication_origines_lire: {
        Args: { _affaire: string; _pieces: string[] }
        Returns: Json
      }
      fabrication_panneaux_decoupes: {
        Args: { _affaire: string }
        Returns: Json
      }
      fabrication_piece_enregistrer: {
        Args: {
          _affaire: string
          _piece: string
          _valeurs: Json
          _version: number
        }
        Returns: string
      }
      fabrication_quantites_sources_lire: {
        Args: { _affaire: string; _pieces: string[] }
        Returns: Json
      }
      fabrication_regrouper: {
        Args: { _groupe: string; _version: number }
        Returns: undefined
      }
      fabrication_reprendre_devis: { Args: { _affaire: string }; Returns: Json }
      fabrication_reprendre_interne: {
        Args: { _affaire: string }
        Returns: number
      }
      fabrication_rouvrir: {
        Args: {
          _annuler?: boolean
          _metier: number
          _motif: string
          _piece: string
          _validation: string
        }
        Returns: undefined
      }
      fabrication_signalement_creer: {
        Args: { _motif: string; _note?: string; _piece: string }
        Returns: string
      }
      fabrication_signalement_traiter: {
        Args: { _reponse?: string; _signalement: string }
        Returns: undefined
      }
      fabrication_signalements_lire: {
        Args: {
          _affaire: string
          _debut?: number
          _limite?: number
          _piece?: string
        }
        Returns: Json
      }
      fabrication_source_interne: { Args: { _ligne: string }; Returns: string }
      fabrication_sources_ecarts: {
        Args: { _affaire: string; _debut?: number; _limite?: number }
        Returns: Json
      }
      fabrication_sources_interne: {
        Args: { _affaire: string }
        Returns: {
          devis_id: string
          dimensions: string
          famille_id: string
          finition: string
          ligne_id: string
          nom: string
          ordre: number
          quantite: number
          source_cle: string
        }[]
      }
      fabrication_suppression_annuler: {
        Args: { _piece: string; _suppression: string }
        Returns: undefined
      }
      fabrication_supprimer: {
        Args: { _confirmer_validations?: boolean; _piece: string }
        Returns: Json
      }
      fabrication_teinte_choisir: {
        Args: {
          _affaire: string
          _cle: string
          _code: string
          _nuancier: string
        }
        Returns: Json
      }
      fabrication_teintes_lire: { Args: { _affaire: string }; Returns: Json }
      fabrication_terminer: {
        Args: { _metier: number; _piece: string }
        Returns: Json
      }
      facturation_demande_annuler: {
        Args: { _id: string; _motif: string }
        Returns: Json
      }
      facturation_demande_creer: {
        Args: {
          _affaire_id: string
          _bon_commande_id?: string
          _devis_id?: string
          _libelle?: string
          _nature: string
          _note?: string
          _periode?: string
          _pourcentage?: number
        }
        Returns: Json
      }
      facturation_demande_facturer: {
        Args: { _date: string; _id: string; _numero: string }
        Returns: Json
      }
      facturation_suivi_lire: {
        Args: { _etat?: string; _limit?: number; _offset?: number }
        Returns: Json
      }
      fournisseur_tarif_enregistrer: { Args: { _f: Json }; Returns: string }
      get_active_contrat_template_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_active_phases_for_affaire: {
        Args: { p_affaire_id: string }
        Returns: string[]
      }
      get_inbox_count: { Args: Record<PropertyKey, never>; Returns: number }
      get_inbox_items: {
        Args: { p_limit?: number }
        Returns: {
          action_route: string
          affaire_id: string
          affaire_numero: string
          created_at: string
          item_key: string
          severity: string
          source: string
          source_id: string
          subtitle: string
          title: string
        }[]
      }
      get_last_used_codes: {
        Args: { _n?: number; _prefix: number }
        Returns: {
          client: string
          code: string
          nom: string
          signed_at: string
        }[]
      }
      get_mon_equipe_type: {
        Args: { _limit?: number; _months?: number; _typologie?: string }
        Returns: {
          derniere_collab: string
          employe_id: string
          metier_principal_id: number
          nb_chantiers: number
          nom: string
          poste_principal: string
          prenom: string
          presence_pct_moyen: number
          score: number
          total_demi_jours: number
          type_contrat: string
        }[]
      }
      get_recent_opportunite_codes: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string
          nom: string
        }[]
      }
      get_user_effective_caps: {
        Args: { _user_id: string }
        Returns: {
          capability: string
          granted: boolean
          scope_resolved: string
          source_roles: Database["public"]["Enums"]["app_role"][]
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      heures_affaire_suivi: { Args: { _affaire: string }; Returns: Json }
      heures_affaire_totaux: { Args: { _affaire: string }; Returns: Json }
      heures_annee_lire: { Args: { _an: number }; Returns: Json }
      heures_chantiers: { Args: { _recherche?: string }; Returns: Json }
      heures_chef_definir: {
        Args: {
          _employe: string
          _metier: number
          _perimetre: string
          _remplacant?: string
        }
        Returns: Json
      }
      heures_controle_enregistrer: { Args: { _x: Json }; Returns: Json }
      heures_demarrage: { Args: Record<PropertyKey, never>; Returns: Json }
      heures_equipe_compte: { Args: Record<PropertyKey, never>; Returns: Json }
      heures_equipe_empreinte: { Args: { _actions: Json }; Returns: string }
      heures_equipe_enregistrer: {
        Args: { _actions: Json; _cle?: string; _essai?: boolean; _vu?: string }
        Returns: Json
      }
      heures_equipe_jour: { Args: { _jour: string }; Returns: Json }
      heures_equipe_personnes: { Args: { _jour: string }; Returns: Json }
      heures_equipe_prochaine: { Args: { _lundi?: string }; Returns: Json }
      heures_equipe_semaine: { Args: { _lundi: string }; Returns: Json }
      heures_hors_ligne_essai_ajouter: {
        Args: { _employe: string }
        Returns: Json
      }
      heures_hors_ligne_essai_retirer: {
        Args: { _employe: string }
        Returns: Json
      }
      heures_hors_ligne_reglages: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      heures_int_absences: {
        Args: { _au: string; _du: string; _employe?: string }
        Returns: {
          code: string
          employe_id: string
          jour: string
          part: number
        }[]
      }
      heures_int_acces: {
        Args: { _jeton: string }
        Returns: Record<string, unknown>
      }
      heures_int_appliquer: { Args: { _actions: Json }; Returns: Json }
      heures_int_attendus: {
        Args: { _au: string; _du: string; _employe?: string }
        Returns: {
          au_planning: boolean
          employe_id: string
          jour: string
        }[]
      }
      heures_int_aujourdhui: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      heures_int_calcul: {
        Args: { _debut: string; _fin: string; _pause: number }
        Returns: Record<string, unknown>
      }
      heures_int_chantiers: { Args: { _recherche: string }; Returns: Json }
      heures_int_cle_connue: {
        Args: {
          _cle: string
          _employe: string
          _empreinte: string
          _fonction: string
          _jour: string
        }
        Returns: boolean
      }
      heures_int_cle_garder: {
        Args: {
          _cle: string
          _employe: string
          _empreinte: string
          _fonction: string
          _jour: string
        }
        Returns: undefined
      }
      heures_int_code: { Args: { _jeton_hash: string }; Returns: string }
      heures_int_code_requis: {
        Args: { _employe: string; _intervenant: string }
        Returns: boolean
      }
      heures_int_compte_actif: { Args: { _uid: string }; Returns: boolean }
      heures_int_contenu: {
        Args: { _lignes: Json; _mot: string; _repas: boolean }
        Returns: string
      }
      heures_int_contexte: { Args: { _employe: string }; Returns: Json }
      heures_int_controle_droit: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      heures_int_creneaux: {
        Args: { _employe: string; _jour: string }
        Returns: {
          cle: string
          creneau: unknown
          id: string
          jour: string
          statut: string
          texte: string
        }[]
      }
      heures_int_debut: { Args: Record<PropertyKey, never>; Returns: string }
      heures_int_devis_metiers: {
        Args: { _affaire: string }
        Returns: {
          heures: number
          metier_id: number
          source: string
        }[]
      }
      heures_int_dispo: {
        Args: { _employe: string; _jour: string }
        Returns: string
      }
      heures_int_droit: {
        Args: {
          _affaire: string
          _chef: string
          _employe: string
          _remplacant: string
        }
        Returns: string
      }
      heures_int_ecrire: {
        Args: {
          _employe: string
          _id: string
          _jour: string
          _source: string
          _statut: string
          _v: Json
        }
        Returns: string
      }
      heures_int_ecriture: {
        Args: { _essai: boolean; _outil: string }
        Returns: undefined
      }
      heures_int_empreinte_jour: {
        Args: { _employe: string; _jour: string }
        Returns: string
      }
      heures_int_envoyer: {
        Args: {
          _employe: string
          _jour: string
          _lignes: Json
          _mot: string
          _repas: boolean
          _source: string
        }
        Returns: undefined
      }
      heures_int_fini: { Args: Record<PropertyKey, never>; Returns: string }
      heures_int_fusionner: {
        Args: { _fusionner: string; _garder: string }
        Returns: number
      }
      heures_int_gestes_cible: {
        Args: { _actions: Json }
        Returns: Record<string, unknown>
      }
      heures_int_gestes_faits: { Args: { _actions: Json }; Returns: boolean }
      heures_int_gestes_permis: { Args: { _actions: Json }; Returns: boolean }
      heures_int_heure: { Args: { _t: string }; Returns: string }
      heures_int_hors_ligne: { Args: { _employe: string }; Returns: boolean }
      heures_int_leur: {
        Args: { _employe: string; _jour: string }
        Returns: Json
      }
      heures_int_lieu: {
        Args: { _employe: string; _lieu: string }
        Returns: string
      }
      heures_int_lignes: {
        Args: { _au: string; _du: string; _employe?: string }
        Returns: {
          affaire_id: string
          chef: string
          chef_nom: string
          chef_titre: string
          code: string
          debut: string
          droit: string
          employe_id: string
          etape: string
          fin: string
          genre: string
          heures: number
          id: string
          jour: string
          lieu: string
          maj: string
          motif: string
          nuit: number
          pause: number
          prevu: Json
          source: string
          statut: string
        }[]
      }
      heures_int_ma_fiche: { Args: Record<PropertyKey, never>; Returns: string }
      heures_int_meme_journee: {
        Args: {
          _employe: string
          _jour: string
          _lignes: Json
          _mot: string
          _repas: boolean
        }
        Returns: boolean
      }
      heures_int_mots: { Args: { _nom: string }; Returns: string[] }
      heures_int_nom: { Args: { _uid: string }; Returns: string }
      heures_int_personne: { Args: { _employe: string }; Returns: Json }
      heures_int_peut_valider: {
        Args: {
          _affaire: string
          _employe: string
          _etape: string
          _jour: string
          _lieu: string
        }
        Returns: boolean
      }
      heures_int_portable: { Args: { _tel: string }; Returns: string }
      heures_int_porte: {
        Args: { _etat: string; _intervenant: string }
        Returns: Json
      }
      heures_int_prevu: {
        Args: { _au: string; _du: string; _employe?: string }
        Returns: {
          affaire_id: string
          code: string
          debut: string
          employe_id: string
          etape: string
          fin: string
          heures: number
          jour: string
          lieu: string
          nuit: number
          pause: number
          sur: boolean
        }[]
      }
      heures_int_reconnaitre: {
        Args: { _intervenant: string }
        Returns: {
          deja: boolean
          employe_id: string
          pourquoi: string
          sur: boolean
        }[]
      }
      heures_int_regime: { Args: { _employe: string }; Returns: string }
      heures_int_renfort: { Args: { _x: Json }; Returns: string }
      heures_int_renfort_compte: { Args: { _jour: string }; Returns: boolean }
      heures_int_renfort_droit: {
        Args: { _affaire: string; _jour: string }
        Returns: boolean
      }
      heures_int_renforts: { Args: { _jour: string }; Returns: Json }
      heures_int_semaine: {
        Args: { _employe: string; _jour: string }
        Returns: Json
      }
      heures_int_societe: { Args: { _x: Json }; Returns: string }
      heures_int_total: { Args: Record<PropertyKey, never>; Returns: boolean }
      heures_int_valideur: {
        Args: {
          _affaire: string
          _employe: string
          _etape: string
          _jour: string
          _lieu: string
        }
        Returns: {
          chef: string
          nom: string
          remplacant: string
          titre: string
        }[]
      }
      heures_int_verifier: {
        Args: { _employe: string; _jour: string; _l: Json }
        Returns: Json
      }
      heures_int_verrou: { Args: { _employe: string }; Returns: undefined }
      heures_manquants: { Args: { _au: string; _du: string }; Returns: Json }
      heures_module_version: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      heures_moi: { Args: { _jour?: string }; Returns: Json }
      heures_moi_contexte: { Args: Record<PropertyKey, never>; Returns: Json }
      heures_moi_envoyer: {
        Args: {
          _cle?: string
          _essai?: boolean
          _jour: string
          _lignes: Json
          _mot?: string
          _repas?: boolean
          _vu?: string
        }
        Returns: Json
      }
      heures_mois_arreter: {
        Args: { _arreter: boolean; _mois: string }
        Returns: Json
      }
      heures_mois_detail: { Args: { _mois: string }; Returns: Json }
      heures_mois_lire: { Args: { _mois: string }; Returns: Json }
      heures_option_definir: {
        Args: { _cle: string; _valeur: string }
        Returns: Json
      }
      heures_peut_lire: {
        Args: {
          _affaire: string
          _employe: string
          _etape: string
          _jour: string
          _lieu: string
        }
        Returns: boolean
      }
      heures_peut_valider: {
        Args: {
          _affaire: string
          _employe: string
          _etape: string
          _jour: string
          _lieu: string
        }
        Returns: boolean
      }
      heures_prestataire_suivre: { Args: { _employe: string }; Returns: Json }
      heures_prestataires_lire: { Args: { _mois: string }; Returns: Json }
      heures_public_chantiers: {
        Args: { _jeton: string; _recherche?: string }
        Returns: Json
      }
      heures_public_contexte: { Args: { _jeton: string }; Returns: Json }
      heures_public_demander: { Args: { _jeton: string }; Returns: Json }
      heures_public_envoyer: {
        Args: {
          _cle?: string
          _jeton: string
          _jour: string
          _lignes: Json
          _mot?: string
          _repas?: boolean
          _vu?: string
        }
        Returns: Json
      }
      heures_public_moi: {
        Args: { _jeton: string; _jour?: string }
        Returns: Json
      }
      heures_regime_definir: {
        Args: { _employe: string; _regime: string }
        Returns: undefined
      }
      heures_regimes_definir: { Args: { _liste: Json }; Returns: Json }
      heures_regimes_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      heures_reglages: { Args: Record<PropertyKey, never>; Returns: Json }
      heures_sans_nouvelles: {
        Args: { _au: string; _du: string }
        Returns: Json
      }
      heures_telephones_accepter: { Args: { _liste: Json }; Returns: Json }
      heures_telephones_decider: {
        Args: { _confirmer: boolean; _ids: string[] }
        Returns: Json
      }
      heures_telephones_reconnus: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      heures_totaux_metiers: {
        Args: Record<PropertyKey, never>
        Returns: {
          affaire_id: string
          devis_id: string
          metier_id: number
          soumises: number
          validees: number
        }[]
      }
      heures_voit_tout: { Args: Record<PropertyKey, never>; Returns: boolean }
      hors_ligne_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      ia_appels_purger: { Args: Record<PropertyKey, never>; Returns: number }
      import_clients_bulk: { Args: { payload: Json }; Returns: Json }
      import_devis_atomique:
        | {
            Args: {
              _affaire_id: string
              _date_demontage: string
              _date_montage: string
              _devis: Json
              _new_affaire: Json
              _postes: Json
            }
            Returns: Json
          }
        | {
            Args: {
              _affaire_id: string
              _date_demontage: string
              _date_montage: string
              _devis: Json
              _fichier_hash?: string
              _new_affaire: Json
              _postes: Json
            }
            Returns: Json
          }
      import_devis_atomique_v2: {
        Args: {
          _affaire_id: string
          _date_demontage: string
          _date_montage: string
          _devis: Json
          _fichier_hash?: string
          _heures_demontage?: number
          _heures_montage?: number
          _new_affaire: Json
          _objets_fab?: Json
          _postes: Json
        }
        Returns: Json
      }
      import_devis_atomique_v3: {
        Args: {
          _affaire_id: string
          _bulk_assign?: Json
          _date_demontage: string
          _date_montage: string
          _devis: Json
          _fichier_hash?: string
          _heures_demontage?: number
          _heures_montage?: number
          _new_affaire: Json
          _objets_fab?: Json
          _postes: Json
        }
        Returns: Json
      }
      import_progbat_atomique: {
        Args: {
          p_affaire_id: string
          p_heures_demontage?: number
          p_heures_montage?: number
          p_objets: Json
        }
        Returns: Json
      }
      invalider_etape: {
        Args: { _etape_id: string; _motif: string }
        Returns: Json
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_affaire_open: { Args: { _affaire_id: string }; Returns: boolean }
      is_chef_global: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_chef_on_affaire: {
        Args: { _affaire_id: string; _employe_id: string }
        Returns: boolean
      }
      is_chef_or_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_devis_termine: { Args: { _devis_id: string }; Returns: boolean }
      is_feature_flag_enabled: { Args: { _flag_key: string }; Returns: boolean }
      is_profile_complete: { Args: { p_id: string }; Returns: boolean }
      jours_ouvres_entre: {
        Args: { _d1: string; _d2: string }
        Returns: number
      }
      liens_int_actif: { Args: { _uid: string }; Returns: boolean }
      liens_int_adresse: { Args: { _ip: string }; Returns: string }
      liens_int_carte: { Args: { _t: string }; Returns: boolean }
      liens_int_champ: {
        Args: {
          _cle: string
          _j: Json
          _max: number
          _nom: string
          _obligatoire: boolean
        }
        Returns: string
      }
      liens_int_controle: {
        Args: { _sortant: boolean; _v: Json }
        Returns: string
      }
      liens_int_copie: {
        Args: { _affaire: string; _d: Json; _genre: string }
        Returns: Json
      }
      liens_int_demande: {
        Args: { _compte: string; _id: string }
        Returns: {
          affaire_id: string
          copie: NonNullable<Json>
          cree_le: string
          cree_par: string
          date_voulue: string | null
          devis_id: string | null
          enregistre: Json | null
          enregistre_le: string | null
          enregistre_par: string | null
          expire_le: string
          ferme_le: string | null
          ferme_par: string | null
          genre: string
          id: string
          jeton_empreinte: string
          langue: string
          ouvert_le: string | null
          piece_id: string | null
          repondu_le: string | null
          titre: string
        }
        SetofOptions: {
          from: "*"
          to: "liens_demandes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      liens_int_documents: {
        Args: { _affaire: string }
        Returns: {
          categorie: string
          chemin: string
          id: string
          mime: string
          nom: string
          taille: number
        }[]
      }
      liens_int_genres: {
        Args: { _affaire: string; _uid: string }
        Returns: string[]
      }
      liens_int_iban: { Args: { _t: string }; Returns: boolean }
      liens_int_limite: {
        Args: { _cle: string; _max: number; _minutes: number }
        Returns: boolean
      }
      liens_int_ouvrable: {
        Args: { _affaire: string; _compte: string; _genre: string }
        Returns: undefined
      }
      liens_int_refus_phrase: { Args: { _motif: string }; Returns: string }
      liens_int_reponse: {
        Args: {
          _c: Json
          _d: Omit<
            Database["public"]["Tables"]["liens_demandes"]["Row"],
            Database["public"]["Tables"]["liens_demandes"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      liens_int_texte: {
        Args: { _sortant: boolean; _t: string }
        Returns: string
      }
      liens_int_valide: {
        Args: {
          _d: Omit<
            Database["public"]["Tables"]["liens_demandes"]["Row"],
            Database["public"]["Tables"]["liens_demandes"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      liens_int_vue: {
        Args: {
          _d: Omit<
            Database["public"]["Tables"]["liens_demandes"]["Row"],
            Database["public"]["Tables"]["liens_demandes"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      liens_srv_bureau_fichier: {
        Args: { _compte: string; _fichier: string }
        Returns: Json
      }
      liens_srv_creer: {
        Args: {
          _affaire: string
          _compte: string
          _donnees: Json
          _empreinte: string
          _fichiers: Json
          _genre: string
          _jours: number
          _langue: string
          _vu: Json
        }
        Returns: Json
      }
      liens_srv_droits: {
        Args: { _affaire: string; _compte: string }
        Returns: Json
      }
      liens_srv_enregistrer: {
        Args: { _compte: string; _id: string; _quoi: Json }
        Returns: Json
      }
      liens_srv_fermer: {
        Args: { _compte: string; _id: string }
        Returns: Json
      }
      liens_srv_fichier_reserver: {
        Args: {
          _cle: string
          _empreinte: string
          _ip: string
          _mime: string
          _sha: string
          _taille: number
        }
        Returns: Json
      }
      liens_srv_fichier_retirer: {
        Args: { _empreinte: string; _fichier: string }
        Returns: Json
      }
      liens_srv_formulaire: {
        Args: { _affaire: string; _compte: string }
        Returns: Json
      }
      liens_srv_liste: {
        Args: { _affaire: string; _compte: string }
        Returns: Json
      }
      liens_srv_noter_date: {
        Args: { _compte: string; _id: string; _reponse: string }
        Returns: Json
      }
      liens_srv_orphelins: { Args: Record<PropertyKey, never>; Returns: Json }
      liens_srv_ouvrir: {
        Args: { _empreinte: string; _ip: string }
        Returns: Json
      }
      liens_srv_piece: {
        Args: { _empreinte: string; _fichier: string; _ip: string }
        Returns: Json
      }
      liens_srv_preparer: {
        Args: {
          _affaire: string
          _compte: string
          _donnees: Json
          _genre: string
        }
        Returns: Json
      }
      liens_srv_repondre: {
        Args: { _cle: string; _contenu: Json; _empreinte: string; _ip: string }
        Returns: Json
      }
      liens_srv_une: { Args: { _compte: string; _id: string }; Returns: Json }
      list_opportunites_active: {
        Args: Record<PropertyKey, never>
        Returns: {
          actions_count: number
          charge_affaires_id: string
          client: string
          date_demontage: string
          date_montage: string
          date_opportunite: string
          date_pat: string
          date_visite_technique: string
          id: string
          last_jalon_date_atteinte: string
          last_jalon_etape: string
          next_action_due_le: string
          next_action_text: string
          nom: string
          notes: string
          numero: string
          statut_opportunite: Database["public"]["Enums"]["opportunite_statut"]
          taille: Database["public"]["Enums"]["opportunite_taille"]
          typologie_future: string
        }[]
      }
      list_opportunites_closes: {
        Args: Record<PropertyKey, never>
        Returns: {
          charge_affaires_id: string
          client: string
          date_montage: string
          date_opportunite: string
          id: string
          nom: string
          numero: string
          statut_change_le: string
          statut_opportunite: Database["public"]["Enums"]["opportunite_statut"]
        }[]
      }
      logistique_etape_proposee_valide: {
        Args: { _e: Json }
        Returns: {
          a_partir_de: boolean | null
          acces: string | null
          affaire_id: string
          besoins_postes: NonNullable<Json>
          caces_autre_requis: string | null
          caces_requis: string[]
          calcul_regle: string | null
          commentaire_equipe: string | null
          contact_id: string | null
          contenu: string | null
          created_at: string
          created_by: string | null
          date_debut: string
          date_fin: string | null
          duree_minutes: number | null
          equipe: string | null
          heure_debut: string | null
          heure_fin: string | null
          horaire_libre: string | null
          id: string
          immatriculation_libre: string | null
          lieu_douteux: boolean | null
          lieu_id: string | null
          lieu_libre: string | null
          nb_chefs_equipe: number
          nb_personnes: number | null
          nb_vehicules: number | null
          note: string | null
          origine: Database["public"]["Enums"]["etape_logistique_origine"]
          outlook_event_id: string | null
          outlook_synced_at: string | null
          permis_requis: string[]
          photos_optionnelles: boolean
          proposition_id: string | null
          responsable: string | null
          sens: string | null
          source_email_id: string | null
          source_fichier: string | null
          source_jalonnement_id: string | null
          source_type: string | null
          statut: Database["public"]["Enums"]["etape_logistique_statut"]
          trajet_id: string | null
          type: Database["public"]["Enums"]["etape_logistique_type"]
          updated_at: string
          vehicule_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "affaire_etapes_logistiques"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      logistique_etapes_doublons: {
        Args: { _affaire_id: string; _etapes: Json }
        Returns: Json
      }
      logistique_valider_demande: {
        Args: {
          _affaire_id: string
          _email_id: string
          _etapes: Json
          _feedback?: Json
        }
        Returns: Json
      }
      logistique_valider_jalonnement: {
        Args: {
          _affaire_id: string
          _etapes: Json
          _jalonnement_id: string
          _rattacher?: string[]
          _termine?: boolean
        }
        Returns: Json
      }
      materiau_proposer: {
        Args: { _devis_materiau_id: string; _p?: Json }
        Returns: string
      }
      materiau_proposer_mcp: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      materiau_proposition_proches: { Args: { _id: string }; Returns: Json }
      materiau_proposition_refuser: {
        Args: { _id: string; _motif: string }
        Returns: undefined
      }
      materiau_proposition_valider: {
        Args: { _id: string; _p?: Json }
        Returns: string
      }
      materiau_saisie_desactiver: { Args: { _id: string }; Returns: undefined }
      materiaux_acces_rapides: { Args: { _devis_id: string }; Returns: Json }
      materiaux_document_chemin: { Args: { _id: string }; Returns: string }
      materiaux_document_doublon: {
        Args: {
          _empreinte: string
          _fournisseur_id?: string
          _fournisseur_libre?: string
          _numero?: string
        }
        Returns: Json
      }
      materiaux_document_peut_deposer: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      materiaux_document_rapprocher: {
        Args: { _fournisseur_id: string; _lignes: Json }
        Returns: Json
      }
      materiaux_document_soumettre: {
        Args: { _doc: Json; _lignes: Json }
        Returns: Json
      }
      materiaux_documents_lister: {
        Args: { _limit?: number; _offset?: number }
        Returns: Json
      }
      materiaux_epaisseurs_disponibles: {
        Args: { _ids: string[] }
        Returns: {
          epaisseur_mm: number
          epaisseurs: number[]
          format_texte: string
          id: string
          largeur_mm: number
          longueur_mm: number
          produit: string
          unite: string
        }[]
      }
      materiaux_epaisseurs_du_produit: {
        Args: { _materiau_id: string }
        Returns: number[]
      }
      materiaux_fournisseurs_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          date_tarif: string
          etat: string
          id: string
          lignes_actives: number
          nom: string
          prix_public: boolean
          slug: string
        }[]
      }
      materiaux_import_ajouter: {
        Args: { _import_id: string; _lignes: Json }
        Returns: number
      }
      materiaux_import_bilan: { Args: { _import_id: string }; Returns: Json }
      materiaux_import_preparer: {
        Args: { _fichier_nom: string; _fournisseur_slug: string; _hash: string }
        Returns: string
      }
      materiaux_import_valider: {
        Args: { _import_id: string }
        Returns: number
      }
      materiaux_mm_texte: { Args: { _n: number }; Returns: string }
      materiaux_norm: { Args: { t: string }; Returns: string }
      materiaux_propositions_lister: {
        Args: { _limit?: number; _offset?: number; _statut?: string }
        Returns: Json
      }
      materiaux_rechercher: {
        Args: {
          _epaisseur?: number
          _familles?: string[]
          _fournisseurs?: string[]
          _limit?: number
          _q: string
          _recent_seulement?: boolean
          _tri?: string
        }
        Returns: {
          cle_comparaison: string
          date_tarif: string
          epaisseur_mm: number
          famille: string
          format_texte: string
          fournisseur: string
          fournisseur_etat: string
          id: string
          largeur_mm: number
          longueur_mm: number
          moins_cher_du_groupe: boolean
          prix_achat_net: number
          prix_m2: number
          prix_ml: number
          prix_public: boolean
          produit: string
          ref: string
          remarque: string
          score: number
          unite: string
        }[]
      }
      materiaux_reprendre_hors_catalogue: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      materiaux_sans_prix_enregistrer: {
        Args: { _changements: Json; _date_tarif: string }
        Returns: Json
      }
      materiaux_sans_prix_lire: {
        Args: {
          _famille?: string
          _limit?: number
          _offset?: number
          _recherche?: string
        }
        Returns: Json
      }
      mcp_acces_compte_admis: { Args: { _user_id: string }; Returns: boolean }
      mcp_acces_personne_actif: {
        Args: { _cap: string; _user_id: string }
        Returns: boolean
      }
      mcp_acces_personne_definir: {
        Args: {
          _ecriture: boolean
          _lecture: boolean
          _motif?: string
          _user_id: string
        }
        Returns: Json
      }
      mcp_acces_personnes_pret: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      mcp_assert_legacy_oauth_write: {
        Args: { _fn: string }
        Returns: undefined
      }
      mcp_assert_write: { Args: { _tool: string }; Returns: string }
      mcp_atelier_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_atelier_lire: {
        Args: {
          _affaire?: string
          _date?: string
          _metier?: number
          _vue: string
        }
        Returns: Json
      }
      mcp_atelier_pret: { Args: Record<PropertyKey, never>; Returns: boolean }
      mcp_bon_de_commande_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_budget_client_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_carnet_apercu: {
        Args: { _arguments_hash: string; _p: Json }
        Returns: Json
      }
      mcp_carnet_assert: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      mcp_carnet_confirmer: {
        Args: { _arguments_hash: string; _confirmation_id: string; _p: Json }
        Returns: Json
      }
      mcp_carnet_int_appliquer: { Args: { _p: Json }; Returns: Json }
      mcp_chantier_suivi_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_charge_affaires_2_prete: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      mcp_charge_affaires_garde: {
        Args: { _cles: string[]; _p: Json; _tool: string }
        Returns: undefined
      }
      mcp_chef_projet_pret: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      mcp_client_enregistrer: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_client_etat: {
        Args: { _client_id: string; _verrou?: boolean }
        Returns: Json
      }
      mcp_compta_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_compta_lire: {
        Args: {
          _id?: string
          _limit?: number
          _offset?: number
          _recherche?: string
          _sous?: string
          _vue: string
        }
        Returns: Json
      }
      mcp_compta_pret: { Args: Record<PropertyKey, never>; Returns: boolean }
      mcp_demandes_empreinte: {
        Args: { _ids: string[]; _verrou?: boolean }
        Returns: string
      }
      mcp_devis_affaire_etat: {
        Args: { _affaire_id: string; _verrou?: boolean }
        Returns: Json
      }
      mcp_devis_finaliser_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_devis_marquer_envoye_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_dispatch_actif: { Args: Record<PropertyKey, never>; Returns: boolean }
      mcp_dispatch_write: {
        Args: {
          _affaire_id: string
          _etape_id: string
          _p: Json
          _tool: string
        }
        Returns: Json
      }
      mcp_document_affaire_ajouter: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_documents_affaire_classer: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_documents_etat: {
        Args: { _affaire_id: string; _ids: string[]; _verrou?: boolean }
        Returns: Json
      }
      mcp_execute_write_locked: {
        Args: {
          _arguments_hash: string
          _confirmation_id: string
          _diff?: Json
          _payload: Json
          _tool: string
        }
        Returns: Json
      }
      mcp_fabrication_apercu_assert: {
        Args: { _affaire: string }
        Returns: undefined
      }
      mcp_fabrication_fiche_rattacher: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_fabrication_liste_empreinte: {
        Args: { _affaire_id: string }
        Returns: string
      }
      mcp_fabrication_metier_rouvrir_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_fabrication_metiers_terminer_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_fabrication_ouvert: { Args: { _action: string }; Returns: boolean }
      mcp_fabrication_piece_modifier: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_fabrication_pieces_ajouter: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_fabrication_plan_rattacher: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_fabrication_signalement_traiter_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_facturation_demander_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_facturation_etat: {
        Args: { _affaire_id: string; _verrou?: boolean }
        Returns: Json
      }
      mcp_fiches_atelier_genres: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      mcp_fiches_atelier_pretes: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      mcp_heures_analyser: { Args: { _p: Json }; Returns: Json }
      mcp_heures_empreinte: { Args: { _lignes: Json }; Returns: string }
      mcp_heures_enregistrer_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_heures_equipe_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_heures_equipe_prete: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      mcp_heures_lire: {
        Args: {
          _affaire?: string
          _date?: string
          _recherche?: string
          _vue: string
        }
        Returns: Json
      }
      mcp_heures_moi_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_heures_pretes: { Args: Record<PropertyKey, never>; Returns: boolean }
      mcp_heures_suivi: {
        Args: { _date?: string; _vue: string }
        Returns: Json
      }
      mcp_mes_heures: { Args: { _au: string; _du: string }; Returns: Json }
      mcp_mon_acces_personne: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      mcp_note_de_frais_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_opportunite_raison_perte_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_opportunite_signer_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_outil_en_cours: { Args: { _tool: string }; Returns: boolean }
      mcp_preview_assert_affaire: {
        Args: { _cap: string; _id: string }
        Returns: undefined
      }
      mcp_rappel_commercial_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_rappel_empreinte: {
        Args: { _p: Json; _verrou?: boolean }
        Returns: string
      }
      mcp_repond_apercu: {
        Args: { _arguments_hash: string; _p: Json }
        Returns: Json
      }
      mcp_repond_assert: { Args: { _ecrire: boolean }; Returns: undefined }
      mcp_repond_confirmer: {
        Args: { _arguments_hash: string; _confirmation_id: string; _p: Json }
        Returns: Json
      }
      mcp_repond_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      mcp_safe_diff: { Args: { _diff: Json }; Returns: Json }
      mcp_signature_contexte: {
        Args: {
          _chef: string
          _code: string
          _dessinateur: string
          _prefix: number
        }
        Returns: Json
      }
      mcp_sous_traitant_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_stockage_etat: {
        Args: { _affaire_id: string; _verrou?: boolean }
        Returns: Json
      }
      mcp_stockage_periode_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_terrain_ouvert: { Args: { _tool: string }; Returns: boolean }
      mcp_travail_ia_decider_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_travail_ia_deposer_confirme: {
        Args: { _affaire_id: string; _p: Json }
        Returns: Json
      }
      mcp_visuels_apercu: {
        Args: { _affaire: string; _arguments_hash: string; _lignes: Json }
        Returns: Json
      }
      mcp_visuels_assert: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      mcp_visuels_confirmer: {
        Args: {
          _arguments_hash: string
          _confirmation_id: string
          _lignes: Json
        }
        Returns: Json
      }
      mcp_visuels_int_appliquer: {
        Args: { _affaire: string; _lignes: Json }
        Returns: Json
      }
      mcp_write_preview: {
        Args: {
          _affaire_id?: string
          _arguments_hash: string
          _diff?: Json
          _etape_id?: string
          _payload: Json
          _snapshot?: string
          _tool: string
        }
        Returns: Json
      }
      merge_clients: {
        Args: { source_id: string; target_id: string }
        Returns: Json
      }
      mes_affaires_chef: {
        Args: { _employe_id: string }
        Returns: {
          affaire: Database["public"]["Tables"]["affaires"]["Row"]
          mes_roles: string[]
        }[]
      }
      next_affaire_numero: { Args: { _prefix: number }; Returns: string }
      normalize_client_name: { Args: { p: string }; Returns: string }
      objet_journal_log: {
        Args: {
          p_actor_id: string
          p_etape_id: string
          p_event_type: Database["public"]["Enums"]["objet_journal_event_type"]
          p_metier_id: number
          p_objet_id: string
          p_payload: Json
        }
        Returns: undefined
      }
      objet_matches_user_metier: {
        Args: { _objet_id: string }
        Returns: boolean
      }
      opportunite_perte_raison_enregistrer: {
        Args: { _affaire_id: string; _detail?: string; _raison: string }
        Returns: Json
      }
      opportunites_perdues_lire: {
        Args: { _depuis?: string; _limit?: number; _offset?: number }
        Returns: Json
      }
      opportunites_planning_lire: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      permanence_a_regarder: { Args: Record<PropertyKey, never>; Returns: Json }
      permanence_bureau: { Args: { _affaire: string }; Returns: Json }
      permanence_connecteur_lire: {
        Args: { _affaires: string[] }
        Returns: Json
      }
      permanence_ecrire: {
        Args: { _geste: Json; _jeton: string }
        Returns: Json
      }
      permanence_int_jour: {
        Args: { _affaire: string; _employe: string; _quand: string }
        Returns: string
      }
      permanence_int_jours: {
        Args: { _affaire: string; _au: string; _du: string; _employe: string }
        Returns: {
          fin: string
          jour: string
          nuit: boolean
        }[]
      }
      permanence_int_noter: { Args: { _demande: string }; Returns: undefined }
      permanence_int_page: {
        Args: { _affaire: string; _compte: string; _employe: string }
        Returns: Json
      }
      permanence_int_pourquoi: { Args: { _p: string }; Returns: string }
      permanence_liste_ecrire: {
        Args: { _affaire: string; _points: Json; _revision: number }
        Returns: Json
      }
      permanence_listes_autres: { Args: { _affaire: string }; Returns: Json }
      permanence_repondre: {
        Args: { _depannage: string; _reponse: string }
        Returns: Json
      }
      permanence_signature: { Args: { _depannage: string }; Returns: string }
      permanence_srv_envoi: {
        Args: {
          _compte: string
          _controle: boolean
          _envoi: Json
          _fichiers: string[]
          _jeton: string
        }
        Returns: Json
      }
      permanence_srv_photo: {
        Args: {
          _compte: string
          _genre: string
          _id: string
          _jeton: string
          _n: number
        }
        Returns: Json
      }
      personnel_archiver: {
        Args: { _archiver: boolean; _ids: string[] }
        Returns: Json
      }
      personnel_import_appliquer: {
        Args: { _fichier_nom: string; _fichier_sha256: string; _lignes: Json }
        Returns: Json
      }
      pipeline_indicateurs: {
        Args: {
          _affaire_ids?: string[]
          _charge_affaires_id?: string
          _q?: string
        }
        Returns: Json
      }
      pipeline_regularisation: { Args: { _executer?: boolean }; Returns: Json }
      planning_atelier_chef_jour_definir: {
        Args: {
          _affaire: string
          _chef: boolean
          _debut: string
          _fin: string
          _personne: string
        }
        Returns: number
      }
      planning_atelier_ecriture_autorisee: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      planning_atelier_enregistrer: {
        Args: {
          _affaire: string
          _debut: string
          _fin: string
          _heures?: number
          _metier: number
        }
        Returns: Json
      }
      planning_atelier_personne_ajouter: {
        Args: {
          _affaire: string
          _badge?: string
          _jours: string[]
          _metier: number
          _origine: string
          _personne: string
        }
        Returns: number
      }
      planning_atelier_personne_retirer: {
        Args: {
          _affaire: string
          _debut: string
          _fin: string
          _metier: number
          _personne: string
        }
        Returns: number
      }
      planning_atelier_personnes_lire: {
        Args: { _debut: string; _fin: string }
        Returns: Json
      }
      planning_atelier_retirer: {
        Args: { _affaire: string; _metier?: number }
        Returns: Json
      }
      planning_int_affectations: {
        Args: { _au: string; _du: string; _employe?: string }
        Returns: {
          affaire_id: string
          atelier: boolean
          chef: boolean
          debut: string
          employe_id: string
          etape_id: string
          fin: string
          id: string
          jour: string
          lendemain: boolean
          metier_id: number
          type: string
        }[]
      }
      planning_int_moi: { Args: { _employe: string }; Returns: Json }
      planning_int_moi_page: { Args: { _employe: string }; Returns: Json }
      planning_int_rattacher: {
        Args: { _employe: string; _intervenant: string }
        Returns: number
      }
      planning_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      planning_public_desactiver: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      planning_public_etat: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      planning_public_lire: {
        Args: { _cle: string; _semaine: number }
        Returns: Json
      }
      planning_public_moi: { Args: { _jeton: string }; Returns: Json }
      planning_public_regenerer: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      planning_terrain_affecter: {
        Args: {
          _etape: string
          _jour: string
          _origine: string
          _personne: string
          _role: string
        }
        Returns: string
      }
      planning_terrain_ecran: {
        Args: { _debut: string; _fin: string }
        Returns: Json
      }
      planning_terrain_ecrire_autorise: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      planning_terrain_historique_compteurs:
        | { Args: Record<PropertyKey, never>; Returns: Json }
        | { Args: { _inclure_atelier: boolean }; Returns: Json }
      planning_terrain_historique_exporter: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      planning_terrain_historique_lire: {
        Args: { _apres?: Json; _limite?: number }
        Returns: Json
      }
      planning_terrain_import_semaine: {
        Args: { _blocs: Json; _fichier: string }
        Returns: Json
      }
      planning_terrain_importer: {
        Args: { _empreinte: string; _lignes: Json }
        Returns: Json
      }
      planning_terrain_lire_autorise: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      planning_terrain_references: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      planning_terrain_referent_definir: {
        Args: {
          _affaire: string
          _debut: string
          _fin: string
          _personne: string
          _referent: boolean
        }
        Returns: number
      }
      planning_terrain_semaine: {
        Args: { _debut: string; _fin: string }
        Returns: Json
      }
      preflight_delete_devis: { Args: { p_devis_id: string }; Returns: Json }
      preflight_import_devis: {
        Args: { _affaire_id?: string; _fichier_hash: string }
        Returns: Json
      }
      qualite_activer_employes: {
        Args: { _actif: boolean; _ids: string[] }
        Returns: number
      }
      qualite_appliquer_dispos: {
        Args: { _champs: string[]; _dispos: string }
        Returns: undefined
      }
      qualite_assert_admin: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      qualite_definir_ca: {
        Args: { _affaire: string; _ca: number }
        Returns: undefined
      }
      qualite_fusionner_clients: {
        Args: { _fusionner: string; _garder: string }
        Returns: Json
      }
      qualite_fusionner_employes: {
        Args: { _fusionner: string; _garder: string }
        Returns: Json
      }
      qualite_journal: {
        Args: { _a: Json; _avant: Json; _champ: string; _de: Json }
        Returns: Json
      }
      qualite_rattacher_demande: {
        Args: { _client: string; _email: string }
        Returns: undefined
      }
      qualite_refuser_homonyme: {
        Args: { _dispos: string; _employe: string }
        Returns: undefined
      }
      qualite_relier_dispos: {
        Args: { _dispos: string; _employe: string }
        Returns: undefined
      }
      rappel_commercial_creer: {
        Args: {
          _affaire_id?: string
          _client_id: string
          _echeance?: string
          _note?: string
          _objet: string
          _responsable_id?: string
          _type: string
        }
        Returns: Json
      }
      rappel_commercial_modifier: {
        Args: {
          _echeance?: string
          _id: string
          _note?: string
          _objet?: string
          _responsable_id?: string
        }
        Returns: Json
      }
      rappel_commercial_terminer: {
        Args: {
          _id: string
          _note?: string
          _resultat: string
          _satisfaction?: number
          _suite_echeance?: string
          _suite_objet?: string
        }
        Returns: Json
      }
      rappels_commerciaux_lire: {
        Args: {
          _client_id?: string
          _etat?: string
          _limit?: number
          _offset?: number
          _type?: string
        }
        Returns: Json
      }
      refresh_affaire_equipe_historique: {
        Args: { _affaire_id: string }
        Returns: undefined
      }
      refresh_user_quiz_stats: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      relances_a_faire: {
        Args: { p_charge_id?: string; p_date?: string; p_tous?: boolean }
        Returns: Json
      }
      relances_notifier_semaine: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      relances_perimetre_ok: {
        Args: { _affaire_id: string; _uid: string }
        Returns: boolean
      }
      replace_user_roles: {
        Args: {
          _roles: Database["public"]["Enums"]["app_role"][]
          _user_id: string
        }
        Returns: undefined
      }
      repond_conge_decider: {
        Args: { _accepter: boolean; _id: string; _mot?: string }
        Returns: Json
      }
      repond_conges_a_traiter: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      repond_etapes: { Args: { _etapes: string[] }; Returns: Json }
      repond_int_commence: {
        Args: { _debut: string; _premier: string }
        Returns: boolean
      }
      repond_int_compte: { Args: { _geste: string; _p: Json }; Returns: Json }
      repond_int_conge: {
        Args: {
          _au: string
          _cle: string
          _demi: string
          _du: string
          _employe: string
          _mot: string
          _type: string
        }
        Returns: string
      }
      repond_int_demandes: { Args: { _employe: string }; Returns: Json }
      repond_int_ecarts: { Args: { _employe: string }; Returns: Json }
      repond_int_etape: {
        Args: { _employe: string; _etape: string }
        Returns: Record<string, unknown>
      }
      repond_int_etat: {
        Args: { _actuelle: string; _donnee: string; _reponse: string }
        Returns: string
      }
      repond_int_geste: {
        Args: { _employe: string; _geste: string; _p: Json }
        Returns: Json
      }
      repond_int_jour: { Args: { _d: string }; Returns: string }
      repond_int_lignes: {
        Args: { _au: string; _du: string; _employe: string }
        Returns: {
          affaire_id: string
          atelier: boolean
          cle: string
          debut: string
          etape_id: string
          fin: string
          horaires: string
          jour: string
          lieu: string
          metier_id: number
          type: string
        }[]
      }
      repond_int_ouvrir: { Args: { _employe: string }; Returns: undefined }
      repond_int_page: { Args: { _employe: string }; Returns: Json }
      repond_int_peut_conge: { Args: { _employe: string }; Returns: boolean }
      repond_int_repondre: {
        Args: {
          _employe: string
          _etape: string
          _mot: string
          _reponse: string
        }
        Returns: undefined
      }
      repond_int_responsables: {
        Args: { _affaire: string; _sauf?: string }
        Returns: string[]
      }
      repond_int_retirer: {
        Args: { _employe: string; _id: string }
        Returns: undefined
      }
      repond_int_salarie: { Args: { _employe: string }; Returns: boolean }
      repond_int_sceau: {
        Args: { _employe: string; _ligne: Json }
        Returns: string
      }
      repond_int_tel: {
        Args: { _geste: string; _jeton: string; _p: Json }
        Returns: Json
      }
      repond_int_titre: { Args: { _type: string }; Returns: string }
      repond_int_vu: {
        Args: { _changements: Json; _cle: string; _employe: string }
        Returns: undefined
      }
      repond_moi_conge: {
        Args: {
          _au: string
          _cle: string
          _demi: string
          _du: string
          _mot: string
          _type: string
        }
        Returns: Json
      }
      repond_moi_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      repond_moi_repondre: {
        Args: { _etape: string; _mot?: string; _reponse: string }
        Returns: Json
      }
      repond_moi_retirer: { Args: { _id: string }; Returns: Json }
      repond_moi_vu: {
        Args: { _changements: Json; _cle?: string }
        Returns: Json
      }
      repond_pret: { Args: Record<PropertyKey, never>; Returns: boolean }
      repond_tel_conge: {
        Args: {
          _au: string
          _cle: string
          _demi: string
          _du: string
          _jeton: string
          _mot: string
          _type: string
        }
        Returns: Json
      }
      repond_tel_lire: { Args: { _jeton: string }; Returns: Json }
      repond_tel_repondre: {
        Args: {
          _etape: string
          _jeton: string
          _mot?: string
          _reponse: string
        }
        Returns: Json
      }
      repond_tel_retirer: {
        Args: { _id: string; _jeton: string }
        Returns: Json
      }
      repond_tel_vu: {
        Args: { _changements: Json; _cle?: string; _jeton: string }
        Returns: Json
      }
      resolve_notification_link: {
        Args: { _raw_link: string; _user_id: string }
        Returns: string
      }
      resolve_saisie_heures: {
        Args: {
          p_affaire_id: string
          p_date: string
          p_employe_id: string
          p_objet_id?: string
        }
        Returns: {
          autorisee: boolean
          details: Json
          niveau: number
          objet_id: string
          phase: string
          role_terrain: string
          source: string
        }[]
      }
      restore_inbox_item: { Args: { p_item_key: string }; Returns: undefined }
      rh_absence_planning: {
        Args: { _au: string; _du: string; _employe: string }
        Returns: Json
      }
      rh_absences_personnes: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      rh_accueil: { Args: Record<PropertyKey, never>; Returns: Json }
      rh_compte: { Args: Record<PropertyKey, never>; Returns: number }
      rh_contrat_ajuster: {
        Args: { _ajouter: string[]; _au: string; _du: string; _id: string }
        Returns: Json
      }
      rh_contrat_annuler: {
        Args: { _id: string; _motif: string }
        Returns: Json
      }
      rh_contrat_avenant: {
        Args: { _ajouter: string[]; _au: string; _du: string; _id: string }
        Returns: Json
      }
      rh_contrat_lire: { Args: { _id: string }; Returns: Json }
      rh_contrat_modifier: {
        Args: { _champs: Json; _id: string }
        Returns: Json
      }
      rh_contrat_note_signe: {
        Args: { _fichier?: string; _id: string; _le: string }
        Returns: Json
      }
      rh_contrat_rouvrir: { Args: { _id: string }; Returns: Json }
      rh_contrats_envoyer: {
        Args: { _ids: string[]; _mode: string }
        Returns: Json
      }
      rh_contrats_figer: { Args: { _ids: string[] }; Returns: Json }
      rh_contrats_lire: { Args: { _au: string; _du: string }; Returns: Json }
      rh_contrats_preparer: { Args: { _lignes: Json }; Returns: Json }
      rh_contrats_signer_employeur: {
        Args: { _ids: string[]; _signature: string }
        Returns: Json
      }
      rh_demande_chercher: { Args: { _recherche: string }; Returns: Json }
      rh_demande_refuser: {
        Args: { _id: string; _reponse: string }
        Returns: undefined
      }
      rh_demander: { Args: { _lignes: Json }; Returns: Json }
      rh_demandes_lire: { Args: { _du?: string }; Returns: Json }
      rh_dpae_noter: {
        Args: { _ids: string[]; _le: string; _ref?: string }
        Returns: Json
      }
      rh_ecarter: {
        Args: { _au: string; _du: string; _employe: string; _motif: string }
        Returns: undefined
      }
      rh_fiche_completer: {
        Args: { _champs: Json; _employe: string }
        Returns: Json
      }
      rh_fichiers_autorises: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      rh_heures_chantiers: { Args: { _mois: string }; Returns: Json }
      rh_int_absence: { Args: { _employe: string }; Returns: boolean }
      rh_int_absence_valide: {
        Args: { _employe: string; _valide: boolean }
        Returns: boolean
      }
      rh_int_adresse: {
        Args: {
          _e: Omit<
            Database["public"]["Tables"]["employes"]["Row"],
            Database["public"]["Tables"]["employes"]["ComputedFields"]
          >
        }
        Returns: string
      }
      rh_int_apres_signature: { Args: { _id: string }; Returns: undefined }
      rh_int_chantiers: { Args: { _ids: string[] }; Returns: Json }
      rh_int_chevauche: {
        Args: { _au: string; _du: string; _employe: string; _sauf: string[] }
        Returns: undefined
      }
      rh_int_compte: { Args: Record<PropertyKey, never>; Returns: boolean }
      rh_int_contrat: {
        Args: {
          _c: Omit<
            Database["public"]["Tables"]["rh_contrats"]["Row"],
            Database["public"]["Tables"]["rh_contrats"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      rh_int_couverture: {
        Args: { _employe: string; _jour: string }
        Returns: string
      }
      rh_int_dates: { Args: { _d: string }; Returns: string }
      rh_int_devis_heures: { Args: { _affaire: string }; Returns: number }
      rh_int_ecart: { Args: { _a: string; _b: string }; Returns: number }
      rh_int_ferie: { Args: { _d: string }; Returns: boolean }
      rh_int_garde: { Args: Record<PropertyKey, never>; Returns: undefined }
      rh_int_journees: {
        Args: { _au: string; _du: string }
        Returns: {
          affaire_id: string
          employe_id: string
          faites: number
          jour: string
          prevues: number
          validees: number
        }[]
      }
      rh_int_jours_an: {
        Args: { _an: number; _employe: string }
        Returns: number
      }
      rh_int_lien: {
        Args: { _jeton: string; _naissance: string }
        Returns: Record<string, unknown>
      }
      rh_int_manques: {
        Args: {
          _e: Omit<
            Database["public"]["Tables"]["employes"]["Row"],
            Database["public"]["Tables"]["employes"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      rh_int_nombre: { Args: { _n: number }; Returns: string }
      rh_int_noter: {
        Args: {
          _action: string
          _contrat: string
          _detail?: Json
          _employe: string
        }
        Returns: undefined
      }
      rh_int_numero: { Args: { _d: string }; Returns: string }
      rh_int_option: { Args: { _cle: string }; Returns: Json }
      rh_int_ouvres_apres: { Args: { _d: string; _n: number }; Returns: string }
      rh_int_personne: {
        Args: {
          _e: Omit<
            Database["public"]["Tables"]["employes"]["Row"],
            Database["public"]["Tables"]["employes"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      rh_int_peut_demander: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      rh_int_propositions: { Args: { _au: string; _du: string }; Returns: Json }
      rh_int_remplir: {
        Args: { _id: string }
        Returns: Record<string, unknown>
      }
      rh_int_sans_contrat: {
        Args: { _au: string; _du: string }
        Returns: {
          affaire_id: string
          dpae: boolean
          employe_id: string
          etat: string
          faites: number
          jour: string
          prevues: number
          statut: string
        }[]
      }
      rh_int_signataire: { Args: Record<PropertyKey, never>; Returns: boolean }
      rh_int_statut: {
        Args: {
          _c: Omit<
            Database["public"]["Tables"]["rh_contrats"]["Row"],
            Database["public"]["Tables"]["rh_contrats"]["ComputedFields"]
          >
        }
        Returns: string
      }
      rh_int_statut_personne: {
        Args: {
          _e: Omit<
            Database["public"]["Tables"]["employes"]["Row"],
            Database["public"]["Tables"]["employes"]["ComputedFields"]
          >
        }
        Returns: string
      }
      rh_int_valeurs: { Args: { _id: string }; Returns: Json }
      rh_modele_activer: { Args: { _id: string }; Returns: undefined }
      rh_modele_enregistrer: {
        Args: { _corps: string; _genre: string; _id: string; _nom: string }
        Returns: string
      }
      rh_module_version: { Args: Record<PropertyKey, never>; Returns: number }
      rh_option_definir: {
        Args: { _cle: string; _valeur: Json }
        Returns: undefined
      }
      rh_paie_lire: { Args: { _mois: string }; Returns: Json }
      rh_paie_noter: {
        Args: {
          _employes: string[]
          _etape: string
          _fait: boolean
          _mois: string
        }
        Returns: Json
      }
      rh_personnes: { Args: { _toutes?: boolean }; Returns: Json }
      rh_piece_noter: {
        Args: {
          _employe: string
          _expire: string
          _piece: string
          _recu: string
        }
        Returns: undefined
      }
      rh_reglages: { Args: Record<PropertyKey, never>; Returns: Json }
      rh_reprise: { Args: { _essai?: boolean; _lignes: Json }; Returns: Json }
      rh_sans_contrat: { Args: { _au: string; _du: string }; Returns: Json }
      run_staffing_divergence_audit: {
        Args: Record<PropertyKey, never>
        Returns: {
          run_id: string
          total_findings: number
        }[]
      }
      securite_accident_traiter: { Args: { _id: string }; Returns: Json }
      securite_accidents_ouverts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      securite_attendu: {
        Args: { _affaire: string; _genre: string; _oui: boolean }
        Returns: Json
      }
      securite_chantier: { Args: { _affaire: string }; Returns: Json }
      securite_controle_droit: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      securite_controle_enregistrer: {
        Args: { _cle: string; _id: string; _x: Json }
        Returns: Json
      }
      securite_controle_faire: {
        Args: {
          _chemin: string
          _cle: string
          _controle: string
          _fait_le: string
          _mime: string
          _par_qui: string
        }
        Returns: Json
      }
      securite_controle_retirer: { Args: { _id: string }; Returns: Json }
      securite_controles_lire: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      securite_int_actif: { Args: Record<PropertyKey, never>; Returns: boolean }
      securite_int_alerter: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      securite_int_atelier: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      securite_int_chef: {
        Args: { _affaire: string; _au: string; _du: string; _employe: string }
        Returns: boolean
      }
      securite_int_comme: { Args: { _compte: string }; Returns: undefined }
      securite_int_controles: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      securite_int_etape_droit: { Args: { _affaire: string }; Returns: boolean }
      securite_int_exiger: { Args: { _oui: boolean }; Returns: undefined }
      securite_int_jours: { Args: { _employe: string }; Returns: Json }
      securite_int_ligne: {
        Args: {
          _compte: string
          _employe: string
          p: Omit<
            Database["public"]["Tables"]["securite_permis"]["Row"],
            Database["public"]["Tables"]["securite_permis"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      securite_int_marquer_droit: {
        Args: { _affaire: string }
        Returns: boolean
      }
      securite_int_permis_droit: {
        Args: {
          _affaire: string
          _compte: string
          _employe: string
          _jour: string
        }
        Returns: boolean
      }
      securite_int_permis_voir: {
        Args: { _affaire: string; _compte: string; _employe: string }
        Returns: boolean
      }
      securite_int_phrase: {
        Args: {
          a: Omit<
            Database["public"]["Tables"]["securite_accidents"]["Row"],
            Database["public"]["Tables"]["securite_accidents"]["ComputedFields"]
          >
        }
        Returns: string
      }
      securite_int_prenom: {
        Args: { _compte: string; _employe: string }
        Returns: string
      }
      securite_int_pret: { Args: Record<PropertyKey, never>; Returns: boolean }
      securite_int_qui: {
        Args: { _jeton: string }
        Returns: Record<string, unknown>
      }
      securite_int_reglage: {
        Args: { _cle: string; _vide: Json }
        Returns: Json
      }
      securite_int_regler: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      securite_int_role: { Args: { _roles: string[] }; Returns: boolean }
      securite_int_sans_sante: {
        Args: { _textes: string[] }
        Returns: undefined
      }
      securite_int_signaler: {
        Args: {
          _affaire: string
          _cle: string
          _compte: string
          _employe: string
          _le: string
          _lieu: string
          _poste: string
        }
        Returns: Json
      }
      securite_int_signature: { Args: { _s: string }; Returns: boolean }
      securite_int_urgence: { Args: { _employe: string }; Returns: Json }
      securite_int_version: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["securite_permis"]["Row"],
            Database["public"]["Tables"]["securite_permis"]["ComputedFields"]
          >
        }
        Returns: string
      }
      securite_int_voit_affaire: {
        Args: { _affaire: string }
        Returns: boolean
      }
      securite_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      securite_permis_enregistrer: {
        Args: {
          _affaire: string
          _cle: string
          _id: string
          _jeton: string
          _x: Json
        }
        Returns: Json
      }
      securite_permis_lire: {
        Args: { _affaire: string; _jeton: string }
        Returns: Json
      }
      securite_permis_retirer: {
        Args: { _id: string; _jeton: string }
        Returns: Json
      }
      securite_permis_ronde: {
        Args: { _heure: string; _id: string; _jeton: string; _par: string }
        Returns: Json
      }
      securite_permis_signer: {
        Args: {
          _autorise: string
          _fait: string
          _id: string
          _jeton: string
          _version: string
        }
        Returns: Json
      }
      securite_permis_un: {
        Args: { _id: string; _jeton: string }
        Returns: Json
      }
      securite_public_signaler: {
        Args: {
          _affaire: string
          _cle: string
          _jeton: string
          _le: string
          _lieu: string
        }
        Returns: Json
      }
      securite_public_urgence: { Args: { _jeton: string }; Returns: Json }
      securite_reglages_ecrire: {
        Args: { _cle: string; _valeur: Json }
        Returns: Json
      }
      securite_reglages_lire: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      securite_signaler: {
        Args: { _affaire: string; _cle: string; _le: string; _lieu: string }
        Returns: Json
      }
      securite_srv_controle_fichier: {
        Args: { _compte: string; _fait: string }
        Returns: Json
      }
      securite_srv_ecran: { Args: { _empreinte: string }; Returns: Json }
      securite_srv_ecran_signaler: {
        Args: { _cle: string; _empreinte: string; _le: string }
        Returns: Json
      }
      securite_srv_permis_droit: {
        Args: { _compte: string; _id: string; _jeton: string }
        Returns: Json
      }
      securite_srv_permis_ranger: {
        Args: {
          _chemin: string
          _compte: string
          _id: string
          _jeton: string
          _ronde: boolean
          _taille: number
        }
        Returns: Json
      }
      securite_urgence: { Args: Record<PropertyKey, never>; Returns: Json }
      set_contrat_pdf_url: {
        Args: { p_contrat_id: string; p_url: string; p_version: number }
        Returns: undefined
      }
      set_vehicule_chauffeurs_autorises: {
        Args: { _employe_ids: string[]; _vehicule_id: string }
        Returns: undefined
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      sign_opportunite:
        | {
            Args: { _affaire_id: string }
            Returns: {
              affaire_id: string
              ancien_numero: string
              nouveau_numero: string
              signed_at: string
            }[]
          }
        | { Args: { _affaire_id: string; _new_code: string }; Returns: string }
        | {
            Args: {
              _affaire_id: string
              _chef_projet_id: string
              _dessinateur_id: string
              _new_code: string
            }
            Returns: string
          }
      signer_contrat_employe: {
        Args: {
          p_client_ip?: string
          p_contrat_id: string
          p_pdf_hash_sha256: string
          p_pdf_v2_url: string
          p_signature_image_url: string
          p_user_agent?: string
        }
        Returns: string
      }
      signer_contrat_employeur: {
        Args: {
          p_client_ip?: string
          p_contrat_id: string
          p_pdf_hash_sha256: string
          p_pdf_v3_url: string
          p_signature_image_url: string
          p_user_agent?: string
        }
        Returns: string
      }
      siret_luhn_ok: { Args: { _num: string }; Returns: boolean }
      societe_documents_lire: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      societe_envoyer: { Args: { _cle: string; _x: Json }; Returns: Json }
      societe_garantie_rendue: {
        Args: { _id: string; _le?: string }
        Returns: Json
      }
      societe_garantie_retirer: { Args: { _id: string }; Returns: Json }
      societe_garanties_lire: { Args: { _affaire?: string }; Returns: Json }
      societe_int_alerter: { Args: Record<PropertyKey, never>; Returns: number }
      societe_int_argent: { Args: Record<PropertyKey, never>; Returns: boolean }
      societe_int_chantier: { Args: { _affaire: string }; Returns: string }
      societe_int_chef: { Args: { _affaire: string }; Returns: boolean }
      societe_int_chef_quelque_part: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      societe_int_comme: { Args: { _compte: string }; Returns: undefined }
      societe_int_compte: { Args: Record<PropertyKey, never>; Returns: boolean }
      societe_int_date: { Args: { _t: string }; Returns: string }
      societe_int_depose: { Args: Record<PropertyKey, never>; Returns: boolean }
      societe_int_etat: { Args: { _fin: string }; Returns: string }
      societe_int_exiger: {
        Args: { _connecteur?: boolean; _ok: boolean }
        Returns: undefined
      }
      societe_int_genre: { Args: { _g: string }; Returns: string }
      societe_int_interdit: {
        Args: { _genre?: string; _texte: string }
        Returns: string
      }
      societe_int_mod97: { Args: { _s: string }; Returns: boolean }
      societe_int_papiers: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      societe_int_personne: { Args: { _uid: string }; Returns: Json }
      societe_int_prevenir: {
        Args: {
          _lien: string
          _message: string
          _qui: string[]
          _titre: string
        }
        Returns: undefined
      }
      societe_int_propre: { Args: { _t: string }; Returns: string }
      societe_int_refuser: { Args: { _textes: string[] }; Returns: undefined }
      societe_int_sans_montant: { Args: { _t: string }; Returns: string }
      societe_int_sante: { Args: { _texte: string }; Returns: boolean }
      societe_int_version: {
        Args: {
          _v: Omit<
            Database["public"]["Tables"]["societe_versions"]["Row"],
            Database["public"]["Tables"]["societe_versions"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      societe_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      societe_moi: { Args: Record<PropertyKey, never>; Returns: Json }
      societe_papier_modifier: {
        Args: { _id: string; _x: Json }
        Returns: Json
      }
      societe_papier_retirer: { Args: { _id: string }; Returns: Json }
      societe_photo_retirer: { Args: { _id: string }; Returns: Json }
      societe_photos_chantier: { Args: { _affaire: string }; Returns: Json }
      societe_sinistre_declarer: {
        Args: { _cle: string; _x: Json }
        Returns: Json
      }
      societe_sinistre_reprendre: {
        Args: { _envois: string[]; _sinistre: string }
        Returns: Json
      }
      societe_sinistre_retirer: { Args: { _id: string }; Returns: Json }
      societe_sinistres_lire: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      societe_srv_deposer: {
        Args: {
          _compte: string
          _controle: boolean
          _fichier: Json
          _quoi: string
          _x: Json
        }
        Returns: Json
      }
      societe_srv_fichier: {
        Args: { _compte: string; _genre: string; _id: string }
        Returns: Json
      }
      soft_delete_affaire_document: {
        Args: { _id: string }
        Returns: undefined
      }
      soft_delete_objet_photo: { Args: { _id: string }; Returns: undefined }
      solidite_releve_etat: { Args: Record<PropertyKey, never>; Returns: Json }
      solidite_releve_finir: {
        Args: { _cle: string; _reussi?: boolean }
        Returns: undefined
      }
      solidite_releve_prendre: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      staffer_mobile_create_mission: {
        Args: {
          _chantier_id: string
          _date_debut: string
          _date_fin: string
          _employee_id: string
          _metier_id: number
          _slot: string
        }
        Returns: Json
      }
      staffing_par_pole_consolide: {
        Args: {
          p_filtres_chantier_ids?: string[]
          p_filtres_metier_ids?: number[]
          p_filtres_statut?: string[]
          p_inclure_opportunites?: boolean
          p_periode_debut: string
          p_periode_fin: string
        }
        Returns: {
          chantier_id: string
          chantier_nom: string
          chantier_numero: string
          chantier_statut: string
          chantier_typologie: string
          metier_couleur: string
          metier_id: number
          metier_libelle: string
          metier_ordre: number
          nb_personnes: number
          total_demi_jours: number
          total_heures: number
        }[]
      }
      staffing_par_pole_jours: {
        Args: {
          p_filtres_metier_ids?: number[]
          p_filtres_statut?: string[]
          p_inclure_opportunites?: boolean
          p_periode_debut: string
          p_periode_fin: string
        }
        Returns: {
          date_jour: string
          metier_couleur: string
          metier_id: number
          metier_libelle: string
          metier_ordre: number
          nb_personnes: number
          personnes: Json
        }[]
      }
      stockage_periode_annuler: {
        Args: { _id: string; _motif: string }
        Returns: Json
      }
      stockage_periode_enregistrer: {
        Args: {
          _affaire_id: string
          _debut: string
          _devis_id?: string
          _emplacement?: string
          _fin: string
          _note?: string
          _periodicite?: string
          _surface_m2?: number
        }
        Returns: Json
      }
      stockages_suivi_lire: { Args: Record<PropertyKey, never>; Returns: Json }
      submit_quiz_answer: {
        Args: { p_answer_index: number; p_quiz_id: string }
        Returns: Json
      }
      suivi_contenu_refus: { Args: { _j: Json }; Returns: string }
      suivi_ecarts_lire: {
        Args: Record<PropertyKey, never>
        Returns: {
          affaire_id: string
          client: string
          devis_id: string
          devis_numero: string
          ecart: string
          montant_ht: number
          nom: string
          numero: string
        }[]
      }
      suivi_jeton_admis: { Args: Record<PropertyKey, never>; Returns: boolean }
      sync_equipes_from_plan:
        | { Args: { p_plan_id: string; p_user_id?: string }; Returns: Json }
        | {
            Args: { p_plan_id: string; p_strategy?: string; p_user_id?: string }
            Returns: Json
          }
      terminer_etape: {
        Args: { _commentaire?: string; _etape_id: string }
        Returns: Json
      }
      travail_ia_decider: {
        Args: { _decision: string; _motif: string; _travail: string }
        Returns: Json
      }
      travail_ia_deposer: {
        Args: {
          _actions: Json
          _affaire: string
          _agent: string
          _contenu: Json
          _resume: string
          _tache: string
          _titre: string
        }
        Returns: Json
      }
      travail_ia_depot_etat: {
        Args: { _agent: string; _tache: string }
        Returns: Json
      }
      update_objet_statut_chef: {
        Args: {
          _commentaire?: string
          _objet_id: string
          _statut: Database["public"]["Enums"]["objet_fab_statut_chef"]
        }
        Returns: undefined
      }
      upsert_feuille_route_ligne: {
        Args: { _affaire_id: string; _date: string; _patch: Json }
        Returns: {
          adresse_override: string | null
          affaire_id: string
          commentaires: string | null
          created_at: string
          created_by: string | null
          date: string
          horaire_rdv: string | null
          id: string
          type_operation: string | null
          updated_at: string
          vehicules_ids: string[]
        }
        SetofOptions: {
          from: "*"
          to: "feuille_route_lignes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      upsert_intermittent: {
        Args: {
          _adresse: string
          _cp: string
          _date_naissance: string
          _email: string
          _forfait: boolean
          _nom_complet: string
          _poste: string
          _statut: string
          _taux_brut: number
          _taux_charge: number
          _ville: string
        }
        Returns: string
      }
      user_can_write_affaire: {
        Args: { _affaire_id: string; _cap: string }
        Returns: boolean
      }
      user_cap_scope: { Args: { _cap: string }; Returns: string }
      user_has_affaire_access: {
        Args: { _affaire_id: string }
        Returns: boolean
      }
      user_has_cap: { Args: { _cap: string }; Returns: boolean }
      user_has_capability: {
        Args: { _cap_key: string; _user_id: string }
        Returns: boolean
      }
      user_is_mentioned_on_affaire: {
        Args: { _affaire_id: string }
        Returns: boolean
      }
      user_is_on_fab_objet: { Args: { _objet_id: string }; Returns: boolean }
      valider_etape: {
        Args: { _commentaire?: string; _etape_id: string }
        Returns: Json
      }
      visuels_apercu_ecran: { Args: { _piece?: string }; Returns: Json }
      visuels_controle: {
        Args: {
          _controle: Json
          _document: string
          _vignette?: string
          _visuel: string
        }
        Returns: Json
      }
      visuels_ecran: {
        Args: { _empreinte: string; _metier: number; _piece?: string }
        Returns: Json
      }
      visuels_ecran_fichier: {
        Args: { _empreinte: string; _metier: number; _visuel: string }
        Returns: Json
      }
      visuels_ecran_imprimer: {
        Args: {
          _a: number
          _de: number
          _empreinte: string
          _fichier: string
          _metier: number
          _operation: string
          _prenom: string
          _visuel: string
        }
        Returns: Json
      }
      visuels_enregistrer: {
        Args: { _affaire: string; _lignes: Json }
        Returns: Json
      }
      visuels_etat: {
        Args: {
          _cible: string
          _imprimes?: number
          _mot?: string
          _version: number
          _visuel: string
        }
        Returns: Json
      }
      visuels_historique_lire: { Args: { _affaire: string }; Returns: Json }
      visuels_int_cible: {
        Args: { _version: number; _visuel: string }
        Returns: {
          a_verifier: boolean
          affaire_id: string
          alerte: string | null
          attendu_le: string | null
          controle: Json | null
          cree_le: string
          cree_par: string
          document_id: string | null
          etat: string
          exemplaires: number
          finition: string
          hauteur_mm: number | null
          id: string
          imprimes: number
          imprimeur: string
          imprimeur_nom: string
          jalons: NonNullable<Json>
          largeur_mm: number | null
          les: Json | null
          lien_demande: string | null
          maj_le: string
          maj_par: string
          matiere: string
          mot: string
          nom: string
          operations: string[]
          piece_id: string | null
          promis_le: string | null
          retire_le: string | null
          retire_par: string | null
          version: number
          vignette: string | null
        }
        SetofOptions: {
          from: "*"
          to: "visuels"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      visuels_int_droit: { Args: { _affaire: string }; Returns: undefined }
      visuels_int_ecran: { Args: { _piece: string }; Returns: Json }
      visuels_int_ecrire: {
        Args: { _affaire: string; _lignes: Json; _par: string }
        Returns: Json
      }
      visuels_int_etat: {
        Args: {
          _cible: string
          _imprimes: number
          _mot: string
          _par: string
          _visuel: string
        }
        Returns: undefined
      }
      visuels_int_impression: {
        Args: { _empreinte: string; _metier: number; _piece?: string }
        Returns: {
          cree_le: string
          derniere_activite: string
          empreinte: string
          expire_le: string
          id: string
          lien_id: string | null
          navigateur: string | null
          poste_id: string
          revoque_le: string | null
        }
        SetofOptions: {
          from: "*"
          to: "fabrication_ecran_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      visuels_int_les: {
        Args: { _les: Json; _par: string; _visuel: string }
        Returns: undefined
      }
      visuels_int_ligne: {
        Args: {
          _v: Omit<
            Database["public"]["Tables"]["visuels"]["Row"],
            Database["public"]["Tables"]["visuels"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      visuels_int_noter: {
        Args: { _detail?: Json; _geste: string; _par: string; _visuel: string }
        Returns: undefined
      }
      visuels_int_prenom: { Args: { _compte: string }; Returns: string }
      visuels_int_relier: {
        Args: { _document: string; _par: string; _visuel: string }
        Returns: undefined
      }
      visuels_int_retour: {
        Args: { _conflit: boolean; _visuel: string }
        Returns: Json
      }
      visuels_les: {
        Args: { _les: Json; _version: number; _visuel: string }
        Returns: Json
      }
      visuels_lien: {
        Args: { _demande: string; _visuel: string }
        Returns: Json
      }
      visuels_lire: { Args: { _affaire: string }; Returns: Json }
      visuels_manquants: { Args: { _jours?: number }; Returns: Json }
      visuels_pret: { Args: Record<PropertyKey, never>; Returns: boolean }
      visuels_relier: {
        Args: { _document: string; _version: number; _visuel: string }
        Returns: Json
      }
      visuels_retirer: {
        Args: { _version: number; _visuel: string }
        Returns: Json
      }
      voit_montants_clients: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
    }
    Enums: {
      absence_type: "conges" | "formation" | "arret_maladie" | "rtt" | "autre"
      adresse_favorite_type: "entrepot" | "client" | "fournisseur" | "autre"
      affaire_phase: "opportunite" | "signe"
      affaire_statut: "prospect" | "en_cours" | "termine" | "annule"
      app_role:
        | "admin"
        | "chef_chantier"
        | "employe"
        | "chef_metier_scoped"
        | "rh"
        | "commercial"
        | "bureau_etude"
        | "atelier_chef"
        | "atelier_metier"
        | "logistique"
        | "poseur"
        | "chef_pose"
        | "ecran_atelier"
        | "comptable"
      autorisation_vehicule_type:
        | "PERMIS_B"
        | "PERMIS_C"
        | "PERMIS_CE"
        | "PERMIS_D"
        | "CACES_R489"
        | "CACES_R486"
        | "CACES_R484"
      besoin_statut: "a_commander" | "commande" | "recu" | "annule"
      candidature_statut:
        | "nouvelle"
        | "a_rencontrer"
        | "entretien"
        | "embauche"
        | "rejetee"
      categorie_permis: "B" | "C" | "CE" | "D"
      competence_niveau: "secondaire" | "depannage" | "bloque"
      confirmation_status:
        | "non_requise"
        | "en_attente"
        | "confirmee"
        | "refusee"
      contrat_intermittent_statut:
        | "a_signer_employe"
        | "a_signer_employeur"
        | "signe"
        | "archive"
        | "annule"
      contrat_type: "CDI" | "Interim" | "CDD" | "Independant"
      demi_journee_type: "AM" | "PM" | "JOURNEE"
      devis_ligne_type:
        | "zone"
        | "objet"
        | "commentaire"
        | "chapitre_suivi"
        | "chapitre_pose"
        | "chapitre_depose"
        | "option"
      devis_redaction_statut:
        | "brouillon"
        | "a_valider"
        | "valide"
        | "transfere"
        | "signe"
        | "refuse"
        | "remplace"
      devis_statut:
        | "brouillon"
        | "signe"
        | "facture"
        | "en_cours"
        | "termine"
        | "cloture"
      email_categorie:
        | "candidature"
        | "opportunite"
        | "pub"
        | "autre"
        | "logistique"
        | "fournisseur_suivi"
      email_statut: "pending_review" | "validated" | "dismissed"
      etape_logistique_origine: "jalonnement" | "retroplanning" | "manuel"
      etape_logistique_statut: "propose" | "valide" | "fait" | "annule"
      etape_logistique_type:
        | "appro"
        | "emballage"
        | "chargement"
        | "livraison"
        | "tracage"
        | "montage"
        | "finitions"
        | "permanence"
        | "demontage"
        | "dechargement"
        | "rotation"
      fabrication_etape_statut:
        | "a_faire"
        | "en_cours"
        | "termine"
        | "non_applicable"
        | "en_attente_validation"
      fabrication_etape_type:
        | "be"
        | "usinage"
        | "respo_fab"
        | "finition"
        | "manutention"
      fabrication_finition_type: "peinture" | "tapisserie" | "autre" | "aucune"
      feedback_priorite: "basse" | "moyenne" | "haute" | "critique"
      feedback_statut: "nouveau" | "en_cours" | "resolu" | "ferme" | "rejete"
      feedback_type: "bug" | "idee" | "amelioration" | "question"
      heures_statut: "brouillon" | "soumis" | "valide" | "rejete"
      lieu_type: "atelier" | "stockage"
      mission_event_type:
        | "arrivee"
        | "depart"
        | "probleme"
        | "photo"
        | "message"
      note_frais_statut: "en_attente" | "validee" | "rejetee" | "remboursee"
      notification_type:
        | "assignation_creee"
        | "assignation_modifiee"
        | "assignation_supprimee"
        | "heures_soumises"
        | "heures_validees"
        | "heures_rejetees"
        | "absence_demandee"
        | "absence_validee"
        | "conflit_staffing"
        | "depassement_budget"
        | "mention"
        | "fabrication_pret_livraison"
        | "fabrication_assignation"
        | "affaire_signee"
        | "staffing_publie"
        | "system"
        | "mission_probleme"
        | "relances_semaine"
      objet_fab_statut_chef: "a_faire" | "en_cours" | "bloque" | "fini"
      objet_journal_event_type:
        | "journal_started"
        | "etape_validee"
        | "etape_invalidee"
        | "etape_statut_change"
        | "personne_assignee"
        | "personne_retiree"
        | "presence_modifiee"
        | "photo_uploaded"
        | "photo_supprimee"
        | "commentaire"
        | "commentaire_supprime"
        | "identite_modifiee"
        | "plan_republie"
        | "plan_publie"
      opp_action_type:
        | "email_envoye"
        | "email_recu"
        | "rdv_planifie"
        | "rdv_realise"
        | "relance_tel"
        | "relance_email"
        | "note_interne"
        | "devis_envoye"
        | "echantillon_presente"
        | "autre"
        | "relance_autre"
      opp_jalon_etape:
        | "qualification"
        | "devis_envoye"
        | "negociation"
        | "signature"
      opportunite_statut:
        | "a_faire"
        | "envoye"
        | "a_l_etude"
        | "presque_gagne"
        | "gagne"
        | "perdu"
        | "termine"
      opportunite_taille:
        | "tres_petit"
        | "petit"
        | "moyen"
        | "gros"
        | "tres_gros"
      permis_type: "B" | "C" | "CE"
      projet_role:
        | "charge_affaires"
        | "concepteur"
        | "responsable_projet"
        | "chef_constructeur"
        | "chef_finition"
        | "chef_montage"
        | "chef_demontage"
      referent_niveau: "principal" | "secondaire"
      signataire_role: "employe" | "employeur"
      sous_traitant_type: "transport" | "manutention" | "fabrication" | "autre"
      statut_contrat_type:
        | "CDI"
        | "CDDU intermittent"
        | "CDD chantier"
        | "Intérim"
        | "Apprenti"
        | "Intermittent"
        | "Auto-entrepreneur"
      swap_status:
        | "proposee"
        | "acceptee_collegue"
        | "refusee_collegue"
        | "validee_chef"
        | "rejetee_chef"
        | "appliquee"
        | "annulee"
      swap_type: "delegation" | "echange"
      trajet_categorie:
        | "pose"
        | "depose"
        | "livraison_fourniture"
        | "recuperation_materiel"
        | "autre"
      trajet_statut_soustraitance:
        | "non"
        | "a_sous_traiter"
        | "devis_envoye"
        | "confirme"
      user_status: "invite" | "actif" | "desactive"
      vehicule_proprietaire: "interne" | "location" | "sous_traitance"
      vehicule_type: "VL" | "M3_20" | "poids_lourd"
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
      absence_type: ["conges", "formation", "arret_maladie", "rtt", "autre"],
      adresse_favorite_type: ["entrepot", "client", "fournisseur", "autre"],
      affaire_phase: ["opportunite", "signe"],
      affaire_statut: ["prospect", "en_cours", "termine", "annule"],
      app_role: [
        "admin",
        "chef_chantier",
        "employe",
        "chef_metier_scoped",
        "rh",
        "commercial",
        "bureau_etude",
        "atelier_chef",
        "atelier_metier",
        "logistique",
        "poseur",
        "chef_pose",
        "ecran_atelier",
        "comptable",
      ],
      autorisation_vehicule_type: [
        "PERMIS_B",
        "PERMIS_C",
        "PERMIS_CE",
        "PERMIS_D",
        "CACES_R489",
        "CACES_R486",
        "CACES_R484",
      ],
      besoin_statut: ["a_commander", "commande", "recu", "annule"],
      candidature_statut: [
        "nouvelle",
        "a_rencontrer",
        "entretien",
        "embauche",
        "rejetee",
      ],
      categorie_permis: ["B", "C", "CE", "D"],
      competence_niveau: ["secondaire", "depannage", "bloque"],
      confirmation_status: [
        "non_requise",
        "en_attente",
        "confirmee",
        "refusee",
      ],
      contrat_intermittent_statut: [
        "a_signer_employe",
        "a_signer_employeur",
        "signe",
        "archive",
        "annule",
      ],
      contrat_type: ["CDI", "Interim", "CDD", "Independant"],
      demi_journee_type: ["AM", "PM", "JOURNEE"],
      devis_ligne_type: [
        "zone",
        "objet",
        "commentaire",
        "chapitre_suivi",
        "chapitre_pose",
        "chapitre_depose",
        "option",
      ],
      devis_redaction_statut: [
        "brouillon",
        "a_valider",
        "valide",
        "transfere",
        "signe",
        "refuse",
        "remplace",
      ],
      devis_statut: [
        "brouillon",
        "signe",
        "facture",
        "en_cours",
        "termine",
        "cloture",
      ],
      email_categorie: [
        "candidature",
        "opportunite",
        "pub",
        "autre",
        "logistique",
        "fournisseur_suivi",
      ],
      email_statut: ["pending_review", "validated", "dismissed"],
      etape_logistique_origine: ["jalonnement", "retroplanning", "manuel"],
      etape_logistique_statut: ["propose", "valide", "fait", "annule"],
      etape_logistique_type: [
        "appro",
        "emballage",
        "chargement",
        "livraison",
        "tracage",
        "montage",
        "finitions",
        "permanence",
        "demontage",
        "dechargement",
        "rotation",
      ],
      fabrication_etape_statut: [
        "a_faire",
        "en_cours",
        "termine",
        "non_applicable",
        "en_attente_validation",
      ],
      fabrication_etape_type: [
        "be",
        "usinage",
        "respo_fab",
        "finition",
        "manutention",
      ],
      fabrication_finition_type: ["peinture", "tapisserie", "autre", "aucune"],
      feedback_priorite: ["basse", "moyenne", "haute", "critique"],
      feedback_statut: ["nouveau", "en_cours", "resolu", "ferme", "rejete"],
      feedback_type: ["bug", "idee", "amelioration", "question"],
      heures_statut: ["brouillon", "soumis", "valide", "rejete"],
      lieu_type: ["atelier", "stockage"],
      mission_event_type: ["arrivee", "depart", "probleme", "photo", "message"],
      note_frais_statut: ["en_attente", "validee", "rejetee", "remboursee"],
      notification_type: [
        "assignation_creee",
        "assignation_modifiee",
        "assignation_supprimee",
        "heures_soumises",
        "heures_validees",
        "heures_rejetees",
        "absence_demandee",
        "absence_validee",
        "conflit_staffing",
        "depassement_budget",
        "mention",
        "fabrication_pret_livraison",
        "fabrication_assignation",
        "affaire_signee",
        "staffing_publie",
        "system",
        "mission_probleme",
        "relances_semaine",
      ],
      objet_fab_statut_chef: ["a_faire", "en_cours", "bloque", "fini"],
      objet_journal_event_type: [
        "journal_started",
        "etape_validee",
        "etape_invalidee",
        "etape_statut_change",
        "personne_assignee",
        "personne_retiree",
        "presence_modifiee",
        "photo_uploaded",
        "photo_supprimee",
        "commentaire",
        "commentaire_supprime",
        "identite_modifiee",
        "plan_republie",
        "plan_publie",
      ],
      opp_action_type: [
        "email_envoye",
        "email_recu",
        "rdv_planifie",
        "rdv_realise",
        "relance_tel",
        "relance_email",
        "note_interne",
        "devis_envoye",
        "echantillon_presente",
        "autre",
        "relance_autre",
      ],
      opp_jalon_etape: [
        "qualification",
        "devis_envoye",
        "negociation",
        "signature",
      ],
      opportunite_statut: [
        "a_faire",
        "envoye",
        "a_l_etude",
        "presque_gagne",
        "gagne",
        "perdu",
        "termine",
      ],
      opportunite_taille: ["tres_petit", "petit", "moyen", "gros", "tres_gros"],
      permis_type: ["B", "C", "CE"],
      projet_role: [
        "charge_affaires",
        "concepteur",
        "responsable_projet",
        "chef_constructeur",
        "chef_finition",
        "chef_montage",
        "chef_demontage",
      ],
      referent_niveau: ["principal", "secondaire"],
      signataire_role: ["employe", "employeur"],
      sous_traitant_type: ["transport", "manutention", "fabrication", "autre"],
      statut_contrat_type: [
        "CDI",
        "CDDU intermittent",
        "CDD chantier",
        "Intérim",
        "Apprenti",
        "Intermittent",
        "Auto-entrepreneur",
      ],
      swap_status: [
        "proposee",
        "acceptee_collegue",
        "refusee_collegue",
        "validee_chef",
        "rejetee_chef",
        "appliquee",
        "annulee",
      ],
      swap_type: ["delegation", "echange"],
      trajet_categorie: [
        "pose",
        "depose",
        "livraison_fourniture",
        "recuperation_materiel",
        "autre",
      ],
      trajet_statut_soustraitance: [
        "non",
        "a_sous_traiter",
        "devis_envoye",
        "confirme",
      ],
      user_status: ["invite", "actif", "desactive"],
      vehicule_proprietaire: ["interne", "location", "sous_traitance"],
      vehicule_type: ["VL", "M3_20", "poids_lourd"],
    },
  },
} as const
