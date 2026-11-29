import { z } from 'zod';
export const ATELIER_METIERS = [
  { id:4, nom:'Numérique', court:'Num.', couleur:'text-metier-numerique', fond:'bg-metier-numerique' },
  { id:2, nom:'Métallerie', court:'Métal', couleur:'text-metier-metallerie', fond:'bg-metier-metallerie' },
  { id:1, nom:'Menuiserie', court:'Bois', couleur:'text-metier-menuiserie', fond:'bg-metier-menuiserie' },
  { id:3, nom:'Peinture', court:'Peint.', couleur:'text-metier-peinture', fond:'bg-metier-peinture' },
  { id:9, nom:'Impression UV', court:'UV', couleur:'text-metier-impression-uv', fond:'bg-metier-impression-uv' },
  { id:5, nom:'Tapisserie', court:'Tap.', couleur:'text-metier-tapisserie', fond:'bg-metier-tapisserie' },
] as const;
export const metierSchema = z.union([z.literal(1),z.literal(2),z.literal(3),z.literal(4),z.literal(5),z.literal(9)]);
const texte = z.string().nullable();
export const pieceSchema = z.object({ id:z.string().uuid(), groupe_id:texte, code:texte, nom:z.string(), quantite:z.coerce.number().positive(), est_groupe:z.boolean(), emplacement:texte, dimensions:texte, finition:texte, note_atelier:texte, lien_3d:texte, version_liste:z.number(), ordre:z.coerce.number(), devis_ligne_id:texte,quantite_source:z.number().optional(),unite_source:z.string().optional() });
export const etatSchema = z.object({ piece_id:z.string(), metier_id:metierSchema, ordre:z.number(), statut:z.enum(['a_faire','termine']), validation_id:texte, termine_le:texte, par:texte });
export const fabricationSchema = z.object({ total:z.number(), pieces:z.array(pieceSchema), metiers:z.array(etatSchema), avancement:z.array(z.object({metier_id:metierSchema,pieces_total:z.coerce.number(),pieces_terminees:z.coerce.number()})), droits:z.object({modifier:z.boolean(),heures:z.boolean()}) });
export const heuresSchema = z.object({total:z.number(),avancement:z.array(z.object({metier_id:metierSchema,heures_prevues:z.coerce.number(),heures_terminees:z.coerce.number()})),lignes:z.array(z.object({piece_id:z.string(),metier_id:metierSchema,groupe_id:texte,est_groupe:z.boolean(),concerne:z.boolean(),heures_unite:z.coerce.number(),origine:z.enum(['devis','manuel']),heures_prevues:z.coerce.number(),heures_terminees:z.coerce.number()}))});
export const origineSchema = z.object({piece_id:z.string(),statut_devis:z.string(),numero_devis:texte});
export const ecartSchema = z.object({id:z.string(),nom:z.string(),devis_ligne_id:texte,nouvelle_ligne_id:texte,motif:z.enum(['source_disparue','nouvelle_revision_a_revoir'])});
export const historiqueSchema = z.object({total:z.number(),lignes:z.array(z.object({id:z.string(),affaire_id:z.string(),chantier_numero:z.string(),chantier_nom:z.string(),piece_id:texte,metier_id:metierSchema.nullable(),evenement:z.string(),acteur_libelle:z.string(),survenu_le:z.string(),motif:texte,code_piece:texte,nom_piece:texte,reference_operation:texte,cible_evenement_id:texte}))});
export const documentSchema = z.object({id:z.string(),piece_id:texte,usage:z.enum(['plan','photo','document','3d']),document_id:z.string(),filename:z.string(),mime_type:z.string(),taille_bytes:z.number(),storage_path:z.string()});
export const signalementSchema = z.object({id:z.string(),piece_id:z.string(),motif:z.string(),note:texte,cree_le:z.string(),traite_le:texte,reponse:texte});
export const chantierSchema = z.object({id:z.string(),numero:z.string(),nom:z.string(),date_montage:texte,affiche:z.boolean(),peut_afficher:z.boolean(),type:z.enum(['fabrication','montage_seul','devis_hors_staffing','metiers_a_definir']),pieces:z.coerce.number(),metiers:z.array(z.object({metier_id:metierSchema,total:z.coerce.number(),terminees:z.coerce.number()}))});
export const chantiersSchema = z.object({total:z.number(),lignes:z.array(chantierSchema)});
export const valeursPieceSchema = z.object({nom:z.string().trim().min(1).max(250).optional(),code:z.string().trim().max(80).nullable().optional(),quantite:z.number().positive().optional(),emplacement:z.string().max(500).nullable().optional(),dimensions:z.string().max(500).nullable().optional(),finition:z.string().max(500).nullable().optional(),note_atelier:z.string().max(3000).nullable().optional(),lien_3d:z.string().url().startsWith('https://').max(2048).nullable().optional()}).strict();
export const repereSchema = z.object({code:z.string().trim().min(1).max(80),emplacement:z.string().max(500).optional(),dimensions:z.string().max(500).optional()}).strict();
export const ajoutSchema = valeursPieceSchema.extend({nom:z.string().trim().min(1).max(250),metiers:z.array(metierSchema).max(6),heures:z.array(z.object({metier_id:metierSchema,heures_unite:z.number().min(0)}).strict()).optional()}).strict();
export type Piece = z.infer<typeof pieceSchema>;
export type Etat = z.infer<typeof etatSchema>;
export type Fabrication = z.infer<typeof fabricationSchema>;
export type Heures = z.infer<typeof heuresSchema>;
export type Origine = z.infer<typeof origineSchema>;
export type Ecart = z.infer<typeof ecartSchema>;
export type Historique = z.infer<typeof historiqueSchema>;
export type DocumentPiece = z.infer<typeof documentSchema>;
export type Signalement = z.infer<typeof signalementSchema>;
export type ChantierFabrication = z.infer<typeof chantierSchema>;
export type Repere = z.infer<typeof repereSchema>;
export type AjoutPiece = z.infer<typeof ajoutSchema>;
export type ValeursPiece = z.infer<typeof valeursPieceSchema>;
export const SIGNALEMENT_MOTIFS = [ {id:'plan_manquant_illisible',nom:'Plan manquant / illisible'},{id:'cote_a_verifier',nom:'Cote à vérifier'},{id:'matiere_manquante',nom:'Matière manquante'},{id:'piece_a_refaire',nom:'Pièce à refaire'} ] as const;
