import { z } from "zod";

export const campagneStatuts = ["active", "planifiee", "cloturee"] as const;
export type CampagneStatut = (typeof campagneStatuts)[number];

export const campagneInput = z.object({
  nom: z.string().trim().min(1, "Nom requis").max(150),
  date_campagne: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide")
    .optional()
    .nullable()
    .or(z.literal("")),
  medecin: z.string().trim().max(150).optional().nullable().or(z.literal("")),
  lieu: z.string().trim().max(200).optional().nullable().or(z.literal("")),
  prix_consultation: z.number().min(0).max(1_000_000),
  statut: z.enum(campagneStatuts).default("active"),
  notes: z.string().trim().max(2000).optional().nullable().or(z.literal("")),
});

export const campagneUpdateInput = campagneInput.extend({
  id: z.string().uuid(),
});

export const enrollmentFields = z.object({
  montant: z.number().min(0).max(1_000_000),
  paye: z.boolean().default(true),
  confirme_appele: z.boolean().default(false),
  examine: z.boolean().default(false),
});

export const addCampagnePatientInput = z
  .object({
    campagne_id: z.string().uuid(),
    /** Lier un client existant. */
    client_id: z.string().uuid().optional().nullable(),
    /** Sinon, créer un nouveau client. */
    prenom: z.string().trim().max(100).optional().nullable(),
    nom: z.string().trim().max(100).optional().nullable(),
    nom_complet: z.string().trim().max(150).optional().nullable(),
    telephone: z.string().trim().max(50).optional().nullable().or(z.literal("")),
    whatsapp: z.string().trim().max(50).optional().nullable().or(z.literal("")),
    date_naissance: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .nullable()
      .or(z.literal("")),
    civilite: z.string().trim().max(20).optional().nullable().or(z.literal("")),
    email: z.string().trim().max(150).optional().nullable().or(z.literal("")),
    adresse: z.string().trim().max(300).optional().nullable().or(z.literal("")),
    cin: z.string().trim().max(50).optional().nullable().or(z.literal("")),
    mutuelle: z.string().trim().max(100).optional().nullable().or(z.literal("")),
    mutuelle_autre: z
      .string()
      .trim()
      .max(100)
      .optional()
      .nullable()
      .or(z.literal("")),
    ep_od: z.number().nullable().optional(),
    ep_og: z.number().nullable().optional(),
    /** Correction créée en même temps (si le patient est examiné). */
    prescription: z
      .object({
        type: z.enum(["interne", "externe"]),
        date_prescription: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
        correction_par: z.string().trim().max(150).optional().nullable(),
        od_sphere: z.number(),
        od_cylinder: z.number(),
        od_axe: z.number().int().min(0).max(180),
        od_addition: z.number(),
        og_sphere: z.number(),
        og_cylinder: z.number(),
        og_axe: z.number().int().min(0).max(180),
        og_addition: z.number(),
        note: z.string().trim().max(2000).optional().nullable(),
      })
      .optional()
      .nullable(),
  })
  .and(enrollmentFields);


export const updateCampagnePatientInput = z.object({
  id: z.string().uuid(),
  montant: z.number().min(0).max(1_000_000).optional(),
  paye: z.boolean().optional(),
  confirme_appele: z.boolean().optional(),
  examine: z.boolean().optional(),
  /** Créneau confirmé : matin ou après-midi. */
  shift: z.enum(["matin", "apm"]).nullable().optional(),
});

export type CampagneRow = {
  id: string;
  nom: string;
  date_campagne: string | null;
  medecin: string | null;
  lieu: string | null;
  prix_consultation: number;
  statut: CampagneStatut;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  nb_patients: number;
  nb_examines: number;
  nb_payes: number;
  total_encaisse: number;
};

export type CampagnePatientRow = {
  id: string;
  campagne_id: string;
  client_id: string;
  montant: number;
  paye: boolean;
  confirme_appele: boolean;
  examine: boolean;
  shift: "matin" | "apm" | null;
  created_at: string;
  client_nom: string;
  client_telephone: string | null;
};
