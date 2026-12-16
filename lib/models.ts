// Shared by the website and the AgenC worker. Ids are Vercel AI Gateway model ids.
export type Aspect = "1:1" | "16:9" | "9:16";

export type ImageModel = {
  id: string;
  label: string;
  blurb: string;
  pricePerImage: number; // USD, Gateway list price at 1MP (checked 2026-12-16)
  sizes: Record<Aspect, `${number}x${number}`>;
};

export const MODELS: ImageModel[] = [
  {
    id: "bfl/flux-3-image-klein",
    label: "FLUX 3 Klein",
    blurb: "Fast, sharp, cheap. The default.",
    pricePerImage: 0.009,
    sizes: { "1:1": "1024x1024", "16:9": "1344x768", "9:16": "768x1344" },
  },
  {
    id: "recraft/recraft-v4.1-flash",
    label: "Recraft v4.1 Flash",
    blurb: "Design-forward: posters, logos, clean type.",
    pricePerImage: 0.007,
    sizes: { "1:1": "1024x1024", "16:9": "1820x1024", "9:16": "1024x1820" },
  },
];

export const DEFAULT_MODEL = MODELS[0].id;
export const ASPECTS: Aspect[] = ["1:1", "16:9", "9:16"];
export const MAX_IMAGES = 4;
export const MAX_PROMPT = 500;

export const findModel = (id: string) => MODELS.find((m) => m.id === id);
