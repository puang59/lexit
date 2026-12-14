import { createDeepInfra } from "@ai-sdk/deepinfra";
import { MODELS } from "@/app/consts";

// All AI calls go through DeepInfra (DEEPINFRA_API_KEY).
const deepinfra = createDeepInfra();

export const cardModel = () => deepinfra(MODELS.card);
export const storyModel = () => deepinfra(MODELS.story);
export const spellCheckModel = () => deepinfra(MODELS.spellCheck);
