/** Formato dos dados copiados do banco do computador para o app (ver scripts/export-seed.mjs). */
export interface SeedData {
  regions: { id: string; number: number; name: string; ufs: string[]; createdAt: string | null }[];
  nucleos: { id: string; name: string; regionId: string; fertilizationPeriodMonths: number; createdAt: string | null }[];
  users: {
    id: string;
    name: string;
    email: string;
    passwordHash: string;
    role: string;
    /** Nome do arquivo da foto (em `seedPhotos`). */
    avatar: string | null;
    theme: string;
    nucleoId: string;
    createdAt: string | null;
  }[];
  plants: {
    id: string;
    species: string;
    planterName: string;
    monitorId: string | null;
    plantedAt: string | null;
    /** Nome do arquivo da foto (em `seedPhotos`). */
    photo: string | null;
    address: string | null;
    latitude: number | null;
    longitude: number | null;
    status: string;
    finishedAt: string | null;
    finishReason: string | null;
    finishDescription: string | null;
    nucleoId: string;
    createdById: string;
    createdAt: string | null;
  }[];
  fertilizations: { id: string; plantId: string; type: string; date: string | null; registeredById: string }[];
}
