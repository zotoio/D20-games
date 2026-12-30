import { z } from "zod";
import { COW_KINDS, type CowKind } from "./cows.ts";

const cowKindSchema = z.custom<CowKind>(
  (value) => typeof value === "string" && (COW_KINDS as readonly string[]).includes(value),
);

export const SavedCowLineageSchema = z
  .object({
    kind: cowKindSchema,
    groomed: z.number().min(0).max(1),
    friendliness: z.number().min(0).max(100),
  })
  .strict();

export type SavedCowLineage = z.infer<typeof SavedCowLineageSchema>;

export const SavedLineageSchema = z.array(SavedCowLineageSchema).max(12);
