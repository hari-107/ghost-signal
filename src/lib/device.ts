import type { LanguageModelCreateOptions } from 'firebase/ai';

export type DeviceAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unsupported';

export const TEXT_IO: LanguageModelCreateOptions = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

export const IMAGE_IO: LanguageModelCreateOptions = {
  expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

interface ChromeLanguageModel {
  availability(options?: LanguageModelCreateOptions): Promise<DeviceAvailability>;
}

/** Asks Chrome's Prompt API whether Gemini Nano can run here, without starting a download. */
export async function checkDevice(options: LanguageModelCreateOptions = TEXT_IO): Promise<DeviceAvailability> {
  const lm = (globalThis as { LanguageModel?: ChromeLanguageModel }).LanguageModel;
  if (!lm?.availability) return 'unsupported';
  try {
    const { expectedInputs, expectedOutputs } = options;
    return await lm.availability({ expectedInputs, expectedOutputs });
  } catch {
    return 'unavailable';
  }
}
