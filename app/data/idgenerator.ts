import { randomUUID } from "expo-crypto";

// Retained for older local integrations. Only the server can issue an
// invitation accepted by a shared class.
export const uuidGenerate = randomUUID;
export const idGenerate = () => randomUUID().replaceAll("-", "");
export const invitationGenerate = () => idGenerate().slice(0, 12).toUpperCase().match(/.{4}/g)!.join("-");
